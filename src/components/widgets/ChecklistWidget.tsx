import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  CheckSquare,
  Copy,
  Download,
  Edit3,
  Plus,
  RotateCcw,
  Search,
  Send,
  Trash2,
} from 'lucide-react';
import type {
  ChecklistItemData,
  ChecklistPriority,
  ChecklistWidgetData,
} from '../../lib/widgets/types.ts';
import {
  computeChecklistStats,
  filterChecklistItems,
  reorderArrayItem,
} from '../../lib/widgets/helpers.ts';
import { clearWidgetState, loadWidgetState, saveWidgetState } from '../../lib/widgets/persistence.ts';
import {
  WIDGET_BTN_PRIMARY,
  WIDGET_BTN_SECONDARY,
  WIDGET_CARD_CLASS,
  WIDGET_FOOTER_CLASS,
  WidgetEmptyState,
  WidgetHeader,
} from './WidgetShell.tsx';
import type { WidgetRuntimeContextProps } from './widgetProps.ts';

interface Props extends WidgetRuntimeContextProps {
  widget: ChecklistWidgetData;
}

export const ChecklistWidget: React.FC<Props> = ({
  widget,
  storageKey,
  widgetId,
  onEmitAction,
}) => {
  const persisted = useMemo(() => {
    if (!widget.persistState) return null;
    return loadWidgetState<{ items: ChecklistItemData[] }>(storageKey);
  }, [storageKey, widget.persistState]);

  const [items, setItems] = useState<ChecklistItemData[]>(() =>
    persisted?.items && Array.isArray(persisted.items) ? persisted.items : widget.items
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'pending' | 'completed'>('all');
  const [priorityFilter, setPriorityFilter] = useState<'all' | ChecklistPriority>('all');
  const [newTaskText, setNewTaskText] = useState('');
  const [newTaskPriority, setNewTaskPriority] = useState<ChecklistPriority>('medium');
  const [newTaskCategory, setNewTaskCategory] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingText, setEditingText] = useState('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!widget.persistState) return;
    saveWidgetState(storageKey, { items });
  }, [items, storageKey, widget.persistState]);

  const stats = computeChecklistStats(items);
  const filteredItems = useMemo(
    () =>
      filterChecklistItems(items, {
        search: searchQuery,
        status: statusFilter,
        priority: priorityFilter,
      }),
    [items, searchQuery, statusFilter, priorityFilter]
  );

  const toggleItem = (id: string) => {
    setItems(prev => prev.map(item => (item.id === id ? { ...item, done: !item.done } : item)));
  };

  const addItem = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newTaskText.trim();
    if (!trimmed) return;
    setItems(prev => [
      ...prev,
      {
        id: `task_${Date.now()}_${prev.length + 1}`,
        text: trimmed,
        done: false,
        priority: newTaskPriority,
        ...(newTaskCategory.trim() ? { category: newTaskCategory.trim() } : {}),
      },
    ]);
    setNewTaskText('');
    setNewTaskCategory('');
  };

  const deleteItem = (id: string) => {
    setItems(prev => prev.filter(item => item.id !== id));
  };

  const startEditing = (item: ChecklistItemData) => {
    setEditingId(item.id);
    setEditingText(item.text);
  };

  const commitEdit = (id: string) => {
    const trimmed = editingText.trim();
    if (trimmed) {
      setItems(prev => prev.map(item => (item.id === id ? { ...item, text: trimmed } : item)));
    }
    setEditingId(null);
    setEditingText('');
  };

  const moveItem = (id: string, direction: -1 | 1) => {
    setItems(prev => {
      const idx = prev.findIndex(item => item.id === id);
      if (idx === -1) return prev;
      return reorderArrayItem(prev, idx, direction);
    });
  };

  const handleReset = () => {
    clearWidgetState(storageKey);
    setItems(widget.items);
    setSearchQuery('');
    setStatusFilter('all');
    setPriorityFilter('all');
  };

  const formatMarkdownList = () =>
    items
      .map(
        i =>
          `- [${i.done ? 'x' : ' '}] ${i.text} (${i.priority}${i.category ? ` · ${i.category}` : ''})`
      )
      .join('\n');

  const handleCopyMarkdown = () => {
    navigator.clipboard.writeText(formatMarkdownList());
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleDownloadJson = () => {
    const blob = new Blob([JSON.stringify({ title: widget.title, items }, null, 2)], {
      type: 'application/json;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(widget.title || 'checklist').toLowerCase().replace(/[^a-z0-9]+/g, '_')}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const priorityTone = (priority: ChecklistPriority) => {
    if (priority === 'high') {
      return 'text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800/70 bg-rose-50/70 dark:bg-rose-950/30';
    }
    if (priority === 'low') {
      return 'text-stone-600 dark:text-stone-400 border-stone-200 dark:border-stone-700 bg-stone-100/70 dark:bg-stone-800/60';
    }
    return 'text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800/70 bg-amber-50/70 dark:bg-amber-950/30';
  };

  return (
    <div className={WIDGET_CARD_CLASS}>
      <WidgetHeader
        icon={<CheckSquare className="w-4 h-4" />}
        title={widget.title || 'Action Checklist'}
        subtitle={widget.subtitle}
        meta={`${stats.completed}/${stats.total} · ${stats.percent}%`}
        actions={
          <>
            <button type="button" onClick={handleCopyMarkdown} className={WIDGET_BTN_SECONDARY}>
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied ? 'Copied' : 'Copy MD'}</span>
            </button>
            <button type="button" onClick={handleDownloadJson} className={WIDGET_BTN_SECONDARY}>
              <Download className="w-3.5 h-3.5" />
              <span>Export</span>
            </button>
            <button type="button" onClick={handleReset} className={WIDGET_BTN_SECONDARY} title="Reset checklist">
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset</span>
            </button>
          </>
        }
      />

      {/* Progress Bar */}
      <div className="h-1.5 w-full bg-stone-100 dark:bg-stone-800">
        <div
          className="h-full bg-amber-400 transition-all duration-300"
          style={{ width: `${stats.percent}%` }}
        />
      </div>

      {/* Search & Filters */}
      <div className="px-4 py-2.5 border-b border-stone-100 dark:border-stone-800/70 flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[160px]">
          <Search className="w-3.5 h-3.5 text-stone-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            placeholder="Filter tasks or categories…"
            aria-label="Filter checklist tasks"
            className="w-full pl-8 pr-2.5 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-stone-50/70 dark:bg-stone-800/50 text-xs text-stone-800 dark:text-stone-100 outline-none focus:border-amber-400"
          />
        </div>

        <select
          value={statusFilter}
          onChange={e => setStatusFilter(e.target.value as 'all' | 'pending' | 'completed')}
          aria-label="Filter by completion status"
          className="px-2.5 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-800 text-xs text-stone-700 dark:text-stone-200 outline-none focus:border-amber-400"
        >
          <option value="all">All ({stats.total})</option>
          <option value="pending">Pending ({stats.pending})</option>
          <option value="completed">Done ({stats.completed})</option>
        </select>

        <select
          value={priorityFilter}
          onChange={e => setPriorityFilter(e.target.value as 'all' | ChecklistPriority)}
          aria-label="Filter by priority"
          className="px-2.5 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-800 text-xs text-stone-700 dark:text-stone-200 outline-none focus:border-amber-400"
        >
          <option value="all">Any priority</option>
          <option value="high">High</option>
          <option value="medium">Medium</option>
          <option value="low">Low</option>
        </select>
      </div>

      {/* Task Rows */}
      {items.length === 0 ? (
        <WidgetEmptyState
          title="No tasks in this checklist yet"
          description="Add a task below to start tracking items and progress."
        />
      ) : filteredItems.length === 0 ? (
        <WidgetEmptyState
          title="No matching tasks"
          description="Try clearing your search or status filter."
          actionLabel="Clear filters"
          onAction={() => {
            setSearchQuery('');
            setStatusFilter('all');
            setPriorityFilter('all');
          }}
        />
      ) : (
        <div className="divide-y divide-stone-100 dark:divide-stone-800/60 max-h-96 overflow-y-auto">
          {filteredItems.map(item => (
            <div
              key={item.id}
              className="px-4 py-2.5 flex items-center gap-2.5 hover:bg-stone-50/80 dark:hover:bg-stone-800/35 transition-colors group"
            >
              <button
                type="button"
                onClick={() => toggleItem(item.id)}
                aria-label={`Mark "${item.text}" as ${item.done ? 'incomplete' : 'complete'}`}
                className={`w-4 h-4 rounded-md border flex items-center justify-center shrink-0 transition-all cursor-pointer ${
                  item.done
                    ? 'bg-amber-400 border-amber-400 text-stone-950'
                    : 'border-stone-300 dark:border-stone-600 hover:border-amber-400'
                }`}
              >
                {item.done && <Check className="w-3 h-3 stroke-[3]" />}
              </button>

              <div className="flex-1 min-w-0">
                {editingId === item.id ? (
                  <input
                    type="text"
                    value={editingText}
                    autoFocus
                    onChange={e => setEditingText(e.target.value)}
                    onBlur={() => commitEdit(item.id)}
                    onKeyDown={e => {
                      if (e.key === 'Enter') commitEdit(item.id);
                      if (e.key === 'Escape') setEditingId(null);
                    }}
                    className="w-full px-2 py-1 rounded-md border border-amber-400 bg-white dark:bg-stone-800 text-xs text-stone-900 dark:text-stone-100 outline-none"
                  />
                ) : (
                  <div className="flex items-center gap-2 flex-wrap">
                    <span
                      className={`text-xs leading-snug ${
                        item.done
                          ? 'line-through text-stone-400 dark:text-stone-500'
                          : 'text-stone-800 dark:text-stone-100'
                      }`}
                    >
                      {item.text}
                    </span>
                    <span className={`text-[10px] font-medium px-1.5 py-0.5 rounded border capitalize ${priorityTone(item.priority)}`}>
                      {item.priority}
                    </span>
                    {item.category && (
                      <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300">
                        {item.category}
                      </span>
                    )}
                  </div>
                )}
              </div>

              <div className="flex items-center gap-0.5 shrink-0 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity">
                <button
                  type="button"
                  onClick={() => moveItem(item.id, -1)}
                  title="Move up"
                  aria-label="Move task up"
                  className="p-1 text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 cursor-pointer"
                >
                  <ArrowUp className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => moveItem(item.id, 1)}
                  title="Move down"
                  aria-label="Move task down"
                  className="p-1 text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 cursor-pointer"
                >
                  <ArrowDown className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => startEditing(item)}
                  title="Edit task"
                  aria-label="Edit task"
                  className="p-1 text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 cursor-pointer"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => deleteItem(item.id)}
                  title="Delete task"
                  aria-label="Delete task"
                  className="p-1 text-stone-400 hover:text-rose-500 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Add New Task + Send Progress Footer */}
      <form
        onSubmit={addItem}
        className="px-4 py-2.5 border-t border-stone-200/70 dark:border-stone-800 flex flex-wrap items-center gap-2 bg-stone-50/40 dark:bg-stone-900/40"
      >
        <input
          type="text"
          value={newTaskText}
          onChange={e => setNewTaskText(e.target.value)}
          placeholder="Add a new task…"
          aria-label="New task description"
          className="flex-1 min-w-[160px] px-2.5 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-800 text-xs text-stone-800 dark:text-stone-100 outline-none focus:border-amber-400"
        />
        <input
          type="text"
          value={newTaskCategory}
          onChange={e => setNewTaskCategory(e.target.value)}
          placeholder="Tag"
          aria-label="New task category"
          className="w-24 px-2 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-800 text-xs text-stone-800 dark:text-stone-100 outline-none focus:border-amber-400"
        />
        <select
          value={newTaskPriority}
          onChange={e => setNewTaskPriority(e.target.value as ChecklistPriority)}
          aria-label="New task priority"
          className="px-2 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-800 text-xs text-stone-700 dark:text-stone-200 outline-none focus:border-amber-400"
        >
          <option value="high">High</option>
          <option value="medium">Medium</option>
          <option value="low">Low</option>
        </select>
        <button type="submit" disabled={!newTaskText.trim()} className={WIDGET_BTN_SECONDARY}>
          <Plus className="w-3.5 h-3.5" />
          <span>Add</span>
        </button>
      </form>

      <div className={WIDGET_FOOTER_CLASS}>
        <span className="text-[11px] font-mono tabular-nums text-stone-500 dark:text-stone-400">
          {stats.completed} completed · {stats.pending} remaining
        </span>
        <button
          type="button"
          disabled={items.length === 0}
          onClick={() =>
            onEmitAction({
              widgetType: 'checklist',
              widgetId,
              actionType: 'checklist_progress',
              summary: `Checklist Progress Update (${stats.completed}/${stats.total} completed, ${stats.percent}%):\n${formatMarkdownList()}`,
              data: {
                title: widget.title,
                completed: stats.completed,
                total: stats.total,
                percent: stats.percent,
                items,
              },
            })
          }
          className={WIDGET_BTN_PRIMARY}
        >
          <Send className="w-3.5 h-3.5" />
          <span>Send progress</span>
        </button>
      </div>
    </div>
  );
};
