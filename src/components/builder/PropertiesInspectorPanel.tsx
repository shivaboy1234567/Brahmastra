import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  Plus,
  Sliders,
  Sparkles,
  Trash2,
  Zap,
} from 'lucide-react';
import { validateSafeFormula } from '../../lib/safeFormula.ts';
import type { ChartKind } from '../../lib/widgets/types.ts';
import { validateAndNormalizeWidget } from '../../lib/widgets/validator.ts';
import type {
  ChartSeriesItem,
  ComponentAccent,
  ComponentAlign,
  ComponentSpacing,
  ComponentWidth,
  ToolAction,
  ToolActionType,
  ToolComponent,
  ToolDocument,
  ToolVisibilityCondition,
  VisibilityOperator,
} from '../../lib/builder/types.ts';

interface PropertiesInspectorPanelProps {
  tool: ToolDocument;
  selectedComponent: ToolComponent | null;
  onUpdateToolMeta: (patch: Partial<Pick<ToolDocument, 'name' | 'description'>>) => void;
  onUpdateComponent: (id: string, updater: (comp: ToolComponent) => ToolComponent) => void;
  onUpsertAction: (sourceComponentId: string, action: Omit<ToolAction, 'id' | 'sourceComponentId' | 'trigger'> | null) => void;
  onDeleteComponent: (id: string) => void;
}

const INPUT_CLASS =
  'w-full px-2.5 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-xs text-stone-900 dark:text-stone-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400';

const LABEL_CLASS =
  'block text-[11px] font-medium text-stone-600 dark:text-stone-300 mb-1';

