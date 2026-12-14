import { ModelStatus, ModelHealthStatus, DiagnosticsProgress } from '../types/chat.ts';
import {
  DEFAULT_MODEL_ID,
  MODEL_CATALOG,
  ModelTier,
  isCatalogModelId,
  resolveCatalogModelId,
} from '../lib/models/catalog.ts';

export interface ModelDefinition {
  id: string;
  name: string;
  publisher: string;
  tier: ModelTier;
  category?: 'chat' | 'specialized';
  aliases?: string[];
  description?: string;
}

export const NVIDIA_NIM_FREE_MODELS = {
  chat: MODEL_CATALOG.map(m => m.modelId),
  specialized: [] as string[],
};

// Canonical target models derived from verified MODEL_CATALOG
export const TARGET_MODELS: ModelDefinition[] = MODEL_CATALOG.map(m => ({
  id: m.modelId,
  name: m.displayName,
  publisher: m.publisher,
  tier: m.tier,
  category: 'chat',
  aliases: m.aliases,
  description: m.description,
}));

// In-memory model health cache
const modelHealthCache = new Map<string, ModelStatus>();

// Track active diagnostics progress
let currentProgress: DiagnosticsProgress = {
  completed: 0,
  total: TARGET_MODELS.length,
  isTesting: false,
  lastUpdated: Date.now(),
};

// Initialize honest 'unverified' state (no fake 'online' or stuck 'checking' state on cold boot)
for (const model of TARGET_MODELS) {
  modelHealthCache.set(model.id, {
    id: model.id,
    name: model.name,
    publisher: model.publisher,
    tier: model.tier,
    category: model.category,
    status: 'unverified',
    catalogVerified: false,
    lastChecked: 0,
  });
}

/**
 * Resolves canonical catalog model IDs and aliases.
 */
export function resolveModelEndpoint(modelId: string): string {
  return resolveCatalogModelId(modelId);
}

export function isSupportedModelId(modelId: string): boolean {
  if (!modelId || typeof modelId !== 'string') return false;
  return isCatalogModelId(modelId);
}

/**
 * Queries GET /v1/models cleanly to confirm which catalog IDs are exposed on the configured endpoint.
 * Never marks models as 'online' for completion inference (only sets catalogVerified).
 * Safely degrades if self-hosted or custom base URL does not expose /v1/models.
 */
export async function syncCatalogAvailabilityFromEndpoint(
  baseUrl: string,
  timeoutMs = 3500
): Promise<boolean> {
  const endpoint = `${baseUrl.replace(/\/+$/, '')}/models`;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(endpoint, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });
    clearTimeout(timeout);

    if (!response.ok) return false;
    const json = (await response.json()) as { data?: Array<{ id?: string }> };
    if (!Array.isArray(json?.data)) return false;

    const liveIds = new Set(
      json.data
        .map(item => (typeof item?.id === 'string' ? item.id.trim() : ''))
        .filter(Boolean)
    );

    for (const model of TARGET_MODELS) {
      const existing = modelHealthCache.get(model.id);
      if (!existing) continue;
      modelHealthCache.set(model.id, {
        ...existing,
        catalogVerified: liveIds.has(model.id),
      });
    }
    return true;
  } catch {
    clearTimeout(timeout);
    return false;
  }
}

/**
 * Tests an individual model with a lightweight dry probe (2 tokens max).
 * Accurately classifies HTTP 200, 400, 401, 403, 404, 410, 429, 5xx, timeouts, and connection errors.
 */
