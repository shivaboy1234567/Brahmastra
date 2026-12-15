import React, { useEffect, useMemo, useState } from 'react';
import { Calculator, RotateCcw, Send } from 'lucide-react';
import { evaluateSafeFormula } from '../../lib/safeFormula.ts';
import { resolveWidgetAppearance } from '../../lib/widgets/appearance.ts';
import type { CalculatorWidgetData } from '../../lib/widgets/types.ts';
import { clearWidgetState, loadWidgetState, saveWidgetState } from '../../lib/widgets/persistence.ts';
import {
  WIDGET_BTN_SECONDARY,
  WIDGET_INPUT_CLASS,
  WidgetCard,
  WidgetFooter,
  WidgetHeader,
  WidgetPrimaryButton,
  useDarkMode,
} from './WidgetShell.tsx';
import type { WidgetRuntimeContextProps } from './widgetProps.ts';

interface Props extends WidgetRuntimeContextProps {
  widget: CalculatorWidgetData;
}

function getDefaultValues(widget: CalculatorWidgetData): Record<string, number> {
  if (widget.variant === 'split_bill') {
    return {
      bill: widget.initialValues?.bill ?? 120,
      tip: widget.initialValues?.tip ?? 15,
      people: widget.initialValues?.people ?? 4,
    };
  }
  if (widget.variant === 'loan') {
    return {
      amount: widget.initialValues?.amount ?? 25000,
      rate: widget.initialValues?.rate ?? 6.5,
      years: widget.initialValues?.years ?? 5,
    };
  }
  if (widget.variant === 'compound_interest') {
    return {
      principal: widget.initialValues?.principal ?? 5000,
      monthly: widget.initialValues?.monthly ?? 250,
      rate: widget.initialValues?.rate ?? 7.5,
      years: widget.initialValues?.years ?? 10,
    };
  }
  const map: Record<string, number> = {};
  for (const inp of widget.inputs) {
    map[inp.id] = widget.initialValues?.[inp.id] ?? inp.value;
  }
  return map;
}

