import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  Cpu,
  Eye,
  Info,
  RefreshCw,
  Search,
  Sparkles,
  Wrench,
  X,
} from 'lucide-react';
import {
  CatalogModel,
  DEFAULT_MODEL_ID,
  getCatalogModel,
  MODEL_CATALOG,
  ModelTier,
} from '../lib/models/catalog.ts';
import {
  getModelStatusPresentation,
  getModelTierStyle,
  MergedModelItem,
  sortCatalogModels,
} from '../lib/models/presentation.ts';
import {
  DiagnosticsProgress,
  EffortLevel,
  ModelOption,
  ModelStatus,
} from '../types/chat.ts';
import { EffortSlider } from './EffortSlider.tsx';
import { ModelInfoPopover, RectBox } from './ModelInfoPopover.tsx';

interface ModelSelectorProps {
  selectedModel: string;
  onSelectModel?: (modelId: string) => void;
  availableModels?: ModelOption[];
  modelsHealth?: ModelStatus[];
  diagnosticsProgress?: DiagnosticsProgress | null;
  onRecheckModels?: () => void;
  onRetryModel?: (modelId: string) => void;
  retryingModelIds?: Record<string, boolean>;
  isTestingModels?: boolean;
  effort?: EffortLevel;
  onEffortChange?: (effort: EffortLevel) => void;
}

type TierFilter = 'all' | ModelTier;
type CapabilityFilter = 'all' | 'reasoning' | 'multimodal' | 'tools';

function toRectBox(rect: DOMRect | null | undefined): RectBox | null {
  if (!rect) return null;
  return {
    top: rect.top,
    left: rect.left,
    right: rect.right,
    bottom: rect.bottom,
    width: rect.width,
    height: rect.height,
  };
}

