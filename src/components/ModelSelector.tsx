import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  Cpu,
  RefreshCw,
  Search,
  Sliders,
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
  EFFORT_OPTIONS,
  EffortLevel,
  ModelOption,
  ModelStatus,
} from '../types/chat.ts';

interface ModelSelectorProps {
  selectedModel: string;
  onSelectModel?: (modelId: string) => void;
  availableModels?: ModelOption[];
  modelsHealth?: ModelStatus[];
  onRecheckModels?: () => void;
  isTestingModels?: boolean;
  effort?: EffortLevel;
  onEffortChange?: (effort: EffortLevel) => void;
}

type TierFilter = 'all' | ModelTier;
type CapabilityFilter = 'all' | 'reasoning' | 'multimodal' | 'tools';

interface MergedModelItem {
  catalog: CatalogModel;
  health?: ModelStatus;
}

export const ModelSelector: React.FC<ModelSelectorProps> = ({
  selectedModel = DEFAULT_MODEL_ID,
  onSelectModel,
  availableModels = [],
  modelsHealth = [],
  onRecheckModels,
  isTestingModels = false,
  effort = 'mid',
  onEffortChange,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [tierFilter, setTierFilter] = useState<TierFilter>('all');
  const [capabilityFilter, setCapabilityFilter] = useState<CapabilityFilter>('all');
  const [publisherFilter, setPublisherFilter] = useState<string>('all');

  const containerRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    }
    function handleEscape(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setIsOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, []);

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

    // Sort verified online models first, keeping active model easy to spot
    return [...list].sort((a, b) => {
      const aStatus = a.health?.status;
      const bStatus = b.health?.status;
      if (aStatus === 'online' && bStatus !== 'online') return -1;
      if (aStatus !== 'online' && bStatus === 'online') return 1;
      if (aStatus === 'online' && bStatus === 'online') {
        return (a.health?.latencyMs || 9999) - (b.health?.latencyMs || 9999);
      }
      return 0;
    });
  }, [mergedModels, searchQuery, tierFilter, publisherFilter, capabilityFilter]);

  const selectedCatalog = getCatalogModel(selectedModel);
  const selectedHealth = healthMap.get(selectedModel);
  const onlineCount = mergedModels.filter(m => m.health?.status === 'online').length;

  const getStatusLabel = (health?: ModelStatus) => {
    const st = health?.status || 'unverified';
    if (st === 'online') {
      return {
        text: health?.latencyMs ? `${health.latencyMs}ms` : 'Online',
        tone: 'text-emerald-700 dark:text-emerald-400',
        dot: 'bg-emerald-500',
      };
    }
    if (st === 'checking') {
      return {
        text: 'Checking…',
        tone: 'text-amber-600 dark:text-amber-400',
        dot: 'bg-amber-400',
      };
    }
    if (st === 'rate_limited') {
      return {
        text: 'Rate limited',
        tone: 'text-amber-700 dark:text-amber-400',
        dot: 'bg-amber-400',
      };
    }
    if (st === 'timeout' || st === 'server_error') {
      return {
        text: st === 'timeout' ? 'Timed out' : 'Busy',
        tone: 'text-amber-700 dark:text-amber-400',
        dot: 'bg-amber-400',
      };
    }
    if (st === 'unauthorized' || st === 'forbidden') {
      return {
        text: 'Key required',
        tone: 'text-rose-600 dark:text-rose-400',
        dot: 'bg-rose-500',
      };
    }
    if (st === 'not_found' || st === 'retired' || st === 'offline') {
      return {
        text: st === 'retired' ? 'Retired' : 'Unavailable',
        tone: 'text-rose-600 dark:text-rose-400',
        dot: 'bg-rose-500',
      };
    }
    return {
      text: 'Catalog verified',
      tone: 'text-stone-500 dark:text-stone-400',
      dot: 'bg-stone-400 dark:bg-stone-500',
    };
  };

  const activeTriggerStatus = getStatusLabel(selectedHealth);

  return (
    <div className="relative inline-flex items-center min-w-0" ref={containerRef}>
      <button
        type="button"
        onClick={() => setIsOpen(prev => !prev)}
        aria-expanded={isOpen}
        aria-haspopup="listbox"
        className="flex items-center gap-2 text-xs font-sans font-medium px-2.5 sm:px-3 py-1.5 rounded-xl bg-stone-100/90 dark:bg-stone-800/80 text-stone-900 dark:text-stone-100 hover:bg-stone-200/70 dark:hover:bg-stone-700/75 border border-stone-200/80 dark:border-stone-700/70 transition-colors cursor-pointer max-w-[165px] xs:max-w-[200px] sm:max-w-[280px] min-h-[36px]"
        title="Choose AI model and reasoning effort"
      >
        <Cpu className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
        <span className="font-semibold truncate">
          {selectedCatalog?.displayName || selectedModel.split('/')[1] || selectedModel}
        </span>
        {selectedHealth?.status === 'online' && (
          <span
            className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0"
            aria-label="Model tested online"
          />
        )}
        <ChevronDown
          className={`w-3.5 h-3.5 text-stone-400 shrink-0 transition-transform duration-150 ${
            isOpen ? 'rotate-180 text-amber-500' : ''
          }`}
        />
      </button>

      {isOpen && (
        <div
          role="dialog"
          aria-label="Model selector"
          className="fixed inset-x-3 top-16 sm:absolute sm:inset-x-auto sm:top-full sm:left-0 sm:mt-2 w-auto sm:w-[440px] max-w-[calc(100vw-24px)] rounded-2xl bm-popover border shadow-2xl z-50 text-xs overflow-hidden flex flex-col max-h-[80dvh]"
        >
          {/* Header */}
          <div className="px-4 py-3 border-b border-stone-200/75 dark:border-stone-800 flex items-center justify-between gap-2 shrink-0">
            <div className="min-w-0">
              <h3 className="font-semibold text-stone-900 dark:text-stone-100 text-xs">
                Model Catalog
              </h3>
              <p className="text-[11px] text-stone-500 dark:text-stone-400 truncate">
                {onlineCount > 0
                  ? `${onlineCount} of ${mergedModels.length} live-tested via NVIDIA NIM`
                  : `${mergedModels.length} NVIDIA NIM catalog models · ${activeTriggerStatus.text}`}
              </p>
            </div>
            {onRecheckModels && (
              <button
                type="button"
                onClick={() => onRecheckModels()}
                disabled={isTestingModels}
                className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 text-[11px] font-medium text-stone-700 dark:text-stone-200 hover:border-amber-400/80 hover:text-amber-700 dark:hover:text-amber-300 transition-colors disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
                title="Probe live inference endpoints (requires server NVIDIA_API_KEY)"
              >
                <RefreshCw className={`w-3 h-3 ${isTestingModels ? 'animate-spin' : ''}`} />
                <span>{isTestingModels ? 'Testing…' : 'Probe models'}</span>
              </button>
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
                placeholder="Search models, publishers, or capabilities…"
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

            {/* Category Tabs (All / Fast / Balanced / Advanced) */}
            <div className="flex items-center gap-1 p-0.5 rounded-lg bg-stone-200/60 dark:bg-stone-800/80">
              {(['all', 'fast', 'balanced', 'advanced'] as TierFilter[]).map(t => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setTierFilter(t)}
                  className={`flex-1 py-1 px-2 rounded-md text-[11px] font-medium capitalize transition-colors cursor-pointer whitespace-nowrap ${
                    tierFilter === t
                      ? 'bg-white dark:bg-stone-900 text-stone-900 dark:text-stone-100 shadow-2xs font-semibold'
                      : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-200'
                  }`}
                >
                  {t}
                </button>
              ))}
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

          {/* Reasoning Effort Control */}
          {onEffortChange && (
            <div className="px-3.5 py-2 border-b border-stone-200/70 dark:border-stone-800 flex items-center justify-between gap-2 shrink-0">
              <span className="text-[11px] font-medium text-stone-600 dark:text-stone-300 flex items-center gap-1.5 whitespace-nowrap">
                <Sliders className="w-3 h-3 text-amber-500" />
                <span>Effort</span>
              </span>
              <div className="grid grid-cols-4 gap-1 flex-1 max-w-[260px]">
                {EFFORT_OPTIONS.map(opt => (
                  <button
                    key={opt.level}
                    type="button"
                    onClick={() => onEffortChange(opt.level)}
                    className={`py-1 px-1.5 text-[11px] rounded-md font-medium transition-colors capitalize cursor-pointer whitespace-nowrap ${
                      effort === opt.level
                        ? 'bg-amber-400 text-stone-950 font-semibold'
                        : 'bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300 hover:bg-stone-200/80 dark:hover:bg-stone-700'
                    }`}
                  >
                    {opt.level}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Model List */}
          <div className="overflow-y-auto p-2 space-y-1 flex-1 min-h-[160px]" role="listbox">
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
                const statusInfo = getStatusLabel(health);
                const metaParts = [
                  catalog.publisher,
                  catalog.tier.charAt(0).toUpperCase() + catalog.tier.slice(1),
                  ...(catalog.contextLabel ? [catalog.contextLabel] : []),
                  ...catalog.capabilityLabels.slice(0, 2),
                ];

                return (
                  <button
                    key={catalog.modelId}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    onClick={() => {
                      onSelectModel?.(catalog.modelId);
                      setIsOpen(false);
                    }}
                    className={`w-full p-2.5 rounded-xl border text-left transition-colors cursor-pointer flex items-start justify-between gap-3 ${
                      isSelected
                        ? 'bg-amber-400/12 dark:bg-amber-400/10 border-amber-400/80'
                        : 'bg-transparent border-transparent hover:bg-stone-100/80 dark:hover:bg-stone-800/60 hover:border-stone-200/70 dark:hover:border-stone-700/60'
                    }`}
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center gap-1.5">
                        <span className="font-semibold text-xs text-stone-900 dark:text-stone-100 truncate">
                          {catalog.displayName}
                        </span>
                        {isSelected && (
                          <Check className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                        )}
                      </div>

                      <p className="text-[11px] text-stone-500 dark:text-stone-400 leading-snug line-clamp-2">
                        {catalog.description}
                      </p>

                      <div className="flex items-center gap-1.5 flex-wrap text-[11px] text-stone-500 dark:text-stone-400">
                        {metaParts.map((part, idx) => (
                          <React.Fragment key={`${part}_${idx}`}>
                            {idx > 0 && <span aria-hidden="true">·</span>}
                            <span>{part}</span>
                          </React.Fragment>
                        ))}
                      </div>

                      <p className="text-[10px] font-mono text-stone-400 dark:text-stone-500 truncate">
                        {catalog.modelId}
                      </p>
                    </div>

                    <div className="shrink-0 text-right pt-0.5">
                      <span className={`inline-flex items-center gap-1.5 text-[11px] font-medium tabular-nums ${statusInfo.tone}`}>
                        {health?.status === 'online' && (
                          <span className={`w-1.5 h-1.5 rounded-full ${statusInfo.dot}`} />
                        )}
                        <span>{statusInfo.text}</span>
                      </span>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
};
