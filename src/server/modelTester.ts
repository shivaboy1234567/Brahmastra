import { ModelStatus, ModelHealthStatus, DiagnosticsProgress } from '../types/chat.ts';

export interface ModelDefinition {
  id: string;
  name: string;
  category?: 'chat' | 'specialized';
  aliases?: string[];
  description?: string;
}

export const NVIDIA_NIM_FREE_MODELS = {
  chat: [
    "moonshotai/kimi-k2.6",
    "deepseek-ai/deepseek-v4.1-flash",
    "nvidia/nemotron-3.5-lightning-30b-a3b",
    "google/gemma-4-31b-it",
    "meta/muse-glimmer-30b",
    "nvidia/nemotron-3-super-120b-a12b",
    "nvidia/nemotron-3-ultra-550b-a55b",
    "openai/gpt-oss-20b",
    "poolside/laguna-xs-2.1",
    "nvidia/nemotron-3-nano-omni-30b-a3b-reasoning",
    "meta/llama-3.2-90b-vision-instruct",
    "meta/llama-3.2-11b-vision-instruct",
    "google/diffusiongemma-26b-a4b-it",
    "nvidia/nemotron-3-nano-30b-a3b",
    "meta/llama-3.3-70b-instruct"
  ],

  specialized: [
    "nvidia/nemotron-voicechat",
    "nvidia/nemotron-3-embed-1b",
    "nvidia/nemotron-3.5-content-safety",
    "nvidia/riva-translate-4b-instruct-v2",
    "nvidia/cosmos3-nano-reasoner"
  ]
};

// Canonical target models derived from NVIDIA_NIM_FREE_MODELS
export const TARGET_MODELS: ModelDefinition[] = [
  // Chat Models (15)
  { id: 'meta/llama-3.3-70b-instruct', name: 'Meta Llama 3.3 70B Instruct', category: 'chat', description: 'Flagship open weights model for general reasoning' },
  { id: 'moonshotai/kimi-k2.6', name: 'Moonshot AI Kimi K2.6', category: 'chat', aliases: ['moonshotai/kimi-k3'], description: 'Multimodal long-horizon agent model' },
  { id: 'deepseek-ai/deepseek-v4.1-flash', name: 'DeepSeek V4.1 Flash', category: 'chat', aliases: ['deepseek-ai/deepseek-v4-flash'], description: 'High-throughput coding and reasoning' },
  { id: 'nvidia/nemotron-3.5-lightning-30b-a3b', name: 'NVIDIA Nemotron 3.5 Lightning 30B', category: 'chat', description: 'Ultra-low latency inference engine' },
  { id: 'google/gemma-4-31b-it', name: 'Google Gemma 4 31B Instruct', category: 'chat', description: 'Instruction-tuned open weights model' },
  { id: 'meta/muse-glimmer-30b', name: 'Meta Muse Glimmer 30B', category: 'chat', description: 'Open model for local tool use and agents' },
  { id: 'nvidia/nemotron-3-super-120b-a12b', name: 'NVIDIA Nemotron 3 Super 120B', category: 'chat', description: 'High-capacity reasoning and analysis' },
  { id: 'nvidia/nemotron-3-ultra-550b-a55b', name: 'NVIDIA Nemotron 3 Ultra 550B', category: 'chat', description: 'Flagship agentic reasoning model' },
  { id: 'openai/gpt-oss-20b', name: 'OpenAI GPT-OSS 20B', category: 'chat', description: 'High-speed reasoning model' },
  { id: 'poolside/laguna-xs-2.1', name: 'Poolside Laguna XS 2.1', category: 'chat', description: 'Specialized agentic coding model' },
  { id: 'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning', name: 'NVIDIA Nemotron 3 Nano Reasoning', category: 'chat', description: 'Fast native step-by-step reasoning' },
  { id: 'meta/llama-3.2-90b-vision-instruct', name: 'Meta Llama 3.2 90B Vision', category: 'chat', description: 'High-capacity multimodal vision model' },
  { id: 'meta/llama-3.2-11b-vision-instruct', name: 'Meta Llama 3.2 11B Vision', category: 'chat', description: 'Multimodal image and text reasoning' },
  { id: 'google/diffusiongemma-26b-a4b-it', name: 'Google DiffusionGemma 26B', category: 'chat', description: 'Real-time generative text and multimodal' },
  { id: 'nvidia/nemotron-3-nano-30b-a3b', name: 'NVIDIA Nemotron 3 Nano 30B', category: 'chat', description: 'Compact efficient general language model' },

  // Specialized Models (5)
  { id: 'nvidia/nemotron-voicechat', name: 'NVIDIA Nemotron VoiceChat', category: 'specialized', description: 'Voice-optimized low-latency dialogue' },
  { id: 'nvidia/nemotron-3-embed-1b', name: 'NVIDIA Nemotron 3 Embed 1B', category: 'specialized', description: 'Semantic search and RAG embeddings' },
  { id: 'nvidia/nemotron-3.5-content-safety', name: 'NVIDIA Nemotron 3.5 Content Safety', category: 'specialized', description: 'Real-time safety guardrails and moderation' },
  { id: 'nvidia/riva-translate-4b-instruct-v2', name: 'NVIDIA Riva Translate 4B v2', category: 'specialized', description: 'High-fidelity multilingual translation' },
  { id: 'nvidia/cosmos3-nano-reasoner', name: 'NVIDIA Cosmos 3 Nano Reasoner', category: 'specialized', description: 'Physical AI and scientific spatial reasoning' },
];

