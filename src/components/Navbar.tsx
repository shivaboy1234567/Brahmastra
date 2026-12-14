import React, { useEffect, useRef, useState } from 'react';
import {
  Activity,
  Check,
  LogOut,
  Menu,
  Moon,
  Share2,
  Sun,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import {
  DiagnosticsProgress,
  EffortLevel,
  ModelOption,
  ModelStatus,
} from '../types/chat.ts';
import { DEFAULT_MODEL_ID } from '../lib/models/catalog.ts';
import { ModelSelector } from './ModelSelector.tsx';

interface NavbarProps {
  onToggleSidebar?: () => void;
  isDark: boolean;
  onToggleDark: () => void;
  showSidebarToggle?: boolean;
  selectedModel?: string;
  onSelectModel?: (model: string) => void;
  availableModels?: ModelOption[];
  modelsHealth?: ModelStatus[];
  diagnosticsProgress?: DiagnosticsProgress | null;
  onRecheckModels?: () => void;
  onRetryModel?: (modelId: string) => void;
  retryingModelIds?: Record<string, boolean>;
  isTestingModels?: boolean;
  effort?: EffortLevel;
  onEffortChange?: (effort: EffortLevel) => void;
  onShareChat?: () => void;
  hasActiveConversation?: boolean;
  showWork?: boolean;
  onToggleShowWork?: () => void;
}

export const Navbar: React.FC<NavbarProps> = ({
  onToggleSidebar,
  isDark,
  onToggleDark,
  showSidebarToggle = true,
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
  onShareChat,
  hasActiveConversation = false,
  showWork = true,
  onToggleShowWork,
}) => {
  const { user, logout } = useAuth();
  const [shareToast, setShareToast] = useState(false);
  const [isProfileOpen, setIsProfileOpen] = useState(false);
  const profileRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (profileRef.current && !profileRef.current.contains(e.target as Node)) {
        setIsProfileOpen(false);
      }
    }
    function handleEscape(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setIsProfileOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, []);

  const handleShareClick = () => {
    if (onShareChat) {
      onShareChat();
    } else {
      navigator.clipboard.writeText(window.location.href);
    }
    setShareToast(true);
    setTimeout(() => setShareToast(false), 2000);
  };

  return (
    <header className="h-14 bg-[#FAF9F6]/90 dark:bg-[#141416]/90 backdrop-blur-sm px-3 sm:px-5 flex items-center justify-between gap-2 sm:gap-4 sticky top-0 z-30 select-none border-b border-[var(--border-hairline)] pt-safe shrink-0">
      {/* Left: Sidebar Toggle (Mobile/Drawer) + Model Selector */}
      <div className="flex items-center gap-2 min-w-0">
        {showSidebarToggle && (
          <button
            type="button"
            onClick={onToggleSidebar}
            className="md:hidden w-9 h-9 min-w-[36px] min-h-[36px] flex items-center justify-center rounded-[10px] hover:bg-black/[0.05] dark:hover:bg-white/[0.06] text-[#5C5C57] dark:text-[#A4A4A0] hover:text-[#18181A] dark:hover:text-[#F3F3F0] transition-colors cursor-pointer"
            aria-label="Open sidebar"
          >
            <Menu className="w-[18px] h-[18px]" />
          </button>
        )}

        <ModelSelector
          selectedModel={selectedModel}
          onSelectModel={onSelectModel}
          availableModels={availableModels}
          modelsHealth={modelsHealth}
          diagnosticsProgress={diagnosticsProgress}
          onRecheckModels={onRecheckModels}
          onRetryModel={onRetryModel}
          retryingModelIds={retryingModelIds}
          isTestingModels={isTestingModels}
          effort={effort}
          onEffortChange={onEffortChange}
        />
      </div>

      {/* Right: Show Work (when active), Share (when conversation exists), Theme, Profile */}
      <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
        {hasActiveConversation && onToggleShowWork && (
          <button
            type="button"
            onClick={onToggleShowWork}
            className={`hidden sm:flex items-center gap-1.5 px-2.5 h-8 rounded-[10px] text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
              showWork
                ? 'bg-black/[0.05] dark:bg-white/[0.07] text-[#18181A] dark:text-[#F3F3F0]'
                : 'text-[#8A8A84] dark:text-[#777A80] hover:text-[#18181A] dark:hover:text-[#F3F3F0] hover:bg-black/[0.04] dark:hover:bg-white/[0.05]'
            }`}
            title="Toggle Show Work timeline"
            aria-pressed={showWork}
          >
            <Activity
              className={`w-4 h-4 ${
                showWork ? 'text-[#F5B82E]' : 'text-[#8A8A84] dark:text-[#777A80]'
              }`}
            />
            <span>Show Work</span>
          </button>
        )}

        {hasActiveConversation && (
          <button
            type="button"
            onClick={handleShareClick}
            className="w-8 h-8 flex items-center justify-center rounded-[10px] text-[#5C5C57] dark:text-[#A4A4A0] hover:text-[#18181A] dark:hover:text-[#F3F3F0] hover:bg-black/[0.05] dark:hover:bg-white/[0.06] transition-colors cursor-pointer relative"
            title="Share conversation"
            aria-label="Share conversation"
          >
            {shareToast ? (
              <Check className="w-4 h-4 text-emerald-500" />
            ) : (
              <Share2 className="w-4 h-4" />
            )}
          </button>
        )}

        <button
          type="button"
          onClick={onToggleDark}
          className="hidden sm:flex w-8 h-8 items-center justify-center rounded-[10px] text-[#5C5C57] dark:text-[#A4A4A0] hover:text-[#18181A] dark:hover:text-[#F3F3F0] hover:bg-black/[0.05] dark:hover:bg-white/[0.06] transition-colors cursor-pointer"
          title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
          aria-label="Toggle theme"
        >
          {isDark ? (
            <Sun className="w-4 h-4 text-[#F5B82E]" />
          ) : (
            <Moon className="w-4 h-4" />
          )}
        </button>

        {/* Quiet Profile Trigger */}
        <div className="relative" ref={profileRef}>
          <button
            type="button"
            onClick={() => setIsProfileOpen(prev => !prev)}
            aria-expanded={isProfileOpen}
            aria-label="Account menu"
            className="w-8 h-8 rounded-full bg-[#F5B82E]/20 text-[#8F5E00] dark:text-[#F5B82E] border border-[#F5B82E]/35 flex items-center justify-center font-semibold text-xs shrink-0 overflow-hidden cursor-pointer hover:border-[#F5B82E]/70 transition-colors"
          >
            {user?.photoURL ? (
              <img
                src={user.photoURL}
                alt="User avatar"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            ) : (
              <span>{(user?.displayName || 'U')[0].toUpperCase()}</span>
            )}
          </button>

          {isProfileOpen && (
            <div className="absolute right-0 top-full mt-2 w-56 bm-popover border rounded-2xl shadow-xl p-1.5 z-50 text-xs space-y-0.5">
              <div className="px-2.5 py-2 border-b border-[var(--border-hairline)]">
                <p className="font-semibold text-[#18181A] dark:text-[#F3F3F0] truncate">
                  {user?.displayName || 'Brahmāstra User'}
                </p>
                {user?.email && (
                  <p className="text-[11px] text-[#8A8A84] dark:text-[#777A80] truncate">
                    {user.email}
                  </p>
                )}
              </div>

              <button
                type="button"
                onClick={() => {
                  onToggleDark();
                }}
                className="w-full flex items-center justify-between px-2.5 py-2 rounded-[10px] text-[#18181A] dark:text-[#F3F3F0] hover:bg-black/[0.04] dark:hover:bg-white/[0.05] cursor-pointer"
              >
                <span className="flex items-center gap-2">
                  {isDark ? <Sun className="w-3.5 h-3.5 text-[#F5B82E]" /> : <Moon className="w-3.5 h-3.5" />}
                  <span>Theme</span>
                </span>
                <span className="text-[11px] text-[#8A8A84] dark:text-[#777A80]">
                  {isDark ? 'Dark' : 'Light'}
                </span>
              </button>

              {onToggleShowWork && (
                <button
                  type="button"
                  onClick={() => onToggleShowWork()}
                  className="w-full flex items-center justify-between px-2.5 py-2 rounded-[10px] text-[#18181A] dark:text-[#F3F3F0] hover:bg-black/[0.04] dark:hover:bg-white/[0.05] cursor-pointer"
                >
                  <span className="flex items-center gap-2">
                    <Activity className={`w-3.5 h-3.5 ${showWork ? 'text-[#F5B82E]' : 'text-[#8A8A84]'}`} />
                    <span>Show Work</span>
                  </span>
                  <span className="text-[11px] text-[#8A8A84] dark:text-[#777A80]">
                    {showWork ? 'On' : 'Off'}
                  </span>
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  setIsProfileOpen(false);
                  logout();
                }}
                className="w-full flex items-center gap-2 px-2.5 py-2 rounded-[10px] text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Sign out</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
};
