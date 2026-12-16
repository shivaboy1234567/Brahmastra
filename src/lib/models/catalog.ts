import type { EffortLevel } from '../../types/chat.ts';

export type ModelTier = 'fast' | 'balanced' | 'advanced';

export type ModelCatalogAvailability = 'verified_catalog' | 'unverified' | 'unavailable';

export interface ModelDefaultParams {
  temperature: number;
  max_tokens: number;
  top_p?: number;
}

export interface CatalogModel {
  modelId: string;
  displayName: string;
  publisher: string;
  publisherDomain: string;
  provider: 'NVIDIA NIM';
  description: string;
  capabilityLabels: string[];
  inputModalities: ('text' | 'image')[];
  contextLength?: number;
  contextLabel?: string;
  reasoningSupport: boolean;
  toolCallingSupport: boolean;
  streamingSupport: boolean;
  availabilityStatus: ModelCatalogAvailability;
  tier: ModelTier;
  defaultParams: ModelDefaultParams;
  aliases?: string[];
  effortOverrides?: Partial<Record<EffortLevel, Partial<ModelDefaultParams>>>;
}

export const PUBLISHER_DOMAINS: Record<string, string> = {
  NVIDIA: 'nvidia.com',
  'Thinking Machines': 'thinkingmachines.ai',
  'Z.ai': 'z.ai',
  MiniMax: 'minimax.io',
  Poolside: 'poolside.ai',
  'Moonshot AI': 'moonshot.ai',
  Alibaba: 'qwen.ai',
  DeepSeek: 'deepseek.com',
  OpenAI: 'openai.com',
  Mistral: 'mistral.ai',
  BigCode: 'bigcode-project.org',
};

export function getPublisherDomain(publisher: string): string | undefined {
  return PUBLISHER_DOMAINS[publisher];
}

export const DEFAULT_MODEL_ID = 'nvidia/nemotron-3.5-lightning-30b-a3b';

/**
 * Curated Brahmāstra model catalog verified against active NVIDIA NIM endpoints.
 * Retired, EOL, and unlisted endpoints are excluded.
 */
