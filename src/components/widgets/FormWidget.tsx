import React, { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, ClipboardList, RotateCcw, Send } from 'lucide-react';
import type { FormWidgetData } from '../../lib/widgets/types.ts';
import {
  clearWidgetState,
  isSensitiveFieldKey,
  loadWidgetState,
  saveWidgetState,
} from '../../lib/widgets/persistence.ts';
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
  widget: FormWidgetData;
}

function buildInitialFormState(widget: FormWidgetData): Record<string, string | number | boolean> {
  const initial: Record<string, string | number | boolean> = {};
  for (const field of widget.fields) {
    if (field.type === 'checkbox') {
      initial[field.id] = Boolean(field.defaultValue);
    } else if (field.type === 'range' || field.type === 'number') {
      initial[field.id] =
        typeof field.defaultValue === 'number'
          ? field.defaultValue
          : field.min ?? 0;
    } else if (field.type === 'select' || field.type === 'radio') {
      initial[field.id] =
        typeof field.defaultValue === 'string'
          ? field.defaultValue
          : field.options?.[0] ?? '';
    } else {
      initial[field.id] = typeof field.defaultValue === 'string' ? field.defaultValue : '';
    }
  }
  return initial;
}

export const FormWidget: React.FC<Props> = ({
  widget,
  storageKey,
  widgetId,
  onEmitAction,
}) => {
  const initialValues = useMemo(() => buildInitialFormState(widget), [widget]);

  const persisted = useMemo(() => {
    if (!widget.persistState) return null;
    return loadWidgetState<{ values: Record<string, string | number | boolean> }>(storageKey);
  }, [storageKey, widget.persistState]);

  const [values, setValues] = useState<Record<string, string | number | boolean>>(() => ({
    ...initialValues,
    ...(persisted?.values || {}),
  }));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitted, setSubmitted] = useState(false);

  useEffect(() => {
    if (!widget.persistState) return;
    // Strip any sensitive field values before saving to browser storage
    const safeValues: Record<string, string | number | boolean> = {};
    for (const field of widget.fields) {
      if (!isSensitiveFieldKey(field.id) && !isSensitiveFieldKey(field.label)) {
        safeValues[field.id] = values[field.id];
      }
    }
    saveWidgetState(storageKey, { values: safeValues });
  }, [values, storageKey, widget.fields, widget.persistState]);

  const validate = (): boolean => {
    const nextErrors: Record<string, string> = {};
    for (const field of widget.fields) {
      const val = values[field.id];
      if (field.required) {
        if (field.type === 'checkbox' && val !== true) {
          nextErrors[field.id] = `${field.label} must be checked.`;
        } else if (String(val ?? '').trim() === '') {
          nextErrors[field.id] = `${field.label} is required.`;
        }
      }
      if (field.type === 'number' && val !== '' && val !== undefined) {
        const num = Number(val);
        if (Number.isNaN(num)) {
          nextErrors[field.id] = `${field.label} must be a valid number.`;
        } else {
          if (typeof field.min === 'number' && num < field.min) {
            nextErrors[field.id] = `Minimum value is ${field.min}.`;
          }
          if (typeof field.max === 'number' && num > field.max) {
            nextErrors[field.id] = `Maximum value is ${field.max}.`;
          }
        }
      }
    }
    setErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!validate()) return;
    setSubmitted(true);
    const lines = widget.fields.map(f => `- **${f.label}:** ${String(values[f.id] ?? '')}`);
    onEmitAction({
      widgetType: 'form',
      widgetId,
      actionType: 'form_submit',
      summary: `${widget.title || 'Form'} Submission:\n${lines.join('\n')}`,
      data: { title: widget.title, values },
    });
  };

  const handleReset = () => {
    clearWidgetState(storageKey);
    setValues(initialValues);
    setErrors({});
    setSubmitted(false);
  };

  if (widget.fields.length === 0) {
    return (
      <div className={WIDGET_CARD_CLASS}>
        <WidgetHeader
          icon={<ClipboardList className="w-4 h-4" />}
          title={widget.title || 'Interactive Form'}
          subtitle={widget.subtitle}
        />
        <WidgetEmptyState
          title="No form fields configured"
          description="Ask Brahmāstra to include form inputs so you can fill out and submit structured parameters."
        />
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className={WIDGET_CARD_CLASS} noValidate>
      <WidgetHeader
        icon={<ClipboardList className="w-4 h-4" />}
        title={widget.title || 'Interactive Parameters'}
        subtitle={widget.subtitle}
        meta={`${widget.fields.length} fields`}
        actions={
          <button type="button" onClick={handleReset} className={WIDGET_BTN_SECONDARY}>
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset</span>
          </button>
        }
      />

      <div className="p-4 space-y-3.5">
        {widget.fields.map(field => {
          const errorMsg = errors[field.id];
          const val = values[field.id];

          return (
            <div key={field.id} className="space-y-1">
              {field.type !== 'checkbox' && (
                <label
                  htmlFor={`form_${widgetId}_${field.id}`}
                  className="block text-xs font-medium text-stone-700 dark:text-stone-200"
                >
                  {field.label}
                  {field.required && <span className="text-rose-500 ml-0.5">*</span>}
                </label>
              )}

              {field.type === 'select' ? (
                <select
                  id={`form_${widgetId}_${field.id}`}
                  value={String(val ?? '')}
                  onChange={e => setValues(prev => ({ ...prev, [field.id]: e.target.value }))}
                  className="w-full px-3 py-2 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-800 text-xs text-stone-900 dark:text-stone-100 outline-none focus:border-amber-400"
                >
                  <option value="">Select…</option>
                  {(field.options || []).map(opt => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              ) : field.type === 'radio' ? (
                <div className="flex flex-wrap gap-2 pt-0.5">
                  {(field.options || []).map(opt => (
                    <label
                      key={opt}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs cursor-pointer transition-colors ${
                        val === opt
                          ? 'bg-amber-50 dark:bg-amber-950/35 border-amber-400 text-stone-900 dark:text-stone-100 font-medium'
                          : 'border-stone-200 dark:border-stone-700 text-stone-700 dark:text-stone-300'
                      }`}
                    >
                      <input
                        type="radio"
                        name={`form_${widgetId}_${field.id}`}
                        value={opt}
                        checked={val === opt}
                        onChange={() => setValues(prev => ({ ...prev, [field.id]: opt }))}
                      />
                      <span>{opt}</span>
                    </label>
                  ))}
                </div>
              ) : field.type === 'checkbox' ? (
                <label className="flex items-center gap-2 text-xs text-stone-700 dark:text-stone-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(val)}
                    onChange={e => setValues(prev => ({ ...prev, [field.id]: e.target.checked }))}
                  />
                  <span>
                    {field.label}
                    {field.required && <span className="text-rose-500 ml-0.5">*</span>}
                  </span>
                </label>
              ) : field.type === 'range' ? (
                <div className="flex items-center gap-3">
                  <input
                    id={`form_${widgetId}_${field.id}`}
                    type="range"
                    min={field.min ?? 0}
                    max={field.max ?? 100}
                    step={field.step ?? 1}
                    value={Number(val ?? field.min ?? 0)}
                    onChange={e => setValues(prev => ({ ...prev, [field.id]: Number(e.target.value) }))}
                    className="flex-1 accent-amber-500 cursor-pointer"
                  />
                  <span className="w-12 text-right font-mono tabular-nums text-xs text-stone-700 dark:text-stone-200">
                    {String(val ?? 0)}
                  </span>
                </div>
              ) : (
                <input
                  id={`form_${widgetId}_${field.id}`}
                  type={field.type === 'number' ? 'number' : 'text'}
                  min={field.min}
                  max={field.max}
                  step={field.step}
                  placeholder={field.placeholder}
                  value={String(val ?? '')}
                  onChange={e => setValues(prev => ({ ...prev, [field.id]: e.target.value }))}
                  className="w-full px-3 py-2 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-800 text-xs text-stone-900 dark:text-stone-100 outline-none focus:border-amber-400"
                />
              )}

              {errorMsg && (
                <p className="text-[11px] text-rose-600 dark:text-rose-400" role="alert">
                  {errorMsg}
                </p>
              )}
            </div>
          );
        })}
      </div>

      <div className={WIDGET_FOOTER_CLASS}>
        <div className="text-xs text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5">
          {submitted && (
            <>
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Submitted to assistant</span>
            </>
          )}
        </div>
        <button type="submit" className={WIDGET_BTN_PRIMARY}>
          <Send className="w-3.5 h-3.5" />
          <span>{widget.submitLabel || 'Submit Form'}</span>
        </button>
      </div>
    </form>
  );
};
