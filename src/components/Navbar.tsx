import React, { useState, useRef, useEffect } from 'react';
import {
  Menu,
  Moon,
  Sun,
  Share2,
  ChevronDown,
  Check,
  RefreshCw,
  Activity,
  Sliders,
  PenSquare,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { ModelOption, ModelStatus, EffortLevel, EFFORT_OPTIONS } from '../types/chat.ts';

interface NavbarProps {
  onToggleSidebar?: () => void;
  isDark: boolean;
  onToggleDark: () => void;
  showSidebarToggle?: boolean;
  selectedModel?: string;
  onSelectModel?: (model: string) => void;
  availableModels?: ModelOption[];
  modelsHealth?: ModelStatus[];
  onRecheckModels?: () => void;
  isTestingModels?: boolean;
  effort?: EffortLevel;
  onEffortChange?: (effort: EffortLevel) => void;
  onShareChat?: () => void;
  showWork?: boolean;
  onToggleShowWork?: () => void;
  onNewChat?: () => void;
}

export const Navbar: React.FC<NavbarProps> = ({
  onToggleSidebar,
  isDark,
  onToggleDark,
  showSidebarToggle = true,
  selectedModel = 'meta/llama-3.3-70b-instruct',
  onSelectModel,
  availableModels = [],
  modelsHealth = [],
  onRecheckModels,
  isTestingModels = false,
  effort = 'mid',
  onEffortChange,
  onShareChat,
  showWork = true,
  onToggleShowWork,
  onNewChat,
}) => {
  const { user } = useAuth();
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const [shareToast, setShareToast] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  // Close dropdown on outside click
  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setIsDropdownOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Map health statuses
  const healthMap = new Map<string, ModelStatus>();
  for (const h of modelsHealth) {
    healthMap.set(h.id, h);
  }

  // Combine availableModels with health info
  const combinedModels = (availableModels.length > 0 ? availableModels : modelsHealth).map(m => {
    const health = healthMap.get(m.id);
    return {
      id: m.id,
      name: m.name || m.id,
      status: health?.status || 'checking',
      latencyMs: health?.latencyMs,
      error: health?.error,
    };
  });

  // Sort online models on top, ordered by lowest latency
  const sortedModels = [...combinedModels].sort((a, b) => {
    if (a.status === 'online' && b.status !== 'online') return -1;
    if (a.status !== 'online' && b.status === 'online') return 1;
    if (a.status === 'online' && b.status === 'online') {
      return (a.latencyMs || 9999) - (b.latencyMs || 9999);
    }
    return a.id.localeCompare(b.id);
  });

  const currentHealth = healthMap.get(selectedModel);
  const isCurrentOnline = currentHealth?.status === 'online';
  const isCurrentTemporary = currentHealth?.status === 'rate_limited' || currentHealth?.status === 'timeout' || currentHealth?.status === 'server_error';
  const onlineCount = sortedModels.filter(m => m.status === 'online').length;

  const handleShareClick = () => {
    if (onShareChat) {
      onShareChat();
    } else {
      navigator.clipboard.writeText(window.location.href);
    }
    setShareToast(true);
    setTimeout(() => setShareToast(false), 2000);
  };

  const getModelShortName = (id: string) => {
    const matched = sortedModels.find(m => m.id === id);
    if (matched && matched.name) return matched.name;
    const parts = id.split('/');
    return parts[1] || parts[0];
  };

  return (
    <header className="h-14 bg-[#FBFBFA]/95 dark:bg-[#181816]/95 backdrop-blur-md px-2.5 sm:px-4 flex items-center justify-between gap-1.5 sm:gap-3 sticky top-0 z-30 select-none border-b border-stone-200/50 dark:border-stone-800/50 pt-safe">
      {/* Left Section: Sidebar Toggle & Model Selector Pill */}
      <div className="flex items-center gap-1.5 sm:gap-2.5 min-w-0">
        {showSidebarToggle && (
          <button
            type="button"
            onClick={onToggleSidebar}
            className="w-9 h-9 min-w-[36px] min-h-[36px] flex items-center justify-center rounded-xl hover:bg-stone-200/60 dark:hover:bg-stone-800/60 active:scale-95 text-stone-600 dark:text-stone-300 transition-all cursor-pointer"
            aria-label="Open sidebar"
          >
            <Menu className="w-5 h-5" />
          </button>
        )}

        {/* Model Selector Dropdown Pill */}
        <div className="relative inline-flex items-center min-w-0" ref={dropdownRef}>
          <button
            type="button"
            onClick={() => setIsDropdownOpen(prev => !prev)}
            className="flex items-center gap-1.5 sm:gap-2 text-xs font-sans font-medium px-2.5 sm:px-3 py-1.5 rounded-full bg-stone-100 dark:bg-stone-800/80 text-stone-900 dark:text-stone-100 hover:bg-stone-200/70 dark:hover:bg-stone-700/70 border border-stone-200/60 dark:border-stone-700/60 transition-all cursor-pointer shadow-xs max-w-[130px] xs:max-w-[160px] sm:max-w-[220px]"
            title="Switch model or view status"
          >
            {/* Live status dot beside model name */}
            <span
              className={`w-2 h-2 rounded-full shrink-0 ${
                isCurrentOnline
                  ? 'bg-emerald-500 shadow-xs shadow-emerald-400/50'
                  : isCurrentTemporary
                  ? 'bg-amber-400 animate-pulse'
                  : currentHealth?.status === 'checking'
                  ? 'bg-amber-300 animate-ping'
                  : 'bg-rose-500'
              }`}
            />

            {/* Model Name */}
            <span className="font-semibold truncate">
              {getModelShortName(selectedModel)}
            </span>

            <ChevronDown
              className={`w-3.5 h-3.5 text-stone-400 shrink-0 transition-transform ${
                isDropdownOpen ? 'rotate-180 text-amber-500' : ''
              }`}
            />
          </button>

          {/* Model Selector Dropdown Popover (responsive for mobile viewports) */}
          {isDropdownOpen && (
            <div className="fixed inset-x-3 top-16 sm:absolute sm:inset-x-auto sm:top-full sm:left-0 sm:mt-2 w-auto sm:w-96 rounded-2xl bg-white dark:bg-[#1c1c1f] border border-stone-200/80 dark:border-stone-800 shadow-2xl py-2 z-50 text-xs overflow-hidden backdrop-blur-md max-h-[75dvh] flex flex-col">
              {/* Header inside dropdown */}
              <div className="px-3.5 py-2 border-b border-stone-100 dark:border-stone-800 flex items-center justify-between shrink-0">
                <div>
                  <span className="font-semibold text-stone-900 dark:text-stone-100 text-xs block">
                    NVIDIA NIM Catalog
                  </span>
                  <span className="text-[11px] text-stone-400">
                    {onlineCount} of {sortedModels.length} models live & verified
                  </span>
                </div>
                {onRecheckModels && (
                  <button
                    type="button"
                    onClick={() => onRecheckModels()}
                    disabled={isTestingModels}
                    className="flex items-center gap-1 px-2 py-1 rounded text-[11px] text-amber-600 dark:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-950/30 transition-colors disabled:opacity-50 cursor-pointer"
                    title="Probe model endpoints"
                  >
                    <RefreshCw className={`w-3 h-3 ${isTestingModels ? 'animate-spin' : ''}`} />
                    <span>{isTestingModels ? 'Testing...' : 'Test all'}</span>
                  </button>
                )}
              </div>

              {/* Effort Selector inside dropdown */}
              {onEffortChange && (
                <div className="px-3.5 py-2.5 bg-stone-50/70 dark:bg-stone-900/50 border-b border-stone-100 dark:border-stone-800">
                  <div className="flex items-center justify-between mb-1.5 text-[11px]">
                    <span className="font-medium text-stone-700 dark:text-stone-300 flex items-center gap-1.5">
                      <Sliders className="w-3 h-3 text-amber-500" />
                      Reasoning Effort
                    </span>
                    <span className="text-stone-400 capitalize">{effort}</span>
                  </div>
                  <div className="grid grid-cols-4 gap-1">
                    {EFFORT_OPTIONS.map(opt => (
                      <button
                        key={opt.level}
                        type="button"
                        onClick={() => onEffortChange(opt.level)}
                        className={`py-1 text-[11px] rounded-md font-medium transition-all capitalize ${
                          effort === opt.level
                            ? 'bg-amber-400 text-stone-950 font-semibold shadow-xs'
                            : 'bg-white dark:bg-stone-800 text-stone-600 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-700'
                        }`}
                      >
                        {opt.level}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Models List with latency displayed inside */}
              <div className="max-h-64 overflow-y-auto p-1.5 space-y-0.5">
                {sortedModels.map(m => {
                  const isSelected = m.id === selectedModel;
                  const isOnline = m.status === 'online';

                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => {
                        onSelectModel?.(m.id);
                        setIsDropdownOpen(false);
                      }}
                      className={`w-full flex items-center justify-between px-2.5 py-2 rounded-xl text-left transition-colors cursor-pointer ${
                        isSelected
                          ? 'bg-amber-500/10 dark:bg-amber-400/10 text-stone-900 dark:text-stone-100 font-medium'
                          : 'hover:bg-stone-100 dark:hover:bg-stone-800/60 text-stone-700 dark:text-stone-300'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0 flex-1 pr-2">
                        <span
                          className={`w-2 h-2 rounded-full shrink-0 ${
                            isOnline
                              ? 'bg-emerald-500'
                              : m.status === 'rate_limited' || m.status === 'timeout' || m.status === 'server_error'
                              ? 'bg-amber-400'
                              : m.status === 'checking'
                              ? 'bg-amber-300 animate-ping'
                              : 'bg-rose-500'
                          }`}
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <span className="truncate font-medium text-xs text-stone-900 dark:text-stone-100">
                              {m.name}
                            </span>
                            {isSelected && <Check className="w-3.5 h-3.5 text-amber-500 shrink-0" />}
                          </div>
                          <span className="block truncate text-[10px] text-stone-400 font-mono">
                            {m.id}
                          </span>
                        </div>
                      </div>

                      {/* Latency and status badge inside dropdown */}
                      <div className="text-right shrink-0">
                        {isOnline ? (
                          <span className="text-[11px] font-mono font-medium text-emerald-600 dark:text-emerald-400">
                            {m.latencyMs ? `${m.latencyMs}ms` : 'online'}
                          </span>
                        ) : m.status === 'rate_limited' ? (
                          <span className="text-[10px] font-medium text-amber-600 dark:text-amber-400">
                            Rate limited
                          </span>
                        ) : m.status === 'timeout' ? (
                          <span className="text-[10px] font-medium text-amber-600 dark:text-amber-400">
                            Timeout
                          </span>
                        ) : m.status === 'server_error' ? (
                          <span className="text-[10px] font-medium text-amber-600 dark:text-amber-400">
                            Server busy
                          </span>
                        ) : m.status === 'unauthorized' ? (
                          <span className="text-[10px] font-medium text-rose-500">
                            Auth error
                          </span>
                        ) : (
                          <span className="text-[10px] text-stone-400">
                            {m.error || 'offline'}
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Right Section: Mobile-first decluttered chrome */}
      <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
        {/* Mobile 1-tap New Chat (Prominent on mobile, visible on desktop too) */}
        {onNewChat && (
          <button
            type="button"
            onClick={onNewChat}
            className="w-8 h-8 flex items-center justify-center rounded-xl bg-amber-400 text-stone-950 hover:bg-amber-300 active:scale-95 transition-all shadow-xs cursor-pointer shrink-0"
            title="Start new chat"
            aria-label="Start new chat"
          >
            <PenSquare className="w-4 h-4 stroke-[2.2]" />
          </button>
        )}

        {/* Desktop-only secondary controls: Show Work Toggle */}
        {onToggleShowWork && (
          <button
            type="button"
            onClick={onToggleShowWork}
            className={`hidden sm:flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-medium transition-all cursor-pointer ${
              showWork
                ? 'bg-amber-400/20 text-stone-900 dark:text-stone-100 border border-amber-400/50 shadow-2xs'
                : 'text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 border border-transparent'
            }`}
            title="Toggle Live AI Activity (Show Work)"
          >
            <Activity className={`w-3.5 h-3.5 ${showWork ? 'text-amber-500' : 'text-stone-400'}`} />
            <span>Show Work</span>
          </button>
        )}

        {/* Desktop-only: Share Button */}
        <button
          type="button"
          onClick={handleShareClick}
          className="hidden sm:flex w-8 h-8 items-center justify-center rounded-xl text-stone-500 hover:text-stone-800 dark:hover:text-stone-200 hover:bg-stone-200/50 dark:hover:bg-stone-800/50 active:scale-95 transition-all cursor-pointer relative"
          title="Share chat"
          aria-label="Share chat"
        >
          <Share2 className="w-4 h-4" />
          {shareToast && (
            <span className="absolute top-full right-0 mt-1 px-2 py-0.5 rounded-md bg-stone-900 text-white text-[10px] shadow-md whitespace-nowrap z-50">
              Link copied!
            </span>
          )}
        </button>

        {/* Desktop-only: Theme Toggle */}
        <button
          type="button"
          onClick={onToggleDark}
          className="hidden sm:flex w-8 h-8 items-center justify-center rounded-xl text-stone-500 hover:text-stone-800 dark:hover:text-stone-200 hover:bg-stone-200/50 dark:hover:bg-stone-800/50 active:scale-95 transition-all cursor-pointer"
          title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
          aria-label="Toggle theme"
        >
          {isDark ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4 text-stone-600" />}
        </button>

        {/* Desktop-only: User Avatar */}
        <div className="hidden sm:flex w-7 h-7 rounded-full bg-amber-400/20 text-amber-800 dark:text-amber-300 border border-amber-400/40 items-center justify-center font-semibold text-xs shrink-0 overflow-hidden">
          {user?.photoURL ? (
            <img src={user.photoURL} alt="Avatar" className="w-full h-full object-cover" />
          ) : (
            <span>{(user?.displayName || 'U')[0].toUpperCase()}</span>
          )}
        </div>
      </div>
    </header>
  );
};
