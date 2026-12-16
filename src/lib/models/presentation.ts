import { CatalogModel, getPublisherDomain, ModelTier } from './catalog.ts';
import type { ModelHealthStatus, ModelStatus } from '../../types/chat.ts';

export interface TierPresentation {
  tier: ModelTier;
  label: string;
  tone: 'blue' | 'violet' | 'amber';
  badgeClass: string;
  dotClass: string;
}

export type StatusTone = 'green' | 'amber' | 'orange' | 'red' | 'grey';

export interface StatusPresentation {
  status: ModelHealthStatus;
  label: string;
  compactText: string;
  detailText: string;
  tone: StatusTone;
  textClass: string;
  badgeClass: string;
  dotClass: string;
  pulse: boolean;
  isRetryable: boolean;
}

export interface ModelPopoverSpecData {
  modelId: string;
  displayName: string;
  publisher: string;
  publisherDomain?: string;
  provider: string;
  description: string;
  tier: TierPresentation;
  contextDisplay: string;
  inputModalities: string[];
  reasoningSupport: boolean;
  toolCallingSupport: boolean;
  streamingSupport: boolean;
  capabilityLabels: string[];
  status: StatusPresentation;
  latencyDisplay: string | null;
  lastCheckedDisplay: string;
  errorMessage: string | null;
}

const TIER_STYLES: Record<ModelTier, TierPresentation> = {
  fast: {
    tier: 'fast',
    label: 'Fast',
    tone: 'blue',
    badgeClass:
      'bg-sky-500/10 text-sky-700 border-sky-500/25 dark:bg-sky-400/12 dark:text-sky-300 dark:border-sky-400/25',
    dotClass: 'bg-sky-500 dark:bg-sky-400',
  },
  balanced: {
    tier: 'balanced',
    label: 'Balanced',
    tone: 'violet',
    badgeClass:
      'bg-violet-500/10 text-violet-700 border-violet-500/25 dark:bg-violet-400/12 dark:text-violet-300 dark:border-violet-400/25',
    dotClass: 'bg-violet-500 dark:bg-violet-400',
  },
  advanced: {
    tier: 'advanced',
    label: 'Advanced',
    tone: 'amber',
    badgeClass:
      'bg-amber-500/10 text-amber-800 border-amber-500/30 dark:bg-amber-400/12 dark:text-amber-300 dark:border-amber-400/25',
    dotClass: 'bg-amber-500 dark:bg-amber-400',
  },
};

export function getModelTierStyle(tier: ModelTier): TierPresentation {
  return TIER_STYLES[tier] || TIER_STYLES.balanced;
}

export function getModelStatusPresentation(health?: ModelStatus): StatusPresentation {
  const status: ModelHealthStatus = health?.status || 'unverified';

  switch (status) {
    case 'online':
      return {
        status,
        label: 'Online',
        compactText: typeof health?.latencyMs === 'number' ? `${health.latencyMs}ms` : 'Online',
        detailText:
          typeof health?.latencyMs === 'number'
            ? `First token received in ${health.latencyMs}ms`
            : 'Verified live on NVIDIA NIM',
        tone: 'green',
        textClass: 'text-emerald-700 dark:text-emerald-400',
        badgeClass:
          'bg-emerald-500/10 text-emerald-700 border-emerald-500/25 dark:bg-emerald-400/12 dark:text-emerald-300 dark:border-emerald-400/25',
        dotClass: 'bg-emerald-500',
        pulse: false,
        isRetryable: false,
      };

    case 'checking':
      return {
        status,
        label: 'Checking',
        compactText: 'Checking…',
        detailText: 'Running live 15s SSE inference probe…',
        tone: 'amber',
        textClass: 'text-amber-700 dark:text-amber-300',
        badgeClass:
          'bg-amber-500/10 text-amber-800 border-amber-500/25 dark:bg-amber-400/12 dark:text-amber-300 dark:border-amber-400/25',
        dotClass: 'bg-amber-400',
        pulse: true,
        isRetryable: false,
      };

    case 'rate_limited':
      return {
        status,
        label: 'Rate limited',
        compactText: 'Rate limited',
        detailText: health?.error || 'Rate limit exceeded (temporary quota)',
        tone: 'orange',
        textClass: 'text-orange-700 dark:text-orange-300',
        badgeClass:
          'bg-orange-500/10 text-orange-700 border-orange-500/25 dark:bg-orange-400/12 dark:text-orange-300 dark:border-orange-400/25',
        dotClass: 'bg-orange-500',
        pulse: false,
        isRetryable: true,
      };

    case 'server_error':
      return {
        status,
        label: 'Server error',
        compactText: 'Server error',
        detailText: health?.error || 'Upstream server error — temporary',
        tone: 'orange',
        textClass: 'text-orange-700 dark:text-orange-300',
        badgeClass:
          'bg-orange-500/10 text-orange-700 border-orange-500/25 dark:bg-orange-400/12 dark:text-orange-300 dark:border-orange-400/25',
        dotClass: 'bg-orange-500',
        pulse: false,
        isRetryable: true,
      };

    case 'timeout':
      return {
        status,
        label: 'Timed out',
        compactText: 'Timed out',
        detailText: health?.error || 'Did not respond within 15s probe limit',
        tone: 'amber',
        textClass: 'text-amber-700 dark:text-amber-300',
        badgeClass:
          'bg-amber-500/12 text-amber-800 border-amber-500/30 dark:bg-amber-400/12 dark:text-amber-300 dark:border-amber-400/25',
        dotClass: 'bg-amber-500',
        pulse: false,
        isRetryable: true,
      };

    case 'unauthorized':
    case 'forbidden':
      return {
        status,
        label: status === 'unauthorized' ? 'Key required' : 'Restricted',
        compactText: status === 'unauthorized' ? 'Key required' : 'Restricted',
        detailText: health?.error || 'API key authorization failed',
        tone: 'red',
        textClass: 'text-rose-700 dark:text-rose-400',
        badgeClass:
          'bg-rose-500/10 text-rose-700 border-rose-500/25 dark:bg-rose-400/12 dark:text-rose-300 dark:border-rose-400/25',
        dotClass: 'bg-rose-500',
        pulse: false,
        isRetryable: false,
      };

    case 'retired':
    case 'not_found':
    case 'offline': {
      const label =
        status === 'retired'
          ? 'Retired'
          : status === 'not_found'
          ? 'Not found'
          : 'Offline';
      return {
        status,
        label,
        compactText: label,
        detailText: health?.error || `Model endpoint reported ${label.toLowerCase()}`,
        tone: 'red',
        textClass: 'text-rose-700 dark:text-rose-400',
        badgeClass:
          'bg-rose-500/10 text-rose-700 border-rose-500/25 dark:bg-rose-400/12 dark:text-rose-300 dark:border-rose-400/25',
        dotClass: 'bg-rose-500',
        pulse: false,
        isRetryable: status === 'offline',
      };
    }

    case 'unverified':
    default:
      return {
        status: 'unverified',
        label: 'Unverified',
        compactText: health?.catalogVerified ? 'Catalog ready' : 'Unverified',
        detailText: health?.catalogVerified
          ? 'Listed in NVIDIA NIM catalog; run probe to verify inference latency'
          : 'Not probed yet — select or run Test All to verify',
        tone: 'grey',
        textClass: 'text-stone-500 dark:text-stone-400',
        badgeClass:
          'bg-stone-500/10 text-stone-600 border-stone-300/70 dark:bg-stone-700/40 dark:text-stone-300 dark:border-stone-600/60',
        dotClass: 'bg-stone-400 dark:bg-stone-500',
        pulse: false,
        isRetryable: true,
      };
  }
}

