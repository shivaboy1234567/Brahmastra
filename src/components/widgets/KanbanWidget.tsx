import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Edit3,
  Kanban,
  Plus,
  RotateCcw,
  Send,
  Trash2,
} from 'lucide-react';
import type {
  ChecklistPriority,
  KanbanCardData,
  KanbanWidgetData,
} from '../../lib/widgets/types.ts';
import { clearWidgetState, loadWidgetState, saveWidgetState } from '../../lib/widgets/persistence.ts';
import {
  WIDGET_BTN_PRIMARY,
  WIDGET_BTN_SECONDARY,
  WIDGET_CARD_CLASS,
  WIDGET_FOOTER_CLASS,
  WIDGET_INPUT_CLASS,
  WidgetEmptyState,
  WidgetHeader,
} from './WidgetShell.tsx';
import type { WidgetRuntimeContextProps } from './widgetProps.ts';

interface Props extends WidgetRuntimeContextProps {
  widget: KanbanWidgetData;
}

export const KanbanWidget: React.FC<Props> = ({
  widget,
  storageKey,
  widgetId,
  onEmitAction,
}) => {
  const persisted = useMemo(() => {
    if (!widget.persistState) return null;
    return loadWidgetState<{ cards: KanbanCardData[] }>(storageKey);
  }, [storageKey, widget.persistState]);

  const [cards, setCards] = useState<KanbanCardData[]>(() =>
    persisted?.cards && Array.isArray(persisted.cards) ? persisted.cards : widget.cards
  );
  const [newTitle, setNewTitle] = useState('');
  const [newColId, setNewColId] = useState(widget.columns[0]?.id || '');
  const [newPriority, setNewPriority] = useState<ChecklistPriority>('medium');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState('');
  const [draggingCardId, setDraggingCardId] = useState<string | null>(null);
  const [dragOverColId, setDragOverColId] = useState<string | null>(null);

  useEffect(() => {
    if (!widget.persistState) return;
    saveWidgetState(storageKey, { cards });
  }, [cards, storageKey, widget.persistState]);

  const moveCardToColumn = (cardId: string, targetColId: string) => {
    setCards(prev =>
      prev.map(c => (c.id === cardId ? { ...c, columnId: targetColId } : c))
    );
  };

  const addCard = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newTitle.trim();
    if (!trimmed || !widget.columns.length) return;
    const targetCol = newColId || widget.columns[0].id;
    setCards(prev => [
      ...prev,
      {
        id: `kb_${Date.now()}_${prev.length + 1}`,
        title: trimmed,
        priority: newPriority,
        columnId: targetCol,
      },
    ]);
    setNewTitle('');
  };

  const commitEdit = (id: string) => {
    const trimmed = editingTitle.trim();
    if (trimmed) {
      setCards(prev => prev.map(c => (c.id === id ? { ...c, title: trimmed } : c)));
    }
    setEditingId(null);
    setEditingTitle('');
  };

  const handleReset = () => {
    clearWidgetState(storageKey);
    setCards(widget.cards);
  };

  const lastColId = widget.columns[widget.columns.length - 1]?.id;
  const doneCount = lastColId ? cards.filter(c => c.columnId === lastColId).length : 0;

  const priorityTone = (priority: ChecklistPriority) => {
    if (priority === 'high') return 'text-rose-600 dark:text-rose-400';
    if (priority === 'low') return 'text-stone-400 dark:text-stone-500';
    return 'text-amber-600 dark:text-amber-400';
  };

  if (widget.columns.length === 0) {
    return (
      <div className={WIDGET_CARD_CLASS}>
        <WidgetHeader
          icon={<Kanban className="w-4 h-4" />}
          title={widget.title || 'Kanban Board'}
          subtitle={widget.subtitle}
        />
        <WidgetEmptyState
          title="No Kanban columns defined"
          description="Include workflow columns such as To Do, In Progress, and Done to render the board."
        />
      </div>
    );
  }

  return (
    <div className={WIDGET_CARD_CLASS}>
      <WidgetHeader
        icon={<Kanban className="w-4 h-4" />}
        title={widget.title || 'Workflow Board'}
        subtitle={widget.subtitle}
        meta={`${doneCount}/${cards.length} in ${widget.columns[widget.columns.length - 1].title}`}
        actions={
          <button type="button" onClick={handleReset} className={WIDGET_BTN_SECONDARY}>
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset</span>
          </button>
        }
      />

      {/* Add Card Bar */}
      <form
        onSubmit={addCard}
        className="px-4 py-2.5 border-b border-[var(--border-hairline)] flex flex-wrap items-center gap-2 bg-stone-50/40 dark:bg-stone-900/40"
      >
        <input
          type="text"
          value={newTitle}
          onChange={e => setNewTitle(e.target.value)}
          placeholder="Add card title…"
          aria-label="New kanban card title"
          className={`${WIDGET_INPUT_CLASS} flex-1 min-w-[160px]`}
        />
        <select
          value={newColId}
          onChange={e => setNewColId(e.target.value)}
          aria-label="Target column"
          className={WIDGET_INPUT_CLASS}
        >
          {widget.columns.map(col => (
            <option key={col.id} value={col.id}>
              {col.title}
            </option>
          ))}
        </select>
        <select
          value={newPriority}
          onChange={e => setNewPriority(e.target.value as ChecklistPriority)}
          aria-label="Card priority"
          className={WIDGET_INPUT_CLASS}
        >
          <option value="high">High</option>
          <option value="medium">Medium</option>
          <option value="low">Low</option>
        </select>
        <button type="submit" disabled={!newTitle.trim()} className={WIDGET_BTN_SECONDARY}>
          <Plus className="w-3.5 h-3.5" />
          <span>Add card</span>
        </button>
      </form>

      {/* Columns Grid */}
      <div className="p-4 overflow-x-auto">
        <div
          className="grid gap-3 min-w-[540px]"
          style={{ gridTemplateColumns: `repeat(${widget.columns.length}, minmax(180px, 1fr))` }}
        >
          {widget.columns.map((col, colIdx) => {
            const colCards = cards.filter(c => c.columnId === col.id);
            const isDropTarget = dragOverColId === col.id;
            return (
              <div
                key={col.id}
                onDragOver={e => {
                  e.preventDefault();
                  setDragOverColId(col.id);
                }}
                onDragLeave={() => setDragOverColId(null)}
                onDrop={() => {
                  if (draggingCardId) {
                    moveCardToColumn(draggingCardId, col.id);
                    setDraggingCardId(null);
                  }
                  setDragOverColId(null);
                }}
                className={`rounded-xl border p-2.5 flex flex-col gap-2 min-h-[160px] transition-colors ${
                  isDropTarget
                    ? 'border-amber-400 bg-amber-50/40 dark:bg-amber-950/20'
                    : 'border-[var(--border-hairline)] bg-stone-50/70 dark:bg-stone-800/30'
                }`}
              >
                <div className="flex items-center justify-between px-1 pb-1 border-b border-[var(--border-hairline)]">
                  <span className="text-xs font-semibold text-stone-800 dark:text-stone-100 truncate">
                    {col.title}
                  </span>
                  <span className="text-[11px] tabular-nums text-stone-400">
                    {colCards.length}
                  </span>
                </div>

                {colCards.length === 0 ? (
                  <p className="text-[11px] text-stone-400 text-center py-6">No cards</p>
                ) : (
                  colCards.map(card => (
                    <div
                      key={card.id}
                      draggable
                      onDragStart={() => setDraggingCardId(card.id)}
                      onDragEnd={() => {
                        setDraggingCardId(null);
                        setDragOverColId(null);
                      }}
                      className="p-2.5 rounded-lg bm-card shadow-2xs space-y-1.5 group cursor-grab active:cursor-grabbing"
                    >
                      {editingId === card.id ? (
                        <input
                          type="text"
                          value={editingTitle}
                          autoFocus
                          onChange={e => setEditingTitle(e.target.value)}
                          onBlur={() => commitEdit(card.id)}
                          onKeyDown={e => {
                            if (e.key === 'Enter') commitEdit(card.id);
                            if (e.key === 'Escape') setEditingId(null);
                          }}
                          className="w-full px-1.5 py-1 rounded border border-amber-400 bg-white dark:bg-stone-800 text-xs outline-none"
                        />
                      ) : (
                        <p className="text-xs font-medium text-stone-900 dark:text-stone-100 leading-snug">
                          {card.title}
                        </p>
                      )}

                      {card.description && (
                        <p className="text-[11px] text-stone-500 dark:text-stone-400 leading-snug">
                          {card.description}
                        </p>
                      )}

                      <div className="flex items-center justify-between gap-1 pt-1">
                        <span className="inline-flex items-center gap-1 text-[11px]">
                          <span className={`font-medium capitalize ${priorityTone(card.priority)}`}>
                            {card.priority}
                          </span>
                          {card.tag && (
                            <>
                              <span className="text-stone-300 dark:text-stone-700">·</span>
                              <span className="text-stone-500 dark:text-stone-400">{card.tag}</span>
                            </>
                          )}
                        </span>
                        <div className="flex items-center gap-0.5">
                          <button
                            type="button"
                            disabled={colIdx === 0}
                            onClick={() => moveCardToColumn(card.id, widget.columns[colIdx - 1].id)}
                            title="Move left"
                            aria-label="Move card left"
                            className="p-1 text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 disabled:opacity-25 cursor-pointer rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
                          >
                            <ArrowLeft className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            disabled={colIdx === widget.columns.length - 1}
                            onClick={() => moveCardToColumn(card.id, widget.columns[colIdx + 1].id)}
                            title="Move right"
                            aria-label="Move card right"
                            className="p-1 text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 disabled:opacity-25 cursor-pointer rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
                          >
                            <ArrowRight className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingId(card.id);
                              setEditingTitle(card.title);
                            }}
                            title="Edit card"
                            aria-label="Edit card"
                            className="p-1 text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 cursor-pointer rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
                          >
                            <Edit3 className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setCards(prev => prev.filter(c => c.id !== card.id))}
                            title="Delete card"
                            aria-label="Delete card"
                            className="p-1 text-stone-400 hover:text-rose-500 cursor-pointer rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    </div>
                  ))
                )}
              </div>
            );
          })}
        </div>
      </div>

      <div className={WIDGET_FOOTER_CLASS}>
        <span className="text-[11px] tabular-nums text-stone-500 dark:text-stone-400">
          {widget.columns
            .map(c => `${c.title}: ${cards.filter(card => card.columnId === c.id).length}`)
            .join(' · ')}
        </span>
        <button
          type="button"
          onClick={() => {
            const summaryLines = widget.columns.map(col => {
              const items = cards.filter(c => c.columnId === col.id).map(c => c.title);
              return `- **${col.title} (${items.length}):** ${items.join(', ') || 'None'}`;
            });
            onEmitAction({
              widgetType: 'kanban',
              widgetId,
              actionType: 'kanban_summary',
              summary: `Kanban Board Summary (${widget.title || 'Board'}):\n${summaryLines.join('\n')}`,
              data: { title: widget.title, columns: widget.columns, cards },
            });
          }}
          className={WIDGET_BTN_PRIMARY}
        >
          <Send className="w-3.5 h-3.5" />
          <span>Send board update</span>
        </button>
      </div>
    </div>
  );
};