export async function probeSingleModel(
  model: ModelDefinition,
  apiKey: string,
  baseUrl: string,
  timeoutMs = 5000
): Promise<ModelStatus> {
  const actualId = resolveModelEndpoint(model.id);
  const endpoint = `${baseUrl.replace(/\/+$/, '')}/chat/completions`;
  const startTime = Date.now();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  const previous = modelHealthCache.get(model.id);

  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${apiKey}`,
        'Accept': 'text/event-stream',
      },
      body: JSON.stringify({
        model: actualId,
        messages: [{ role: 'user', content: '1' }],
        max_tokens: 2,
        stream: true,
      }),
      signal: controller.signal,
    });

    clearTimeout(timeout);
    const latencyMs = Date.now() - startTime;

    if (response.ok) {
      response.body?.cancel().catch(() => {});
      const status: ModelStatus = {
        id: model.id,
        name: model.name,
        publisher: model.publisher,
        tier: model.tier,
        category: model.category,
        status: 'online',
        catalogVerified: previous?.catalogVerified ?? true,
        latencyMs,
        statusCode: 200,
        lastChecked: Date.now(),
      };
      modelHealthCache.set(model.id, status);
      return status;
    }

    let rawErrorText = '';
    try {
      rawErrorText = await response.text();
    } catch {
      rawErrorText = response.statusText;
    }

    response.body?.cancel().catch(() => {});

    let healthStatus: ModelHealthStatus = 'offline';
    let errorDetail = `HTTP ${response.status}`;
    let isRateLimited = false;
    let retryAfterSec: number | undefined;

    switch (response.status) {
      case 400:
        healthStatus = 'offline';
        errorDetail = rawErrorText.includes('model')
          ? 'Invalid or unsupported model'
          : 'Invalid request parameters';
        break;

      case 401:
        healthStatus = 'unauthorized';
        errorDetail = 'Invalid or missing NVIDIA API key';
        break;

      case 403:
        healthStatus = 'forbidden';
        errorDetail = 'Access restricted for this API key';
        break;

      case 404:
        healthStatus = 'not_found';
        errorDetail = 'Model not found in NIM catalog';
        break;

      case 410:
        healthStatus = 'retired';
        errorDetail = 'Model retired by NVIDIA (EOL)';
        break;

      case 429: {
        healthStatus = 'rate_limited';
        isRateLimited = true;
        const retryHeader = response.headers.get('retry-after');
        if (retryHeader) {
          const parsed = parseInt(retryHeader, 10);
          if (!isNaN(parsed)) {
            retryAfterSec = parsed;
          }
        }
        errorDetail = retryAfterSec
          ? `Rate limited (retry in ${retryAfterSec}s)`
          : 'Rate limit exceeded (temporary quota)';
        break;
      }

      default:
        if (response.status >= 500) {
          healthStatus = 'server_error';
          errorDetail = `NVIDIA server error (${response.status}) - temporary`;
        } else {
          healthStatus = 'offline';
          errorDetail = `HTTP ${response.status}: ${response.statusText || 'Error'}`;
        }
        break;
    }

    const status: ModelStatus = {
      id: model.id,
      name: model.name,
      publisher: model.publisher,
      tier: model.tier,
      category: model.category,
      status: healthStatus,
      catalogVerified: previous?.catalogVerified,
      latencyMs,
      statusCode: response.status,
      isRateLimited,
      retryAfterSec,
      error: errorDetail,
      lastChecked: Date.now(),
    };
    modelHealthCache.set(model.id, status);
    return status;
  } catch (err: unknown) {
    clearTimeout(timeout);
    const isTimeout =
      controller.signal.aborted ||
      (err instanceof Error &&
        (err.name === 'AbortError' ||
          err.name === 'TimeoutError' ||
          err.message.toLowerCase().includes('timeout') ||
          err.message.toLowerCase().includes('abort')));

    const status: ModelStatus = {
      id: model.id,
      name: model.name,
      publisher: model.publisher,
      tier: model.tier,
      category: model.category,
      status: isTimeout ? 'timeout' : 'offline',
      catalogVerified: previous?.catalogVerified,
      error: isTimeout ? `Probe timeout (>${Math.round(timeoutMs / 1000)}s)` : 'Network connection failed',
      lastChecked: Date.now(),
    };
    modelHealthCache.set(model.id, status);
    return status;
  }
}

let activeDiagnosticsPromise: Promise<ModelStatus[]> | null = null;

export function getIsTesting(): boolean {
  return currentProgress.isTesting;
}

export function getDiagnosticsProgress(): DiagnosticsProgress {
  return { ...currentProgress };
}

/**
 * Runs test probe across models using controlled concurrency, pacing,
 * and accurate error classification without blocking server execution.
 */
export function testAllModels(
  apiKey: string,
  baseUrl: string,
  concurrencyLimit = 3
): Promise<ModelStatus[]> {
  if (activeDiagnosticsPromise) {
    return activeDiagnosticsPromise;
  }

  currentProgress = {
    completed: 0,
    total: TARGET_MODELS.length,
    isTesting: true,
    lastUpdated: Date.now(),
  };

  for (const m of TARGET_MODELS) {
    const existing = modelHealthCache.get(m.id);
    modelHealthCache.set(m.id, {
      id: m.id,
      name: m.name,
      publisher: m.publisher,
      tier: m.tier,
      category: m.category,
      status: 'checking',
      catalogVerified: existing?.catalogVerified,
      lastChecked: existing?.lastChecked || 0,
    });
  }

  const runDiagnostics = async (): Promise<ModelStatus[]> => {
    try {
      const queue = [...TARGET_MODELS];
      let completedCount = 0;

      const worker = async () => {
        while (queue.length > 0) {
          const model = queue.shift();
          if (!model) break;

          currentProgress.currentModel = model.name;

          try {
            await probeSingleModel(model, apiKey, baseUrl, 5000);
          } catch (probeErr) {
            console.warn(`[ModelTester] Unexpected error probing ${model.id}:`, probeErr);
          }

          completedCount++;
          currentProgress.completed = completedCount;
          currentProgress.lastUpdated = Date.now();

          await new Promise(r => setTimeout(r, 50));
        }
      };

      const workerCount = Math.min(concurrencyLimit, TARGET_MODELS.length);
      const workers = Array.from({ length: workerCount }, () => worker());
      await Promise.all(workers);

      return Array.from(modelHealthCache.values());
    } finally {
      currentProgress.isTesting = false;
      currentProgress.currentModel = undefined;
      currentProgress.lastUpdated = Date.now();
      activeDiagnosticsPromise = null;
    }
  };

  activeDiagnosticsPromise = runDiagnostics();
  return activeDiagnosticsPromise;
}

/**
 * Performs a lightweight initial probe on startup (only the primary default model).
 */
export async function performLightweightStartupCheck(
  apiKey: string,
  baseUrl: string,
  primaryModelId = DEFAULT_MODEL_ID
): Promise<ModelStatus | null> {
  const modelDef = TARGET_MODELS.find(m => m.id === primaryModelId) || TARGET_MODELS[0];
  if (!modelDef) return null;
  try {
    return await probeSingleModel(modelDef, apiKey, baseUrl, 5000);
  } catch (err) {
    console.warn('[ModelTester] Initial lightweight probe error:', err);
    return null;
  }
}

/**
 * Retrieves the current health map of all models
 */
export function getModelsHealth(): ModelStatus[] {
  return Array.from(modelHealthCache.values());
}