export const PropertiesInspectorPanel: React.FC<PropertiesInspectorPanelProps> = ({
  tool,
  selectedComponent,
  onUpdateToolMeta,
  onUpdateComponent,
  onUpsertAction,
  onDeleteComponent,
}) => {
  const [activeTab, setActiveTab] = useState<'properties' | 'logic' | 'style'>('properties');
  const [widgetJsonDraft, setWidgetJsonDraft] = useState('');
  const [widgetJsonError, setWidgetJsonError] = useState<string | null>(null);

  useEffect(() => {
    if (selectedComponent?.type.startsWith('widget_')) {
      setWidgetJsonDraft(JSON.stringify(selectedComponent.props.widgetConfig || {}, null, 2));
      setWidgetJsonError(null);
    }
  }, [selectedComponent?.id, selectedComponent?.props.widgetConfig]);

  if (!selectedComponent) {
    return (
      <div className="h-full flex flex-col bg-[#F7F6F3] dark:bg-[#141416] border-l border-[var(--border-hairline)] min-h-0">
        <div className="px-3.5 py-3 border-b border-[var(--border-hairline)]">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400">
            Tool Settings
          </span>
        </div>
        <div className="p-3.5 space-y-4 overflow-y-auto flex-1">
          <div>
            <label className={LABEL_CLASS}>Tool Name</label>
            <input
              type="text"
              value={tool.name}
              maxLength={120}
              onChange={e => onUpdateToolMeta({ name: e.target.value })}
              className={INPUT_CLASS}
            />
          </div>
          <div>
            <label className={LABEL_CLASS}>Description</label>
            <textarea
              rows={3}
              value={tool.description}
              maxLength={500}
              onChange={e => onUpdateToolMeta({ description: e.target.value })}
              placeholder="Explain what this tool calculates or collects…"
              className={`${INPUT_CLASS} resize-none`}
            />
          </div>
          <div className="p-3 rounded-xl border border-dashed border-stone-300 dark:border-stone-700 text-xs text-stone-500 dark:text-stone-400 leading-relaxed">
            Click any component on the canvas to edit its properties, data formulas, actions, conditional visibility, or layout width.
          </div>
        </div>
      </div>
    );
  }

  const updateProps = (patch: Partial<ToolComponent['props']>) => {
    onUpdateComponent(selectedComponent.id, c => ({
      ...c,
      props: { ...c.props, ...patch },
    }));
  };

  const variableCandidates = tool.components.filter(
    c =>
      c.id !== selectedComponent.id &&
      [
        'number_input',
        'slider',
        'checkbox',
        'switch',
        'select',
        'radio_group',
        'text_input',
        'stat_card',
      ].includes(c.type)
  );

  const numericVariables = variableCandidates.filter(c =>
    ['number_input', 'slider', 'checkbox', 'switch', 'stat_card'].includes(c.type)
  );

  const checkboxComponents = tool.components.filter(
    c => c.type === 'checkbox' || c.type === 'switch'
  );

  const currentAction = tool.actions.find(a => a.sourceComponentId === selectedComponent.id);

  const isButtonType =
    selectedComponent.type === 'button' ||
    selectedComponent.type === 'reset_button' ||
    selectedComponent.type === 'submit_button';

  const isNumericInput =
    selectedComponent.type === 'number_input' || selectedComponent.type === 'slider';

  const isChoiceInput =
    selectedComponent.type === 'select' || selectedComponent.type === 'radio_group';

  const isBoolInput =
    selectedComponent.type === 'checkbox' || selectedComponent.type === 'switch';

  const formulaStatus = selectedComponent.props.formula
    ? validateSafeFormula(selectedComponent.props.formula)
    : null;

  const keyConflict = tool.components.some(
    c => c.id !== selectedComponent.id && c.key === selectedComponent.key
  );

  return (
    <div className="h-full flex flex-col bg-[#F7F6F3] dark:bg-[#141416] border-l border-[var(--border-hairline)] min-h-0">
      {/* Selected Header */}
      <div className="px-3.5 py-2.5 border-b border-[var(--border-hairline)] flex items-center justify-between gap-2 shrink-0">
        <div className="min-w-0">
          <div className="text-xs font-semibold text-stone-900 dark:text-stone-100 truncate">
            {selectedComponent.label}
          </div>
          <div className="text-[10px] font-mono text-stone-400 truncate">
            {selectedComponent.type}
          </div>
        </div>
        <button
          type="button"
          onClick={() => onDeleteComponent(selectedComponent.id)}
          className="p-1.5 rounded-lg text-stone-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer"
          title="Delete selected component"
          aria-label="Delete selected component"
        >
          <Trash2 className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Inspector Tabs */}
      <div className="px-3 py-2 border-b border-[var(--border-hairline)] flex items-center gap-1 shrink-0">
        {(
          [
            { id: 'properties', label: 'Properties', icon: Sliders },
            { id: 'logic', label: 'Data & Logic', icon: Zap },
            { id: 'style', label: 'Style', icon: Eye },
          ] as const
        ).map(tab => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`flex-1 inline-flex items-center justify-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium transition-colors cursor-pointer ${
                active
                  ? 'bg-amber-400 text-stone-950 font-semibold'
                  : 'text-stone-600 dark:text-stone-300 hover:bg-stone-200/70 dark:hover:bg-stone-800'
              }`}
            >
              <Icon className="w-3 h-3" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Tab Body */}
      <div className="flex-1 overflow-y-auto p-3.5 space-y-3.5 min-h-0">
        {activeTab === 'properties' && (
          <>
            <div>
              <label className={LABEL_CLASS}>Label</label>
              <input
                type="text"
                value={selectedComponent.label}
                maxLength={120}
                onChange={e =>
                  onUpdateComponent(selectedComponent.id, c => ({
                    ...c,
                    label: e.target.value,
                  }))
                }
                className={INPUT_CLASS}
              />
            </div>

            <div>
              <label className={LABEL_CLASS}>Variable Key (for formulas &amp; bindings)</label>
              <input
                type="text"
                value={selectedComponent.key}
                maxLength={48}
                onChange={e => {
                  const clean = e.target.value.replace(/[^a-zA-Z0-9_]/g, '_');
                  onUpdateComponent(selectedComponent.id, c => ({
                    ...c,
                    key: clean,
                  }));
                }}
                className={`${INPUT_CLASS} font-mono`}
              />
              {keyConflict && (
                <p className="text-[11px] text-rose-600 dark:text-rose-400 mt-1">
                  This variable key is already used by another block.
                </p>
              )}
            </div>

            {(selectedComponent.type === 'heading' ||
              selectedComponent.type === 'text' ||
              selectedComponent.type === 'card') && (
              <>
                {selectedComponent.type === 'heading' && (
                  <div>
                    <label className={LABEL_CLASS}>Heading Level</label>
                    <select
                      value={selectedComponent.props.level || 'h2'}
                      onChange={e =>
                        updateProps({ level: e.target.value as 'h1' | 'h2' | 'h3' })
                      }
                      className={INPUT_CLASS}
                    >
                      <option value="h1">H1 · Large Title</option>
                      <option value="h2">H2 · Section Heading</option>
                      <option value="h3">H3 · Subsection</option>
                    </select>
                  </div>
                )}
                {selectedComponent.type === 'card' && (
                  <div>
                    <label className={LABEL_CLASS}>Subtitle</label>
                    <input
                      type="text"
                      value={selectedComponent.props.subtitle || ''}
                      onChange={e => updateProps({ subtitle: e.target.value })}
                      className={INPUT_CLASS}
                    />
                  </div>
                )}
                <div>
                  <label className={LABEL_CLASS}>Content Text</label>
                  <textarea
                    rows={3}
                    value={selectedComponent.props.text || ''}
                    onChange={e => updateProps({ text: e.target.value })}
                    className={`${INPUT_CLASS} resize-none`}
                  />
                </div>
              </>
            )}

            {selectedComponent.type === 'image' && (
              <>
                <div>
                  <label className={LABEL_CLASS}>Image URL (https://)</label>
                  <input
                    type="url"
                    value={selectedComponent.props.src || ''}
                    placeholder="https://example.com/diagram.png"
                    onChange={e => updateProps({ src: e.target.value })}
                    className={INPUT_CLASS}
                  />
                </div>
                <div>
                  <label className={LABEL_CLASS}>Alt Text</label>
                  <input
                    type="text"
                    value={selectedComponent.props.alt || ''}
                    onChange={e => updateProps({ alt: e.target.value })}
                    className={INPUT_CLASS}
                  />
                </div>
                <div>
                  <label className={LABEL_CLASS}>Aspect Ratio</label>
                  <select
                    value={selectedComponent.props.aspect || '16:9'}
                    onChange={e =>
                      updateProps({
                        aspect: e.target.value as 'auto' | '16:9' | '4:3' | '1:1',
                      })
                    }
                    className={INPUT_CLASS}
                  >
                    <option value="16:9">16:9 Wide</option>
                    <option value="4:3">4:3 Standard</option>
                    <option value="1:1">1:1 Square</option>
                    <option value="auto">Natural Height</option>
                  </select>
                </div>
              </>
            )}

            {(selectedComponent.type === 'text_input' ||
              selectedComponent.type === 'date_input') && (
              <>
                {selectedComponent.type === 'text_input' && (
                  <div>
                    <label className={LABEL_CLASS}>Placeholder</label>
                    <input
                      type="text"
                      value={selectedComponent.props.placeholder || ''}
                      onChange={e => updateProps({ placeholder: e.target.value })}
                      className={INPUT_CLASS}
                    />
                  </div>
                )}
                <div>
                  <label className={LABEL_CLASS}>Default Value</label>
                  <input
                    type={selectedComponent.type === 'date_input' ? 'date' : 'text'}
                    value={String(selectedComponent.props.defaultValue ?? '')}
                    onChange={e => updateProps({ defaultValue: e.target.value })}
                    className={INPUT_CLASS}
                  />
                </div>
              </>
            )}

            {isNumericInput && (
              <>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className={LABEL_CLASS}>Default Value</label>
                    <input
                      type="number"
                      value={Number(selectedComponent.props.defaultValue ?? 0)}
                      onChange={e =>
                        updateProps({ defaultValue: Number(e.target.value) || 0 })
                      }
                      className={INPUT_CLASS}
                    />
                  </div>
                  <div>
                    <label className={LABEL_CLASS}>Step</label>
                    <input
                      type="number"
                      min={0.01}
                      step="any"
                      value={selectedComponent.props.step ?? 1}
                      onChange={e =>
                        updateProps({ step: Math.max(0.01, Number(e.target.value) || 1) })
                      }
                      className={INPUT_CLASS}
                    />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className={LABEL_CLASS}>Min</label>
                    <input
                      type="number"
                      value={selectedComponent.props.min ?? 0}
                      onChange={e => updateProps({ min: Number(e.target.value) })}
                      className={INPUT_CLASS}
                    />
                  </div>
                  <div>
                    <label className={LABEL_CLASS}>Max</label>
                    <input
                      type="number"
                      value={selectedComponent.props.max ?? 1000}
                      onChange={e => updateProps({ max: Number(e.target.value) })}
                      className={INPUT_CLASS}
                    />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className={LABEL_CLASS}>Prefix (e.g. $)</label>
                    <input
                      type="text"
                      maxLength={8}
                      value={selectedComponent.props.prefix || ''}
                      onChange={e => updateProps({ prefix: e.target.value })}
                      className={INPUT_CLASS}
                    />
                  </div>
                  <div>
                    <label className={LABEL_CLASS}>Suffix (e.g. %)</label>
                    <input
                      type="text"
                      maxLength={8}
                      value={selectedComponent.props.suffix || ''}
                      onChange={e => updateProps({ suffix: e.target.value })}
                      className={INPUT_CLASS}
                    />
                  </div>
                </div>
              </>
            )}

            {isBoolInput && (
              <label className="flex items-center justify-between p-2.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 cursor-pointer">
                <span className="text-xs font-medium text-stone-700 dark:text-stone-200">
                  Checked / Enabled by default
                </span>
                <input
                  type="checkbox"
                  checked={Boolean(selectedComponent.props.defaultValue)}
                  onChange={e => updateProps({ defaultValue: e.target.checked })}
                  className="accent-amber-500"
                />
              </label>
            )}

            {isChoiceInput && (
              <>
                <div>
                  <label className={LABEL_CLASS}>Options (one per line)</label>
                  <textarea
                    rows={4}
                    value={(selectedComponent.props.options || []).join('\n')}
                    onChange={e => {
                      const opts = e.target.value
                        .split('\n')
                        .map(s => s.trim())
                        .filter(Boolean);
                      updateProps({
                        options: opts,
                        defaultValue: opts[0] || '',
                      });
                    }}
                    className={`${INPUT_CLASS} resize-none`}
                  />
                </div>
                <div>
                  <label className={LABEL_CLASS}>Default Selected Option</label>
                  <select
                    value={String(selectedComponent.props.defaultValue ?? '')}
                    onChange={e => updateProps({ defaultValue: e.target.value })}
                    className={INPUT_CLASS}
                  >
                    {(selectedComponent.props.options || []).map(opt => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </div>
              </>
            )}

            {(selectedComponent.type === 'text_input' ||
              selectedComponent.type === 'number_input' ||
              selectedComponent.type === 'select' ||
              selectedComponent.type === 'date_input') && (
              <label className="flex items-center justify-between p-2.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 cursor-pointer">
                <span className="text-xs font-medium text-stone-700 dark:text-stone-200">
                  Required on Submit
                </span>
                <input
                  type="checkbox"
                  checked={Boolean(selectedComponent.props.required)}
                  onChange={e => updateProps({ required: e.target.checked })}
                  className="accent-amber-500"
                />
              </label>
            )}

            {selectedComponent.type === 'stat_card' && (
              <>
                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className={LABEL_CLASS}>Prefix</label>
                    <input
                      type="text"
                      maxLength={8}
                      value={selectedComponent.props.prefix || ''}
                      onChange={e => updateProps({ prefix: e.target.value })}
                      className={INPUT_CLASS}
                    />
                  </div>
                  <div>
                    <label className={LABEL_CLASS}>Suffix</label>
                    <input
                      type="text"
                      maxLength={8}
                      value={selectedComponent.props.suffix || ''}
                      onChange={e => updateProps({ suffix: e.target.value })}
                      className={INPUT_CLASS}
                    />
                  </div>
                  <div>
                    <label className={LABEL_CLASS}>Decimals</label>
                    <input
                      type="number"
                      min={0}
                      max={6}
                      value={selectedComponent.props.decimals ?? 2}
                      onChange={e =>
                        updateProps({
                          decimals: Math.max(0, Math.min(6, Number(e.target.value) || 0)),
                        })
                      }
                      className={INPUT_CLASS}
                    />
                  </div>
                </div>
                <div>
                  <label className={LABEL_CLASS}>Subtitle</label>
                  <input
                    type="text"
                    value={selectedComponent.props.subtitle || ''}
                    onChange={e => updateProps({ subtitle: e.target.value })}
                    className={INPUT_CLASS}
                  />
                </div>
              </>
            )}

            {selectedComponent.type === 'chart' && (
              <>
                <div>
                  <label className={LABEL_CLASS}>Chart Type</label>
                  <select
                    value={selectedComponent.props.chartType || 'bar'}
                    onChange={e =>
                      updateProps({ chartType: e.target.value as ChartKind })
                    }
                    className={INPUT_CLASS}
                  >
                    <option value="bar">Bar Chart</option>
                    <option value="line">Line Chart</option>
                    <option value="area">Area Chart</option>
                    <option value="pie">Pie Chart</option>
                    <option value="donut">Donut Chart</option>
                    <option value="comparison">Comparison Bars</option>
                  </select>
                </div>
                <div>
                  <label className={LABEL_CLASS}>Primary Series Label</label>
                  <input
                    type="text"
                    value={selectedComponent.props.primarySeriesLabel || 'Value'}
                    onChange={e => updateProps({ primarySeriesLabel: e.target.value })}
                    className={INPUT_CLASS}
                  />
                </div>
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-medium text-stone-600 dark:text-stone-300">
                      Data Series &amp; Live Bindings
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        const next = [
                          ...(selectedComponent.props.chartData || []),
                          { label: 'New Slice', value: 50 },
                        ];
                        updateProps({ chartData: next });
                      }}
                      className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-amber-600 dark:text-amber-400 cursor-pointer"
                    >
                      <Plus className="w-3 h-3" />
                      <span>Point</span>
                    </button>
                  </div>
                  {(selectedComponent.props.chartData || []).map((pt: ChartSeriesItem, idx: number) => (
                    <div
                      key={idx}
                      className="p-2 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 space-y-1.5"
                    >
                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          value={pt.label}
                          placeholder="Label"
                          onChange={e => {
                            const next = [...(selectedComponent.props.chartData || [])];
                            next[idx] = { ...pt, label: e.target.value };
                            updateProps({ chartData: next });
                          }}
                          className={`${INPUT_CLASS} flex-1`}
                        />
                        <input
                          type="number"
                          value={pt.value}
                          onChange={e => {
                            const next = [...(selectedComponent.props.chartData || [])];
                            next[idx] = { ...pt, value: Number(e.target.value) || 0 };
                            updateProps({ chartData: next });
                          }}
                          className={`${INPUT_CLASS} w-20`}
                        />
                        <button
                          type="button"
                          onClick={() => {
                            const next = (selectedComponent.props.chartData || []).filter(
                              (_, i) => i !== idx
                            );
                            updateProps({ chartData: next });
                          }}
                          className="p-1 text-stone-400 hover:text-rose-500 cursor-pointer"
                          aria-label="Remove chart data point"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                      <input
                        type="text"
                        value={pt.valueBinding || ''}
                        placeholder="Optional live formula (e.g. gross_mrr)"
                        onChange={e => {
                          const next = [...(selectedComponent.props.chartData || [])];
                          next[idx] = {
                            ...pt,
                            valueBinding: e.target.value || undefined,
                          };
                          updateProps({ chartData: next });
                        }}
                        className={`${INPUT_CLASS} font-mono text-[11px]`}
                      />
                    </div>
                  ))}
                </div>
              </>
            )}

            {selectedComponent.type === 'table' && (
              <>
                <div>
                  <label className={LABEL_CLASS}>Columns (comma-separated)</label>
                  <input
                    type="text"
                    value={(selectedComponent.props.columns || []).join(', ')}
                    onChange={e =>
                      updateProps({
                        columns: e.target.value
                          .split(',')
                          .map(s => s.trim())
                          .filter(Boolean),
                      })
                    }
                    className={INPUT_CLASS}
                  />
                </div>
                <div>
                  <label className={LABEL_CLASS}>Rows (one row per line, comma-separated)</label>
                  <textarea
                    rows={5}
                    value={(selectedComponent.props.rows || [])
                      .map(r => r.join(', '))
                      .join('\n')}
                    onChange={e => {
                      const rows = e.target.value
                        .split('\n')
                        .filter(line => line.trim().length > 0)
                        .map(line =>
                          line.split(',').map(cell => {
                            const t = cell.trim();
                            const n = Number(t);
                            return t !== '' && Number.isFinite(n) ? n : t;
                          })
                        );
                      updateProps({ rows });
                    }}
                    className={`${INPUT_CLASS} font-mono text-[11px] resize-none`}
                  />
                </div>
              </>
            )}

            {selectedComponent.type.startsWith('widget_') && (
              <div className="space-y-2">
                <label className={LABEL_CLASS}>Embedded Widget JSON Configuration</label>
                <textarea
                  rows={10}
                  value={widgetJsonDraft}
                  onChange={e => setWidgetJsonDraft(e.target.value)}
                  className={`${INPUT_CLASS} font-mono text-[11px] resize-y`}
                />
                {widgetJsonError && (
                  <div className="flex items-center gap-1 text-[11px] text-rose-600 dark:text-rose-400">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                    <span>{widgetJsonError}</span>
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => {
                    try {
                      const parsed = JSON.parse(widgetJsonDraft);
                      const check = validateAndNormalizeWidget(parsed);
                      if (!check.ok) {
                        setWidgetJsonError(check.error);
                        return;
                      }
                      setWidgetJsonError(null);
                      updateProps({ widgetConfig: check.widget });
                    } catch (err) {
                      setWidgetJsonError(err instanceof Error ? err.message : 'Invalid JSON');
                    }
                  }}
                  className="w-full py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-stone-950 text-xs font-semibold cursor-pointer"
                >
                  Apply Widget JSON
                </button>
              </div>
            )}
          </>
        )}

        {activeTab === 'logic' && (
          <>
            {/* Formula section for stat_card */}
            {selectedComponent.type === 'stat_card' && (
              <div className="space-y-2">
                <label className={LABEL_CLASS}>
                  Safe Formula Expression (no eval)
                </label>
                <textarea
                  rows={2}
                  value={selectedComponent.props.formula || ''}
                  onChange={e => updateProps({ formula: e.target.value })}
                  placeholder="e.g. amount * (1 + rate / 100)"
                  className={`${INPUT_CLASS} font-mono resize-none`}
                />
                {formulaStatus && (
                  <div
                    className={`flex items-center gap-1 text-[11px] ${
                      formulaStatus.valid
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-rose-600 dark:text-rose-400'
                    }`}
                  >
                    {formulaStatus.valid ? (
                      <>
                        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                        <span>Valid arithmetic formula</span>
                      </>
                    ) : (
                      <>
                        <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                        <span>{formulaStatus.error}</span>
                      </>
                    )}
                  </div>
                )}
                {numericVariables.length > 0 && (
                  <div className="space-y-1">
                    <div className="text-[11px] text-stone-500">Insert variable key:</div>
                    <div className="flex flex-wrap gap-1">
                      {numericVariables.map(v => (
                        <button
                          key={v.id}
                          type="button"
                          onClick={() =>
                            updateProps({
                              formula: selectedComponent.props.formula
                                ? `${selectedComponent.props.formula} + ${v.key}`
                                : v.key,
                            })
                          }
                          className="px-1.5 py-0.5 rounded border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 font-mono text-[10px] text-stone-700 dark:text-stone-300 hover:border-amber-400 cursor-pointer"
                        >
                          {v.key}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Progress logic */}
            {selectedComponent.type === 'progress' && (
              <div className="space-y-3">
                <div>
                  <label className={LABEL_CLASS}>Progress Data Source</label>
                  <select
                    value={selectedComponent.props.progressMode || 'fixed'}
                    onChange={e =>
                      updateProps({
                        progressMode: e.target.value as 'fixed' | 'formula' | 'checkboxes',
                      })
                    }
                    className={INPUT_CLASS}
                  >
                    <option value="checkboxes">Count Checked Checkboxes / Switches</option>
                    <option value="formula">Compute from Safe Formula (0–100)</option>
                    <option value="fixed">Fixed Percentage</option>
                  </select>
                </div>

                {selectedComponent.props.progressMode === 'fixed' && (
                  <div>
                    <label className={LABEL_CLASS}>Fixed Percentage (0–100)</label>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      value={Number(selectedComponent.props.defaultValue ?? 50)}
                      onChange={e =>
                        updateProps({
                          defaultValue: Math.max(0, Math.min(100, Number(e.target.value) || 0)),
                        })
                      }
                      className={INPUT_CLASS}
                    />
                  </div>
                )}

                {selectedComponent.props.progressMode === 'formula' && (
                  <div>
                    <label className={LABEL_CLASS}>Formula (evaluates to 0–100)</label>
                    <input
                      type="text"
                      value={selectedComponent.props.formula || ''}
                      onChange={e => updateProps({ formula: e.target.value })}
                      placeholder="(completed / max(total, 1)) * 100"
                      className={`${INPUT_CLASS} font-mono`}
                    />
                  </div>
                )}

                {selectedComponent.props.progressMode === 'checkboxes' && (
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-medium text-stone-600 dark:text-stone-300">
                      Tracked Checkboxes (leave none selected to track all)
                    </div>
                    {checkboxComponents.length === 0 ? (
                      <p className="text-[11px] text-stone-400">
                        Add Checkbox or Switch blocks to drive this progress bar automatically.
                      </p>
                    ) : (
                      checkboxComponents.map(cb => {
                        const selectedKeys = selectedComponent.props.progressSourceKeys || [];
                        const checked = selectedKeys.includes(cb.key);
                        return (
                          <label
                            key={cb.id}
                            className="flex items-center gap-2 text-xs text-stone-700 dark:text-stone-200 cursor-pointer"
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={e => {
                                const next = e.target.checked
                                  ? [...selectedKeys, cb.key]
                                  : selectedKeys.filter(k => k !== cb.key);
                                updateProps({ progressSourceKeys: next });
                              }}
                              className="accent-amber-500"
                            />
                            <span className="truncate">{cb.label}</span>
                            <span className="font-mono text-[10px] text-stone-400 ml-auto">
                              {cb.key}
                            </span>
                          </label>
                        );
                      })
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Button Click Action Editor */}
            {isButtonType && (
              <div className="space-y-2.5 p-3 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-stone-800 dark:text-stone-100">
                  <Sparkles className="w-3.5 h-3.5 text-amber-500" />
                  <span>On Click Action</span>
                </div>

                <div>
                  <label className={LABEL_CLASS}>Action Type</label>
                  <select
                    value={
                      currentAction?.actionType ||
                      (selectedComponent.type === 'reset_button'
                        ? 'reset_all'
                        : selectedComponent.type === 'submit_button'
                          ? 'submit_tool'
                          : 'set_value')
                    }
                    onChange={e => {
                      const nextType = e.target.value as ToolActionType;
                      onUpsertAction(selectedComponent.id, {
                        actionType: nextType,
                        targetKey: currentAction?.targetKey || variableCandidates[0]?.key,
                        value: currentAction?.value,
                        stepDelta: currentAction?.stepDelta ?? 1,
                      });
                    }}
                    className={INPUT_CLASS}
                  >
                    <option value="reset_all">Reset All Inputs to Default</option>
                    <option value="submit_tool">Validate &amp; Submit Summary</option>
                    <option value="send_to_chat">Send Tool Summary to Chat</option>
                    <option value="set_value">Set Target Component Value</option>
                    <option value="increment">Increment Numeric Value</option>
                    <option value="toggle_bool">Toggle Checkbox / Switch</option>
                  </select>
                </div>

                {(currentAction?.actionType === 'set_value' ||
                  currentAction?.actionType === 'increment' ||
                  currentAction?.actionType === 'toggle_bool') && (
                  <div>
                    <label className={LABEL_CLASS}>Target Component Key</label>
                    <select
                      value={currentAction?.targetKey || ''}
                      onChange={e =>
                        onUpsertAction(selectedComponent.id, {
                          ...currentAction,
                          targetKey: e.target.value,
                        })
                      }
                      className={INPUT_CLASS}
                    >
                      <option value="">Select component…</option>
                      {variableCandidates.map(c => (
                        <option key={c.id} value={c.key}>
                          {c.label} ({c.key})
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {currentAction?.actionType === 'set_value' && (
                  <div>
                    <label className={LABEL_CLASS}>New Value</label>
                    <input
                      type="text"
                      value={String(currentAction?.value ?? '')}
                      onChange={e => {
                        const raw = e.target.value;
                        const parsed =
                          raw === 'true'
                            ? true
                            : raw === 'false'
                              ? false
                              : raw !== '' && Number.isFinite(Number(raw))
                                ? Number(raw)
                                : raw;
                        onUpsertAction(selectedComponent.id, {
                          ...currentAction,
                          value: parsed,
                        });
                      }}
                      className={INPUT_CLASS}
                    />
                  </div>
                )}

                {currentAction?.actionType === 'increment' && (
                  <div>
                    <label className={LABEL_CLASS}>Step Delta (e.g. 10 or -5)</label>
                    <input
                      type="number"
                      value={currentAction?.stepDelta ?? 1}
                      onChange={e =>
                        onUpsertAction(selectedComponent.id, {
                          ...currentAction,
                          stepDelta: Number(e.target.value) || 0,
                        })
                      }
                      className={INPUT_CLASS}
                    />
                  </div>
                )}
              </div>
            )}

            {/* Conditional Visibility */}
            <div className="space-y-2.5 p-3 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-stone-800 dark:text-stone-100">
                  Conditional Visibility
                </span>
                {selectedComponent.visibilityCondition && (
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateComponent(selectedComponent.id, c => {
                        const copy = { ...c };
                        delete copy.visibilityCondition;
                        return copy;
                      })
                    }
                    className="text-[11px] text-rose-500 hover:underline cursor-pointer"
                  >
                    Clear rule
                  </button>
                )}
              </div>

              <div>
                <label className={LABEL_CLASS}>Show Only When Component</label>
                <select
                  value={selectedComponent.visibilityCondition?.dependsOnKey || ''}
                  onChange={e => {
                    const key = e.target.value;
                    if (!key) {
                      onUpdateComponent(selectedComponent.id, c => {
                        const copy = { ...c };
                        delete copy.visibilityCondition;
                        return copy;
                      });
                      return;
                    }
                    const nextCond: ToolVisibilityCondition = {
                      dependsOnKey: key,
                      operator:
                        selectedComponent.visibilityCondition?.operator || 'is_truthy',
                      value: selectedComponent.visibilityCondition?.value,
                    };
                    onUpdateComponent(selectedComponent.id, c => ({
                      ...c,
                      visibilityCondition: nextCond,
                    }));
                  }}
                  className={INPUT_CLASS}
                >
                  <option value="">Always visible</option>
                  {variableCandidates.map(v => (
                    <option key={v.id} value={v.key}>
                      {v.label} ({v.key})
                    </option>
                  ))}
                </select>
              </div>

              {selectedComponent.visibilityCondition && (
                <>
                  <div>
                    <label className={LABEL_CLASS}>Condition</label>
                    <select
                      value={selectedComponent.visibilityCondition.operator}
                      onChange={e =>
                        onUpdateComponent(selectedComponent.id, c => ({
                          ...c,
                          visibilityCondition: {
                            dependsOnKey: c.visibilityCondition?.dependsOnKey || '',
                            operator: e.target.value as VisibilityOperator,
                            value: c.visibilityCondition?.value,
                          },
                        }))
                      }
                      className={INPUT_CLASS}
                    >
                      <option value="is_truthy">Is checked / true</option>
                      <option value="is_falsy">Is unchecked / false</option>
                      <option value="equals">Equals value</option>
                      <option value="not_equals">Does not equal value</option>
                      <option value="gt">Greater than (&gt;)</option>
                      <option value="lt">Less than (&lt;)</option>
                    </select>
                  </div>

                  {selectedComponent.visibilityCondition.operator !== 'is_truthy' &&
                    selectedComponent.visibilityCondition.operator !== 'is_falsy' && (
                      <div>
                        <label className={LABEL_CLASS}>Target Value</label>
                        <input
                          type="text"
                          value={String(selectedComponent.visibilityCondition.value ?? '')}
                          onChange={e =>
                            onUpdateComponent(selectedComponent.id, c => ({
                              ...c,
                              visibilityCondition: {
                                dependsOnKey: c.visibilityCondition?.dependsOnKey || '',
                                operator: c.visibilityCondition?.operator || 'equals',
                                value: e.target.value,
                              },
                            }))
                          }
                          placeholder="e.g. Production or 100"
                          className={INPUT_CLASS}
                        />
                      </div>
                    )}
                </>
              )}
            </div>
          </>
        )}

        {activeTab === 'style' && (
          <>
            <div>
              <label className={LABEL_CLASS}>Width on Desktop Canvas</label>
              <div className="grid grid-cols-3 gap-1.5">
                {(
                  [
                    { id: 'full', label: '100%' },
                    { id: 'half', label: '50%' },
                    { id: 'third', label: '33%' },
                  ] as const
                ).map(opt => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() =>
                      onUpdateComponent(selectedComponent.id, c => ({
                        ...c,
                        width: opt.id as ComponentWidth,
                      }))
                    }
                    className={`py-1.5 rounded-lg border text-xs font-medium cursor-pointer ${
                      selectedComponent.width === opt.id
                        ? 'bg-amber-400 border-amber-400 text-stone-950 font-semibold'
                        : 'bg-white dark:bg-stone-900 border-stone-200 dark:border-stone-700 text-stone-700 dark:text-stone-300'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className={LABEL_CLASS}>Vertical Spacing</label>
              <select
                value={selectedComponent.spacing}
                onChange={e =>
                  onUpdateComponent(selectedComponent.id, c => ({
                    ...c,
                    spacing: e.target.value as ComponentSpacing,
                  }))
                }
                className={INPUT_CLASS}
              >
                <option value="compact">Compact</option>
                <option value="normal">Normal</option>
                <option value="relaxed">Relaxed</option>
              </select>
            </div>

            <div>
              <label className={LABEL_CLASS}>Text Alignment</label>
              <div className="grid grid-cols-3 gap-1.5">
                {(['left', 'center', 'right'] as ComponentAlign[]).map(align => (
                  <button
                    key={align}
                    type="button"
                    onClick={() =>
                      onUpdateComponent(selectedComponent.id, c => ({
                        ...c,
                        align,
                      }))
                    }
                    className={`py-1.5 rounded-lg border text-xs capitalize cursor-pointer ${
                      (selectedComponent.align || 'left') === align
                        ? 'bg-amber-400 border-amber-400 text-stone-950 font-semibold'
                        : 'bg-white dark:bg-stone-900 border-stone-200 dark:border-stone-700 text-stone-700 dark:text-stone-300'
                    }`}
                  >
                    {align}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className={LABEL_CLASS}>Accent Color</label>
              <div className="grid grid-cols-5 gap-1.5">
                {(['amber', 'emerald', 'sky', 'rose', 'stone'] as ComponentAccent[]).map(col => (
                  <button
                    key={col}
                    type="button"
                    onClick={() =>
                      onUpdateComponent(selectedComponent.id, c => ({
                        ...c,
                        accentColor: col,
                      }))
                    }
                    className={`py-1.5 rounded-lg border text-[11px] capitalize cursor-pointer ${
                      (selectedComponent.accentColor || 'amber') === col
                        ? 'bg-amber-400 border-amber-400 text-stone-950 font-semibold'
                        : 'bg-white dark:bg-stone-900 border-stone-200 dark:border-stone-700 text-stone-700 dark:text-stone-300'
                    }`}
                  >
                    {col}
                  </button>
                ))}
              </div>
            </div>

            <label className="flex items-center justify-between p-2.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 cursor-pointer">
              <span className="text-xs font-medium text-stone-700 dark:text-stone-200">
                Hide Block in Preview
              </span>
              <input
                type="checkbox"
                checked={Boolean(selectedComponent.hidden)}
                onChange={e =>
                  onUpdateComponent(selectedComponent.id, c => ({
                    ...c,
                    hidden: e.target.checked,
                  }))
                }
                className="accent-amber-500"
              />
            </label>
          </>
        )}
      </div>
    </div>
  );
};
