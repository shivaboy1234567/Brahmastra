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
import { resolveWidgetAppearance } from '../../lib/widgets/appearance.ts';
import type { FlashcardItemData, FlashcardWidgetData } from '../../lib/widgets/types.ts';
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
  widget: FlashcardWidgetData;
}

type CardStatus = 'unseen' | 'learned' | 'review';

export const FlashcardWidget: React.FC<Props> = ({
  widget,
  storageKey,
  widgetId,
  onEmitAction,
}) => {
  const isDark = useDarkMode();
  const theme = useMemo(() => resolveWidgetAppearance(widget.appearance, isDark), [widget.appearance, isDark]);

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
      <WidgetCard appearance={widget.appearance}>
        <WidgetHeader
          appearance={widget.appearance}
          icon={<BookOpen className="w-4 h-4" />}
          title={widget.title || 'Flashcards'}
          subtitle={widget.subtitle}
        />
        <WidgetEmptyState
          title="No flashcards provided"
          description="Ask Brahmāstra to generate front/back study flashcards to review concepts."
        />
      </WidgetCard>
    );
  }

  const masteryPct = Math.round((counts.learned / Math.max(1, counts.total)) * 100);

  return (
    <WidgetCard appearance={widget.appearance}>
      <WidgetHeader
        appearance={widget.appearance}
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
      <div className="h-1.5 w-full bg-[#F6F5F0] dark:bg-[#24262A] overflow-hidden">
        <div
          className="h-full transition-all duration-300"
          style={{
            width: `${masteryPct}%`,
            backgroundColor: masteryPct === 100 ? '#10b981' : theme.accentColor,
          }}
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
        <div className={`${theme.densityTokens.bodyPad} ${theme.densityTokens.rowGap}`}>
          <div className="flex items-center justify-between text-[11px] tabular-nums text-[#8A8A84] dark:text-[#777A80]">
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
            style={
              isFlipped
                ? {
                    backgroundColor: theme.accentSoft,
                    borderColor: theme.accentBorder,
                  }
                : undefined
            }
            className={`w-full min-h-[172px] p-6 rounded-2xl border transition-all flex flex-col items-center justify-center text-center gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F5B82E] ${
              isFlipped
                ? ''
                : 'bm-surface-subtle hover:border-[var(--border-strong)]'
            }`}
          >
            <span
              className="text-[11px] uppercase tracking-wider font-medium"
              style={isFlipped ? { color: theme.accentColor } : undefined}
            >
              <span className={isFlipped ? '' : 'text-[#8A8A84] dark:text-[#777A80]'}>
                {isFlipped ? 'Answer · click to flip' : 'Prompt · click to reveal'}
              </span>
            </span>
            <p className="text-sm font-medium text-[#18181A] dark:text-[#F3F3F0] leading-relaxed max-w-lg">
              {isFlipped ? activeCard.back : activeCard.front}
            </p>
          </button>

          {!isFlipped && activeCard.hint && (
            <div className="flex items-center justify-between gap-2 text-xs">
              <button
                type="button"
                onClick={() => setShowHint(prev => !prev)}
                className="inline-flex items-center gap-1 text-[#5C5C57] dark:text-[#A4A4A0] hover:text-[#18181A] dark:hover:text-[#F3F3F0] cursor-pointer rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F5B82E]"
              >
                <HelpCircle className="w-3.5 h-3.5" />
                <span>{showHint ? 'Hide hint' : 'Show hint'}</span>
              </button>
              {showHint && (
                <span className="text-[#5C5C57] dark:text-[#A4A4A0] italic">{activeCard.hint}</span>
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
              <WidgetPrimaryButton
                type="button"
                appearance={widget.appearance}
                onClick={() => markCard('learned')}
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Learned</span>
              </WidgetPrimaryButton>
            </div>
          </div>
        </div>
      )}

      <WidgetFooter appearance={widget.appearance}>
        <span className="text-[11px] tabular-nums text-[#8A8A84] dark:text-[#777A80]">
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
      </WidgetFooter>
    </WidgetCard>
  );
};
