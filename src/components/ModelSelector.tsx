import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronRight,
  Cpu,
  Eye,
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
  formatLastChecked,
  getModelStatusPresentation,
  getModelTierStyle,
  MergedModelItem,
  sortCatalogModels,
} from '../lib/models/presentation.ts';
import {
  DiagnosticsProgress,
  EFFORT_OPTIONS,
  EffortLevel,
  ModelOption,
  ModelStatus,
} from '../types/chat.ts';
import { EffortSlider } from './EffortSlider.tsx';
import { ModelInfoPopover } from './ModelInfoPopover.tsx';
import { PublisherFavicon } from './PublisherFavicon.tsx';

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
type CapabilityKey = 'reasoning' | 'multimodal' | 'tools';

interface TierGroup {
  tier: ModelTier;
  label: string;
  items: MergedModelItem[];
}

const TIER_ORDER: { tier: ModelTier; label: string }[] = [
  { tier: 'fast', label: 'FAST' },
  { tier: 'balanced', label: 'BALANCED' },
  { tier: 'advanced', label: 'ADVANCED' },
];

const DIMMED_STATUSES = new Set([
  'offline',
  'retired',
  'not_found',
  'unauthorized',
  'forbidden',
  'server_error',
  'timeout',
]);

function toSafeDomFragment(value: string): string {
  return value.replace(/[^a-zA-Z0-9_-]/g, '_');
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
  const [capabilityFilters, setCapabilityFilters] = useState<Record<CapabilityKey, boolean>>({
    reasoning: false,
    multimodal: false,
    tools: false,
  });
  const [inspectedModelId, setInspectedModelId] = useState<string | null>(null);
  const [activeModelId, setActiveModelId] = useState<string | null>(null);

  const instanceId = useId();
  const listboxDomId = `${instanceId}-listbox`;
  const containerRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const optionRefs = useRef<Record<string, HTMLDivElement | null>>({});

  const getOptionDomId = useCallback(
    (modelId: string) => `${instanceId}-opt-${toSafeDomFragment(modelId)}`,
    [instanceId]
  );

  const closeAll = useCallback(() => {
    setInspectedModelId(null);
    setIsOpen(false);
  }, []);

  useEffect(() => {
    if (!isOpen) {
      setInspectedModelId(null);
      return;
    }
    const focusTimer = setTimeout(() => searchInputRef.current?.focus(), 30);
    return () => clearTimeout(focusTimer);
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;

    function handleOutside(e: MouseEvent) {
      const target = e.target as HTMLElement | null;
      const clickedInsideSelector = Boolean(containerRef.current?.contains(target));
      const clickedInsideDetails = Boolean(target?.closest('[data-model-details-panel="true"]'));
      if (!clickedInsideSelector && !clickedInsideDetails) {
        closeAll();
      }
    }

    function handleDocumentEscape(e: KeyboardEvent) {
      if (e.key !== 'Escape') return;
      if (inspectedModelId) {
        e.stopPropagation();
        setInspectedModelId(null);
        return;
      }
      setIsOpen(false);
    }

    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleDocumentEscape);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleDocumentEscape);
    };
  }, [isOpen, inspectedModelId, closeAll]);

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
            publisherDomain: 'nvidia.com',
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

    return baseList
      .map(catalog => ({
        catalog,
        health: healthMap.get(catalog.modelId),
      }))
      .filter(item => item.health?.status !== 'retired');
  }, [availableModels, healthMap]);

  useEffect(() => {
    if (inspectedModelId && !mergedModels.some(m => m.catalog.modelId === inspectedModelId)) {
      setInspectedModelId(null);
    }
  }, [inspectedModelId, mergedModels]);

  const filteredModels = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = mergedModels.filter(({ catalog }) => {
      if (tierFilter !== 'all' && catalog.tier !== tierFilter) return false;
      if (capabilityFilters.reasoning && !catalog.reasoningSupport) return false;
      if (capabilityFilters.multimodal && !catalog.inputModalities.includes('image')) return false;
      if (capabilityFilters.tools && !catalog.toolCallingSupport) return false;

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
  }, [mergedModels, searchQuery, tierFilter, capabilityFilters]);

  const visibleGroups = useMemo<TierGroup[]>(() => {
    return TIER_ORDER.map(({ tier, label }) => ({
      tier,
      label,
      items: filteredModels.filter(item => item.catalog.tier === tier),
    })).filter(group => group.items.length > 0);
  }, [filteredModels]);

  const orderedVisibleModels = useMemo(
    () => visibleGroups.flatMap(g => g.items),
    [visibleGroups]
  );

  // Keep activeModelId synchronized with visible models
  useEffect(() => {
    if (!isOpen) return;
    if (orderedVisibleModels.length === 0) {
      setActiveModelId(null);
      return;
    }
    const stillVisible =
      activeModelId && orderedVisibleModels.some(m => m.catalog.modelId === activeModelId);
    if (stillVisible) return;

    const selectedVisible = orderedVisibleModels.find(
      m => m.catalog.modelId === selectedModel
    );
    setActiveModelId(
      selectedVisible ? selectedVisible.catalog.modelId : orderedVisibleModels[0].catalog.modelId
    );
  }, [isOpen, orderedVisibleModels, activeModelId, selectedModel]);

  useEffect(() => {
    if (!isOpen || !activeModelId) return;
    const el = optionRefs.current[activeModelId];
    el?.scrollIntoView({ block: 'nearest' });
  }, [isOpen, activeModelId]);

  const selectModelAndClose = useCallback(
    (modelId: string) => {
      onSelectModel?.(modelId);
      closeAll();
    },
    [onSelectModel, closeAll]
  );

  const handleListKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (orderedVisibleModels.length === 0) return;

      const currentIdx = activeModelId
        ? orderedVisibleModels.findIndex(m => m.catalog.modelId === activeModelId)
        : -1;

      if (e.key === 'ArrowDown') {
        e.preventDefault();
        const nextIdx =
          currentIdx < 0 ? 0 : (currentIdx + 1) % orderedVisibleModels.length;
        setActiveModelId(orderedVisibleModels[nextIdx].catalog.modelId);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        const prevIdx =
          currentIdx <= 0 ? orderedVisibleModels.length - 1 : currentIdx - 1;
        setActiveModelId(orderedVisibleModels[prevIdx].catalog.modelId);
      } else if (e.key === 'Enter' && currentIdx >= 0) {
        e.preventDefault();
        selectModelAndClose(orderedVisibleModels[currentIdx].catalog.modelId);
      } else if (e.key === 'ArrowRight' && currentIdx >= 0) {
        const isSearchFocused = document.activeElement === searchInputRef.current;
        if (!isSearchFocused) {
          e.preventDefault();
          setInspectedModelId(orderedVisibleModels[currentIdx].catalog.modelId);
        }
      } else if (e.key === 'ArrowLeft' && inspectedModelId) {
        const isSearchFocused = document.activeElement === searchInputRef.current;
        if (!isSearchFocused) {
          e.preventDefault();
          setInspectedModelId(null);
        }
      }
    },
    [orderedVisibleModels, activeModelId, selectModelAndClose, inspectedModelId]
  );

  const resetFilters = () => {
    setSearchQuery('');
    setTierFilter('all');
    setCapabilityFilters({ reasoning: false, multimodal: false, tools: false });
  };

  const toggleCapability = (cap: CapabilityKey) => {
    setCapabilityFilters(prev => ({ ...prev, [cap]: !prev[cap] }));
  };

  const selectedCatalog = getCatalogModel(selectedModel);
  const selectedHealth = healthMap.get(selectedModel);
  const selectedStatus = getModelStatusPresentation(selectedHealth);
  const activeEffortOption = EFFORT_OPTIONS.find(o => o.level === effort) || EFFORT_OPTIONS[1];

  const onlineCount = mergedModels.filter(m => m.health?.status === 'online').length;
  const activeTesting = isTestingModels || Boolean(diagnosticsProgress?.isTesting);
  const testedCount = diagnosticsProgress?.completed ?? 0;
  const totalCount = diagnosticsProgress?.total || mergedModels.length;
  const progressPercent =
    totalCount > 0 ? Math.min(100, Math.round((testedCount / totalCount) * 100)) : 0;

  const latestCheckTs = useMemo(() => {
    let maxTs = diagnosticsProgress?.lastUpdated ?? 0;
    for (const m of mergedModels) {
      if (m.health?.lastChecked && m.health.lastChecked > maxTs) {
        maxTs = m.health.lastChecked;
      }
    }
    return maxTs > 0 ? maxTs : undefined;
  }, [mergedModels, diagnosticsProgress?.lastUpdated]);

  const inspectedItem = useMemo(
    () => mergedModels.find(m => m.catalog.modelId === inspectedModelId) || null,
    [mergedModels, inspectedModelId]
  );

  const activeOptionDomId = activeModelId ? getOptionDomId(activeModelId) : undefined;
  const ownedGroupIds =
    visibleGroups.map(g => `${instanceId}-group-${g.tier}`).join(' ') || undefined;

  return (
    <div className="relative inline-flex items-center min-w-0" ref={containerRef}>
      {/* Trigger Button */}
      <button
        type="button"
        onClick={() => setIsOpen(prev => !prev)}
        aria-expanded={isOpen}
        aria-haspopup="dialog"
        className="min-h-[36px] flex items-center gap-1.5 text-[13px] font-sans font-medium px-2.5 min-[680px]:px-3 rounded-[11px] hover:bg-black/[0.045] dark:hover:bg-white/[0.05] text-[var(--ink-primary)] border border-transparent hover:border-[var(--border-hairline)] transition-colors cursor-pointer max-w-[230px] min-[680px]:max-w-[360px]"
        title="Choose AI model and reasoning effort"
      >
        <Cpu className="w-4 h-4 text-[var(--accent-gold)] shrink-0" />
        <span className="font-semibold truncate">
          {selectedCatalog?.displayName || selectedModel.split('/')[1] || selectedModel}
        </span>
        <span className="text-[var(--ink-muted)] font-normal shrink-0 text-xs">
          · {activeEffortOption.label}
        </span>
        <span
          className={`w-1.5 h-1.5 rounded-full shrink-0 ${selectedStatus.dotClass} ${
            selectedStatus.pulse ? 'animate-pulse' : ''
          }`}
          aria-label={`Model status: ${selectedStatus.label}`}
        />
        <ChevronDown
          className={`w-3.5 h-3.5 text-[var(--ink-muted)] shrink-0 transition-transform duration-150 ${
            isOpen ? 'rotate-180 text-[var(--accent-gold)]' : ''
          }`}
        />
      </button>

      {/* Selector Panel */}
      {isOpen && (
        <div
          role="dialog"
          aria-label="Model selector"
          className={`fixed inset-x-0 top-14 bottom-0 min-[680px]:bottom-auto min-[680px]:inset-x-auto min-[680px]:absolute min-[680px]:top-full min-[680px]:left-0 min-[680px]:mt-2 min-[680px]:rounded-2xl bm-popover border-t min-[680px]:border shadow-2xl z-50 text-xs overflow-hidden flex flex-col min-[680px]:flex-row min-[680px]:max-h-[min(640px,82dvh)] max-[679px]:w-full ${
            inspectedItem
              ? 'min-[680px]:w-[720px] min-[680px]:max-w-[calc(100vw-24px)]'
              : 'min-[680px]:w-[432px] min-[680px]:max-w-[calc(100vw-24px)]'
          }`}
        >
          {/* Left / Primary Catalog Column */}
          <div
            className={`flex flex-col flex-1 min-h-0 min-w-0 ${
              inspectedItem ? 'min-[680px]:w-[320px] min-[680px]:flex-none' : 'w-full'
            }`}
          >
            {/* Top Search + Filter Header (~104px desktop, sticky on mobile) */}
            <div className="sticky top-0 z-10 px-3 py-2.5 border-b border-[var(--border-hairline)] bg-[var(--surface-popover)] space-y-2 shrink-0">
              <div className="flex items-center gap-2">
                <div className="relative flex-1 min-w-0">
                  <Search className="w-3.5 h-3.5 text-[var(--ink-muted)] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    ref={searchInputRef}
                    type="text"
                    value={searchQuery}
                    onChange={e => setSearchQuery(e.target.value)}
                    onKeyDown={handleListKeyDown}
                    aria-controls={listboxDomId}
                    aria-activedescendant={activeOptionDomId}
                    placeholder="Search models, makers, capabilities…"
                    aria-label="Search models"
                    className="w-full h-9 pl-8 pr-8 rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-subtle)] text-xs text-[var(--ink-primary)] placeholder-[var(--ink-muted)] outline-none focus:border-[var(--accent-gold)]"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      className="min-w-[36px] min-h-[36px] flex items-center justify-center absolute right-0 top-1/2 -translate-y-1/2 text-[var(--ink-muted)] hover:text-[var(--ink-primary)] cursor-pointer"
                      aria-label="Clear model search"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                <button
                  type="button"
                  onClick={closeAll}
                  aria-label="Close model selector"
                  className="min-[680px]:hidden min-w-[36px] min-h-[36px] rounded-lg flex items-center justify-center text-[var(--ink-muted)] hover:text-[var(--ink-primary)] hover:bg-black/[0.04] dark:hover:bg-white/[0.05] cursor-pointer shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Single Compact Filter Row */}
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                {/* Segmented Tier Control */}
                <div
                  role="group"
                  aria-label="Filter by tier"
                  className="inline-flex items-center gap-0.5 p-0.5 rounded-lg bg-[var(--surface-subtle)] border border-[var(--border-hairline)] shrink-0"
                >
                  {(['all', 'fast', 'balanced', 'advanced'] as TierFilter[]).map(t => {
                    const tierMeta = t === 'all' ? null : getModelTierStyle(t);
                    const isActive = tierFilter === t;
                    return (
                      <button
                        key={t}
                        type="button"
                        onClick={() => setTierFilter(t)}
                        aria-pressed={isActive}
                        className={`min-h-[36px] px-2 rounded-md text-[11px] transition-colors cursor-pointer whitespace-nowrap inline-flex items-center gap-1 ${
                          isActive
                            ? 'bg-[var(--surface-card)] text-[var(--ink-primary)] font-semibold shadow-2xs'
                            : 'text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] font-medium'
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

                {/* Capability Toggles */}
                <div
                  role="group"
                  aria-label="Filter by capability"
                  className="inline-flex items-center gap-1 shrink-0"
                >
                  {(
                    [
                      { id: 'reasoning', label: 'Reasoning' },
                      { id: 'multimodal', label: 'Vision' },
                      { id: 'tools', label: 'Tools' },
                    ] as { id: CapabilityKey; label: string }[]
                  ).map(cap => {
                    const pressed = capabilityFilters[cap.id];
                    return (
                      <button
                        key={cap.id}
                        type="button"
                        onClick={() => toggleCapability(cap.id)}
                        aria-pressed={pressed}
                        className={`min-h-[36px] px-2.5 rounded-lg text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap border ${
                          pressed
                            ? 'bg-[var(--accent-gold-soft)] border-[var(--accent-gold)] text-[var(--accent-gold-text)] font-semibold'
                            : 'bg-[var(--surface-card)] border-[var(--border-hairline)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:border-[var(--border-strong)]'
                        }`}
                      >
                        {cap.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Virtual Listbox Ownership Anchor for Keyboard + Screen Readers */}
            <div
              id={listboxDomId}
              role="listbox"
              tabIndex={orderedVisibleModels.length > 0 ? 0 : -1}
              aria-label="Available models"
              aria-activedescendant={activeOptionDomId}
              aria-owns={ownedGroupIds}
              onKeyDown={handleListKeyDown}
              className="sr-only focus:not-sr-only focus:px-3 focus:py-1.5 focus:text-[11px] focus:font-medium focus:text-[var(--accent-gold-text)] focus:bg-[var(--accent-gold-soft)] focus:border-b focus:border-[var(--border-hairline)]"
            >
              {visibleGroups.map(group => (
                <div
                  key={group.tier}
                  id={`${instanceId}-group-${group.tier}`}
                  role="group"
                  aria-label={group.label}
                  aria-owns={group.items.map(item => getOptionDomId(item.catalog.modelId)).join(' ')}
                />
              ))}
            </div>

            {/* Grouped Scrollable Model List */}
            <div className="flex-1 overflow-y-auto min-h-[180px] smooth-scroll">
              {visibleGroups.length === 0 ? (
                <div className="py-10 px-4 text-center space-y-2.5">
                  <p className="text-xs font-medium text-[var(--ink-secondary)]">
                    No models match the current filters.
                  </p>
                  <button
                    type="button"
                    onClick={resetFilters}
                    className="min-h-[36px] px-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-card)] text-[11px] font-medium text-[var(--ink-primary)] hover:border-[var(--accent-gold)] cursor-pointer"
                  >
                    Reset filters
                  </button>
                </div>
              ) : (
                visibleGroups.map(group => {
                  const groupTierStyle = getModelTierStyle(group.tier);
                  return (
                    <div key={group.tier}>
                      {/* Sticky Tier Header */}
                      <div
                        aria-hidden="true"
                        className="sticky top-0 z-10 px-3 py-1.5 bg-[var(--surface-popover)]/95 backdrop-blur-xs border-b border-[var(--border-hairline)] flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-[var(--ink-muted)]"
                      >
                        <span className="inline-flex items-center gap-1.5">
                          <span className={`w-1.5 h-1.5 rounded-full ${groupTierStyle.dotClass}`} />
                          <span>{group.label}</span>
                        </span>
                        <span className="tabular-nums">{group.items.length}</span>
                      </div>

                      {/* Tier Rows */}
                      {group.items.map(({ catalog, health }) => {
                        const isSelected = catalog.modelId === selectedModel;
                        const isActiveKeyboard = catalog.modelId === activeModelId;
                        const isInspected = catalog.modelId === inspectedModelId;
                        const tierStyle = getModelTierStyle(catalog.tier);
                        const statusInfo = getModelStatusPresentation(health);
                        const isDimmed = DIMMED_STATUSES.has(statusInfo.status);
                        const optDomId = getOptionDomId(catalog.modelId);

                        return (
                          <div
                            key={catalog.modelId}
                            className={`flex items-stretch min-h-[56px] border-b border-[var(--border-hairline)] transition-colors ${
                              isSelected
                                ? 'bg-[var(--accent-gold-soft)] border-l-2 border-l-[var(--accent-gold)]'
                                : isInspected
                                ? 'bg-[var(--surface-subtle)]'
                                : isActiveKeyboard
                                ? 'bg-black/[0.03] dark:bg-white/[0.04]'
                                : 'hover:bg-black/[0.03] dark:hover:bg-white/[0.04]'
                            } ${isDimmed ? 'opacity-60 hover:opacity-90' : ''}`}
                          >
                            {/* Clickable Option Area */}
                            <div
                              id={optDomId}
                              ref={el => {
                                optionRefs.current[catalog.modelId] = el;
                              }}
                              role="option"
                              aria-selected={isSelected}
                              onClick={() => selectModelAndClose(catalog.modelId)}
                              onMouseEnter={() => setActiveModelId(catalog.modelId)}
                              className={`flex-1 min-w-0 px-3 py-2 flex items-center justify-between gap-2.5 cursor-pointer ${
                                isActiveKeyboard && !isSelected
                                  ? 'ring-1 ring-inset ring-[var(--accent-gold)]/55'
                                  : ''
                              }`}
                            >
                              {/* Left: 2-line metadata */}
                              <div className="min-w-0 flex-1 space-y-0.5">
                                {/* Line 1: Display name + subtle tier dot + selected check */}
                                <div className="flex items-center gap-1.5 min-w-0">
                                  <span
                                    className={`w-1.5 h-1.5 rounded-full shrink-0 ${tierStyle.dotClass}`}
                                    title={`${tierStyle.label} tier`}
                                  />
                                  <span className="font-semibold text-xs text-[var(--ink-primary)] truncate">
                                    {catalog.displayName}
                                  </span>
                                  {isSelected && (
                                    <Check className="w-3.5 h-3.5 text-[var(--accent-gold-text)] shrink-0" />
                                  )}
                                </div>

                                {/* Line 2: 16px favicon · publisher · context · capability icons */}
                                <div className="flex items-center gap-1.5 text-[11px] text-[var(--ink-muted)] min-w-0">
                                  <PublisherFavicon
                                    publisher={catalog.publisher}
                                    domain={catalog.publisherDomain}
                                    size={16}
                                    decorative
                                  />
                                  <span className="text-[var(--ink-secondary)] font-medium truncate">
                                    {catalog.publisher}
                                  </span>
                                  {catalog.contextLabel && (
                                    <>
                                      <span aria-hidden="true">·</span>
                                      <span className="tabular-nums shrink-0">{catalog.contextLabel}</span>
                                    </>
                                  )}
                                  <span className="inline-flex items-center gap-1 text-[var(--ink-muted)] shrink-0 ml-0.5">
                                    {catalog.reasoningSupport && (
                                      <span title="Reasoning support" aria-label="Reasoning support">
                                        <Sparkles className="w-3 h-3" />
                                      </span>
                                    )}
                                    {catalog.inputModalities.includes('image') && (
                                      <span title="Vision support" aria-label="Vision support">
                                        <Eye className="w-3 h-3" />
                                      </span>
                                    )}
                                    {catalog.toolCallingSupport && (
                                      <span title="Tool calling support" aria-label="Tool calling support">
                                        <Wrench className="w-3 h-3" />
                                      </span>
                                    )}
                                  </span>
                                </div>
                              </div>

                              {/* Right inside option: Status dot + latency/status text (no pill) */}
                              <div
                                className={`shrink-0 inline-flex items-center gap-1.5 text-[11px] font-medium tabular-nums ${statusInfo.textClass}`}
                                title={statusInfo.detailText}
                              >
                                <span
                                  className={`w-1.5 h-1.5 rounded-full ${statusInfo.dotClass} ${
                                    statusInfo.pulse ? 'animate-pulse' : ''
                                  }`}
                                />
                                <span>{statusInfo.compactText}</span>
                              </div>
                            </div>

                            {/* Separate Details Chevron Button (outside role="option") */}
                            <button
                              type="button"
                              onClick={e => {
                                e.stopPropagation();
                                setInspectedModelId(prev =>
                                  prev === catalog.modelId ? null : catalog.modelId
                                );
                              }}
                              aria-label={`Inspect ${catalog.displayName} details`}
                              aria-expanded={isInspected}
                              className={`min-w-[36px] min-h-[36px] w-9 self-stretch flex items-center justify-center transition-colors cursor-pointer shrink-0 ${
                                isInspected
                                  ? 'text-[var(--accent-gold-text)] bg-[var(--accent-gold-soft)]'
                                  : 'text-[var(--ink-muted)] hover:text-[var(--ink-primary)] hover:bg-black/[0.04] dark:hover:bg-white/[0.05]'
                              }`}
                            >
                              <ChevronRight className="w-4 h-4" />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  );
                })
              )}
            </div>

            {/* Compact Footer Bar + Active-only Thin Progress Bar */}
            <div className="border-t border-[var(--border-hairline)] bg-[var(--surface-popover)] shrink-0">
              {activeTesting && (
                <div
                  className="h-1 w-full bg-[var(--surface-subtle)] overflow-hidden"
                  role="progressbar"
                  aria-valuenow={progressPercent}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-label="Model diagnostics progress"
                >
                  <div
                    className="h-full bg-[var(--accent-gold)] transition-all duration-300"
                    style={{ width: `${Math.max(4, progressPercent)}%` }}
                  />
                </div>
              )}

              <div className="px-3 py-2 flex items-center justify-between gap-2">
                <p className="text-[11px] text-[var(--ink-muted)] truncate tabular-nums">
                  {mergedModels.length} models · {onlineCount} online · Checked{' '}
                  {formatLastChecked(latestCheckTs)}
                </p>

                {onRecheckModels && (
                  <button
                    type="button"
                    onClick={() => onRecheckModels()}
                    disabled={activeTesting}
                    className="min-h-[36px] inline-flex items-center gap-1.5 px-2.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-card)] text-[11px] font-medium text-[var(--ink-primary)] hover:border-[var(--accent-gold)] hover:text-[var(--accent-gold-text)] transition-colors disabled:opacity-55 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <RefreshCw className={`w-3 h-3 ${activeTesting ? 'animate-spin' : ''}`} />
                    <span>{activeTesting ? 'Testing…' : 'Re-test'}</span>
                  </button>
                )}
              </div>
            </div>

            {/* Bottom-Pinned Reasoning Effort Control (+ Mobile Done Button) */}
            {(onEffortChange || true) && (
              <div className="px-3.5 py-2.5 border-t border-[var(--border-hairline)] bg-[var(--surface-subtle)]/70 pb-safe shrink-0 space-y-2.5">
                {onEffortChange && (
                  <EffortSlider
                    value={effort}
                    onChange={onEffortChange}
                    compact={true}
                  />
                )}
                <button
                  type="button"
                  onClick={closeAll}
                  className="min-[680px]:hidden min-h-[44px] w-full rounded-xl bg-[var(--ink-primary)] text-[var(--paper-canvas)] text-xs font-semibold transition-opacity hover:opacity-90 cursor-pointer"
                >
                  Done
                </button>
              </div>
            )}
          </div>

          {/* Integrated Details Pane (Desktop right pane / Mobile full-height sheet) */}
          {inspectedItem && (
            <ModelInfoPopover
              item={inspectedItem}
              isRetrying={Boolean(retryingModelIds[inspectedItem.catalog.modelId])}
              isFullScanActive={activeTesting}
              onClose={() => setInspectedModelId(null)}
              onRetryModel={onRetryModel}
              onSelectAndClose={selectModelAndClose}
            />
          )}
        </div>
      )}
    </div>
  );
};