export const CalculatorWidget: React.FC<Props> = ({
  widget,
  storageKey,
  widgetId,
  onEmitAction,
}) => {
  const isDark = useDarkMode();
  const theme = useMemo(() => resolveWidgetAppearance(widget.appearance, isDark), [widget.appearance, isDark]);

  const defaultValues = useMemo(() => getDefaultValues(widget), [widget]);
  const persisted = useMemo(() => {
    if (!widget.persistState) return null;
    return loadWidgetState<{ values: Record<string, number> }>(storageKey);
  }, [storageKey, widget.persistState]);

  const [values, setValues] = useState<Record<string, number>>(() => ({
    ...defaultValues,
    ...(persisted?.values || {}),
  }));

  useEffect(() => {
    if (!widget.persistState) return;
    saveWidgetState(storageKey, { values });
  }, [values, storageKey, widget.persistState]);

  const updateValue = (id: string, raw: number, min: number, max: number) => {
    const safe = Number.isFinite(raw) ? Math.min(Math.max(raw, min), max) : min;
    setValues(prev => ({ ...prev, [id]: safe }));
  };

  const handleReset = () => {
    clearWidgetState(storageKey);
    setValues(defaultValues);
  };

  const computedSummary = useMemo(() => {
    if (widget.variant === 'split_bill') {
      const bill = values.bill ?? 0;
      const tip = values.tip ?? 0;
      const people = Math.max(1, values.people ?? 1);
      const tipAmount = bill * (tip / 100);
      const total = bill + tipAmount;
      const perPerson = total / people;
      return {
        primaryLabel: 'Per person',
        primaryValue: `$${perPerson.toFixed(2)}`,
        metrics: [
          { label: 'Total bill', value: `$${total.toFixed(2)}` },
          { label: 'Tip amount', value: `$${tipAmount.toFixed(2)}` },
          { label: 'Split between', value: `${people} people` },
        ],
        summaryText: `Bill Split Result: $${bill.toFixed(2)} + ${tip}% tip split ${people} ways = $${perPerson.toFixed(2)} per person (Total: $${total.toFixed(2)}).`,
      };
    }

    if (widget.variant === 'loan') {
      const amount = values.amount ?? 0;
      const rate = values.rate ?? 0;
      const years = Math.max(1, values.years ?? 1);
      const r = rate / 100 / 12;
      const n = years * 12;
      const monthly = r === 0 ? amount / n : (amount * r * Math.pow(1 + r, n)) / (Math.pow(1 + r, n) - 1);
      const totalPaid = monthly * n;
      const totalInterest = totalPaid - amount;
      return {
        primaryLabel: 'Monthly payment',
        primaryValue: `$${monthly.toFixed(2)}/mo`,
        metrics: [
          { label: 'Total interest', value: `$${Math.round(totalInterest).toLocaleString()}` },
          { label: 'Total paid', value: `$${Math.round(totalPaid).toLocaleString()}` },
        ],
        summaryText: `Loan Estimate: $${amount.toLocaleString()} at ${rate}% for ${years} yrs = $${monthly.toFixed(2)}/mo (Total interest: $${Math.round(totalInterest).toLocaleString()}).`,
      };
    }

    if (widget.variant === 'compound_interest') {
      const principal = values.principal ?? 0;
      const monthly = values.monthly ?? 0;
      const rate = values.rate ?? 0;
      const years = Math.max(1, values.years ?? 1);
      const r = rate / 100 / 12;
      const n = years * 12;
      const fvPrincipal = principal * Math.pow(1 + r, n);
      const fvSeries = r === 0 ? monthly * n : monthly * ((Math.pow(1 + r, n) - 1) / r);
      const futureValue = fvPrincipal + fvSeries;
      const contributed = principal + monthly * n;
      const interestEarned = futureValue - contributed;
      return {
        primaryLabel: `Projected value (${years} yrs)`,
        primaryValue: `$${Math.round(futureValue).toLocaleString()}`,
        metrics: [
          { label: 'Contributed', value: `$${Math.round(contributed).toLocaleString()}` },
          { label: 'Interest earned', value: `$${Math.round(interestEarned).toLocaleString()}` },
        ],
        summaryText: `Compound Growth (${years} yrs at ${rate}%): Projected balance $${Math.round(futureValue).toLocaleString()} (Contributed: $${Math.round(contributed).toLocaleString()}, Interest: $${Math.round(interestEarned).toLocaleString()}).`,
      };
    }

    const outputs =
      widget.outputs && widget.outputs.length > 0
        ? widget.outputs
        : widget.formula
          ? [
              {
                id: 'primary',
                label: widget.resultLabel || 'Result',
                formula: widget.formula,
                prefix: widget.prefix,
                suffix: widget.suffix,
                decimals: 2,
              },
            ]
          : [];

    const evaluatedOutputs = outputs.map(out => {
      const raw = evaluateSafeFormula(out.formula, values);
      const formatted =
        raw === null || Number.isNaN(raw)
          ? 'Invalid'
          : `${out.prefix || ''}${
              Number.isInteger(raw)
                ? raw.toLocaleString()
                : raw.toLocaleString(undefined, { maximumFractionDigits: out.decimals ?? 2 })
            }${out.suffix || ''}`;
      return { id: out.id, label: out.label, value: formatted };
    });

    const primary = evaluatedOutputs[0] || { label: 'Result', value: '—' };
    return {
      primaryLabel: primary.label,
      primaryValue: primary.value,
      metrics: evaluatedOutputs.slice(1),
      summaryText: `${widget.title || 'Calculator'}: ${evaluatedOutputs
        .map(o => `${o.label} = ${o.value}`)
        .join(' · ')}`,
    };
  }, [widget, values]);

  const activeInputs = useMemo(() => {
    if (widget.variant === 'split_bill') {
      return [
        { id: 'bill', label: 'Total Bill', min: 1, max: 2000, step: 1, prefix: '$' },
        { id: 'tip', label: 'Tip %', min: 0, max: 40, step: 1, suffix: '%' },
        { id: 'people', label: 'People', min: 1, max: 30, step: 1 },
      ];
    }
    if (widget.variant === 'loan') {
      return [
        { id: 'amount', label: 'Principal', min: 500, max: 1000000, step: 500, prefix: '$' },
        { id: 'rate', label: 'Annual Rate', min: 0, max: 25, step: 0.25, suffix: '%' },
        { id: 'years', label: 'Term (Years)', min: 1, max: 40, step: 1, suffix: ' yrs' },
      ];
    }
    if (widget.variant === 'compound_interest') {
      return [
        { id: 'principal', label: 'Starting Principal', min: 0, max: 500000, step: 100, prefix: '$' },
        { id: 'monthly', label: 'Monthly Contribution', min: 0, max: 10000, step: 25, prefix: '$' },
        { id: 'rate', label: 'Annual Return', min: 0, max: 20, step: 0.25, suffix: '%' },
        { id: 'years', label: 'Horizon (Years)', min: 1, max: 50, step: 1, suffix: ' yrs' },
      ];
    }
    return widget.inputs;
  }, [widget]);

  const titleByVariant: Record<string, string> = {
    split_bill: 'Bill & Tip Splitter',
    loan: 'Loan Amortization Calculator',
    compound_interest: 'Compound Growth Calculator',
    custom: 'Interactive Calculator',
  };

  return (
    <WidgetCard appearance={widget.appearance}>
      <WidgetHeader
        appearance={widget.appearance}
        icon={<Calculator className="w-4 h-4" />}
        title={widget.title || titleByVariant[widget.variant]}
        subtitle={widget.subtitle}
        actions={
          <button type="button" onClick={handleReset} className={WIDGET_BTN_SECONDARY}>
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset</span>
          </button>
        }
      />

      <div className={`${theme.densityTokens.bodyPad} space-y-4`}>
        <div className={theme.densityTokens.rowGap}>
          {activeInputs.map(inp => {
            const val = values[inp.id] ?? inp.min;
            return (
              <div key={inp.id} className="space-y-1.5">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <label htmlFor={`calc_${widgetId}_${inp.id}`} className="font-medium text-[#18181A] dark:text-[#F3F3F0]">
                    {inp.label}
                  </label>
                  <div className="flex items-center gap-1">
                    {inp.prefix && <span className="text-[#8A8A84] dark:text-[#777A80] font-mono">{inp.prefix}</span>}
                    <input
                      id={`calc_${widgetId}_${inp.id}`}
                      type="number"
                      min={inp.min}
                      max={inp.max}
                      step={inp.step}
                      value={val}
                      onChange={e => updateValue(inp.id, Number(e.target.value), inp.min, inp.max)}
                      className={`${WIDGET_INPUT_CLASS} w-24 text-right font-mono tabular-nums`}
                    />
                    {inp.suffix && <span className="text-[#8A8A84] dark:text-[#777A80] font-mono">{inp.suffix}</span>}
                  </div>
                </div>
                <input
                  type="range"
                  min={inp.min}
                  max={inp.max}
                  step={inp.step}
                  value={val}
                  aria-label={`${inp.label} slider`}
                  onChange={e => updateValue(inp.id, Number(e.target.value), inp.min, inp.max)}
                  style={{ accentColor: theme.accentColor }}
                  className="w-full cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F5B82E] rounded"
                />
              </div>
            );
          })}
        </div>

        <div
          className="p-3.5 rounded-xl border space-y-2.5"
          style={{
            backgroundColor: theme.accentSoft,
            borderColor: theme.accentBorder,
          }}
        >
          <div className="flex items-baseline justify-between gap-3 flex-wrap">
            <span className="text-xs font-medium text-[#5C5C57] dark:text-[#A4A4A0]">
              {computedSummary.primaryLabel}
            </span>
            <span className="text-xl font-semibold font-mono tabular-nums text-[#18181A] dark:text-[#F3F3F0]">
              {computedSummary.primaryValue}
            </span>
          </div>
          {computedSummary.metrics.length > 0 && (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 pt-2.5 border-t border-[var(--border-hairline)]">
              {computedSummary.metrics.map((m, idx) => (
                <div key={idx}>
                  <p className="text-[11px] text-[#5C5C57] dark:text-[#A4A4A0]">{m.label}</p>
                  <p className="text-xs font-semibold font-mono tabular-nums text-[#18181A] dark:text-[#F3F3F0]">
                    {m.value}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <WidgetFooter appearance={widget.appearance}>
        <span className="text-[11px] font-mono text-[#8A8A84] dark:text-[#777A80] truncate max-w-[260px]">
          {widget.formula ? `Formula: ${widget.formula}` : 'Real-time formula computation'}
        </span>
        <WidgetPrimaryButton
          type="button"
          appearance={widget.appearance}
          onClick={() =>
            onEmitAction({
              widgetType: 'calculator',
              widgetId,
              actionType: 'calculator_result',
              summary: computedSummary.summaryText,
              data: { variant: widget.variant, inputs: values, primary: computedSummary.primaryValue },
            })
          }
        >
          <Send className="w-3.5 h-3.5" />
          <span>Send result</span>
        </WidgetPrimaryButton>
      </WidgetFooter>
    </WidgetCard>
  );
};
