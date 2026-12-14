import React, { useState } from 'react';
import { Check, CheckCircle2, HelpCircle, RotateCcw, Send, XCircle } from 'lucide-react';
import type { QuestionWidgetData } from '../../lib/widgets/types.ts';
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
  widget: QuestionWidgetData;
}

export const QuestionsWidget: React.FC<Props> = ({
  widget,
  widgetId,
  onEmitAction,
}) => {
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [checkedFeedback, setCheckedFeedback] = useState(false);

  const toggleOption = (id: string) => {
    if (widget.isMultiSelect) {
      setSelectedIds(prev => (prev.includes(id) ? prev.filter(item => item !== id) : [...prev, id]));
    } else {
      setSelectedIds([id]);
    }
    setCheckedFeedback(false);
  };

  const handleReset = () => {
    setSelectedIds([]);
    setCheckedFeedback(false);
  };

  const selectedOptions = widget.options.filter(o => selectedIds.includes(o.id));
  const correctIds = widget.options.filter(o => o.isCorrect).map(o => o.id).sort();
  const isCorrectSelection =
    widget.quizMode &&
    correctIds.length > 0 &&
    correctIds.length === selectedIds.length &&
    [...selectedIds].sort().every((id, idx) => id === correctIds[idx]);

  if (widget.options.length === 0) {
    return (
      <div className={WIDGET_CARD_CLASS}>
        <WidgetHeader
          icon={<HelpCircle className="w-4 h-4" />}
          title={widget.title || 'Interactive Question'}
        />
        <WidgetEmptyState
          title="No selectable options provided"
          description="Provide answer options so users can select and submit a response."
        />
      </div>
    );
  }

  return (
    <div className={WIDGET_CARD_CLASS}>
      <WidgetHeader
        icon={<HelpCircle className="w-4 h-4" />}
        title={widget.question}
        subtitle={widget.subtitle}
        meta={widget.isMultiSelect ? 'Multi-select' : 'Single choice'}
        actions={
          <button type="button" onClick={handleReset} className={WIDGET_BTN_SECONDARY}>
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset</span>
          </button>
        }
      />

      <div className="p-4 space-y-2">
        {widget.options.map(opt => {
          const isSelected = selectedIds.includes(opt.id);
          const showCorrectness = checkedFeedback && widget.quizMode && typeof opt.isCorrect === 'boolean';

          return (
            <button
              key={opt.id}
              type="button"
              onClick={() => toggleOption(opt.id)}
              className={`w-full p-3 rounded-xl border text-left transition-all cursor-pointer flex items-start gap-2.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 ${
                showCorrectness
                  ? opt.isCorrect
                    ? 'bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-400'
                    : isSelected
                      ? 'bg-rose-50/70 dark:bg-rose-950/30 border-rose-400'
                      : 'border-stone-200 dark:border-stone-800'
                  : isSelected
                    ? 'bg-amber-50/80 dark:bg-amber-950/30 border-amber-400'
                    : 'border-stone-200 dark:border-stone-800 hover:border-stone-300 dark:hover:border-stone-700'
              }`}
            >
              <span
                className={`mt-0.5 w-4 h-4 ${widget.isMultiSelect ? 'rounded-md' : 'rounded-full'} border flex items-center justify-center shrink-0 ${
                  isSelected
                    ? 'bg-amber-400 border-amber-400 text-stone-950'
                    : 'border-stone-300 dark:border-stone-600'
                }`}
              >
                {isSelected && <Check className="w-3 h-3 stroke-[3]" />}
              </span>
              <div className="flex-1 min-w-0">
                <p className="text-xs font-medium text-stone-900 dark:text-stone-100">{opt.label}</p>
                {opt.description && (
                  <p className="text-[11px] text-stone-500 dark:text-stone-400 mt-0.5">{opt.description}</p>
                )}
              </div>
              {showCorrectness && opt.isCorrect && (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              )}
              {showCorrectness && isSelected && !opt.isCorrect && (
                <XCircle className="w-4 h-4 text-rose-500 shrink-0" />
              )}
            </button>
          );
        })}

        {checkedFeedback && widget.quizMode && (
          <div
            className={`mt-2 p-3 rounded-xl border text-xs ${
              isCorrectSelection
                ? 'bg-emerald-50/80 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200'
                : 'bg-rose-50/80 dark:bg-rose-950/30 border-rose-200 dark:border-rose-800 text-rose-900 dark:text-rose-200'
            }`}
          >
            <p className="font-semibold">
              {isCorrectSelection ? 'Correct answer!' : 'Not quite right.'}
            </p>
            {widget.explanation && <p className="mt-1 opacity-90">{widget.explanation}</p>}
          </div>
        )}
      </div>

      <div className={WIDGET_FOOTER_CLASS}>
        {widget.quizMode ? (
          <button
            type="button"
            disabled={selectedIds.length === 0}
            onClick={() => setCheckedFeedback(true)}
            className={WIDGET_BTN_SECONDARY}
          >
            Check answer
          </button>
        ) : (
          <span className="text-[11px] text-stone-400">
            {selectedOptions.length > 0
              ? `Selected: ${selectedOptions.map(o => o.label).join(', ')}`
              : 'Choose an option'}
          </span>
        )}

        <button
          type="button"
          disabled={selectedIds.length === 0}
          onClick={() => {
            const answerLabels = selectedOptions.map(o => o.label).join(', ');
            onEmitAction({
              widgetType: 'question',
              widgetId,
              actionType: 'question_answer',
              summary: `My selection for "${widget.question}": ${answerLabels}`,
              data: {
                question: widget.question,
                selectedIds,
                selectedLabels: selectedOptions.map(o => o.label),
              },
            });
          }}
          className={WIDGET_BTN_PRIMARY}
        >
          <Send className="w-3.5 h-3.5" />
          <span>Send choice</span>
        </button>
      </div>
    </div>
  );
};