export const MODEL_CATALOG: CatalogModel[] = [
  // ── FAST TIER ──────────────────────────────────────────────────────────────
  {
    modelId: 'nvidia/nemotron-3.5-lightning-30b-a3b',
    displayName: 'Nemotron 3.5 Lightning',
    publisher: 'NVIDIA',
    publisherDomain: PUBLISHER_DOMAINS.NVIDIA,
    provider: 'NVIDIA NIM',
    description: 'High-throughput hybrid Mamba-2 MoE language model built for fast everyday assistance, code, and structured widgets.',
    capabilityLabels: ['Fast', 'Reasoning', 'Tool Calling', 'Long Context'],
    inputModalities: ['text'],
    contextLength: 1_000_000,
    contextLabel: '1M ctx',
    reasoningSupport: true,
    toolCallingSupport: true,
    streamingSupport: true,
    availabilityStatus: 'verified_catalog',
    tier: 'fast',
    defaultParams: {
      temperature: 0.5,
      max_tokens: 4096,
      top_p: 0.95,
    },
  },
  {
    modelId: 'nvidia/nemotron-3.5-bolt-e4b',
    displayName: 'Nemotron 3.5 Bolt E4B',
    publisher: 'NVIDIA',
    publisherDomain: PUBLISHER_DOMAINS.NVIDIA,
    provider: 'NVIDIA NIM',
    description: 'Compact reasoning and tool-calling model optimized for instant replies and lightweight task steps.',
    capabilityLabels: ['Fast', 'Reasoning', 'Tool Calling'],
    inputModalities: ['text'],
    reasoningSupport: true,
    toolCallingSupport: true,
    streamingSupport: true,
    availabilityStatus: 'verified_catalog',
    tier: 'fast',
    defaultParams: {
      temperature: 0.45,
      max_tokens: 3072,
    },
  },
  {
    modelId: 'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning',
    displayName: 'Nemotron 3 Nano Omni 30B',
    publisher: 'NVIDIA',
    publisherDomain: PUBLISHER_DOMAINS.NVIDIA,
    provider: 'NVIDIA NIM',
    description: 'Compact multimodal reasoning model tuned for brisk visual and text problem solving.',
    capabilityLabels: ['Fast', 'Multimodal', 'Reasoning'],
    inputModalities: ['text', 'image'],
    reasoningSupport: true,
    toolCallingSupport: false,
    streamingSupport: true,
    availabilityStatus: 'verified_catalog',
    tier: 'fast',
    defaultParams: {
      temperature: 0.5,
      max_tokens: 4096,
    },
  },
  {
    modelId: 'thinkingmachines/inkling-2-mini',
    displayName: 'Inkling 2 Mini',
    publisher: 'Thinking Machines',
    publisherDomain: PUBLISHER_DOMAINS['Thinking Machines'],
    provider: 'NVIDIA NIM',
    description: 'Compact, low-latency model by Thinking Machines built for fast everyday queries, drafting, and concise responses.',
    capabilityLabels: ['Fast', 'Compact'],
    inputModalities: ['text'],
    reasoningSupport: false,
    toolCallingSupport: false,
    streamingSupport: true,
    availabilityStatus: 'verified_catalog',
    tier: 'fast',
    defaultParams: {
      temperature: 0.5,
      max_tokens: 4096,
    },
  },

  // ── BALANCED TIER ──────────────────────────────────────────────────────────
  {
    modelId: 'z-ai/glm-5.3-flash',
    displayName: 'GLM 5.3 Flash',
    publisher: 'Z.ai',
    publisherDomain: PUBLISHER_DOMAINS['Z.ai'],
    provider: 'NVIDIA NIM',
    description: 'Hybrid-attention multimodal model by Z.ai built for responsive reasoning and structured tool execution.',
    capabilityLabels: ['Multimodal', 'Reasoning', 'Tool Calling'],
    inputModalities: ['text', 'image'],
    reasoningSupport: true,
    toolCallingSupport: true,
    streamingSupport: true,
    availabilityStatus: 'verified_catalog',
    tier: 'balanced',
    aliases: ['z-ai/glm-5-3-flash'],
    defaultParams: {
      temperature: 0.6,
      max_tokens: 4096,
    },
  },
  {
    modelId: 'minimaxai/minimax-m3.1-flash',
    displayName: 'MiniMax M3.1 Flash',
    publisher: 'MiniMax',
    publisherDomain: PUBLISHER_DOMAINS.MiniMax,
    provider: 'NVIDIA NIM',
    description: 'Multimodal MoE model by MiniMax tuned for rapid coding, reasoning, and interactive workflows.',
    capabilityLabels: ['Multimodal', 'Reasoning', 'Tool Calling', 'Long Context'],
    inputModalities: ['text', 'image'],
    contextLength: 1_000_000,
    contextLabel: '1M ctx',
    reasoningSupport: true,
    toolCallingSupport: true,
    streamingSupport: true,
    availabilityStatus: 'verified_catalog',
    tier: 'balanced',
    defaultParams: {
      temperature: 0.6,
      max_tokens: 4096,
      top_p: 0.95,
    },
  },
  {
    modelId: 'qwen/qwen4-35b-a3b',
    displayName: 'Qwen 4 35B A3B',
    publisher: 'Alibaba',
    publisherDomain: PUBLISHER_DOMAINS.Alibaba,
    provider: 'NVIDIA NIM',
    description: 'Efficiency-focused multimodal sparse MoE model from Alibaba Qwen pairing deep reasoning, vision, and tool calling.',
    capabilityLabels: ['Balanced', 'Multimodal', 'Reasoning', 'Tool Calling', 'Long Context'],
    inputModalities: ['text', 'image'],
    contextLength: 1_048_576,
    contextLabel: '1M ctx',
    reasoningSupport: true,
    toolCallingSupport: true,
    streamingSupport: true,
    availabilityStatus: 'verified_catalog',
    tier: 'balanced',
    defaultParams: {
      temperature: 0.55,
      max_tokens: 4096,
      top_p: 0.95,
    },
  },
  {
    modelId: 'poolside/laguna-xs-2.1',
    displayName: 'Laguna XS 2.1',
    publisher: 'Poolside',
    publisherDomain: PUBLISHER_DOMAINS.Poolside,
    provider: 'NVIDIA NIM',
    description: 'Focused software engineering and code synthesis model developed by Poolside.',
    capabilityLabels: ['Coding', 'Balanced'],
    inputModalities: ['text'],
    reasoningSupport: false,
    toolCallingSupport: false,
    streamingSupport: true,
    availabilityStatus: 'verified_catalog',
    tier: 'balanced',
    defaultParams: {
      temperature: 0.3,
      max_tokens: 4096,
    },
  },

  // ── ADVANCED TIER ──────────────────────────────────────────────────────────
  {
    modelId: 'nvidia/nemotron-3.5-super-vl-120b-a12b',
    displayName: 'Nemotron 3.5 Super VL 120B',
    publisher: 'NVIDIA',
    publisherDomain: PUBLISHER_DOMAINS.NVIDIA,
    provider: 'NVIDIA NIM',
    description: 'Multimodal vision-language MoE reasoning model for complex analysis, coding, and visual workflows.',
    capabilityLabels: ['Multimodal', 'Reasoning', 'Tool Calling', 'Long Context'],
    inputModalities: ['text', 'image'],
    contextLength: 1_000_000,
    contextLabel: '1M ctx',
    reasoningSupport: true,
    toolCallingSupport: true,
    streamingSupport: true,
    availabilityStatus: 'verified_catalog',
    tier: 'advanced',
    defaultParams: {
      temperature: 0.6,
      max_tokens: 6144,
      top_p: 0.95,
    },
  },
  {
    modelId: 'nvidia/nemotron-3-ultra-550b-a55b',
    displayName: 'Nemotron 3 Ultra 550B',
    publisher: 'NVIDIA',
    publisherDomain: PUBLISHER_DOMAINS.NVIDIA,
    provider: 'NVIDIA NIM',
    description: 'Large-scale frontier reasoning and agentic orchestration model for deep multi-step synthesis.',
    capabilityLabels: ['Reasoning', 'Tool Calling', 'Long Context'],
    inputModalities: ['text'],
    contextLength: 1_000_000,
    contextLabel: '1M ctx',
    reasoningSupport: true,
    toolCallingSupport: true,
    streamingSupport: true,
    availabilityStatus: 'verified_catalog',
    tier: 'advanced',
    defaultParams: {
      temperature: 0.6,
      max_tokens: 8192,
      top_p: 0.95,
    },
  },
  {
    modelId: 'moonshotai/kimi-k3.1-pro',
    displayName: 'Kimi K3.1 Pro',
    publisher: 'Moonshot AI',
    publisherDomain: PUBLISHER_DOMAINS['Moonshot AI'],
    provider: 'NVIDIA NIM',
    description: 'Frontier multimodal reasoning model by Moonshot AI tailored for deep document research and agentic coding.',
    capabilityLabels: ['Multimodal', 'Reasoning', 'Tool Calling', 'Long Context'],
    inputModalities: ['text', 'image'],
    contextLength: 1_048_576,
    contextLabel: '1M ctx',
    reasoningSupport: true,
    toolCallingSupport: true,
    streamingSupport: true,
    availabilityStatus: 'verified_catalog',
    tier: 'advanced',
    defaultParams: {
      temperature: 0.6,
      max_tokens: 8192,
      top_p: 0.95,
    },
  },
];

