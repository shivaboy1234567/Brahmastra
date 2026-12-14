import React, { useEffect, useMemo, useState } from 'react';
import {
  Award,
  Check,
  CheckCircle2,
  RotateCcw,
  Send,
  Shuffle,
  XCircle,
} from 'lucide-react';
import type { QuizQuestionData, QuizWidgetData } from '../../lib/widgets/types.ts';
import { computeQuizScore } from '../../lib/widgets/helpers.ts';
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
  widget: QuizWidgetData;
}

export const QuizWidget: React.FC<Props> = ({
  widget,
  storageKey,
  widgetId,
  onEmitAction,
}) => {
  const persisted = useMemo(() => {
    if (!widget.persistState) return null;
    return loadWidgetState<{
      selections: Record<string, string[]>;
      submitted: boolean;
      revealedIds: string[];
    }>(storageKey);
  }, [storageKey, widget.persistState]);

  const [questions, setQuestions] = useState<QuizQuestionData[]>(widget.questions);
  const [selections, setSelections] = useState<Record<string, string[]>>(
    () => persisted?.selections || {}
  );
  const [revealedIds, setRevealedIds] = useState<Record<string, boolean>>(() => {
    const map: Record<string, boolean> = {};
    for (const id of persisted?.revealedIds || []) map[id] = true;
    return map;
  });
  const [submitted, setSubmitted] = useState<boolean>(() => Boolean(persisted?.submitted));

  useEffect(() => {
    if (!widget.persistState) return;
    const revealedList = Object.entries(revealedIds)
      .filter(([, v]) => v)
      .map(([k]) => k);
    saveWidgetState(storageKey, { selections, submitted, revealedIds: revealedList });
  }, [selections, submitted, revealedIds, storageKey, widget.persistState]);

  const score = useMemo(() => computeQuizScore(questions, selections), [questions, selections]);

  const toggleOption = (q: QuizQuestionData, optId: string) => {
    if (submitted) return;
    setSelections(prev => {
      const current = prev[q.id] || [];
      if (q.isMultiSelect) {
        const next = current.includes(optId)
          ? current.filter(id => id !== optId)
          : [...current, optId];
        return { ...prev, [q.id]: next };
      }
      return { ...prev, [q.id]: [optId] };
    });
    if (widget.instantFeedback && !q.isMultiSelect) {
      setRevealedIds(prev => ({ ...prev, [q.id]: true }));
    }
  };

  const handleCheckQuestion = (qId: string) => {
    setRevealedIds(prev => ({ ...prev, [qId]: true }));
  };

  const handleSubmitAll = () => {
    const allRevealed: Record<string, boolean> = {};
    for (const q of questions) allRevealed[q.id] = true;
    setRevealedIds(allRevealed);
    setSubmitted(true);
  };

  const handleRetry = (shuffleOrder: boolean) => {
    clearWidgetState(storageKey);
    setSelections({});
    setRevealedIds({});
    setSubmitted(false);
    if (shuffleOrder) {
      const copy = [...widget.questions];
      for (let i = copy.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [copy[i], copy[j]] = [copy[j], copy[i]];
      }
      setQuestions(copy);
    } else {
      setQuestions(widget.questions);
    }
  };

  if (questions.length === 0) {
    return (
      <div className={WIDGET_CARD_CLASS}>
        <WidgetHeader
          icon={<Award className="w-4 h-4" />}
          title={widget.title || 'Interactive Quiz'}
          subtitle={widget.subtitle}
        />
        <WidgetEmptyState
          title="No quiz questions provided"
          description="Ask Brahmāstra to generate multiple-choice questions to launch an interactive quiz."
        />
      </div>
    );
  }

  return (
    <div className={WIDGET_CARD_CLASS}>
      <WidgetHeader
        icon={<Award className="w-4 h-4" />}
        title={widget.title || 'Interactive Quiz'}
        subtitle={widget.subtitle}
        meta={
          submitted
            ? `Score: ${score.correctCount}/${score.total} (${score.percent}%)`
            : `${score.answeredCount}/${score.total} answered`
        }
        actions={
          <>
            <button type="button" onClick={() => handleRetry(true)} className={WIDGET_BTN_SECONDARY}>
              <Shuffle className="w-3.5 h-3.5" />
              <span>Shuffle &amp; Retry</span>
            </button>
            <button type="button" onClick={() => handleRetry(false)} className={WIDGET_BTN_SECONDARY}>
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset</span>
            </button>
          </>
        }
      />

      <div className="divide-y divide-[var(--border-hairline)]">
        {questions.map((q, qIdx) => {
          const selected = selections[q.id] || [];
          const isRevealed = submitted || Boolean(revealedIds[q.id]);
          const qCorrect = score.perQuestion[q.id];

          return (
            <div key={q.id} className="p-4 space-y-2.5">
              <div className="flex items-start justify-between gap-2">
                <p className="text-xs font-semibold text-stone-900 dark:text-stone-100 leading-snug">
                  <span className="tabular-nums text-stone-400 mr-1.5">{qIdx + 1}.</span>
                  {q.question}
                  {q.isMultiSelect && (
                    <span className="ml-2 text-[11px] font-normal text-stone-400">
                      (Select all that apply)
                    </span>
                  )}
                </p>
                {widget.instantFeedback && !isRevealed && selected.length > 0 && q.isMultiSelect && (
                  <button
                    type="button"
                    onClick={() => handleCheckQuestion(q.id)}
                    className={WIDGET_BTN_SECONDARY}
                  >
                    Check
                  </button>
                )}
              </div>

              <div className="space-y-1.5">
                {q.options.map(opt => {
                  const isSel = selected.includes(opt.id);
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      disabled={submitted}
                      onClick={() => toggleOption(q, opt.id)}
                      className={`w-full px-3 py-2.5 rounded-xl border text-left text-xs flex items-center gap-2.5 transition-colors cursor-pointer disabled:cursor-default focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 ${
                        isRevealed
                          ? opt.isCorrect
                            ? 'bg-emerald-50/80 dark:bg-emerald-950/30 border-emerald-400 text-stone-900 dark:text-stone-100'
                            : isSel
                              ? 'bg-rose-50/80 dark:bg-rose-950/30 border-rose-400 text-stone-900 dark:text-stone-100'
                              : 'border-stone-200 dark:border-stone-800 text-stone-600 dark:text-stone-400'
                          : isSel
                            ? 'bg-amber-50/80 dark:bg-amber-950/30 border-amber-400 text-stone-900 dark:text-stone-100'
                            : 'border-stone-200 dark:border-stone-800 hover:border-stone-300 dark:hover:border-stone-700 text-stone-800 dark:text-stone-200'
                      }`}
                    >
                      <span
                        className={`w-4 h-4 ${q.isMultiSelect ? 'rounded-md' : 'rounded-full'} border flex items-center justify-center shrink-0 ${
                          isSel
                            ? 'bg-amber-400 border-amber-400 text-stone-950'
                            : 'border-stone-300 dark:border-stone-600'
                        }`}
                      >
                        {isSel && <Check className="w-3 h-3 stroke-[3]" />}
                      </span>
                      <span className="flex-1">{opt.label}</span>
                      {isRevealed && opt.isCorrect && (
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                      )}
                      {isRevealed && isSel && !opt.isCorrect && (
                        <XCircle className="w-4 h-4 text-rose-500 shrink-0" />
                      )}
                    </button>
                  );
                })}
              </div>

              {isRevealed && q.explanation && (
                <p
                  className={`text-[11px] px-3 py-2 rounded-lg border leading-relaxed ${
                    qCorrect
                      ? 'bg-emerald-50/50 dark:bg-emerald-950/20 border-emerald-200 dark:border-emerald-800/70 text-emerald-900 dark:text-emerald-200'
                      : 'bm-surface-subtle text-stone-700 dark:text-stone-300'
                  }`}
                >
                  {q.explanation}
                </p>
              )}
            </div>
          );
        })}
      </div>

      {/* Final Summary Banner */}
      {submitted && (
        <div className="mx-4 mb-3.5 p-3.5 rounded-xl bg-amber-50/70 dark:bg-amber-950/25 border border-amber-200/80 dark:border-amber-800/60 flex items-center justify-between flex-wrap gap-2">
          <div>
            <p className="text-xs font-semibold text-stone-900 dark:text-stone-100 tabular-nums">
              Final Score: {score.correctCount} / {score.total} ({score.percent}%)
            </p>
            <p className="text-[11px] text-stone-600 dark:text-stone-400">
              {score.percent >= 80
                ? 'Strong mastery across topics.'
                : 'Review any highlighted explanations above or shuffle to try again.'}
            </p>
          </div>
          <button
            type="button"
            onClick={() =>
              onEmitAction({
                widgetType: 'quiz',
                widgetId,
                actionType: 'quiz_result',
                summary: `Quiz Completed (${widget.title || 'Quiz'}): Scored ${score.correctCount}/${score.total} (${score.percent}%). Please review my missed concepts.`,
                data: {
                  title: widget.title,
                  correctCount: score.correctCount,
                  total: score.total,
                  percent: score.percent,
                },
              })
            }
            className={WIDGET_BTN_PRIMARY}
          >
            <Send className="w-3.5 h-3.5" />
            <span>Send score to chat</span>
          </button>
        </div>
      )}

      {!submitted && (
        <div className={WIDGET_FOOTER_CLASS}>
          <span className="text-[11px] tabular-nums text-stone-500 dark:text-stone-400">
            {score.answeredCount} of {score.total} answered
          </span>
          <button
            type="button"
            disabled={score.answeredCount === 0}
            onClick={handleSubmitAll}
            className={WIDGET_BTN_PRIMARY}
          >
            <span>Submit quiz</span>
          </button>
        </div>
      )}
    </div>
  );
};
