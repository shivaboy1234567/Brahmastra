import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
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

export interface RectBox {
  top: number;
  left: number;
  right: number;
  bottom: number;
  width: number;
  height: number;
}

interface ModelInfoPopoverProps {
  item: MergedModelItem;
  anchorRect: RectBox | null;
  dropdownRect: RectBox | null;
  isPinned: boolean;
  isRetrying?: boolean;
  isFullScanActive?: boolean;
  onMouseEnter?: () => void;
  onMouseLeave?: () => void;
  onClose: () => void;
  onRetryModel?: (modelId: string) => void;
}

const POPOVER_WIDTH = 344;
const VIEWPORT_MARGIN = 12;

export const ModelInfoPopover: React.FC<ModelInfoPopoverProps> = ({
  item,
  anchorRect,
  dropdownRect,
  isPinned,
  isRetrying = false,
  isFullScanActive = false,
  onMouseEnter,
  onMouseLeave,
  onClose,
  onRetryModel,
}) => {
  const [copiedId, setCopiedId] = useState(false);
  const [viewport, setViewport] = useState(() => ({
    width: typeof window !== 'undefined' ? window.innerWidth : 1280,
    height: typeof window !== 'undefined' ? window.innerHeight : 800,
  }));

  useEffect(() => {
    const updateViewport = () => {
      setViewport({
        width: window.innerWidth,
        height: window.innerHeight,
      });
    };
    window.addEventListener('resize', updateViewport);
    return () => window.removeEventListener('resize', updateViewport);
  }, []);

  useEffect(() => {
    setCopiedId(false);
  }, [item.catalog.modelId]);

  const data = useMemo(
    () => buildModelPopoverData(item.catalog, item.health),
    [item.catalog, item.health]
  );

  const isCompactViewport = viewport.width < 680;

  const desktopStyle = useMemo<React.CSSProperties>(() => {
    if (isCompactViewport || !anchorRect) {
      return {};
    }

    const width = Math.min(POPOVER_WIDTH, viewport.width - VIEWPORT_MARGIN * 2);
    const refRight = dropdownRect?.right ?? anchorRect.right;
    const refLeft = dropdownRect?.left ?? anchorRect.left;

    let left = refRight + 10;
    if (left + width > viewport.width - VIEWPORT_MARGIN) {
      const leftSide = refLeft - width - 10;
      if (leftSide >= VIEWPORT_MARGIN) {
        left = leftSide;
      } else {
        left = Math.max(VIEWPORT_MARGIN, viewport.width - width - VIEWPORT_MARGIN);
      }
    }

    const maxHeight = Math.min(520, viewport.height - VIEWPORT_MARGIN * 2);
    const preferredTop = anchorRect.top - 10;
    const clampedTop = Math.max(
      VIEWPORT_MARGIN,
      Math.min(preferredTop, viewport.height - maxHeight - VIEWPORT_MARGIN)
    );

    return {
      position: 'fixed',
      top: `${clampedTop}px`,
      left: `${left}px`,
      width: `${width}px`,
      maxHeight: `${maxHeight}px`,
    };
  }, [isCompactViewport, anchorRect, dropdownRect, viewport]);

  const handleCopyId = async () => {
    try {
      await navigator.clipboard.writeText(data.modelId);
      setCopiedId(true);
      setTimeout(() => setCopiedId(false), 1800);
    } catch {
      // ignore clipboard errors in restricted iframes
    }
  };

  if (typeof document === 'undefined') {
    return null;
  }

  const cardBody = (
    <div
      data-model-info-popover="true"
      role="dialog"
      aria-label={`${data.displayName} details`}
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
      style={isCompactViewport ? undefined : desktopStyle}
      className={
        isCompactViewport
          ? 'w-full max-w-md rounded-2xl bm-popover border shadow-2xl p-4 text-xs overflow-y-auto max-h-[82dvh] space-y-3.5'
          : 'z-[70] rounded-2xl bm-popover border shadow-2xl p-4 text-xs overflow-y-auto space-y-3.5'
      }
    >
      {/* Header */}
      <div className="flex items-start justify-between gap-2.5">
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex items-center gap-2 flex-wrap">
            <h4 className="text-sm font-semibold text-stone-900 dark:text-stone-100 leading-tight">
              {data.displayName}
            </h4>
            <span
              className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md border text-[10px] font-semibold ${data.tier.badgeClass}`}
            >
              <span className={`w-1.5 h-1.5 rounded-full ${data.tier.dotClass}`} />
              {data.tier.label}
            </span>
          </div>
          <p className="text-[11px] text-stone-500 dark:text-stone-400">
            {data.publisher} · {data.provider}
          </p>
        </div>

        {(isPinned || isCompactViewport) && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close model details"
            className="w-7 h-7 rounded-lg flex items-center justify-center text-stone-400 hover:text-stone-800 dark:hover:text-stone-100 hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Model ID + Copy */}
      <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl bg-stone-100/80 dark:bg-stone-900/70 border border-stone-200/75 dark:border-stone-800">
        <code className="text-[11px] font-mono text-stone-700 dark:text-stone-300 truncate select-all">
          {data.modelId}
        </code>
        <button
          type="button"
          onClick={handleCopyId}
          aria-label="Copy model ID"
          className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[10px] font-medium text-stone-600 dark:text-stone-300 hover:bg-white dark:hover:bg-stone-800 border border-transparent hover:border-stone-200 dark:hover:border-stone-700 transition-colors cursor-pointer shrink-0"
        >
          {copiedId ? (
            <>
              <Check className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
              <span className="text-emerald-700 dark:text-emerald-400">Copied</span>
            </>
          ) : (
            <>
              <Copy className="w-3 h-3" />
              <span>Copy ID</span>
            </>
          )}
        </button>
      </div>

      {/* Description */}
      <p className="text-xs text-stone-600 dark:text-stone-300 leading-relaxed">
        {data.description}
      </p>

      {/* Verified Catalog Specifications */}
      <div className="rounded-xl border border-stone-200/75 dark:border-stone-800 bg-stone-50/70 dark:bg-stone-900/40 divide-y divide-stone-200/70 dark:divide-stone-800/80">
        <div className="px-3 py-2 flex items-center justify-between gap-3">
          <span className="text-[11px] text-stone-500 dark:text-stone-400">Context length</span>
          <span className="text-[11px] font-medium text-stone-900 dark:text-stone-100 text-right tabular-nums">
            {data.contextDisplay}
          </span>
        </div>
        <div className="px-3 py-2 flex items-center justify-between gap-3">
          <span className="text-[11px] text-stone-500 dark:text-stone-400">Input modalities</span>
          <span className="text-[11px] font-medium text-stone-900 dark:text-stone-100 capitalize">
            {data.inputModalities.join(', ')}
          </span>
        </div>
        <div className="px-3 py-2 grid grid-cols-3 gap-2">
          <div>
            <p className="text-[10px] text-stone-500 dark:text-stone-400">Reasoning</p>
            <p className="text-[11px] font-medium text-stone-900 dark:text-stone-100">
              {data.reasoningSupport ? 'Supported' : 'No'}
            </p>
          </div>
          <div>
            <p className="text-[10px] text-stone-500 dark:text-stone-400">Tool calling</p>
            <p className="text-[11px] font-medium text-stone-900 dark:text-stone-100">
              {data.toolCallingSupport ? 'Supported' : 'No'}
            </p>
          </div>
          <div>
            <p className="text-[10px] text-stone-500 dark:text-stone-400">Streaming</p>
            <p className="text-[11px] font-medium text-stone-900 dark:text-stone-100">
              {data.streamingSupport ? 'Supported' : 'No'}
            </p>
          </div>
        </div>
      </div>

      {/* Capability Labels */}
      {data.capabilityLabels.length > 0 && (
        <div className="space-y-1.5">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-stone-400 dark:text-stone-500">
            Capabilities
          </p>
          <div className="flex flex-wrap gap-1.5">
            {data.capabilityLabels.map(cap => (
              <span
                key={cap}
                className="px-2 py-0.5 rounded-md border border-stone-200/80 dark:border-stone-700/80 bg-white/80 dark:bg-stone-800/60 text-[11px] font-medium text-stone-700 dark:text-stone-300"
              >
                {cap}
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Live Diagnostics Status */}
      <div className="rounded-xl border border-stone-200/80 dark:border-stone-800 p-3 space-y-2 bg-white/70 dark:bg-stone-900/50">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-semibold text-stone-700 dark:text-stone-200">
            Live Diagnostics
          </span>
          <span
            className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border text-[11px] font-medium ${data.status.badgeClass}`}
          >
            <span
              className={`w-1.5 h-1.5 rounded-full ${data.status.dotClass} ${
                data.status.pulse ? 'animate-pulse' : ''
              }`}
            />
            {data.status.label}
          </span>
        </div>

        <div className="flex items-center justify-between gap-3 text-[11px] text-stone-500 dark:text-stone-400">
          <span className="inline-flex items-center gap-1">
            <Clock className="w-3 h-3" />
            <span>Checked: {data.lastCheckedDisplay}</span>
          </span>
          {data.latencyDisplay && (
            <span className="font-mono font-medium text-stone-800 dark:text-stone-200 tabular-nums">
              {data.latencyDisplay}
            </span>
          )}
        </div>

        <p className="text-[11px] text-stone-600 dark:text-stone-300 leading-snug">
          {data.errorMessage || data.status.detailText}
        </p>

        {onRetryModel && data.status.status !== 'checking' && (
          <div className="pt-0.5 flex justify-end">
            <button
              type="button"
              disabled={isRetrying || isFullScanActive}
              onClick={() => onRetryModel(data.modelId)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-800 text-[11px] font-medium text-stone-700 dark:text-stone-200 hover:border-amber-400 hover:text-amber-700 dark:hover:text-amber-300 transition-colors disabled:opacity-50 cursor-pointer"
            >
              <RefreshCw className={`w-3 h-3 ${isRetrying ? 'animate-spin' : ''}`} />
              <span>{isRetrying ? 'Probing…' : 'Probe model'}</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );

  if (isCompactViewport) {
    return createPortal(
      <div
        data-model-info-popover="true"
        className="fixed inset-0 z-[70] bg-stone-950/40 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-3"
        onMouseDown={e => {
          if (e.target === e.currentTarget) {
            onClose();
          }
        }}
      >
        {cardBody}
      </div>,
      document.body
    );
  }

  return createPortal(cardBody, document.body);
};
