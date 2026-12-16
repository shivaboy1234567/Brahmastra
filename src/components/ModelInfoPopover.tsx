import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Clock,
  Copy,
  RefreshCw,
  X,
} from 'lucide-react';
import {
  buildModelPopoverData,
  MergedModelItem,
} from '../lib/models/presentation.ts';
import { PublisherFavicon } from './PublisherFavicon.tsx';

export interface ModelDetailsPanelProps {
  item: MergedModelItem;
  isRetrying?: boolean;
  isFullScanActive?: boolean;
  onClose: () => void;
  onRetryModel?: (modelId: string) => void;
  onSelectAndClose?: (modelId: string) => void;
}

export const ModelDetailsPanel: React.FC<ModelDetailsPanelProps> = ({
  item,
  isRetrying = false,
  isFullScanActive = false,
  onClose,
  onRetryModel,
  onSelectAndClose,
}) => {
  const [copiedId, setCopiedId] = useState(false);

  useEffect(() => {
    setCopiedId(false);
  }, [item.catalog.modelId]);

  const data = useMemo(
    () => buildModelPopoverData(item.catalog, item.health),
    [item.catalog, item.health]
  );

  const handleCopyId = async () => {
    try {
      await navigator.clipboard.writeText(data.modelId);
      setCopiedId(true);
      setTimeout(() => setCopiedId(false), 1800);
    } catch {
      // ignore clipboard errors in restricted iframes
    }
  };

  return (
    <section
      data-model-details-panel="true"
      aria-label={`${data.displayName} details`}
      className="max-[679px]:fixed max-[679px]:inset-x-0 max-[679px]:top-14 max-[679px]:bottom-0 max-[679px]:z-30 min-[680px]:flex-1 min-[680px]:min-w-0 min-[680px]:border-l border-[var(--border-hairline)] bg-[var(--surface-popover)] flex flex-col overflow-hidden text-xs"
    >
      {/* Mobile Sticky Top Header */}
      <div className="min-[680px]:hidden sticky top-0 z-10 flex items-center justify-between gap-2 px-3 py-2 border-b border-[var(--border-hairline)] bg-[var(--surface-popover)] shrink-0">
        <button
          type="button"
          onClick={onClose}
          aria-label="Back to model list"
          className="min-h-[36px] min-w-[36px] px-2 rounded-lg inline-flex items-center gap-1.5 text-xs font-medium text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:bg-black/[0.04] dark:hover:bg-white/[0.05] transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4 shrink-0" />
          <span>Models</span>
        </button>
        <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
          Details
        </span>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close model details"
          className="min-h-[36px] min-w-[36px] rounded-lg flex items-center justify-center text-[var(--ink-muted)] hover:text-[var(--ink-primary)] hover:bg-black/[0.04] dark:hover:bg-white/[0.05] transition-colors cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Scrollable Details Content */}
      <div className="flex-1 overflow-y-auto p-4 space-y-3.5 smooth-scroll">
        {/* Header */}
        <div className="flex items-start justify-between gap-2.5">
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex items-center gap-2 flex-wrap">
              <h4 className="text-sm font-semibold text-[var(--ink-primary)] leading-tight">
                {data.displayName}
              </h4>
              <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[var(--ink-secondary)]">
                <span className={`w-1.5 h-1.5 rounded-full ${data.tier.dotClass}`} />
                <span>{data.tier.label}</span>
              </span>
            </div>

            <div className="flex items-center gap-1.5 text-[11px] text-[var(--ink-secondary)]">
              <PublisherFavicon
                publisher={data.publisher}
                domain={data.publisherDomain}
                size={18}
                decorative
              />
              <span className="truncate">
                {data.publisher} · {data.provider}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close model details"
            className="hidden min-[680px]:flex min-h-[36px] min-w-[36px] rounded-lg items-center justify-center text-[var(--ink-muted)] hover:text-[var(--ink-primary)] hover:bg-black/[0.04] dark:hover:bg-white/[0.05] transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Copyable Model ID */}
        <div className="flex items-center justify-between gap-2 px-2.5 py-1 rounded-xl bg-[var(--surface-subtle)] border border-[var(--border-hairline)]">
          <code className="text-[11px] font-mono text-[var(--ink-secondary)] truncate select-all">
            {data.modelId}
          </code>
          <button
            type="button"
            onClick={handleCopyId}
            aria-label="Copy model ID"
            className="min-h-[36px] inline-flex items-center gap-1 px-2.5 rounded-lg text-[11px] font-medium text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:bg-[var(--surface-card)] transition-colors cursor-pointer shrink-0"
          >
            {copiedId ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                <span className="text-emerald-700 dark:text-emerald-400">Copied</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" />
                <span>Copy</span>
              </>
            )}
          </button>
        </div>

        {/* Description */}
        <p className="text-xs text-[var(--ink-secondary)] leading-relaxed">
          {data.description}
        </p>

        {/* Verified Catalog Specifications */}
        <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-subtle)] divide-y divide-[var(--border-hairline)]">
          <div className="px-3 py-2 flex items-center justify-between gap-3">
            <span className="text-[11px] text-[var(--ink-muted)]">Context length</span>
            <span className="text-[11px] font-medium text-[var(--ink-primary)] text-right tabular-nums">
              {data.contextDisplay}
            </span>
          </div>
          <div className="px-3 py-2 flex items-center justify-between gap-3">
            <span className="text-[11px] text-[var(--ink-muted)]">Input modalities</span>
            <span className="text-[11px] font-medium text-[var(--ink-primary)] capitalize">
              {data.inputModalities.join(', ')}
            </span>
          </div>
          <div className="px-3 py-2 grid grid-cols-3 gap-2">
            <div>
              <p className="text-[10px] text-[var(--ink-muted)]">Reasoning</p>
              <p className="text-[11px] font-medium text-[var(--ink-primary)]">
                {data.reasoningSupport ? 'Yes' : 'No'}
              </p>
            </div>
            <div>
              <p className="text-[10px] text-[var(--ink-muted)]">Tool calling</p>
              <p className="text-[11px] font-medium text-[var(--ink-primary)]">
                {data.toolCallingSupport ? 'Yes' : 'No'}
              </p>
            </div>
            <div>
              <p className="text-[10px] text-[var(--ink-muted)]">Streaming</p>
              <p className="text-[11px] font-medium text-[var(--ink-primary)]">
                {data.streamingSupport ? 'Yes' : 'No'}
              </p>
            </div>
          </div>
        </div>

        {/* Capability Labels */}
        {data.capabilityLabels.length > 0 && (
          <div className="space-y-1">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
              Capabilities
            </p>
            <p className="text-[11px] text-[var(--ink-secondary)] leading-relaxed">
              {data.capabilityLabels.join(' · ')}
            </p>
          </div>
        )}

        {/* Live Diagnostics */}
        <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-card)] p-3 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold text-[var(--ink-primary)]">
              Live Diagnostics
            </span>
            <span className={`inline-flex items-center gap-1.5 text-[11px] font-medium ${data.status.textClass}`}>
              <span
                className={`w-1.5 h-1.5 rounded-full ${data.status.dotClass} ${
                  data.status.pulse ? 'animate-pulse' : ''
                }`}
              />
              <span>{data.status.label}</span>
            </span>
          </div>

          <div className="flex items-center justify-between gap-3 text-[11px] text-[var(--ink-muted)]">
            <span className="inline-flex items-center gap-1">
              <Clock className="w-3 h-3" />
              <span>Checked: {data.lastCheckedDisplay}</span>
            </span>
            {data.latencyDisplay && (
              <span className="font-mono font-medium text-[var(--ink-primary)] tabular-nums">
                {data.latencyDisplay}
              </span>
            )}
          </div>

          <p className="text-[11px] text-[var(--ink-secondary)] leading-snug">
            {data.errorMessage || data.status.detailText}
          </p>

          {onRetryModel && data.status.status !== 'checking' && (
            <div className="pt-0.5 flex justify-end">
              <button
                type="button"
                disabled={isRetrying || isFullScanActive}
                onClick={() => onRetryModel(data.modelId)}
                className="min-h-[36px] inline-flex items-center gap-1.5 px-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-subtle)] text-[11px] font-medium text-[var(--ink-primary)] hover:border-[var(--accent-gold)] hover:text-[var(--accent-gold-text)] transition-colors disabled:opacity-50 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isRetrying ? 'animate-spin' : ''}`} />
                <span>{isRetrying ? 'Probing…' : 'Probe model'}</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Mobile Sticky Bottom Primary CTA */}
      {onSelectAndClose && (
        <div className="min-[680px]:hidden sticky bottom-0 z-10 px-4 py-3 border-t border-[var(--border-hairline)] bg-[var(--surface-popover)] pb-safe shrink-0">
          <button
            type="button"
            onClick={() => onSelectAndClose(data.modelId)}
            className="min-h-[44px] w-full rounded-xl bg-[var(--accent-gold)] hover:bg-[var(--accent-gold-hover)] text-[#18181A] font-semibold text-xs transition-colors cursor-pointer"
          >
            Use this model
          </button>
        </div>
      )}
    </section>
  );
};

export const ModelInfoPopover = ModelDetailsPanel;
