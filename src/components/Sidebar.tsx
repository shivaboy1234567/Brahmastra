import React, { useState, useRef, useEffect } from 'react';
import {
  PenSquare,
  Search,
  Bookmark,
  Pin,
  Trash2,
  Edit2,
  Share2,
  Check,
  X,
  PanelLeftClose,
  PanelLeftOpen,
  LogOut,
  MessageSquare,
  Sun,
  Moon,
  Activity,
  Settings,
} from 'lucide-react';
import { Conversation } from '../types/chat.ts';
import { useAuth } from '../context/AuthContext.tsx';
import { BrandMark } from './BrandMark.tsx';

interface SidebarProps {
  conversations: Conversation[];
  activeConversationId: string | null;
  onSelectConversation: (id: string) => void;
  onNewChat: () => void;
  onDeleteConversation: (id: string) => void;
  onRenameConversation: (id: string, newTitle: string) => void;
  onTogglePinConversation?: (id: string) => void;
  isOpen: boolean;
  onClose: () => void;
  isCollapsed?: boolean;
  onToggleCollapse?: () => void;
  isDark?: boolean;
  onToggleDark?: () => void;
  showWork?: boolean;
  onToggleShowWork?: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  conversations,
  activeConversationId,
  onSelectConversation,
  onNewChat,
  onDeleteConversation,
  onRenameConversation,
  onTogglePinConversation,
  isOpen,
  onClose,
  isCollapsed = false,
  onToggleCollapse,
  isDark,
  onToggleDark,
  showWork,
  onToggleShowWork,
}) => {
  const { user, logout } = useAuth();
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [isSearchActive, setIsSearchActive] = useState(false);
  const [isProfileMenuOpen, setIsProfileMenuOpen] = useState(false);
  const [shareToastId, setShareToastId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'all' | 'library'>('all');

  const profileMenuRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (profileMenuRef.current && !profileMenuRef.current.contains(e.target as Node)) {
        setIsProfileMenuOpen(false);
      }
    }
    function handleEscape(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setIsProfileMenuOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, []);

  const handleStartEdit = (conv: Conversation, e: React.MouseEvent) => {
    e.stopPropagation();
    setEditingId(conv.id);
    setEditTitle(conv.title);
  };

  const handleSaveEdit = (id: string, e?: React.FormEvent) => {
    e?.preventDefault();
    e?.stopPropagation();
    if (editTitle.trim()) {
      onRenameConversation(id, editTitle.trim());
    }
    setEditingId(null);
  };

  const handleCancelEdit = (e: React.MouseEvent) => {
    e.stopPropagation();
    setEditingId(null);
  };

  const handleShare = (conv: Conversation, e: React.MouseEvent) => {
    e.stopPropagation();
    const textToShare = `Brahmāstra Chat: "${conv.title}"\n${window.location.origin}`;
    navigator.clipboard.writeText(textToShare);
    setShareToastId(conv.id);
    setTimeout(() => setShareToastId(null), 2000);
  };

  const filteredConversations = conversations.filter(c => {
    if (activeTab === 'library' && !c.pinned) return false;
    if (searchQuery.trim()) {
      return c.title.toLowerCase().includes(searchQuery.toLowerCase());
    }
    return true;
  });

  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const oneDayMs = 24 * 60 * 60 * 1000;
  const startOf7Days = startOfToday - 7 * oneDayMs;

  const groups: { title: string; items: Conversation[] }[] = [
    { title: 'Pinned', items: [] },
    { title: 'Today', items: [] },
    { title: 'Previous 7 days', items: [] },
    { title: 'Older', items: [] },
  ];

  filteredConversations.forEach(c => {
    if (c.pinned && activeTab !== 'library') {
      groups[0].items.push(c);
      return;
    }
    const t = new Date(c.updatedAt || c.createdAt).getTime();
    if (t >= startOfToday) {
      groups[1].items.push(c);
    } else if (t >= startOf7Days) {
      groups[2].items.push(c);
    } else {
      groups[3].items.push(c);
    }
  });

  const activeGroups = groups.filter(g => g.items.length > 0);
  const pinnedCount = conversations.filter(c => c.pinned).length;

  return (
    <>
      {/* Mobile Backdrop */}
      {isOpen && (
        <div
          className="fixed inset-0 bg-black/35 dark:bg-black/65 z-40 md:hidden backdrop-blur-[2px] transition-opacity"
          onClick={onClose}
        />
      )}

      {/* Sidebar Container (~250px desktop width) */}
      <aside
        aria-label="Conversation sidebar"
        className={`fixed md:static inset-y-0 left-0 z-50 bm-sidebar border-r flex flex-col transition-[width,transform] duration-200 ease-out shrink-0 select-none shadow-xl md:shadow-none ${
          isOpen ? 'translate-x-0 w-[264px]' : '-translate-x-full md:translate-x-0'
        } ${isCollapsed ? 'md:w-[58px]' : 'md:w-[250px]'}`}
      >
        {/* Brand Area & Primary Navigation */}
        <div className="px-2.5 pt-2.5 pb-2 border-b border-[var(--border-hairline)] flex flex-col gap-1 pt-safe">
          <div className={`flex items-center h-9 px-1.5 ${isCollapsed ? 'justify-center' : 'justify-between'}`}>
            {!isCollapsed && (
              <div className="flex items-center gap-2 min-w-0">
                <BrandMark className="w-5 h-5 shrink-0" />
                <span className="text-[13px] font-semibold tracking-tight text-[#18181A] dark:text-[#F3F3F0] truncate">
                  Brahmāstra
                </span>
              </div>
            )}

            {onToggleCollapse && (
              <button
                type="button"
                onClick={onToggleCollapse}
                className="hidden md:flex w-7 h-7 items-center justify-center rounded-[10px] text-[#8A8A84] dark:text-[#777A80] hover:text-[#18181A] dark:hover:text-[#F3F3F0] hover:bg-black/[0.05] dark:hover:bg-white/[0.06] transition-colors cursor-pointer"
                title={isCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
                aria-label={isCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              >
                {isCollapsed ? (
                  <PanelLeftOpen className="w-4 h-4" />
                ) : (
                  <PanelLeftClose className="w-4 h-4" />
                )}
              </button>
            )}

            <button
              type="button"
              onClick={onClose}
              className="md:hidden w-8 h-8 flex items-center justify-center rounded-[10px] text-[#5C5C57] dark:text-[#A4A4A0] hover:text-[#18181A] dark:hover:text-[#F3F3F0] hover:bg-black/[0.05] dark:hover:bg-white/[0.06] cursor-pointer ml-auto"
              aria-label="Close sidebar"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Quiet Navigation Rows */}
          <button
            type="button"
            onClick={() => {
              onNewChat();
              if (window.innerWidth < 768) onClose();
            }}
            className={`w-full flex items-center gap-2.5 px-2.5 h-8 rounded-[10px] text-[13px] font-medium text-[#18181A] dark:text-[#F3F3F0] hover:bg-black/[0.045] dark:hover:bg-white/[0.05] transition-colors cursor-pointer ${
              isCollapsed ? 'justify-center px-0' : ''
            }`}
            title="New chat"
          >
            <PenSquare className="w-4 h-4 text-[#5C5C57] dark:text-[#A4A4A0] shrink-0" />
            {!isCollapsed && <span className="truncate">New chat</span>}
          </button>

          {!isCollapsed && (
            <>
              <button
                type="button"
                onClick={() => {
                  setIsSearchActive(prev => !prev);
                  setTimeout(() => searchInputRef.current?.focus(), 40);
                }}
                className={`w-full flex items-center justify-between px-2.5 h-8 rounded-[10px] text-[13px] transition-colors cursor-pointer ${
                  isSearchActive || searchQuery
                    ? 'bg-black/[0.05] dark:bg-white/[0.06] text-[#18181A] dark:text-[#F3F3F0] font-medium'
                    : 'text-[#5C5C57] dark:text-[#A4A4A0] hover:bg-black/[0.04] dark:hover:bg-white/[0.04] hover:text-[#18181A] dark:hover:text-[#F3F3F0]'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <Search className="w-4 h-4 shrink-0" />
                  <span className="truncate">Search chats</span>
                </div>
                {searchQuery && (
                  <span
                    onClick={e => {
                      e.stopPropagation();
                      setSearchQuery('');
                      setIsSearchActive(false);
                    }}
                    className="text-[11px] text-[#8A8A84] dark:text-[#777A80] hover:text-[#18181A] dark:hover:text-[#F3F3F0]"
                  >
                    Clear
                  </span>
                )}
              </button>

              {isSearchActive && (
                <div className="px-0.5 py-0.5">
                  <input
                    ref={searchInputRef}
                    type="text"
                    placeholder="Filter conversations…"
                    value={searchQuery}
                    onChange={e => setSearchQuery(e.target.value)}
                    className="w-full text-base sm:text-xs px-2.5 py-1.5 rounded-[10px] bg-white dark:bg-[#1D1F22] border border-[var(--border-hairline)] text-[#18181A] dark:text-[#F3F3F0] placeholder-[#8A8A84] dark:placeholder-[#777A80] focus:outline-hidden focus:border-[#F5B82E]"
                  />
                </div>
              )}

              <button
                type="button"
                onClick={() => setActiveTab(prev => (prev === 'library' ? 'all' : 'library'))}
                className={`w-full flex items-center justify-between px-2.5 h-8 rounded-[10px] text-[13px] transition-colors cursor-pointer ${
                  activeTab === 'library'
                    ? 'bg-white dark:bg-[#24262A] text-[#18181A] dark:text-[#F3F3F0] font-medium border border-[var(--border-hairline)]'
                    : 'text-[#5C5C57] dark:text-[#A4A4A0] hover:bg-black/[0.04] dark:hover:bg-white/[0.04] hover:text-[#18181A] dark:hover:text-[#F3F3F0] border border-transparent'
                }`}
                title="View pinned chats"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <Bookmark className={`w-4 h-4 shrink-0 ${activeTab === 'library' ? 'text-[#F5B82E]' : ''}`} />
                  <span className="truncate">Pinned library</span>
                </div>
                {pinnedCount > 0 && (
                  <span className="text-[11px] tabular-nums text-[#8A8A84] dark:text-[#777A80]">
                    {pinnedCount}
                  </span>
                )}
              </button>
            </>
          )}
        </div>

        {/* Collapsed Rail View */}
        {isCollapsed ? (
          <div className="flex-1 flex flex-col items-center py-2.5 gap-1.5 overflow-y-auto">
            <button
              type="button"
              onClick={() => {
                onToggleCollapse?.();
                setIsSearchActive(true);
                setTimeout(() => searchInputRef.current?.focus(), 60);
              }}
              className="w-9 h-9 rounded-[10px] flex items-center justify-center text-[#5C5C57] dark:text-[#A4A4A0] hover:text-[#18181A] dark:hover:text-[#F3F3F0] hover:bg-black/[0.05] dark:hover:bg-white/[0.06] cursor-pointer"
              title="Search chats"
              aria-label="Search chats"
            >
              <Search className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveTab('library');
                onToggleCollapse?.();
              }}
              className="w-9 h-9 rounded-[10px] flex items-center justify-center text-[#5C5C57] dark:text-[#A4A4A0] hover:text-[#18181A] dark:hover:text-[#F3F3F0] hover:bg-black/[0.05] dark:hover:bg-white/[0.06] cursor-pointer"
              title="Pinned library"
              aria-label="Pinned library"
            >
              <Bookmark className="w-4 h-4" />
            </button>

            {conversations.length > 0 && (
              <div className="w-5 h-px bg-[var(--border-hairline)] my-1" />
            )}

            {conversations.slice(0, 8).map(conv => (
              <button
                key={conv.id}
                type="button"
                onClick={() => onSelectConversation(conv.id)}
                className={`w-9 h-9 rounded-[10px] flex items-center justify-center transition-colors cursor-pointer ${
                  conv.id === activeConversationId
                    ? 'bg-white dark:bg-[#24262A] text-[#18181A] dark:text-[#F3F3F0] border border-[var(--border-hairline)]'
                    : 'text-[#8A8A84] dark:text-[#777A80] hover:text-[#18181A] dark:hover:text-[#F3F3F0] hover:bg-black/[0.04] dark:hover:bg-white/[0.05]'
                }`}
                title={conv.title}
                aria-label={conv.title}
              >
                <MessageSquare className="w-4 h-4" />
              </button>
            ))}
          </div>
        ) : (
          /* Full Conversation History */
          <div className="flex-1 overflow-y-auto px-2 py-2.5 space-y-4">
            {activeGroups.length === 0 ? (
              <div className="px-3 py-6 text-center text-xs text-[#8A8A84] dark:text-[#777A80] leading-relaxed">
                {activeTab === 'library'
                  ? 'No pinned conversations yet.'
                  : searchQuery
                  ? 'No matching conversations.'
                  : 'No conversations yet.'}
              </div>
            ) : (
              activeGroups.map(group => (
                <div key={group.title} className="space-y-0.5">
                  <div className="px-2.5 pb-1 text-[11px] font-medium text-[#8A8A84] dark:text-[#777A80]">
                    {group.title}
                  </div>

                  {group.items.map(conv => {
                    const isActive = conv.id === activeConversationId;
                    const isEditing = editingId === conv.id;

                    return (
                      <div
                        key={conv.id}
                        onClick={() => {
                          onSelectConversation(conv.id);
                          if (window.innerWidth < 768) onClose();
                        }}
                        className={`group relative flex items-center justify-between px-2.5 h-8 rounded-[10px] text-[13px] cursor-pointer transition-colors border ${
                          isActive
                            ? 'bg-white dark:bg-[#24262A] border-[var(--border-hairline)] text-[#18181A] dark:text-[#F3F3F0] font-medium'
                            : 'border-transparent text-[#5C5C57] dark:text-[#A4A4A0] hover:bg-black/[0.04] dark:hover:bg-white/[0.04] hover:text-[#18181A] dark:hover:text-[#F3F3F0]'
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0 flex-1 mr-1">
                          {conv.pinned && (
                            <Pin className="w-3 h-3 text-[#F5B82E] shrink-0 fill-current" />
                          )}
                          {isEditing ? (
                            <form
                              onSubmit={e => handleSaveEdit(conv.id, e)}
                              className="flex items-center gap-1 flex-1"
                              onClick={e => e.stopPropagation()}
                            >
                              <input
                                type="text"
                                value={editTitle}
                                onChange={e => setEditTitle(e.target.value)}
                                autoFocus
                                className="w-full bg-white dark:bg-[#1D1F22] px-1.5 py-0.5 rounded border border-[var(--border-strong)] text-xs text-[#18181A] dark:text-[#F3F3F0] focus:outline-hidden"
                              />
                              <button
                                type="submit"
                                className="p-0.5 text-[#5C5C57] hover:text-emerald-600 dark:text-[#A4A4A0] cursor-pointer"
                                aria-label="Save title"
                              >
                                <Check className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={handleCancelEdit}
                                className="p-0.5 text-[#5C5C57] hover:text-rose-500 dark:text-[#A4A4A0] cursor-pointer"
                                aria-label="Cancel rename"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </form>
                          ) : (
                            <span className="truncate">{conv.title}</span>
                          )}
                        </div>

                        {!isEditing && (
                          <div className="flex md:hidden md:group-hover:flex items-center gap-0.5 shrink-0 pl-1">
                            {onTogglePinConversation && (
                              <button
                                type="button"
                                onClick={e => {
                                  e.stopPropagation();
                                  onTogglePinConversation(conv.id);
                                }}
                                className={`p-1 rounded-md hover:bg-black/[0.06] dark:hover:bg-white/[0.08] transition-colors cursor-pointer ${
                                  conv.pinned
                                    ? 'text-[#F5B82E]'
                                    : 'text-[#8A8A84] dark:text-[#777A80] hover:text-[#18181A] dark:hover:text-[#F3F3F0]'
                                }`}
                                title={conv.pinned ? 'Unpin chat' : 'Pin chat'}
                                aria-label={conv.pinned ? 'Unpin chat' : 'Pin chat'}
                              >
                                <Pin className="w-3.5 h-3.5" />
                              </button>
                            )}

                            <button
                              type="button"
                              onClick={e => handleShare(conv, e)}
                              className="p-1 rounded-md text-[#8A8A84] dark:text-[#777A80] hover:text-[#18181A] dark:hover:text-[#F3F3F0] hover:bg-black/[0.06] dark:hover:bg-white/[0.08] transition-colors cursor-pointer"
                              title="Share conversation"
                              aria-label="Share conversation"
                            >
                              {shareToastId === conv.id ? (
                                <Check className="w-3.5 h-3.5 text-emerald-500" />
                              ) : (
                                <Share2 className="w-3.5 h-3.5" />
                              )}
                            </button>

                            <button
                              type="button"
                              onClick={e => handleStartEdit(conv, e)}
                              className="p-1 rounded-md text-[#8A8A84] dark:text-[#777A80] hover:text-[#18181A] dark:hover:text-[#F3F3F0] hover:bg-black/[0.06] dark:hover:bg-white/[0.08] transition-colors cursor-pointer"
                              title="Rename chat"
                              aria-label="Rename chat"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>

                            <button
                              type="button"
                              onClick={e => {
                                e.stopPropagation();
                                onDeleteConversation(conv.id);
                              }}
                              className="p-1 rounded-md text-[#8A8A84] dark:text-[#777A80] hover:text-rose-600 dark:hover:text-rose-400 hover:bg-black/[0.06] dark:hover:bg-white/[0.08] transition-colors cursor-pointer"
                              title="Delete chat"
                              aria-label="Delete chat"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              ))
            )}
          </div>
        )}

        {/* Bottom: User Profile & Settings */}
        <div
          ref={profileMenuRef}
          className="relative p-2 border-t border-[var(--border-hairline)] pb-safe"
        >
          {isProfileMenuOpen && (
            <div className="absolute bottom-full left-2 right-2 mb-2 bm-popover border rounded-2xl shadow-xl p-1.5 z-50 text-xs space-y-0.5">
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

              {onToggleDark && (
                <button
                  type="button"
                  onClick={() => onToggleDark()}
                  className="w-full flex items-center justify-between px-2.5 py-2 text-[#18181A] dark:text-[#F3F3F0] hover:bg-black/[0.04] dark:hover:bg-white/[0.05] rounded-[10px] cursor-pointer"
                >
                  <div className="flex items-center gap-2">
                    {isDark ? (
                      <Sun className="w-4 h-4 text-[#F5B82E]" />
                    ) : (
                      <Moon className="w-4 h-4 text-[#5C5C57]" />
                    )}
                    <span>Appearance</span>
                  </div>
                  <span className="text-[11px] text-[#8A8A84] dark:text-[#777A80]">
                    {isDark ? 'Dark' : 'Light'}
                  </span>
                </button>
              )}

              {onToggleShowWork && (
                <button
                  type="button"
                  onClick={() => onToggleShowWork()}
                  className="w-full flex items-center justify-between px-2.5 py-2 text-[#18181A] dark:text-[#F3F3F0] hover:bg-black/[0.04] dark:hover:bg-white/[0.05] rounded-[10px] cursor-pointer"
                >
                  <div className="flex items-center gap-2">
                    <Activity
                      className={`w-4 h-4 ${showWork ? 'text-[#F5B82E]' : 'text-[#8A8A84] dark:text-[#777A80]'}`}
                    />
                    <span>Show Work</span>
                  </div>
                  <span className="text-[11px] text-[#8A8A84] dark:text-[#777A80]">
                    {showWork ? 'On' : 'Off'}
                  </span>
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  setIsProfileMenuOpen(false);
                  logout();
                }}
                className="w-full flex items-center gap-2 px-2.5 py-2 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 rounded-[10px] transition-colors cursor-pointer text-left"
              >
                <LogOut className="w-4 h-4" />
                <span>Sign out</span>
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={() => setIsProfileMenuOpen(prev => !prev)}
            className={`w-full flex items-center gap-2.5 p-1.5 rounded-[11px] hover:bg-black/[0.045] dark:hover:bg-white/[0.05] transition-colors cursor-pointer ${
              isCollapsed ? 'justify-center' : ''
            }`}
            aria-expanded={isProfileMenuOpen}
            aria-label="User profile and settings"
          >
            <div className="w-7 h-7 rounded-full bg-[#F5B82E]/20 text-[#8F5E00] dark:text-[#F5B82E] border border-[#F5B82E]/35 flex items-center justify-center font-semibold text-xs shrink-0 overflow-hidden">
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
            </div>
            {!isCollapsed && (
              <>
                <div className="flex-1 min-w-0 text-left">
                  <div className="text-xs font-medium text-[#18181A] dark:text-[#F3F3F0] truncate">
                    {user?.displayName || 'Brahmāstra User'}
                  </div>
                </div>
                <Settings className="w-4 h-4 text-[#8A8A84] dark:text-[#777A80] shrink-0" />
              </>
            )}
          </button>
        </div>
      </aside>
    </>
  );
};
