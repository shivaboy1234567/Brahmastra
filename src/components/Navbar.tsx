import React, { useState } from 'react';
import {
  Menu,
  Moon,
  Sun,
  Share2,
  Activity,
  PenSquare,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { ModelOption, ModelStatus, EffortLevel } from '../types/chat.ts';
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
  selectedModel = DEFAULT_MODEL_ID,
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
  const [shareToast, setShareToast] = useState(false);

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
    <header className="h-14 bg-[#FBFBFA]/95 dark:bg-[#141416]/95 backdrop-blur-md px-3 sm:px-4 flex items-center justify-between gap-2 sm:gap-3 sticky top-0 z-30 select-none border-b border-stone-200/75 dark:border-stone-800/80 pt-safe shrink-0">
      {/* Left Section: Sidebar Toggle & Searchable Model Selector */}
      <div className="flex items-center gap-2 min-w-0">
        {showSidebarToggle && (
          <button
            type="button"
            onClick={onToggleSidebar}
            className="w-9 h-9 min-w-[36px] min-h-[36px] flex items-center justify-center rounded-xl hover:bg-stone-200/60 dark:hover:bg-stone-800/70 active:scale-95 text-stone-600 dark:text-stone-300 transition-colors cursor-pointer"
            aria-label="Open sidebar"
          >
            <Menu className="w-5 h-5" />
          </button>
        )}

        <ModelSelector
          selectedModel={selectedModel}
          onSelectModel={onSelectModel}
          availableModels={availableModels}
          modelsHealth={modelsHealth}
          onRecheckModels={onRecheckModels}
          isTestingModels={isTestingModels}
          effort={effort}
          onEffortChange={onEffortChange}
        />
      </div>

      {/* Right Section: Primary New Chat + Desktop Utility Controls */}
      <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
        {onNewChat && (
          <button
            type="button"
            onClick={onNewChat}
            className="h-9 px-2.5 sm:px-3 flex items-center justify-center gap-1.5 rounded-xl bg-amber-400 text-stone-950 hover:bg-amber-300 active:scale-95 transition-colors text-xs font-semibold cursor-pointer shrink-0 whitespace-nowrap"
            title="Start new chat"
            aria-label="Start new chat"
          >
            <PenSquare className="w-3.5 h-3.5 stroke-[2.2]" />
            <span className="hidden sm:inline">New chat</span>
          </button>
        )}

        {onToggleShowWork && (
          <button
            type="button"
            onClick={onToggleShowWork}
            className={`hidden sm:flex items-center gap-1.5 px-2.5 py-1.5 h-9 rounded-xl text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
              showWork
                ? 'bg-amber-400/15 text-stone-900 dark:text-stone-100 border border-amber-400/50'
                : 'text-stone-500 dark:text-stone-400 hover:text-stone-800 dark:hover:text-stone-200 border border-transparent hover:bg-stone-200/50 dark:hover:bg-stone-800/60'
            }`}
            title="Toggle Live AI Activity (Show Work)"
          >
            <Activity className={`w-3.5 h-3.5 ${showWork ? 'text-amber-500' : 'text-stone-400'}`} />
            <span>Show Work</span>
          </button>
        )}

        <button
          type="button"
          onClick={handleShareClick}
          className="hidden sm:flex w-9 h-9 items-center justify-center rounded-xl text-stone-500 hover:text-stone-900 dark:hover:text-stone-100 hover:bg-stone-200/60 dark:hover:bg-stone-800/60 transition-colors cursor-pointer relative"
          title="Share chat"
          aria-label="Share chat"
        >
          <Share2 className="w-4 h-4" />
          {shareToast && (
            <span className="absolute top-full right-0 mt-1.5 px-2.5 py-1 rounded-lg bg-stone-900 text-white text-[11px] shadow-md whitespace-nowrap z-50">
              Link copied
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={onToggleDark}
          className="hidden sm:flex w-9 h-9 items-center justify-center rounded-xl text-stone-500 hover:text-stone-900 dark:hover:text-stone-100 hover:bg-stone-200/60 dark:hover:bg-stone-800/60 transition-colors cursor-pointer"
          title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
          aria-label="Toggle theme"
        >
          {isDark ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4 text-stone-600" />}
        </button>

        <div className="hidden sm:flex w-8 h-8 rounded-full bg-amber-400/20 text-amber-900 dark:text-amber-300 border border-amber-400/40 items-center justify-center font-semibold text-xs shrink-0 overflow-hidden">
          {user?.photoURL ? (
            <img src={user.photoURL} alt="User avatar" referrerPolicy="no-referrer" className="w-full h-full object-cover" />
          ) : (
            <span>{(user?.displayName || 'U')[0].toUpperCase()}</span>
          )}
        </div>
      </div>
    </header>
  );
};