export function formatLastChecked(timestamp?: number, now = Date.now()): string {
  if (!timestamp || timestamp <= 0) {
    return 'Not checked yet';
  }
  const diffMs = Math.max(0, now - timestamp);
  const diffSec = Math.floor(diffMs / 1000);
  if (diffSec < 5) return 'Just now';
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDays = Math.floor(diffHr / 24);
  return `${diffDays}d ago`;
}

export function formatContextLength(contextLength?: number, contextLabel?: string): string {
  if (typeof contextLength === 'number' && contextLength > 0) {
    const formatted = contextLength.toLocaleString('en-US');
    return contextLabel ? `${contextLabel} (${formatted} tokens)` : `${formatted} tokens`;
  }
  if (contextLabel) return contextLabel;
  return 'Not specified in catalog';
}

export function buildModelPopoverData(
  catalog: CatalogModel,
  health?: ModelStatus,
  now = Date.now()
): ModelPopoverSpecData {
  const status = getModelStatusPresentation(health);
  const latencyDisplay =
    typeof health?.latencyMs === 'number' && health.latencyMs > 0
      ? `${health.latencyMs} ms`
      : null;

  return {
    modelId: catalog.modelId,
    displayName: catalog.displayName,
    publisher: catalog.publisher,
    publisherDomain: catalog.publisherDomain || getPublisherDomain(catalog.publisher),
    provider: catalog.provider,
    description: catalog.description,
    tier: getModelTierStyle(catalog.tier),
    contextDisplay: formatContextLength(catalog.contextLength, catalog.contextLabel),
    inputModalities: [...catalog.inputModalities],
    reasoningSupport: catalog.reasoningSupport,
    toolCallingSupport: catalog.toolCallingSupport,
    streamingSupport: catalog.streamingSupport,
    capabilityLabels: [...catalog.capabilityLabels],
    status,
    latencyDisplay,
    lastCheckedDisplay: formatLastChecked(health?.lastChecked, now),
    errorMessage: health?.error || null,
  };
}

export interface MergedModelItem {
  catalog: CatalogModel;
  health?: ModelStatus;
}

export function sortCatalogModels(items: MergedModelItem[]): MergedModelItem[] {
  return items
    .map((item, idx) => ({ item, idx }))
    .sort((a, b) => {
      const aOnline = a.item.health?.status === 'online';
      const bOnline = b.item.health?.status === 'online';
      if (aOnline && !bOnline) return -1;
      if (!aOnline && bOnline) return 1;
      if (aOnline && bOnline) {
        const aLat = a.item.health?.latencyMs ?? Number.MAX_SAFE_INTEGER;
        const bLat = b.item.health?.latencyMs ?? Number.MAX_SAFE_INTEGER;
        if (aLat !== bLat) return aLat - bLat;
      }
      return a.idx - b.idx;
    })
    .map(entry => entry.item);
}