// In-memory model health cache
const modelHealthCache = new Map<string, ModelStatus>();

// Track active diagnostics progress
let currentProgress: DiagnosticsProgress = {
  completed: 0,
  total: TARGET_MODELS.length,
  isTesting: false,
  lastUpdated: Date.now(),
};

// Initialize default state
for (const model of TARGET_MODELS) {
  modelHealthCache.set(model.id, {
    id: model.id,
    name: model.name,
    category: model.category,
    status: 'checking',
    lastChecked: 0,
  });
}

/**
 * Resolves canonical catalog model IDs and deprecated aliases.
 */
export function resolveModelEndpoint(modelId: string): string {
  if (modelId === 'moonshotai/kimi-k3') return 'moonshotai/kimi-k2.6';
  if (modelId === 'deepseek-ai/deepseek-v4-flash') return 'deepseek-ai/deepseek-v4.1-flash';
  return modelId;
}

export function isSupportedModelId(modelId: string): boolean {
  if (!modelId || typeof modelId !== 'string') return false;
  const resolved = resolveModelEndpoint(modelId.trim());
  return TARGET_MODELS.some(
    m => m.id === modelId.trim() || m.id === resolved || Boolean(m.aliases?.includes(modelId.trim()))
  );
}

/**
 * Tests an individual model with a lightweight dry probe (2 tokens max)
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

    // HTTP 200: Probe accepted successfully
    if (response.ok) {
      response.body?.cancel().catch(() => {});
      const status: ModelStatus = {
        id: model.id,
        name: model.name,
        category: model.category,
        status: 'online',
        latencyMs,
        statusCode: 200,
        lastChecked: Date.now(),
      };
      modelHealthCache.set(model.id, status);
      return status;
    }

    // Read error body cleanly
    let rawErrorText = '';
    try {
      rawErrorText = await response.text();
    } catch {
      rawErrorText = response.statusText;
    }

    // Clean up response stream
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
        // Single 401 reports invalid/missing key, NOT that the model is broken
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
      category: model.category,
      status: healthStatus,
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
      category: model.category,
      status: isTimeout ? 'timeout' : 'offline',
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
  // If a test is already running, return the ongoing promise to avoid duplicate load
  if (activeDiagnosticsPromise) {
    return activeDiagnosticsPromise;
  }

  currentProgress = {
    completed: 0,
    total: TARGET_MODELS.length,
    isTesting: true,
    lastUpdated: Date.now(),
  };

  // Reset statuses to 'checking'
  for (const m of TARGET_MODELS) {
    const existing = modelHealthCache.get(m.id);
    modelHealthCache.set(m.id, {
      id: m.id,
      name: m.name,
      status: 'checking',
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

          // Controlled request pacing (50ms between probes in each worker)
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
  primaryModelId = 'meta/llama-3.3-70b-instruct'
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
