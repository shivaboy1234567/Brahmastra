import React from 'react';
import { AlertCircle, Image as ImageIcon } from 'lucide-react';
import type {
  ComponentAccent,
  ToolComponent,
  ToolPrimitiveValue,
  ToolRuntimeResult,
} from '../../lib/builder/types.ts';
import { isSafeImageUrl } from '../../lib/builder/validator.ts';
import { InteractiveWidget } from '../InteractiveWidget.tsx';

interface CanvasComponentRendererProps {
  component: ToolComponent;
  runtime: ToolRuntimeResult;
  mode: 'edit' | 'preview';
  toolId: string;
  onUpdateValue: (key: string, value: ToolPrimitiveValue) => void;
  onTriggerAction: (componentId: string) => void;
  onSendMessage?: (text: string) => void;
}

const ACCENT_STYLES: Record<ComponentAccent, { border: string; bg: string; valueText: string; bar: string }> = {
  amber: {
    border: 'border-amber-300/70 dark:border-amber-500/35',
    bg: 'bg-amber-50/70 dark:bg-amber-950/20',
    valueText: 'text-amber-700 dark:text-amber-300',
    bar: 'bg-amber-400',
  },
  emerald: {
    border: 'border-emerald-300/70 dark:border-emerald-500/35',
    bg: 'bg-emerald-50/70 dark:bg-emerald-950/20',
    valueText: 'text-emerald-700 dark:text-emerald-300',
    bar: 'bg-emerald-500',
  },
  sky: {
    border: 'border-sky-300/70 dark:border-sky-500/35',
    bg: 'bg-sky-50/70 dark:bg-sky-950/20',
    valueText: 'text-sky-700 dark:text-sky-300',
    bar: 'bg-sky-500',
  },
  rose: {
    border: 'border-rose-300/70 dark:border-rose-500/35',
    bg: 'bg-rose-50/70 dark:bg-rose-950/20',
    valueText: 'text-rose-700 dark:text-rose-300',
    bar: 'bg-rose-500',
  },
  stone: {
    border: 'border-stone-200 dark:border-stone-700',
    bg: 'bg-stone-50/80 dark:bg-stone-900/40',
    valueText: 'text-stone-900 dark:text-stone-100',
    bar: 'bg-stone-700 dark:bg-stone-300',
  },
};

const INPUT_CLASS =
  'w-full px-3 py-2 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-xs text-stone-900 dark:text-stone-100 placeholder-stone-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400';

