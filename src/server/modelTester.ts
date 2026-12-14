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

export const MODEL_PROBE_TIMEOUT_MS = 15000;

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
 * Reads an inference probe stream until the first non-empty SSE `data:` event
 * (or non-empty JSON payload for non-streaming JSON responses).
 * Returns true if the model emitted a valid completion event, false if the stream closed empty.
 */
async function awaitFirstProbeEvent(response: Response): Promise<boolean> {
  if (!response.body) {
    return true;
  }

  const contentType = (response.headers.get('content-type') || '').toLowerCase();
  const isJsonResponse = contentType.includes('application/json');
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (value) {
        buffer += decoder.decode(value, { stream: !done });

        if (isJsonResponse) {
          if (buffer.trim().length > 0) {
            return true;
          }
        } else {
          const lines = buffer.split(/\r?\n/);
          buffer = done ? '' : (lines.pop() ?? '');

          for (const line of lines) {
            const trimmed = line.trim();
            if (trimmed.startsWith('data:') && trimmed.slice(5).trim().length > 0) {
              return true;
            }
          }

          if (done) {
            const remaining = buffer.trim();
            if (remaining.startsWith('data:') && remaining.slice(5).trim().length > 0) {
              return true;
            }
          }
        }
      }

      if (done) {
        if (isJsonResponse) {
          return buffer.trim().length > 0;
        }
        const remaining = buffer.trim();
        return remaining.startsWith('data:') && remaining.slice(5).trim().length > 0;
      }
    }
  } finally {
    reader.cancel().catch(() => {});
  }
}

function parseRetryAfterSeconds(headerVal: string | null): number | undefined {
  if (!headerVal) return undefined;
  const trimmed = headerVal.trim();
  if (/^\d+$/.test(trimmed)) {
    const parsed = parseInt(trimmed, 10);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : undefined;
  }
  const targetDateMs = Date.parse(trimmed);
  if (!Number.isNaN(targetDateMs)) {
    const deltaSec = Math.ceil((targetDateMs - Date.now()) / 1000);
    return deltaSec > 0 ? deltaSec : undefined;
  }
  return undefined;
}

/**
 * Tests an individual model with a lightweight dry probe (2 tokens max).
 * Waits for the first non-empty SSE `data:` event before reporting 'online'.
 * Accurately classifies HTTP 200, 400, 401, 403, 404, 410, 429, 5xx, timeouts, and connection errors.
 */
export async function probeSingleModel(
  model: ModelDefinition,
  apiKey: string,
  baseUrl: string,
  timeoutMs = MODEL_PROBE_TIMEOUT_MS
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

    if (response.ok) {
      const receivedFirstEvent = await awaitFirstProbeEvent(response);
      const latencyMs = Math.max(1, Date.now() - startTime);

      if (!receivedFirstEvent) {
        const status: ModelStatus = {
          id: model.id,
          name: model.name,
          publisher: model.publisher,
          tier: model.tier,
          category: model.category,
          status: 'offline',
          catalogVerified: previous?.catalogVerified,
          latencyMs,
          statusCode: response.status,
          error: 'Empty inference stream received from model endpoint',
          lastChecked: Date.now(),
        };
        modelHealthCache.set(model.id, status);
        return status;
      }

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

    const latencyMs = Math.max(1, Date.now() - startTime);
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
        retryAfterSec = parseRetryAfterSeconds(response.headers.get('retry-after'));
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
    const isTimeout =
      controller.signal.aborted ||
      (err instanceof Error &&
        (err.name === 'AbortError' ||
          err.name === 'TimeoutError' ||
          err.message.toLowerCase().includes('timeout') ||
          err.message.toLowerCase().includes('abort')));

    const timeoutSec = Math.max(1, Math.round(timeoutMs / 1000));
    const status: ModelStatus = {
      id: model.id,
      name: model.name,
      publisher: model.publisher,
      tier: model.tier,
      category: model.category,
      status: isTimeout ? 'timeout' : 'offline',
      catalogVerified: previous?.catalogVerified,
      error: isTimeout
        ? `Probe timeout — no first token within ${timeoutSec}s`
        : 'Network connection failed',
      lastChecked: Date.now(),
    };
    modelHealthCache.set(model.id, status);
    return status;
  } finally {
    clearTimeout(timeout);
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
 * Retries diagnostics for a single catalog model without resetting other cached statuses.
 */
export async function retrySingleModel(
  modelId: string,
  apiKey: string,
  baseUrl: string,
  timeoutMs = MODEL_PROBE_TIMEOUT_MS
): Promise<ModelStatus | null> {
  const canonicalId = resolveModelEndpoint(modelId);
  const modelDef = TARGET_MODELS.find(m => m.id === canonicalId);
  if (!modelDef) return null;

  const previous = modelHealthCache.get(modelDef.id);
  modelHealthCache.set(modelDef.id, {
    id: modelDef.id,
    name: modelDef.name,
    publisher: modelDef.publisher,
    tier: modelDef.tier,
    category: modelDef.category,
    status: 'checking',
    catalogVerified: previous?.catalogVerified,
    lastChecked: previous?.lastChecked || 0,
  });

  return probeSingleModel(modelDef, apiKey, baseUrl, timeoutMs);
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
            await probeSingleModel(model, apiKey, baseUrl, MODEL_PROBE_TIMEOUT_MS);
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
    return await probeSingleModel(modelDef, apiKey, baseUrl, MODEL_PROBE_TIMEOUT_MS);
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
