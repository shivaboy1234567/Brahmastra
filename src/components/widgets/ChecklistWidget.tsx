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
import { resolveWidgetAppearance } from '../../lib/widgets/appearance.ts';
import {
  computeChecklistStats,
  filterChecklistItems,
  reorderArrayItem,
} from '../../lib/widgets/helpers.ts';
import { clearWidgetState, loadWidgetState, saveWidgetState } from '../../lib/widgets/persistence.ts';
import {
  WIDGET_BTN_SECONDARY,
  WIDGET_INPUT_CLASS,
  WidgetCard,
  WidgetEmptyState,
  WidgetFooter,
  WidgetHeader,
  WidgetPrimaryButton,
  useDarkMode,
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
  const isDark = useDarkMode();
  const theme = useMemo(() => resolveWidgetAppearance(widget.appearance, isDark), [widget.appearance, isDark]);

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

  const priorityTextTone = (priority: ChecklistPriority) => {
    if (priority === 'high') return 'text-rose-600 dark:text-rose-400';
    if (priority === 'low') return 'text-[#8A8A84] dark:text-[#777A80]';
    return 'text-amber-600 dark:text-amber-400';
  };

  const progressFillColor =
    stats.percent === 100 && stats.total > 0 ? '#10b981' : theme.accentColor;

  return (
    <WidgetCard appearance={widget.appearance}>
      <WidgetHeader
        appearance={widget.appearance}
        icon={<CheckSquare className="w-4 h-4" />}
        title={widget.title || 'Action Checklist'}
        subtitle={widget.subtitle}
        meta={`${stats.completed}/${stats.total} (${stats.percent}%)`}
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
      <div className="h-1.5 w-full bg-[#F6F5F0] dark:bg-[#24262A] overflow-hidden">
        <div
          className="h-full transition-all duration-300"
          style={{ width: `${stats.percent}%`, backgroundColor: progressFillColor }}
        />
      </div>

      {/* Search & Filters */}
      <div className={`${theme.densityTokens.sectionPad} border-b border-[var(--border-hairline)] flex flex-wrap items-center gap-2`}>
        <div className="relative flex-1 min-w-[160px]">
          <Search className="w-3.5 h-3.5 text-[#8A8A84] dark:text-[#777A80] absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            placeholder="Filter tasks or categories…"
            aria-label="Filter checklist tasks"
            className={`${WIDGET_INPUT_CLASS} w-full pl-8`}
          />
        </div>

        <select
          value={statusFilter}
          onChange={e => setStatusFilter(e.target.value as 'all' | 'pending' | 'completed')}
          aria-label="Filter by completion status"
          className={WIDGET_INPUT_CLASS}
        >
          <option value="all">All ({stats.total})</option>
          <option value="pending">Pending ({stats.pending})</option>
          <option value="completed">Done ({stats.completed})</option>
        </select>

        <select
          value={priorityFilter}
          onChange={e => setPriorityFilter(e.target.value as 'all' | ChecklistPriority)}
          aria-label="Filter by priority"
          className={WIDGET_INPUT_CLASS}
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
        <div className="divide-y divide-[var(--border-hairline)]">
          {filteredItems.map(item => (
            <div
              key={item.id}
              className={`${theme.densityTokens.sectionPad} flex items-start sm:items-center gap-2.5 hover:bg-[#F6F5F0]/60 dark:hover:bg-[#24262A]/40 transition-colors group`}
            >
              <button
                type="button"
                onClick={() => toggleItem(item.id)}
                aria-label={`Mark "${item.text}" as ${item.done ? 'incomplete' : 'complete'}`}
                style={
                  item.done
                    ? {
                        backgroundColor: theme.accentColor,
                        borderColor: theme.accentColor,
                        color: theme.accentTextColor,
                      }
                    : undefined
                }
                className={`mt-0.5 sm:mt-0 w-4 h-4 rounded-md border flex items-center justify-center shrink-0 transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F5B82E] ${
                  item.done
                    ? ''
                    : 'border-[var(--border-strong)] hover:border-[#F5B82E]'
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
                    style={{ borderColor: theme.accentColor }}
                    className="w-full px-2 py-1 rounded-md border bg-[#FAF9F6] dark:bg-[#191A1D] text-xs text-[#18181A] dark:text-[#F3F3F0] outline-none"
                  />
                ) : (
                  <div className="flex items-baseline justify-between gap-2 flex-wrap">
                    <span
                      className={`text-xs leading-snug ${
                        item.done
                          ? 'line-through text-[#8A8A84] dark:text-[#777A80]'
                          : 'text-[#18181A] dark:text-[#F3F3F0]'
                      }`}
                    >
                      {item.text}
                    </span>
                    <span className="inline-flex items-center gap-1.5 text-[11px] shrink-0">
                      <span className={`font-medium capitalize ${priorityTextTone(item.priority)}`}>
                        {item.priority}
                      </span>
                      {item.category && (
                        <>
                          <span className="text-[#8A8A84] dark:text-[#777A80]">·</span>
                          <span className="text-[#5C5C57] dark:text-[#A4A4A0]">{item.category}</span>
                        </>
                      )}
                    </span>
                  </div>
                )}
              </div>

              <div className="flex items-center gap-0.5 shrink-0 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
                <button
                  type="button"
                  onClick={() => moveItem(item.id, -1)}
                  title="Move up"
                  aria-label="Move task up"
                  className="p-1 text-[#8A8A84] hover:text-[#18181A] dark:hover:text-[#F3F3F0] cursor-pointer rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F5B82E]"
                >
                  <ArrowUp className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => moveItem(item.id, 1)}
                  title="Move down"
                  aria-label="Move task down"
                  className="p-1 text-[#8A8A84] hover:text-[#18181A] dark:hover:text-[#F3F3F0] cursor-pointer rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F5B82E]"
                >
                  <ArrowDown className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => startEditing(item)}
                  title="Edit task"
                  aria-label="Edit task"
                  className="p-1 text-[#8A8A84] hover:text-[#18181A] dark:hover:text-[#F3F3F0] cursor-pointer rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F5B82E]"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => deleteItem(item.id)}
                  title="Delete task"
                  aria-label="Delete task"
                  className="p-1 text-[#8A8A84] hover:text-rose-500 cursor-pointer rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F5B82E]"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Add New Task */}
      <form
        onSubmit={addItem}
        className={`${theme.densityTokens.sectionPad} border-t border-[var(--border-hairline)] flex flex-wrap items-center gap-2 bm-surface-subtle`}
      >
        <input
          type="text"
          value={newTaskText}
          onChange={e => setNewTaskText(e.target.value)}
          placeholder="Add a new task…"
          aria-label="New task description"
          className={`${WIDGET_INPUT_CLASS} flex-1 min-w-[160px]`}
        />
        <input
          type="text"
          value={newTaskCategory}
          onChange={e => setNewTaskCategory(e.target.value)}
          placeholder="Tag"
          aria-label="New task category"
          className={`${WIDGET_INPUT_CLASS} w-24`}
        />
        <select
          value={newTaskPriority}
          onChange={e => setNewTaskPriority(e.target.value as ChecklistPriority)}
          aria-label="New task priority"
          className={WIDGET_INPUT_CLASS}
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

      <WidgetFooter appearance={widget.appearance}>
        <span className="text-[11px] tabular-nums text-[#8A8A84] dark:text-[#777A80]">
          {stats.completed} completed · {stats.pending} remaining
        </span>
        <WidgetPrimaryButton
          type="button"
          appearance={widget.appearance}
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
        >
          <Send className="w-3.5 h-3.5" />
          <span>Send progress</span>
        </WidgetPrimaryButton>
      </WidgetFooter>
    </WidgetCard>
  );
};