export const ModelSelector: React.FC<ModelSelectorProps> = ({
  selectedModel = DEFAULT_MODEL_ID,
  onSelectModel,
  availableModels = [],
  modelsHealth = [],
  diagnosticsProgress = null,
  onRecheckModels,
  onRetryModel,
  retryingModelIds = {},
  isTestingModels = false,
  effort = 'mid',
  onEffortChange,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [tierFilter, setTierFilter] = useState<TierFilter>('all');
  const [capabilityFilter, setCapabilityFilter] = useState<CapabilityFilter>('all');
  const [publisherFilter, setPublisherFilter] = useState<string>('all');

  // Popover inspection state
  const [inspectedModelId, setInspectedModelId] = useState<string | null>(null);
  const [isPinnedPopover, setIsPinnedPopover] = useState(false);
  const [anchorRect, setAnchorRect] = useState<RectBox | null>(null);
  const [dropdownRect, setDropdownRect] = useState<RectBox | null>(null);

  const containerRef = useRef<HTMLDivElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const rowRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const hoverOpenTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hoverCloseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearHoverTimers = useCallback(() => {
    if (hoverOpenTimerRef.current) {
      clearTimeout(hoverOpenTimerRef.current);
      hoverOpenTimerRef.current = null;
    }
    if (hoverCloseTimerRef.current) {
      clearTimeout(hoverCloseTimerRef.current);
      hoverCloseTimerRef.current = null;
    }
  }, []);

  const closePopover = useCallback(() => {
    clearHoverTimers();
    setInspectedModelId(null);
    setIsPinnedPopover(false);
    setAnchorRect(null);
  }, [clearHoverTimers]);

  useEffect(() => {
    return () => clearHoverTimers();
  }, [clearHoverTimers]);

  useEffect(() => {
    if (!isOpen) {
      closePopover();
    }
  }, [isOpen, closePopover]);

  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      const target = e.target as HTMLElement | null;
      const clickedInsideSelector = Boolean(containerRef.current?.contains(target));
      const clickedInsidePopover = Boolean(target?.closest('[data-model-info-popover="true"]'));

      if (!clickedInsideSelector && !clickedInsidePopover) {
        closePopover();
        setIsOpen(false);
      }
    }

    function handleEscape(e: KeyboardEvent) {
      if (e.key !== 'Escape') return;
      if (inspectedModelId) {
        e.stopPropagation();
        closePopover();
        return;
      }
      if (isOpen) {
        setIsOpen(false);
      }
    }

    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [isOpen, inspectedModelId, closePopover]);

  useEffect(() => {
    if (isOpen) {
      setTimeout(() => searchInputRef.current?.focus(), 40);
    }
  }, [isOpen]);

  const healthMap = useMemo(() => {
    const map = new Map<string, ModelStatus>();
    for (const h of modelsHealth) {
      map.set(h.id, h);
    }
    return map;
  }, [modelsHealth]);

  const mergedModels = useMemo<MergedModelItem[]>(() => {
    const baseList: CatalogModel[] =
      MODEL_CATALOG.length > 0
        ? MODEL_CATALOG
        : availableModels.map(m => ({
            modelId: m.id,
            displayName: m.name,
            publisher: m.publisher || 'NVIDIA',
            provider: 'NVIDIA NIM' as const,
            description: 'NVIDIA NIM hosted inference model.',
            capabilityLabels: [],
            inputModalities: ['text'],
            reasoningSupport: false,
            toolCallingSupport: false,
            streamingSupport: true,
            availabilityStatus: 'verified_catalog' as const,
            tier: m.tier || 'balanced',
            defaultParams: { temperature: 0.6, max_tokens: 4096 },
          }));

    return baseList.map(catalog => ({
      catalog,
      health: healthMap.get(catalog.modelId),
    }));
  }, [availableModels, healthMap]);

  const publishers = useMemo(
    () => Array.from(new Set(mergedModels.map(m => m.catalog.publisher))),
    [mergedModels]
  );

  const filteredModels = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = mergedModels.filter(({ catalog }) => {
      if (tierFilter !== 'all' && catalog.tier !== tierFilter) return false;
      if (publisherFilter !== 'all' && catalog.publisher !== publisherFilter) return false;
      if (capabilityFilter === 'reasoning' && !catalog.reasoningSupport) return false;
      if (capabilityFilter === 'multimodal' && !catalog.inputModalities.includes('image')) return false;
      if (capabilityFilter === 'tools' && !catalog.toolCallingSupport) return false;

      if (q) {
        const haystack = [
          catalog.displayName,
          catalog.modelId,
          catalog.publisher,
          catalog.description,
          ...catalog.capabilityLabels,
        ]
          .join(' ')
          .toLowerCase();
        return haystack.includes(q);
      }
      return true;
    });

    return sortCatalogModels(list);
  }, [mergedModels, searchQuery, tierFilter, publisherFilter, capabilityFilter]);

  const selectedCatalog = getCatalogModel(selectedModel);
  const selectedHealth = healthMap.get(selectedModel);
  const selectedStatus = getModelStatusPresentation(selectedHealth);
  const onlineCount = mergedModels.filter(m => m.health?.status === 'online').length;
  const hasAnyChecked = mergedModels.some(m => (m.health?.lastChecked || 0) > 0);
  const activeTesting = isTestingModels || Boolean(diagnosticsProgress?.isTesting);

  const testedCount = diagnosticsProgress?.completed ?? 0;
  const totalCount = diagnosticsProgress?.total || mergedModels.length;
  const remainingCount = Math.max(0, totalCount - testedCount);
  const progressPercent =
    totalCount > 0 ? Math.min(100, Math.round((testedCount / totalCount) * 100)) : 0;

  const inspectedItem = useMemo(
    () => mergedModels.find(m => m.catalog.modelId === inspectedModelId) || null,
    [mergedModels, inspectedModelId]
  );

  const syncAnchorRect = useCallback((modelId: string) => {
    const rowEl = rowRefs.current[modelId];
    setAnchorRect(toRectBox(rowEl?.getBoundingClientRect()));
    setDropdownRect(toRectBox(dropdownRef.current?.getBoundingClientRect()));
  }, []);

  const handleRowMouseEnter = (modelId: string) => {
    if (isPinnedPopover) return;
    if (hoverCloseTimerRef.current) {
      clearTimeout(hoverCloseTimerRef.current);
      hoverCloseTimerRef.current = null;
    }
    if (hoverOpenTimerRef.current) {
      clearTimeout(hoverOpenTimerRef.current);
    }

    hoverOpenTimerRef.current = setTimeout(() => {
      syncAnchorRect(modelId);
      setInspectedModelId(modelId);
      setIsPinnedPopover(false);
    }, 190);
  };

  const handleRowMouseLeave = () => {
    if (isPinnedPopover) return;
    if (hoverOpenTimerRef.current) {
      clearTimeout(hoverOpenTimerRef.current);
      hoverOpenTimerRef.current = null;
    }
    hoverCloseTimerRef.current = setTimeout(() => {
      setInspectedModelId(null);
      setAnchorRect(null);
    }, 140);
  };

  const handlePopoverMouseEnter = () => {
    if (hoverCloseTimerRef.current) {
      clearTimeout(hoverCloseTimerRef.current);
      hoverCloseTimerRef.current = null;
    }
  };

  const handlePopoverMouseLeave = () => {
    if (isPinnedPopover) return;
    hoverCloseTimerRef.current = setTimeout(() => {
      setInspectedModelId(null);
      setAnchorRect(null);
    }, 140);
  };

  const handleToggleInspect = (modelId: string) => {
    clearHoverTimers();
    if (inspectedModelId === modelId && isPinnedPopover) {
      closePopover();
      return;
    }
    syncAnchorRect(modelId);
    setInspectedModelId(modelId);
    setIsPinnedPopover(true);
  };

  const handleListScroll = () => {
    if (!inspectedModelId) return;
    if (!isPinnedPopover) {
      closePopover();
    } else {
      syncAnchorRect(inspectedModelId);
    }
  };

  return (
    <div className="relative inline-flex items-center min-w-0" ref={containerRef}>
      <button
        type="button"
        onClick={() => setIsOpen(prev => !prev)}
        aria-expanded={isOpen}
        aria-haspopup="listbox"
        className="flex items-center gap-2 text-[13px] font-sans font-medium px-2.5 sm:px-3 h-9 rounded-[11px] hover:bg-black/[0.045] dark:hover:bg-white/[0.05] text-[#18181A] dark:text-[#F3F3F0] border border-transparent hover:border-[var(--border-hairline)] transition-colors cursor-pointer max-w-[185px] xs:max-w-[225px] sm:max-w-[300px]"
        title="Choose AI model and reasoning effort"
      >
        <Cpu className="w-4 h-4 text-[#F5B82E] shrink-0" />
        <span className="font-semibold truncate">
          {selectedCatalog?.displayName || selectedModel.split('/')[1] || selectedModel}
        </span>
        <span
          className={`w-1.5 h-1.5 rounded-full shrink-0 ${selectedStatus.dotClass} ${
            selectedStatus.pulse ? 'animate-pulse' : ''
          }`}
          aria-label={`Model status: ${selectedStatus.label}`}
        />
        <ChevronDown
          className={`w-3.5 h-3.5 text-[#8A8A84] dark:text-[#777A80] shrink-0 transition-transform duration-150 ${
            isOpen ? 'rotate-180 text-[#F5B82E]' : ''
          }`}
        />
      </button>

      {isOpen && (
        <div
          ref={dropdownRef}
          role="dialog"
          aria-label="Model selector"
          className="fixed inset-x-3 top-16 sm:absolute sm:inset-x-auto sm:top-full sm:left-0 sm:mt-2 w-auto sm:w-[468px] max-w-[calc(100vw-24px)] rounded-2xl bm-popover border shadow-2xl z-50 text-xs overflow-hidden flex flex-col max-h-[82dvh]"
        >
          {/* Catalog Header */}
          <div className="px-4 py-3 border-b border-stone-200/75 dark:border-stone-800 space-y-2 shrink-0">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <h3 className="font-semibold text-stone-900 dark:text-stone-100 text-xs">
                  Model Catalog
                </h3>
                <p className="text-[11px] text-stone-500 dark:text-stone-400 truncate tabular-nums">
                  {mergedModels.length} total · {onlineCount} online
                </p>
              </div>
              {onRecheckModels && (
                <button
                  type="button"
                  onClick={() => onRecheckModels()}
                  disabled={activeTesting}
                  className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-800/70 text-[11px] font-medium text-stone-700 dark:text-stone-200 hover:border-amber-400/80 hover:text-amber-700 dark:hover:text-amber-300 transition-colors disabled:opacity-55 cursor-pointer whitespace-nowrap shrink-0"
                  title="Run live 15s SSE inference probe across all catalog models"
                >
                  <RefreshCw className={`w-3 h-3 ${activeTesting ? 'animate-spin' : ''}`} />
                  <span>
                    {activeTesting ? 'Testing…' : hasAnyChecked ? 'Retest All' : 'Test All'}
                  </span>
                </button>
              )}
            </div>

            {/* Live Diagnostics Progress */}
            {activeTesting && (
              <div className="rounded-xl border border-amber-400/35 bg-amber-50/70 dark:bg-amber-950/25 px-3 py-2 space-y-1.5">
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <span className="font-medium text-stone-800 dark:text-stone-200 tabular-nums">
                    Tested {testedCount}/{totalCount} · {remainingCount} remaining
                  </span>
                  <span className="font-mono text-[10px] text-amber-700 dark:text-amber-300 tabular-nums">
                    {progressPercent}%
                  </span>
                </div>
                <div className="h-1.5 w-full rounded-full bg-stone-200/80 dark:bg-stone-800 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-amber-400 transition-all duration-300"
                    style={{ width: `${Math.max(4, progressPercent)}%` }}
                  />
                </div>
                {diagnosticsProgress?.currentModel && (
                  <p className="text-[11px] text-stone-600 dark:text-stone-400 truncate">
                    Testing: <span className="font-medium">{diagnosticsProgress.currentModel}</span>
                  </p>
                )}
              </div>
            )}
          </div>

          {/* Search & Filters */}
          <div className="px-3.5 py-2.5 border-b border-stone-200/70 dark:border-stone-800 space-y-2 shrink-0 bg-stone-50/60 dark:bg-stone-900/40">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-stone-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                ref={searchInputRef}
                type="text"
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                placeholder="Search by name, model ID, publisher, or capability…"
                aria-label="Search models"
                className="w-full pl-8 pr-7 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-800 text-xs text-stone-900 dark:text-stone-100 placeholder-stone-400 outline-none focus:border-amber-400"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 cursor-pointer"
                  aria-label="Clear model search"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {/* Tier Filter Tabs */}
            <div className="flex items-center gap-1 p-0.5 rounded-lg bg-stone-200/60 dark:bg-stone-800/80">
              {(['all', 'fast', 'balanced', 'advanced'] as TierFilter[]).map(t => {
                const tierMeta = t === 'all' ? null : getModelTierStyle(t);
                return (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setTierFilter(t)}
                    className={`flex-1 py-1 px-2 rounded-md text-[11px] font-medium capitalize transition-colors cursor-pointer whitespace-nowrap inline-flex items-center justify-center gap-1.5 ${
                      tierFilter === t
                        ? 'bg-white dark:bg-stone-900 text-stone-900 dark:text-stone-100 shadow-2xs font-semibold'
                        : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-200'
                    }`}
                  >
                    {tierMeta && (
                      <span className={`w-1.5 h-1.5 rounded-full ${tierMeta.dotClass}`} />
                    )}
                    <span>{t === 'all' ? 'All' : tierMeta?.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Capability & Publisher Filters */}
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
                {(
                  [
                    { id: 'all', label: 'All capabilities' },
                    { id: 'reasoning', label: 'Reasoning' },
                    { id: 'multimodal', label: 'Multimodal' },
                    { id: 'tools', label: 'Tools' },
                  ] as { id: CapabilityFilter; label: string }[]
                ).map(cap => (
                  <button
                    key={cap.id}
                    type="button"
                    onClick={() => setCapabilityFilter(cap.id)}
                    className={`px-2 py-1 rounded-md text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      capabilityFilter === cap.id
                        ? 'bg-amber-400 text-stone-950 font-semibold'
                        : 'bg-white dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-600 dark:text-stone-300 hover:border-stone-300 dark:hover:border-stone-600'
                    }`}
                  >
                    {cap.label}
                  </button>
                ))}
              </div>

              <select
                value={publisherFilter}
                onChange={e => setPublisherFilter(e.target.value)}
                aria-label="Filter by publisher"
                className="px-2 py-1 rounded-md border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-800 text-[11px] text-stone-700 dark:text-stone-200 outline-none focus:border-amber-400 cursor-pointer"
              >
                <option value="all">All makers</option>
                {publishers.map(pub => (
                  <option key={pub} value={pub}>
                    {pub}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Segmented Reasoning Effort Control */}
          {onEffortChange && (
            <div className="px-4 py-3 border-b border-[var(--border-hairline)] shrink-0">
              <EffortSlider
                value={effort}
                onChange={onEffortChange}
                compact={true}
              />
            </div>
          )}

          {/* Model List */}
          <div
            onScroll={handleListScroll}
            className="overflow-y-auto p-2 space-y-1 flex-1 min-h-[160px]"
            role="listbox"
            aria-label="Available models"
          >
            {filteredModels.length === 0 ? (
              <div className="py-8 text-center space-y-2">
                <p className="text-xs font-medium text-stone-600 dark:text-stone-300">
                  No models match the current filters.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setTierFilter('all');
                    setCapabilityFilter('all');
                    setPublisherFilter('all');
                  }}
                  className="px-3 py-1 rounded-lg border border-stone-200 dark:border-stone-700 text-[11px] text-stone-600 dark:text-stone-300 hover:border-amber-400 cursor-pointer"
                >
                  Reset filters
                </button>
              </div>
            ) : (
              filteredModels.map(({ catalog, health }) => {
                const isSelected = catalog.modelId === selectedModel;
                const tierStyle = getModelTierStyle(catalog.tier);
                const statusInfo = getModelStatusPresentation(health);
                const isRetrying = Boolean(retryingModelIds[catalog.modelId]);
                const isInspected = inspectedModelId === catalog.modelId;

                return (
                  <div
                    key={catalog.modelId}
                    ref={el => {
                      rowRefs.current[catalog.modelId] = el;
                    }}
                    onMouseEnter={() => handleRowMouseEnter(catalog.modelId)}
                    onMouseLeave={handleRowMouseLeave}
                    className={`rounded-xl border transition-colors flex items-stretch gap-2 p-2.5 ${
                      isSelected
                        ? 'bg-amber-400/12 dark:bg-amber-400/10 border-amber-400/80'
                        : isInspected
                        ? 'bg-stone-100/90 dark:bg-stone-800/75 border-stone-300/80 dark:border-stone-700'
                        : 'bg-transparent border-transparent hover:bg-stone-100/80 dark:hover:bg-stone-800/60 hover:border-stone-200/70 dark:hover:border-stone-700/60'
                    }`}
                  >
                    {/* Main Selection Button */}
                    <button
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      onClick={() => {
                        onSelectModel?.(catalog.modelId);
                        closePopover();
                        setIsOpen(false);
                      }}
                      className="flex-1 min-w-0 text-left space-y-1 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 rounded-lg"
                    >
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="font-semibold text-xs text-stone-900 dark:text-stone-100 truncate">
                          {catalog.displayName}
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md border text-[10px] font-medium leading-none ${tierStyle.badgeClass}`}
                        >
                          <span className={`w-1.5 h-1.5 rounded-full ${tierStyle.dotClass}`} />
                          {tierStyle.label}
                        </span>
                        {isSelected && (
                          <Check className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                        )}
                      </div>

                      <div className="flex items-center gap-2 flex-wrap text-[11px] text-stone-500 dark:text-stone-400">
                        <span className="font-medium text-stone-600 dark:text-stone-300">
                          {catalog.publisher}
                        </span>
                        {catalog.contextLabel && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="tabular-nums">{catalog.contextLabel}</span>
                          </>
                        )}
                        <span className="inline-flex items-center gap-1.5 text-stone-400 dark:text-stone-500">
                          {catalog.reasoningSupport && (
                            <span
                              title="Reasoning support"
                              className="inline-flex items-center gap-0.5 text-[10px]"
                            >
                              <Sparkles className="w-2.5 h-2.5" />
                              <span>Reason</span>
                            </span>
                          )}
                          {catalog.inputModalities.includes('image') && (
                            <span
                              title="Multimodal image input"
                              className="inline-flex items-center gap-0.5 text-[10px]"
                            >
                              <Eye className="w-2.5 h-2.5" />
                              <span>Vision</span>
                            </span>
                          )}
                          {catalog.toolCallingSupport && (
                            <span
                              title="Tool calling support"
                              className="inline-flex items-center gap-0.5 text-[10px]"
                            >
                              <Wrench className="w-2.5 h-2.5" />
                              <span>Tools</span>
                            </span>
                          )}
                        </span>
                      </div>

                      {health?.error && statusInfo.status !== 'online' && (
                        <p className="text-[10px] text-stone-500 dark:text-stone-400 truncate">
                          {health.error}
                        </p>
                      )}
                    </button>

                    {/* Right Cluster: Status Badge + Retry + Inspect */}
                    <div className="shrink-0 flex flex-col items-end justify-between gap-1.5">
                      <span
                        className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border text-[10px] font-medium tabular-nums ${statusInfo.badgeClass}`}
                        title={statusInfo.detailText}
                      >
                        <span
                          className={`w-1.5 h-1.5 rounded-full ${statusInfo.dotClass} ${
                            statusInfo.pulse ? 'animate-pulse' : ''
                          }`}
                        />
                        <span>{statusInfo.compactText}</span>
                      </span>

                      <div className="flex items-center gap-1">
                        {onRetryModel &&
                          statusInfo.isRetryable &&
                          statusInfo.status !== 'unverified' &&
                          !activeTesting && (
                            <button
                              type="button"
                              onClick={e => {
                                e.stopPropagation();
                                onRetryModel(catalog.modelId);
                              }}
                              disabled={isRetrying}
                              aria-label={`Retry probe for ${catalog.displayName}`}
                              title="Retry model probe"
                              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-800 text-[10px] font-medium text-stone-600 dark:text-stone-300 hover:border-amber-400 hover:text-amber-700 dark:hover:text-amber-300 transition-colors disabled:opacity-50 cursor-pointer"
                            >
                              <RefreshCw className={`w-2.5 h-2.5 ${isRetrying ? 'animate-spin' : ''}`} />
                              <span>Retry</span>
                            </button>
                          )}

                        <button
                          type="button"
                          onClick={e => {
                            e.stopPropagation();
                            handleToggleInspect(catalog.modelId);
                          }}
                          aria-label={`Inspect ${catalog.displayName} specifications`}
                          aria-expanded={isInspected}
                          title="Model details and diagnostics"
                          className={`w-6 h-6 rounded-md flex items-center justify-center border transition-colors cursor-pointer ${
                            isInspected
                              ? 'border-amber-400/80 bg-amber-400/15 text-amber-700 dark:text-amber-300'
                              : 'border-stone-200/80 dark:border-stone-700/80 bg-white/70 dark:bg-stone-800/70 text-stone-500 dark:text-stone-400 hover:border-stone-300 dark:hover:border-stone-600 hover:text-stone-800 dark:hover:text-stone-200'
                          }`}
                        >
                          <Info className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {isOpen && inspectedItem && (
        <ModelInfoPopover
          item={inspectedItem}
          anchorRect={anchorRect}
          dropdownRect={dropdownRect}
          isPinned={isPinnedPopover}
          isRetrying={Boolean(retryingModelIds[inspectedItem.catalog.modelId])}
          isFullScanActive={activeTesting}
          onMouseEnter={handlePopoverMouseEnter}
          onMouseLeave={handlePopoverMouseLeave}
          onClose={closePopover}
          onRetryModel={onRetryModel}
        />
      )}
    </div>
  );
};
