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
import { resolveWidgetAppearance } from '../../lib/widgets/appearance.ts';
import type {
  ChecklistPriority,
  KanbanCardData,
  KanbanWidgetData,
} from '../../lib/widgets/types.ts';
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
  widget: KanbanWidgetData;
}

export const KanbanWidget: React.FC<Props> = ({
  widget,
  storageKey,
  widgetId,
  onEmitAction,
}) => {
  const isDark = useDarkMode();
  const theme = useMemo(() => resolveWidgetAppearance(widget.appearance, isDark), [widget.appearance, isDark]);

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
    if (priority === 'low') return 'text-[#8A8A84] dark:text-[#777A80]';
    return 'text-amber-600 dark:text-amber-400';
  };

  if (widget.columns.length === 0) {
    return (
      <WidgetCard appearance={widget.appearance}>
        <WidgetHeader
          appearance={widget.appearance}
          icon={<Kanban className="w-4 h-4" />}
          title={widget.title || 'Kanban Board'}
          subtitle={widget.subtitle}
        />
        <WidgetEmptyState
          title="No Kanban columns defined"
          description="Include workflow columns such as To Do, In Progress, and Done to render the board."
        />
      </WidgetCard>
    );
  }

  return (
    <WidgetCard appearance={widget.appearance}>
      <WidgetHeader
        appearance={widget.appearance}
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
        className={`${theme.densityTokens.sectionPad} border-b border-[var(--border-hairline)] flex flex-wrap items-center gap-2 bm-surface-subtle`}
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
      <div className={`${theme.densityTokens.bodyPad} overflow-x-auto`}>
        <div
          className={`grid ${theme.densityTokens.gridGap} min-w-[540px]`}
          style={{ gridTemplateColumns: `repeat(${widget.columns.length}, minmax(180px, 1fr))` }}
        >
          {widget.columns.map((col, colIdx) => {
            const colCards = cards.filter(c => c.columnId === col.id);
            const isDropTarget = dragOverColId === col.id;
            const colTint = theme.seriesColors[colIdx % theme.seriesColors.length];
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
                style={
                  isDropTarget
                    ? { borderColor: theme.accentColor, backgroundColor: theme.accentSoft }
                    : undefined
                }
                className={`rounded-xl border p-2.5 flex flex-col gap-2 min-h-[160px] transition-colors ${
                  isDropTarget
                    ? ''
                    : 'border-[var(--border-hairline)] bm-surface-subtle'
                }`}
              >
                <div className="flex items-center justify-between px-1 pb-1.5 border-b border-[var(--border-hairline)]">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span
                      className="w-2 h-2 rounded-xs shrink-0"
                      style={{ backgroundColor: colTint }}
                    />
                    <span className="text-xs font-semibold text-[#18181A] dark:text-[#F3F3F0] truncate">
                      {col.title}
                    </span>
                  </div>
                  <span className="text-[11px] tabular-nums text-[#8A8A84] dark:text-[#777A80]">
                    {colCards.length}
                  </span>
                </div>

                {colCards.length === 0 ? (
                  <p className="text-[11px] text-[#8A8A84] dark:text-[#777A80] text-center py-6">No cards</p>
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
                      className="p-2.5 rounded-lg bm-card border border-[var(--border-hairline)] shadow-2xs space-y-1.5 group cursor-grab active:cursor-grabbing"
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
                          style={{ borderColor: theme.accentColor }}
                          className="w-full px-1.5 py-1 rounded border bg-[#FAF9F6] dark:bg-[#191A1D] text-xs outline-none"
                        />
                      ) : (
                        <p className="text-xs font-medium text-[#18181A] dark:text-[#F3F3F0] leading-snug">
                          {card.title}
                        </p>
                      )}

                      {card.description && (
                        <p className="text-[11px] text-[#5C5C57] dark:text-[#A4A4A0] leading-snug">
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
                              <span className="text-[#8A8A84] dark:text-[#777A80]">·</span>
                              <span className="text-[#5C5C57] dark:text-[#A4A4A0]">{card.tag}</span>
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
                            className="p-1 text-[#8A8A84] hover:text-[#18181A] dark:hover:text-[#F3F3F0] disabled:opacity-25 cursor-pointer rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F5B82E]"
                          >
                            <ArrowLeft className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            disabled={colIdx === widget.columns.length - 1}
                            onClick={() => moveCardToColumn(card.id, widget.columns[colIdx + 1].id)}
                            title="Move right"
                            aria-label="Move card right"
                            className="p-1 text-[#8A8A84] hover:text-[#18181A] dark:hover:text-[#F3F3F0] disabled:opacity-25 cursor-pointer rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F5B82E]"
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
                            className="p-1 text-[#8A8A84] hover:text-[#18181A] dark:hover:text-[#F3F3F0] cursor-pointer rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F5B82E]"
                          >
                            <Edit3 className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setCards(prev => prev.filter(c => c.id !== card.id))}
                            title="Delete card"
                            aria-label="Delete card"
                            className="p-1 text-[#8A8A84] hover:text-rose-500 cursor-pointer rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F5B82E]"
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

      <WidgetFooter appearance={widget.appearance}>
        <span className="text-[11px] tabular-nums text-[#8A8A84] dark:text-[#777A80]">
          {widget.columns
            .map(c => `${c.title}: ${cards.filter(card => card.columnId === c.id).length}`)
            .join(' · ')}
        </span>
        <WidgetPrimaryButton
          type="button"
          appearance={widget.appearance}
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
        >
          <Send className="w-3.5 h-3.5" />
          <span>Send board update</span>
        </WidgetPrimaryButton>
      </WidgetFooter>
    </WidgetCard>
  );
};
