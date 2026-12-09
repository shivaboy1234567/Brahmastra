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
  ChevronRight,
  ChevronLeft,
  LogOut,
  Sparkles,
  MessageSquare,
  Sun,
  Moon,
  Activity,
} from 'lucide-react';
import { Conversation } from '../types/chat.ts';
import { useAuth } from '../context/AuthContext.tsx';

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

  // Close profile menu on outside click
  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (profileMenuRef.current && !profileMenuRef.current.contains(e.target as Node)) {
        setIsProfileMenuOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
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

  // Filter conversations
  const filteredConversations = conversations.filter(c => {
    if (activeTab === 'library' && !c.pinned) return false;
    if (searchQuery.trim()) {
      return c.title.toLowerCase().includes(searchQuery.toLowerCase());
    }
    return true;
  });

  // Group conversations by relative time
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const oneDayMs = 24 * 60 * 60 * 1000;
  const startOfYesterday = startOfToday - oneDayMs;
  const startOf7Days = startOfToday - 6 * oneDayMs;

  const groups: { title: string; items: Conversation[] }[] = [
    { title: 'Pinned', items: [] },
    { title: 'Today', items: [] },
    { title: 'Yesterday', items: [] },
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
    } else if (t >= startOfYesterday) {
      groups[2].items.push(c);
    } else if (t >= startOf7Days) {
      groups[3].items.push(c);
    } else {
      groups[4].items.push(c);
    }
  });

  const activeGroups = groups.filter(g => g.items.length > 0);

  return (
    <>
      {/* Mobile Backdrop */}
      {isOpen && (
        <div
          className="fixed inset-0 bg-stone-900/30 dark:bg-black/60 z-40 md:hidden backdrop-blur-xs transition-opacity"
          onClick={onClose}
        />
      )}

      {/* Sidebar Container */}
      <aside
        className={`fixed md:static inset-y-0 left-0 z-50 bg-[#F9F9F7] dark:bg-[#161618] border-r border-stone-200/70 dark:border-stone-800/70 flex flex-col transition-all duration-200 ease-in-out shrink-0 select-none shadow-xl md:shadow-none ${
          isOpen ? 'translate-x-0 w-[84vw] max-w-xs sm:w-64' : '-translate-x-full md:translate-x-0'
        } ${isCollapsed ? 'md:w-14' : 'md:w-64'}`}
      >
        {/* Top Action Rail: New Chat & Navigation */}
        <div className="p-2 border-b border-stone-200/50 dark:border-stone-800/50 flex flex-col gap-1 pt-safe">
          {/* Collapse rail toggle on desktop */}
          <div className="flex items-center justify-between px-1 py-1">
            {!isCollapsed ? (
              <span className="text-[11px] font-semibold tracking-wider uppercase text-stone-400 dark:text-stone-400">
                Brahmāstra
              </span>
            ) : null}
            {onToggleCollapse && (
              <button
                type="button"
                onClick={onToggleCollapse}
                className="hidden md:flex p-1 rounded-md text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 hover:bg-stone-200/50 dark:hover:bg-stone-800/50 transition-colors ml-auto cursor-pointer"
                title={isCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              >
                {isCollapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="md:hidden w-9 h-9 min-w-[36px] min-h-[36px] flex items-center justify-center rounded-xl text-stone-500 hover:text-stone-800 dark:hover:text-stone-100 hover:bg-stone-200/60 dark:hover:bg-stone-800/60 active:scale-95 cursor-pointer ml-auto"
              aria-label="Close sidebar"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* New Chat Row */}
          <button
            type="button"
            onClick={() => {
              onNewChat();
              if (window.innerWidth < 768) onClose();
            }}
            className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-sm text-stone-800 dark:text-stone-200 hover:bg-stone-200/60 dark:hover:bg-stone-800/60 transition-colors cursor-pointer group ${
              isCollapsed ? 'justify-center px-0' : ''
            }`}
            title="New chat"
          >
            <PenSquare className="w-4 h-4 text-amber-500 group-hover:scale-105 transition-transform shrink-0" />
            {!isCollapsed && <span className="font-medium">New chat</span>}
          </button>

          {/* Search Row */}
          {!isCollapsed && (
            <div className="space-y-1">
              <button
                type="button"
                onClick={() => {
                  setIsSearchActive(prev => !prev);
                  setTimeout(() => searchInputRef.current?.focus(), 50);
                }}
                className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs text-stone-600 dark:text-stone-400 hover:bg-stone-200/50 dark:hover:bg-stone-800/50 transition-colors cursor-pointer ${
                  isSearchActive || searchQuery ? 'bg-stone-200/50 dark:bg-stone-800/50 text-stone-900 dark:text-stone-100' : ''
                }`}
              >
                <div className="flex items-center gap-2">
                  <Search className="w-3.5 h-3.5 text-stone-400 shrink-0" />
                  <span>Search</span>
                </div>
                {searchQuery && (
                  <span
                    onClick={(e) => {
                      e.stopPropagation();
                      setSearchQuery('');
                      setIsSearchActive(false);
                    }}
                    className="text-[10px] text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 p-0.5"
                  >
                    Clear
                  </span>
                )}
              </button>

              {isSearchActive && (
                <div className="px-1 pb-1">
                  <input
                    ref={searchInputRef}
                    type="text"
                    placeholder="Search conversations..."
                    value={searchQuery}
                    onChange={e => setSearchQuery(e.target.value)}
                    className="w-full text-base sm:text-xs px-2.5 py-1.5 rounded-md bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-stone-100 placeholder-stone-400 focus:outline-hidden focus:ring-1 focus:ring-amber-400"
                  />
                </div>
              )}

              {/* Library Row */}
              <button
                type="button"
                onClick={() => setActiveTab(prev => (prev === 'library' ? 'all' : 'library'))}
                className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs transition-colors cursor-pointer ${
                  activeTab === 'library'
                    ? 'bg-amber-100/60 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200 font-semibold'
                    : 'text-stone-600 dark:text-stone-400 hover:bg-stone-200/50 dark:hover:bg-stone-800/50'
                }`}
                title="View pinned & saved chats"
              >
                <div className="flex items-center gap-2">
                  <Bookmark className="w-3.5 h-3.5 text-stone-400 shrink-0" />
                  <span>Library</span>
                </div>
                {conversations.filter(c => c.pinned).length > 0 && (
                  <span className="text-[10px] font-mono px-1.5 py-0.2 rounded-full bg-stone-200 dark:bg-stone-800 text-stone-600 dark:text-stone-400">
                    {conversations.filter(c => c.pinned).length}
                  </span>
                )}
              </button>
            </div>
          )}
        </div>

        {/* Collapsed Rail View */}
        {isCollapsed ? (
          <div className="flex-1 flex flex-col items-center py-3 gap-2 overflow-y-auto">
            <button
              type="button"
              onClick={() => onToggleCollapse?.()}
              className="p-2 rounded-lg text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 hover:bg-stone-200/60 dark:hover:bg-stone-800/60"
              title="Search chats"
            >
              <Search className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => onToggleCollapse?.()}
              className="p-2 rounded-lg text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 hover:bg-stone-200/60 dark:hover:bg-stone-800/60"
              title="Library"
            >
              <Bookmark className="w-4 h-4" />
            </button>
            <div className="w-6 h-px bg-stone-200 dark:bg-stone-800 my-1" />
            {conversations.slice(0, 8).map(conv => (
              <button
                key={conv.id}
                type="button"
                onClick={() => onSelectConversation(conv.id)}
                className={`w-8 h-8 rounded-lg flex items-center justify-center text-xs transition-colors ${
                  conv.id === activeConversationId
                    ? 'bg-amber-400/20 text-amber-800 dark:text-amber-300 font-bold border border-amber-400/40'
                    : 'text-stone-500 hover:bg-stone-200/60 dark:hover:bg-stone-800/60'
                }`}
                title={conv.title}
              >
                <MessageSquare className="w-3.5 h-3.5" />
              </button>
            ))}
          </div>
        ) : (
          /* Full Conversation History with Time Groups */
          <div className="flex-1 overflow-y-auto p-2 space-y-4">
            {activeGroups.length === 0 ? (
              <div className="px-3 py-6 text-center text-xs text-stone-400 dark:text-stone-400">
                {activeTab === 'library'
                  ? 'No pinned chats in Library yet. Hover over any chat and click the Pin icon to save.'
                  : searchQuery
                  ? 'No matching chats found.'
                  : 'No chats yet. Start a conversation.'}
              </div>
            ) : (
              activeGroups.map(group => (
                <div key={group.title} className="space-y-0.5">
                  <div className="px-2 py-1 text-[11px] font-medium text-stone-400 dark:text-stone-400">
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
                        className={`group relative flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs cursor-pointer transition-all ${
                          isActive
                            ? 'bg-stone-200/70 dark:bg-stone-800/90 text-stone-900 dark:text-stone-100 font-medium'
                            : 'text-stone-600 dark:text-stone-400 hover:bg-stone-200/40 dark:hover:bg-stone-800/40 hover:text-stone-900 dark:hover:text-stone-200'
                        }`}
                      >
                        {/* Active chat indicator: warm yellow bar on left */}
                        {isActive && (
                          <div className="absolute left-0 top-1.5 bottom-1.5 w-1 bg-amber-400 rounded-r-full" />
                        )}

                        <div className="flex items-center gap-2 min-w-0 flex-1 mr-1">
                          {conv.pinned && (
                            <Pin className="w-3 h-3 text-amber-500 shrink-0 fill-current" />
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
                                className="w-full bg-white dark:bg-stone-900 px-1.5 py-0.5 rounded border border-stone-300 dark:border-stone-700 text-xs text-stone-900 dark:text-stone-100 focus:outline-hidden"
                              />
                              <button
                                type="submit"
                                className="p-0.5 text-stone-700 hover:text-green-600 dark:text-stone-300"
                              >
                                <Check className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={handleCancelEdit}
                                className="p-0.5 text-stone-700 hover:text-red-500 dark:text-stone-300"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </form>
                          ) : (
                            <span className="truncate">{conv.title}</span>
                          )}
                        </div>

                        {/* Row actions: visible on mobile for direct tap, hover on desktop */}
                        {!isEditing && (
                          <div className="flex md:hidden md:group-hover:flex items-center gap-1 shrink-0 pl-1">
                            {/* Pin / Unpin */}
                            {onTogglePinConversation && (
                              <button
                                type="button"
                                onClick={e => {
                                  e.stopPropagation();
                                  onTogglePinConversation(conv.id);
                                }}
                                className={`p-1.5 min-w-[28px] min-h-[28px] flex items-center justify-center rounded hover:bg-stone-300/50 dark:hover:bg-stone-700/50 transition-colors ${
                                  conv.pinned ? 'text-amber-500 fill-current' : 'text-stone-400 hover:text-stone-700 dark:hover:text-stone-200'
                                }`}
                                title={conv.pinned ? 'Unpin chat' : 'Pin to top & Library'}
                              >
                                <Pin className="w-3.5 h-3.5" />
                              </button>
                            )}

                            {/* Share */}
                            <button
                              type="button"
                              onClick={e => handleShare(conv, e)}
                              className="p-1.5 min-w-[28px] min-h-[28px] flex items-center justify-center rounded text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 hover:bg-stone-300/50 dark:hover:bg-stone-700/50 transition-colors"
                              title="Share conversation"
                            >
                              {shareToastId === conv.id ? (
                                <Check className="w-3.5 h-3.5 text-green-500" />
                              ) : (
                                <Share2 className="w-3.5 h-3.5" />
                              )}
                            </button>

                            {/* Rename */}
                            <button
                              type="button"
                              onClick={e => handleStartEdit(conv, e)}
                              className="p-1.5 min-w-[28px] min-h-[28px] flex items-center justify-center rounded text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 hover:bg-stone-300/50 dark:hover:bg-stone-700/50 transition-colors"
                              title="Rename chat"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>

                            {/* Delete */}
                            <button
                              type="button"
                              onClick={e => {
                                e.stopPropagation();
                                onDeleteConversation(conv.id);
                              }}
                              className="p-1.5 min-w-[28px] min-h-[28px] flex items-center justify-center rounded text-stone-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-stone-300/50 dark:hover:bg-stone-700/50 transition-colors"
                              title="Delete chat"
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

        {/* Profile Block at Bottom */}
        <div
          ref={profileMenuRef}
          className="relative p-2 border-t border-stone-200/50 dark:border-stone-800/50 pb-safe"
        >
          {isProfileMenuOpen && (
            <div className="absolute bottom-full left-2 right-2 mb-2 bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-xl shadow-lg p-1.5 z-50 text-xs space-y-1">
              <div className="px-2 py-1.5 border-b border-stone-100 dark:border-stone-800">
                <p className="font-semibold text-stone-900 dark:text-stone-100 truncate">
                  {user?.displayName || 'Brahmāstra User'}
                </p>
                {user?.email && (
                  <p className="text-[11px] text-stone-400 truncate">
                    {user.email}
                  </p>
                )}
              </div>
              <div className="flex items-center gap-2 px-2 py-1.5 text-stone-600 dark:text-stone-400 rounded-lg">
                <Sparkles className="w-3.5 h-3.5 text-amber-500" />
                <span>NVIDIA NIM High-Speed Plan</span>
              </div>
              {onToggleDark && (
                <button
                  type="button"
                  onClick={() => {
                    onToggleDark();
                  }}
                  className="w-full flex items-center justify-between px-2 py-1.5 text-stone-700 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800 rounded-lg cursor-pointer"
                >
                  <div className="flex items-center gap-2">
                    {isDark ? <Sun className="w-3.5 h-3.5 text-amber-400" /> : <Moon className="w-3.5 h-3.5 text-stone-500" />}
                    <span>Theme</span>
                  </div>
                  <span className="text-[11px] text-stone-400 capitalize">{isDark ? 'Dark' : 'Light'}</span>
                </button>
              )}
              {onToggleShowWork && (
                <button
                  type="button"
                  onClick={() => {
                    onToggleShowWork();
                  }}
                  className="w-full flex items-center justify-between px-2 py-1.5 text-stone-700 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800 rounded-lg cursor-pointer"
                >
                  <div className="flex items-center gap-2">
                    <Activity className={`w-3.5 h-3.5 ${showWork ? 'text-amber-500' : 'text-stone-400'}`} />
                    <span>Live AI Activity</span>
                  </div>
                  <span className="text-[11px] text-stone-400">{showWork ? 'Enabled' : 'Hidden'}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setIsProfileMenuOpen(false);
                  logout();
                }}
                className="w-full flex items-center gap-2 px-2 py-1.5 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 rounded-lg transition-colors cursor-pointer text-left"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Sign out</span>
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={() => setIsProfileMenuOpen(prev => !prev)}
            className={`w-full flex items-center gap-2.5 p-1.5 rounded-lg hover:bg-stone-200/60 dark:hover:bg-stone-800/60 transition-colors cursor-pointer ${
              isCollapsed ? 'justify-center p-1' : ''
            }`}
          >
            <div className="w-8 h-8 rounded-full bg-amber-400/20 text-amber-800 dark:text-amber-300 border border-amber-400/40 flex items-center justify-center font-semibold text-xs shrink-0 overflow-hidden">
              {user?.photoURL ? (
                <img src={user.photoURL} alt="Avatar" className="w-full h-full object-cover" />
              ) : (
                <span>{(user?.displayName || 'U')[0].toUpperCase()}</span>
              )}
            </div>
            {!isCollapsed && (
              <div className="flex-1 min-w-0 text-left">
                <div className="text-xs font-medium text-stone-800 dark:text-stone-200 truncate">
                  {user?.displayName || 'Brahmāstra User'}
                </div>
                <div className="text-[11px] text-stone-400 dark:text-stone-400 truncate">
                  Free Plan · NVIDIA NIM
                </div>
              </div>
            )}
          </button>
        </div>
      </aside>
    </>
  );
};