export function getCatalogModel(modelId: string): CatalogModel | undefined {
  const clean = modelId?.trim();
  if (!clean) return undefined;
  return MODEL_CATALOG.find(m => m.modelId === clean || m.aliases?.includes(clean));
}

export function isCatalogModelId(modelId: string): boolean {
  return Boolean(getCatalogModel(modelId));
}

export function resolveCatalogModelId(modelId: string): string {
  const matched = getCatalogModel(modelId);
  return matched ? matched.modelId : modelId;
}

export function getModelPublishers(): string[] {
  return Array.from(new Set(MODEL_CATALOG.map(m => m.publisher)));
}

export function getEffectiveRequestParams(
  modelId: string,
  effort: EffortLevel
): ModelDefaultParams {
  const model = getCatalogModel(modelId);
  const base = model?.defaultParams || { temperature: 0.6, max_tokens: 4096 };

  const effortMultipliers: Record<EffortLevel, { tempOffset: number; maxTokens: number }> = {
    low: { tempOffset: -0.25, maxTokens: 3072 },
    mid: { tempOffset: 0, maxTokens: Math.max(base.max_tokens, 4096) },
    high: { tempOffset: 0.15, maxTokens: Math.max(base.max_tokens, 6144) },
    max: { tempOffset: 0.25, maxTokens: 8192 },
  };

  const adj = effortMultipliers[effort] || effortMultipliers.mid;
  const override = model?.effortOverrides?.[effort];
  const temperature = Number(
    Math.min(1.0, Math.max(0.1, (override?.temperature ?? base.temperature + adj.tempOffset))).toFixed(2)
  );
  const max_tokens = override?.max_tokens ?? adj.maxTokens;

  return {
    temperature,
    max_tokens,
    ...(typeof (override?.top_p ?? base.top_p) === 'number'
      ? { top_p: override?.top_p ?? base.top_p }
      : {}),
  };
}
