import React, { useMemo, useState } from 'react';
import { Check, CheckCircle2, HelpCircle, RotateCcw, Send, XCircle } from 'lucide-react';
import { resolveWidgetAppearance } from '../../lib/widgets/appearance.ts';
import type { QuestionWidgetData } from '../../lib/widgets/types.ts';
import {
  WIDGET_BTN_SECONDARY,
  WidgetCard,
  WidgetEmptyState,
  WidgetFooter,
  WidgetHeader,
  WidgetPrimaryButton,
  useDarkMode,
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
  const isDark = useDarkMode();
  const theme = useMemo(() => resolveWidgetAppearance(widget.appearance, isDark), [widget.appearance, isDark]);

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
      <WidgetCard appearance={widget.appearance}>
        <WidgetHeader
          appearance={widget.appearance}
          icon={<HelpCircle className="w-4 h-4" />}
          title={widget.title || 'Interactive Question'}
          subtitle={widget.subtitle}
        />
        <WidgetEmptyState
          title="No selectable options provided"
          description="Provide answer options so users can select and submit a response."
        />
      </WidgetCard>
    );
  }

  return (
    <WidgetCard appearance={widget.appearance}>
      <WidgetHeader
        appearance={widget.appearance}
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

      <div className={`${theme.densityTokens.bodyPad} space-y-2`}>
        {widget.options.map(opt => {
          const isSelected = selectedIds.includes(opt.id);
          const showCorrectness = checkedFeedback && widget.quizMode && typeof opt.isCorrect === 'boolean';

          return (
            <button
              key={opt.id}
              type="button"
              onClick={() => toggleOption(opt.id)}
              style={
                !showCorrectness && isSelected
                  ? { backgroundColor: theme.accentSoft, borderColor: theme.accentColor }
                  : undefined
              }
              className={`w-full p-3 rounded-xl border text-left transition-all cursor-pointer flex items-start gap-2.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F5B82E] ${
                showCorrectness
                  ? opt.isCorrect
                    ? 'bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-400'
                    : isSelected
                      ? 'bg-rose-50/70 dark:bg-rose-950/30 border-rose-400'
                      : 'border-[var(--border-hairline)]'
                  : isSelected
                    ? ''
                    : 'border-[var(--border-hairline)] hover:border-[var(--border-strong)]'
              }`}
            >
              <span
                style={
                  isSelected
                    ? {
                        backgroundColor: theme.accentColor,
                        borderColor: theme.accentColor,
                        color: theme.accentTextColor,
                      }
                    : undefined
                }
                className={`mt-0.5 w-4 h-4 ${widget.isMultiSelect ? 'rounded-md' : 'rounded-full'} border flex items-center justify-center shrink-0 ${
                  isSelected ? '' : 'border-[var(--border-strong)]'
                }`}
              >
                {isSelected && <Check className="w-3 h-3 stroke-[3]" />}
              </span>
              <div className="flex-1 min-w-0">
                <p className="text-xs font-medium text-[#18181A] dark:text-[#F3F3F0]">{opt.label}</p>
                {opt.description && (
                  <p className="text-[11px] text-[#5C5C57] dark:text-[#A4A4A0] mt-0.5">{opt.description}</p>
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

      <WidgetFooter appearance={widget.appearance}>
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
          <span className="text-[11px] text-[#8A8A84] dark:text-[#777A80]">
            {selectedOptions.length > 0
              ? `Selected: ${selectedOptions.map(o => o.label).join(', ')}`
              : 'Choose an option'}
          </span>
        )}

        <WidgetPrimaryButton
          type="button"
          appearance={widget.appearance}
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
        >
          <Send className="w-3.5 h-3.5" />
          <span>Send choice</span>
        </WidgetPrimaryButton>
      </WidgetFooter>
    </WidgetCard>
  );
};