export const CanvasComponentRenderer: React.FC<CanvasComponentRendererProps> = ({
  component,
  runtime,
  mode,
  toolId,
  onUpdateValue,
  onTriggerAction,
  onSendMessage,
}) => {
  const accent = ACCENT_STYLES[component.accentColor || 'amber'];
  const alignClass =
    component.align === 'center'
      ? 'text-center'
      : component.align === 'right'
        ? 'text-right'
        : 'text-left';

  const currentVal = runtime.state[component.key];

  switch (component.type) {
    case 'heading': {
      const level = component.props.level || 'h2';
      const text = component.props.text || component.label;
      if (level === 'h1') {
        return (
          <h1 className={`text-xl font-semibold tracking-tight text-stone-900 dark:text-stone-100 ${alignClass}`}>
            {text}
          </h1>
        );
      }
      if (level === 'h3') {
        return (
          <h3 className={`text-sm font-semibold text-stone-800 dark:text-stone-200 ${alignClass}`}>
            {text}
          </h3>
        );
      }
      return (
        <h2 className={`text-base font-semibold tracking-tight text-stone-900 dark:text-stone-100 ${alignClass}`}>
          {text}
        </h2>
      );
    }

    case 'text':
      return (
        <p className={`text-xs text-stone-600 dark:text-stone-300 leading-relaxed whitespace-pre-wrap ${alignClass}`}>
          {component.props.text || component.label}
        </p>
      );

    case 'divider':
      return <hr className="border-t border-[var(--border-hairline)] my-1" />;

    case 'card':
      return (
        <div className={`p-3.5 rounded-xl border ${accent.border} ${accent.bg} ${alignClass}`}>
          <div className="text-xs font-semibold text-stone-900 dark:text-stone-100">
            {component.label}
          </div>
          {component.props.subtitle && (
            <div className="text-[11px] font-medium text-stone-600 dark:text-stone-300 mt-0.5">
              {component.props.subtitle}
            </div>
          )}
          {component.props.text && (
            <p className="text-xs text-stone-600 dark:text-stone-300 mt-1.5 leading-relaxed">
              {component.props.text}
            </p>
          )}
        </div>
      );

    case 'image': {
      const src = component.props.src || '';
      const safe = Boolean(src) && isSafeImageUrl(src);
      const aspectClass =
        component.props.aspect === '1:1'
          ? 'aspect-square'
          : component.props.aspect === '4:3'
            ? 'aspect-[4/3]'
            : component.props.aspect === '16:9'
              ? 'aspect-video'
              : '';

      if (!safe) {
        return (
          <div className={`w-full rounded-xl border border-dashed border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-900/50 flex flex-col items-center justify-center py-6 px-3 text-center ${aspectClass || 'min-h-[120px]'}`}>
            <ImageIcon className="w-5 h-5 text-stone-400 mb-1.5" />
            <span className="text-xs font-medium text-stone-600 dark:text-stone-300">
              {component.label}
            </span>
            <span className="text-[11px] text-stone-400 mt-0.5">
              Set a valid https:// image URL in the Inspector
            </span>
          </div>
        );
      }

      return (
        <div className={`overflow-hidden rounded-xl border border-[var(--border-hairline)] bg-stone-100 dark:bg-stone-900 ${aspectClass}`}>
          <img
            src={src}
            alt={component.props.alt || component.label}
            className="w-full h-full object-cover"
            referrerPolicy="no-referrer"
          />
        </div>
      );
    }

    case 'text_input':
      return (
        <label className="block space-y-1">
          <span className="flex items-center justify-between text-xs font-medium text-stone-700 dark:text-stone-200">
            <span>
              {component.label}
              {component.props.required && <span className="text-rose-500 ml-0.5">*</span>}
            </span>
            {mode === 'edit' && (
              <span className="text-[10px] font-mono text-stone-400">{component.key}</span>
            )}
          </span>
          <input
            type="text"
            value={String(currentVal ?? '')}
            placeholder={component.props.placeholder || ''}
            onChange={e => onUpdateValue(component.key, e.target.value)}
            className={INPUT_CLASS}
          />
        </label>
      );

    case 'date_input':
      return (
        <label className="block space-y-1">
          <span className="flex items-center justify-between text-xs font-medium text-stone-700 dark:text-stone-200">
            <span>
              {component.label}
              {component.props.required && <span className="text-rose-500 ml-0.5">*</span>}
            </span>
            {mode === 'edit' && (
              <span className="text-[10px] font-mono text-stone-400">{component.key}</span>
            )}
          </span>
          <input
            type="date"
            value={String(currentVal ?? '')}
            onChange={e => onUpdateValue(component.key, e.target.value)}
            className={INPUT_CLASS}
          />
        </label>
      );

    case 'number_input': {
      const numVal = typeof currentVal === 'number' ? currentVal : Number(currentVal ?? 0);
      return (
        <label className="block space-y-1">
          <span className="flex items-center justify-between text-xs font-medium text-stone-700 dark:text-stone-200">
            <span>
              {component.label}
              {component.props.required && <span className="text-rose-500 ml-0.5">*</span>}
            </span>
            {mode === 'edit' && (
              <span className="text-[10px] font-mono text-stone-400">{component.key}</span>
            )}
          </span>
          <div className="flex items-center rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 overflow-hidden focus-within:ring-2 focus-within:ring-amber-400">
            {component.props.prefix && (
              <span className="pl-2.5 pr-1 text-xs text-stone-400 select-none">
                {component.props.prefix}
              </span>
            )}
            <input
              type="number"
              value={Number.isFinite(numVal) ? numVal : 0}
              min={component.props.min}
              max={component.props.max}
              step={component.props.step ?? 1}
              onChange={e => {
                const parsed = Number(e.target.value);
                onUpdateValue(component.key, Number.isFinite(parsed) ? parsed : 0);
              }}
              className="w-full px-2.5 py-2 bg-transparent text-xs tabular-nums text-stone-900 dark:text-stone-100 focus:outline-none"
            />
            {component.props.suffix && (
              <span className="pr-2.5 pl-1 text-xs text-stone-400 select-none">
                {component.props.suffix}
              </span>
            )}
          </div>
        </label>
      );
    }

    case 'slider': {
      const min = component.props.min ?? 0;
      const max = component.props.max ?? 100;
      const step = component.props.step ?? 1;
      const numVal = typeof currentVal === 'number' ? currentVal : Number(currentVal ?? min);
      const safeNum = Number.isFinite(numVal) ? numVal : min;

      return (
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-medium text-stone-700 dark:text-stone-200 truncate">
              {component.label}
            </span>
            <span className="font-semibold tabular-nums text-stone-900 dark:text-stone-100 shrink-0">
              {component.props.prefix || ''}
              {safeNum}
              {component.props.suffix || ''}
            </span>
          </div>
          <input
            type="range"
            min={min}
            max={max}
            step={step}
            value={safeNum}
            aria-label={component.label}
            onChange={e => onUpdateValue(component.key, Number(e.target.value))}
            className="w-full accent-amber-500 cursor-pointer"
          />
          <div className="flex justify-between text-[10px] tabular-nums text-stone-400">
            <span>
              {component.props.prefix || ''}
              {min}
              {component.props.suffix || ''}
            </span>
            {mode === 'edit' && <span className="font-mono">{component.key}</span>}
            <span>
              {component.props.prefix || ''}
              {max}
              {component.props.suffix || ''}
            </span>
          </div>
        </div>
      );
    }

    case 'checkbox': {
      const checked = Boolean(currentVal);
      return (
        <label className="flex items-center justify-between gap-2.5 p-2.5 rounded-xl border border-stone-200/80 dark:border-stone-800 bg-white dark:bg-stone-900/70 cursor-pointer hover:border-amber-400/60 transition-colors">
          <div className="flex items-center gap-2.5 min-w-0">
            <input
              type="checkbox"
              checked={checked}
              onChange={e => onUpdateValue(component.key, e.target.checked)}
              className="w-4 h-4 rounded accent-amber-500 cursor-pointer shrink-0"
            />
            <span className="text-xs font-medium text-stone-800 dark:text-stone-100 truncate">
              {component.label}
            </span>
          </div>
          {mode === 'edit' && (
            <span className="text-[10px] font-mono text-stone-400 shrink-0">{component.key}</span>
          )}
        </label>
      );
    }

    case 'switch': {
      const enabled = Boolean(currentVal);
      return (
        <div className="flex items-center justify-between gap-3 p-2.5 rounded-xl border border-stone-200/80 dark:border-stone-800 bg-white dark:bg-stone-900/70">
          <div className="min-w-0">
            <div className="text-xs font-medium text-stone-800 dark:text-stone-100 truncate">
              {component.label}
            </div>
            {mode === 'edit' && (
              <div className="text-[10px] font-mono text-stone-400">{component.key}</div>
            )}
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={enabled}
            aria-label={component.label}
            onClick={() => onUpdateValue(component.key, !enabled)}
            className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 ${
              enabled ? 'bg-amber-400' : 'bg-stone-300 dark:bg-stone-700'
            }`}
          >
            <span
              className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow transition-transform ${
                enabled ? 'translate-x-4.5' : 'translate-x-1'
              }`}
            />
          </button>
        </div>
      );
    }

    case 'select': {
      const options = component.props.options || [];
      return (
        <label className="block space-y-1">
          <span className="flex items-center justify-between text-xs font-medium text-stone-700 dark:text-stone-200">
            <span>
              {component.label}
              {component.props.required && <span className="text-rose-500 ml-0.5">*</span>}
            </span>
            {mode === 'edit' && (
              <span className="text-[10px] font-mono text-stone-400">{component.key}</span>
            )}
          </span>
          <select
            value={String(currentVal ?? options[0] ?? '')}
            onChange={e => onUpdateValue(component.key, e.target.value)}
            className={INPUT_CLASS}
          >
            {options.map(opt => (
              <option key={opt} value={opt}>
                {opt}
              </option>
            ))}
          </select>
        </label>
      );
    }

    case 'radio_group': {
      const options = component.props.options || [];
      const selected = String(currentVal ?? '');
      return (
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs font-medium text-stone-700 dark:text-stone-200">
            <span>{component.label}</span>
            {mode === 'edit' && (
              <span className="text-[10px] font-mono text-stone-400">{component.key}</span>
            )}
          </div>
          <div className="flex flex-wrap gap-1.5">
            {options.map(opt => {
              const active = selected === opt;
              return (
                <button
                  key={opt}
                  type="button"
                  onClick={() => onUpdateValue(component.key, opt)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 ${
                    active
                      ? 'bg-amber-400 border-amber-400 text-stone-950 font-semibold'
                      : 'bg-white dark:bg-stone-900 border-stone-200 dark:border-stone-700 text-stone-700 dark:text-stone-300 hover:border-amber-400/60'
                  }`}
                >
                  {opt}
                </button>
              );
            })}
          </div>
        </div>
      );
    }

    case 'button':
    case 'reset_button':
    case 'submit_button': {
      const variant =
        component.props.buttonVariant ||
        (component.type === 'submit_button'
          ? 'primary'
          : component.type === 'reset_button'
            ? 'subtle'
            : 'secondary');
      const btnStyle =
        variant === 'primary'
          ? 'bg-amber-400 hover:bg-amber-300 text-stone-950 font-semibold border-amber-400 shadow-2xs'
          : variant === 'secondary'
            ? 'bg-white dark:bg-stone-900 hover:bg-stone-50 dark:hover:bg-stone-800 text-stone-800 dark:text-stone-100 border-stone-200 dark:border-stone-700 font-medium'
            : 'bg-stone-100 dark:bg-stone-800/80 hover:bg-stone-200/70 dark:hover:bg-stone-800 text-stone-700 dark:text-stone-300 border-transparent font-medium';

      return (
        <div className={alignClass}>
          <button
            type="button"
            onClick={() => onTriggerAction(component.id)}
            className={`w-full px-3.5 py-2 rounded-xl border text-xs transition-all active:scale-99 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 ${btnStyle}`}
          >
            {component.label}
          </button>
        </div>
      );
    }

    case 'stat_card': {
      const value = runtime.computed[component.key];
      const formulaErr = runtime.errors[component.id];
      const decimals = component.props.decimals ?? 2;
      const formatted =
        typeof value === 'number' && Number.isFinite(value)
          ? `${component.props.prefix || ''}${value.toLocaleString(undefined, {
              minimumFractionDigits: decimals,
              maximumFractionDigits: decimals,
            })}${component.props.suffix || ''}`
          : '—';

      return (
        <div className={`p-3.5 rounded-xl border ${accent.border} ${accent.bg} ${alignClass}`}>
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-medium text-stone-500 dark:text-stone-400 truncate">
              {component.label}
            </span>
            {mode === 'edit' && (
              <span className="text-[10px] font-mono text-stone-400 truncate max-w-[90px]">
                {component.key}
              </span>
            )}
          </div>
          <div className={`text-xl font-semibold tabular-nums tracking-tight mt-1 ${accent.valueText}`}>
            {formatted}
          </div>
          {component.props.subtitle && (
            <div className="text-[11px] text-stone-500 dark:text-stone-400 mt-0.5 truncate">
              {component.props.subtitle}
            </div>
          )}
          {formulaErr && mode === 'edit' && (
            <div className="flex items-center gap-1 text-[11px] text-rose-600 dark:text-rose-400 mt-1">
              <AlertCircle className="w-3 h-3 shrink-0" />
              <span className="truncate">{formulaErr}</span>
            </div>
          )}
        </div>
      );
    }

    case 'progress': {
      const pct = runtime.progressByComponent[component.id] ?? 0;
      return (
        <div className="p-3 rounded-xl border border-[var(--border-hairline)] bg-white dark:bg-stone-900/70 space-y-2">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-medium text-stone-800 dark:text-stone-100 truncate">
              {component.label}
            </span>
            <span className="font-semibold tabular-nums text-stone-900 dark:text-stone-100">
              {pct}%
            </span>
          </div>
          <div className="w-full h-2 rounded-full bg-stone-200 dark:bg-stone-800 overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-300 ${accent.bar}`}
              style={{ width: `${pct}%` }}
            />
          </div>
        </div>
      );
    }

    case 'table':
      return (
        <InteractiveWidget
          key={`${component.id}_${JSON.stringify(component.props.columns || [])}`}
          data={{
            type: 'table',
            schemaVersion: '2',
            title: component.label,
            columns: component.props.columns || ['Column 1', 'Column 2'],
            rows: component.props.rows || [],
            searchable: component.props.searchable !== false,
            sortable: true,
            pageSize: 8,
          }}
          widgetId={`builder_${toolId}_${component.id}`}
          conversationId={`builder_${toolId}`}
        />
      );

    case 'chart': {
      const liveSeries =
        runtime.chartSeriesByComponent[component.id] || component.props.chartData || [];
      return (
        <InteractiveWidget
          key={`${component.id}_${component.props.chartType || 'bar'}`}
          data={{
            type: 'chart',
            schemaVersion: '2',
            title: component.label,
            chartType: component.props.chartType || 'bar',
            primarySeriesLabel: component.props.primarySeriesLabel || 'Value',
            secondarySeriesLabel: component.props.secondarySeriesLabel,
            data: liveSeries.map(item => ({
              label: item.label,
              value: item.value,
              ...(typeof item.secondaryValue === 'number'
                ? { secondaryValue: item.secondaryValue }
                : {}),
            })),
          }}
          widgetId={`builder_${toolId}_${component.id}`}
          conversationId={`builder_${toolId}`}
        />
      );
    }

    case 'widget_checklist':
    case 'widget_calculator':
    case 'widget_quiz':
    case 'widget_flashcard':
    case 'widget_kanban':
    case 'widget_data_explorer':
    case 'widget_diagram':
    case 'widget_progressive':
      return (
        <InteractiveWidget
          key={component.id}
          data={component.props.widgetConfig || {}}
          widgetId={`builder_${toolId}_${component.id}`}
          conversationId={`builder_${toolId}`}
          onSendMessage={onSendMessage}
        />
      );

    default:
      return (
        <div className="p-3 rounded-xl border border-stone-200 dark:border-stone-800 text-xs text-stone-500">
          {component.label}
        </div>
      );
  }
};
