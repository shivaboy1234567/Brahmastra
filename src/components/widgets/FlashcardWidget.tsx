import React, { useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  HelpCircle,
  RotateCcw,
  Send,
  Shuffle,
} from 'lucide-react';
import type { FlashcardItemData, FlashcardWidgetData } from '../../lib/widgets/types.ts';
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
  widget: FlashcardWidgetData;
}

type CardStatus = 'unseen' | 'learned' | 'review';

export const FlashcardWidget: React.FC<Props> = ({
  widget,
  storageKey,
  widgetId,
  onEmitAction,
}) => {
  const persisted = useMemo(() => {
    if (!widget.persistState) return null;
    return loadWidgetState<{ statuses: Record<string, CardStatus> }>(storageKey);
  }, [storageKey, widget.persistState]);

  const [deck, setDeck] = useState<FlashcardItemData[]>(widget.cards);
  const [statuses, setStatuses] = useState<Record<string, CardStatus>>(
    () => persisted?.statuses || {}
  );
  const [filterMode, setFilterMode] = useState<'all' | 'review' | 'learned'>('all');
  const [currentIdx, setCurrentIdx] = useState(0);
  const [isFlipped, setIsFlipped] = useState(false);
  const [showHint, setShowHint] = useState(false);

  useEffect(() => {
    if (!widget.persistState) return;
    saveWidgetState(storageKey, { statuses });
  }, [statuses, storageKey, widget.persistState]);

  const counts = useMemo(() => {
    let learned = 0;
    let review = 0;
    for (const c of widget.cards) {
      if (statuses[c.id] === 'learned') learned++;
      else if (statuses[c.id] === 'review') review++;
    }
    return { total: widget.cards.length, learned, review };
  }, [widget.cards, statuses]);

  const visibleDeck = useMemo(() => {
    if (filterMode === 'all') return deck;
    if (filterMode === 'learned') return deck.filter(c => statuses[c.id] === 'learned');
    return deck.filter(c => statuses[c.id] === 'review' || !statuses[c.id]);
  }, [deck, filterMode, statuses]);

  const safeIndex = Math.min(currentIdx, Math.max(0, visibleDeck.length - 1));
  const activeCard = visibleDeck[safeIndex];

  const markCard = (status: CardStatus) => {
    if (!activeCard) return;
    setStatuses(prev => ({ ...prev, [activeCard.id]: status }));
    setIsFlipped(false);
    setShowHint(false);
    if (safeIndex < visibleDeck.length - 1) {
      setCurrentIdx(safeIndex + 1);
    }
  };

  const handleShuffle = () => {
    const copy = [...deck];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    setDeck(copy);
    setCurrentIdx(0);
    setIsFlipped(false);
    setShowHint(false);
  };

  const handleReset = () => {
    clearWidgetState(storageKey);
    setStatuses({});
    setDeck(widget.cards);
    setFilterMode('all');
    setCurrentIdx(0);
    setIsFlipped(false);
    setShowHint(false);
  };

  if (widget.cards.length === 0) {
    return (
      <div className={WIDGET_CARD_CLASS}>
        <WidgetHeader
          icon={<BookOpen className="w-4 h-4" />}
          title={widget.title || 'Flashcards'}
          subtitle={widget.subtitle}
        />
        <WidgetEmptyState
          title="No flashcards provided"
          description="Ask Brahmāstra to generate front/back study flashcards to review concepts."
        />
      </div>
    );
  }

  return (
    <div className={WIDGET_CARD_CLASS}>
      <WidgetHeader
        icon={<BookOpen className="w-4 h-4" />}
        title={widget.title || 'Study Flashcards'}
        subtitle={widget.subtitle}
        meta={`${counts.learned}/${counts.total} learned`}
        actions={
          <>
            <select
              value={filterMode}
              onChange={e => {
                setFilterMode(e.target.value as 'all' | 'review' | 'learned');
                setCurrentIdx(0);
                setIsFlipped(false);
              }}
              aria-label="Filter flashcards"
              className={WIDGET_INPUT_CLASS}
            >
              <option value="all">All ({counts.total})</option>
              <option value="review">Needs review ({counts.total - counts.learned})</option>
              <option value="learned">Learned ({counts.learned})</option>
            </select>
            <button type="button" onClick={handleShuffle} className={WIDGET_BTN_SECONDARY}>
              <Shuffle className="w-3.5 h-3.5" />
              <span>Shuffle</span>
            </button>
            <button type="button" onClick={handleReset} className={WIDGET_BTN_SECONDARY}>
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset</span>
            </button>
          </>
        }
      />

      {/* Mastery Bar */}
      <div className="h-1.5 w-full bg-stone-100 dark:bg-stone-800 overflow-hidden">
        <div
          className="h-full bg-emerald-500 transition-all duration-300"
          style={{ width: `${Math.round((counts.learned / Math.max(1, counts.total)) * 100)}%` }}
        />
      </div>

      {visibleDeck.length === 0 || !activeCard ? (
        <WidgetEmptyState
          title="No cards in this filter"
          description="Switch back to All cards or reset your study progress."
          actionLabel="Show all cards"
          onAction={() => setFilterMode('all')}
        />
      ) : (
        <div className="p-4 space-y-3">
          <div className="flex items-center justify-between text-[11px] tabular-nums text-stone-500 dark:text-stone-400">
            <span>
              Card {safeIndex + 1} of {visibleDeck.length}
              {activeCard.category ? ` · ${activeCard.category}` : ''}
            </span>
            <span>
              {statuses[activeCard.id] === 'learned'
                ? 'Marked Learned'
                : statuses[activeCard.id] === 'review'
                  ? 'Needs Review'
                  : 'Unreviewed'}
            </span>
          </div>

          {/* Flip Card Surface */}
          <button
            type="button"
            onClick={() => setIsFlipped(prev => !prev)}
            className={`w-full min-h-[170px] p-6 rounded-2xl border transition-all flex flex-col items-center justify-center text-center gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 ${
              isFlipped
                ? 'bg-amber-50/50 dark:bg-amber-950/20 border-amber-400/70'
                : 'bm-surface-subtle hover:border-amber-400/70'
            }`}
          >
            <span className="text-[11px] uppercase tracking-wider text-stone-400 font-medium">
              {isFlipped ? 'Answer · click to flip' : 'Prompt · click to reveal'}
            </span>
            <p className="text-sm font-medium text-stone-900 dark:text-stone-100 leading-relaxed max-w-lg">
              {isFlipped ? activeCard.back : activeCard.front}
            </p>
          </button>

          {!isFlipped && activeCard.hint && (
            <div className="flex items-center justify-between gap-2 text-xs">
              <button
                type="button"
                onClick={() => setShowHint(prev => !prev)}
                className="inline-flex items-center gap-1 text-stone-500 hover:text-amber-600 cursor-pointer rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
              >
                <HelpCircle className="w-3.5 h-3.5" />
                <span>{showHint ? 'Hide hint' : 'Show hint'}</span>
              </button>
              {showHint && (
                <span className="text-stone-600 dark:text-stone-300 italic">{activeCard.hint}</span>
              )}
            </div>
          )}

          <div className="flex items-center justify-between gap-2 flex-wrap pt-1">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={safeIndex <= 0}
                onClick={() => {
                  setCurrentIdx(i => Math.max(0, i - 1));
                  setIsFlipped(false);
                  setShowHint(false);
                }}
                className={WIDGET_BTN_SECONDARY}
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                <span>Prev</span>
              </button>
              <button
                type="button"
                disabled={safeIndex >= visibleDeck.length - 1}
                onClick={() => {
                  setCurrentIdx(i => Math.min(visibleDeck.length - 1, i + 1));
                  setIsFlipped(false);
                  setShowHint(false);
                }}
                className={WIDGET_BTN_SECONDARY}
              >
                <span>Next</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => markCard('review')}
                className={WIDGET_BTN_SECONDARY}
              >
                <span>Needs review</span>
              </button>
              <button
                type="button"
                onClick={() => markCard('learned')}
                className={WIDGET_BTN_PRIMARY}
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Learned</span>
              </button>
            </div>
          </div>
        </div>
      )}

      <div className={WIDGET_FOOTER_CLASS}>
        <span className="text-[11px] tabular-nums text-stone-500 dark:text-stone-400">
          {counts.learned} learned · {counts.review} marked for review
        </span>
        <button
          type="button"
          onClick={() =>
            onEmitAction({
              widgetType: 'flashcard',
              widgetId,
              actionType: 'flashcard_progress',
              summary: `Flashcard Study Progress (${widget.title || 'Deck'}): ${counts.learned}/${counts.total} learned, ${counts.review} flagged for review. Help me drill the remaining cards.`,
              data: { title: widget.title, ...counts },
            })
          }
          className={WIDGET_BTN_SECONDARY}
        >
          <Send className="w-3.5 h-3.5" />
          <span>Drill remaining</span>
        </button>
      </div>
    </div>
  );
};
