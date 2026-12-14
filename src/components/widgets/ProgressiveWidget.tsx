import React, { useEffect, useState } from 'react';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Layers,
  Pause,
  Play,
  RotateCcw,
} from 'lucide-react';
import type { ProgressiveWidgetData } from '../../lib/widgets/types.ts';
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
  widget: ProgressiveWidgetData;
}

export const ProgressiveWidget: React.FC<Props> = ({ widget }) => {
  const steps = widget.steps;
  const [stepIndex, setStepIndex] = useState(0);
  const [isAutoPlaying, setIsAutoPlaying] = useState(false);
  const [showDeepDive, setShowDeepDive] = useState(true);

  useEffect(() => {
    if (!isAutoPlaying || steps.length <= 1) return;
    const timer = setInterval(() => {
      setStepIndex(prev => {
        if (prev >= steps.length - 1) {
          setIsAutoPlaying(false);
          return prev;
        }
        return prev + 1;
      });
    }, 2800);
    return () => clearInterval(timer);
  }, [isAutoPlaying, steps.length]);

  if (steps.length === 0) {
    return (
      <div className={WIDGET_CARD_CLASS}>
        <WidgetHeader
          icon={<Layers className="w-4 h-4" />}
          title={widget.title || 'Progressive Explanation'}
          subtitle={widget.subtitle}
        />
        <WidgetEmptyState
          title="No explanation steps provided"
          description="Ask Brahmāstra for a step-by-step walkthrough to explore concepts progressively."
        />
      </div>
    );
  }

  const currentStep = steps[stepIndex] || steps[0];
  const progressPercent = Math.round(((stepIndex + 1) / steps.length) * 100);

  return (
    <div className={WIDGET_CARD_CLASS}>
      <WidgetHeader
        icon={<Layers className="w-4 h-4" />}
        title={widget.title || 'Progressive Guide'}
        subtitle={widget.subtitle}
        meta={`Step ${stepIndex + 1} of ${steps.length}`}
        actions={
          <button
            type="button"
            onClick={() => {
              setIsAutoPlaying(false);
              setStepIndex(0);
            }}
            className={WIDGET_BTN_SECONDARY}
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Restart</span>
          </button>
        }
      />

      {/* Clickable Step Indicator Bar */}
      <div className="px-4 py-2.5 border-b border-[var(--border-hairline)] space-y-2">
        <div className="flex items-center gap-1.5">
          {steps.map((s, idx) => (
            <button
              key={idx}
              type="button"
              onClick={() => {
                setIsAutoPlaying(false);
                setStepIndex(idx);
              }}
              title={s.title}
              aria-label={`Jump to step ${idx + 1}: ${s.title}`}
              className={`h-2 flex-1 rounded-full transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 ${
                idx === stepIndex
                  ? 'bg-amber-400'
                  : idx < stepIndex
                    ? 'bg-amber-200 dark:bg-amber-700/70'
                    : 'bg-stone-200 dark:bg-stone-800 hover:bg-stone-300 dark:hover:bg-stone-700'
              }`}
            />
          ))}
        </div>
        <div className="flex items-center justify-between text-[11px] tabular-nums text-stone-400">
          <span>{progressPercent}% complete</span>
          <span>Click any segment to jump</span>
        </div>
      </div>

      {/* Active Step Body */}
      <div className="p-4 space-y-3">
        <div>
          <h5 className="text-sm font-semibold text-stone-900 dark:text-stone-100">
            {stepIndex + 1}. {currentStep.title}
          </h5>
          <p className="text-xs text-stone-600 dark:text-stone-300 mt-1 leading-relaxed">
            {currentStep.summary}
          </p>
        </div>

        {/* Expandable Deeper Explanation */}
        <div className="rounded-xl bm-surface-subtle overflow-hidden">
          <button
            type="button"
            onClick={() => setShowDeepDive(prev => !prev)}
            className="w-full px-3.5 py-2 flex items-center justify-between text-xs font-medium text-stone-700 dark:text-stone-200 hover:bg-stone-100/70 dark:hover:bg-stone-800/50 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
          >
            <span>Deeper explanation</span>
            {showDeepDive ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>
          {showDeepDive && (
            <div className="px-3.5 pb-3 pt-1.5 text-xs text-stone-700 dark:text-stone-300 leading-relaxed border-t border-[var(--border-hairline)]">
              {currentStep.detail}
            </div>
          )}
        </div>

        {/* Key Takeaways */}
        {currentStep.takeaways && currentStep.takeaways.length > 0 && (
          <div className="space-y-1.5">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400">
              Key takeaways
            </p>
            <ul className="space-y-1 text-xs text-stone-700 dark:text-stone-300 list-disc pl-4 leading-relaxed">
              {currentStep.takeaways.map((t, idx) => (
                <li key={idx}>{t}</li>
              ))}
            </ul>
          </div>
        )}
      </div>

      {/* Controls */}
      <div className={WIDGET_FOOTER_CLASS}>
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={stepIndex <= 0}
            onClick={() => {
              setIsAutoPlaying(false);
              setStepIndex(i => Math.max(0, i - 1));
            }}
            className={WIDGET_BTN_SECONDARY}
          >
            <ChevronLeft className="w-3.5 h-3.5" />
            <span>Previous</span>
          </button>
          <button
            type="button"
            disabled={stepIndex >= steps.length - 1}
            onClick={() => {
              setIsAutoPlaying(false);
              setStepIndex(i => Math.min(steps.length - 1, i + 1));
            }}
            className={WIDGET_BTN_SECONDARY}
          >
            <span>Next</span>
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <button
          type="button"
          onClick={() => {
            if (isAutoPlaying) {
              setIsAutoPlaying(false);
            } else {
              if (stepIndex >= steps.length - 1) setStepIndex(0);
              setIsAutoPlaying(true);
            }
          }}
          className={WIDGET_BTN_PRIMARY}
        >
          {isAutoPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
          <span>{isAutoPlaying ? 'Pause' : 'Autoplay'}</span>
        </button>
      </div>
    </div>
  );
};
