import { validateSafeFormula } from '../safeFormula.ts';
import { sanitizeSvgSafe } from '../svgSanitizer.ts';
import type {
  CalculatorInputData,
  CalculatorOutputData,
  CalculatorVariant,
  ChartDatum,
  ChartKind,
  ChecklistItemData,
  ChecklistPriority,
  DiagramStepData,
  FlashcardItemData,
  FormFieldData,
  FormFieldType,
  KanbanCardData,
  KanbanColumnData,
  NormalizedWidgetData,
  ProgressiveStepData,
  QuestionOptionData,
  QuizQuestionData,
  WidgetSchemaVersion,
  WidgetType,
  WidgetValidationResult,
} from './types.ts';

const MAX_WIDGET_JSON_BYTES = 180 * 1024;
const MAX_CHECKLIST_ITEMS = 120;
const MAX_TABLE_ROWS = 500;
const MAX_TABLE_COLS = 30;
const MAX_DIAGRAM_STEPS = 40;
const MAX_PROGRESSIVE_STEPS = 30;
const MAX_CHART_POINTS = 100;
const MAX_FORM_FIELDS = 35;
const MAX_QUIZ_QUESTIONS = 60;
const MAX_FLASHCARDS = 80;
const MAX_KANBAN_COLUMNS = 12;
const MAX_KANBAN_CARDS = 120;

const ALIAS_TO_CANONICAL: Record<string, WidgetType> = {
  checklist: 'checklist',
  tasks: 'checklist',
  task_checklist: 'checklist',
  todo: 'checklist',
  todos: 'checklist',
  checkboxes: 'checklist',

  diagram: 'diagram',
  architecture: 'diagram',
  interactive_diagram: 'diagram',
  lifecycle: 'diagram',
  request_lifecycle: 'diagram',
  flowchart: 'diagram',

  progressive: 'progressive',
  progressive_explanation: 'progressive',
  progressive_response: 'progressive',
  how_it_works: 'progressive',
  live_explanation: 'progressive',
  stepper: 'progressive',

  table: 'table',
  table_diagram: 'table',
  spreadsheet: 'table',
  grid: 'table',

  svg: 'svg',
  architecture_sketch: 'svg',
  vector: 'svg',

  chart: 'chart',
  charts: 'chart',
  bar_chart: 'chart',
  line_chart: 'chart',
  area_chart: 'chart',
  pie_chart: 'chart',
  donut_chart: 'chart',
  comparison_chart: 'chart',

  calculator: 'calculator',
  calc: 'calculator',
  split_bill: 'calculator',
  loan: 'calculator',
  compound_interest: 'calculator',

  form: 'form',
  dynamic_form: 'form',

  question: 'question',
  questions: 'question',
  buttons: 'question',
  choices: 'question',
  choice: 'question',
  poll: 'question',

  quiz: 'quiz',
  assessment: 'quiz',
  trivia: 'quiz',

  flashcard: 'flashcard',
  flashcards: 'flashcard',
  cards: 'flashcard',
  study_cards: 'flashcard',

  kanban: 'kanban',
  kanban_board: 'kanban',
  board: 'kanban',

  data_explorer: 'data_explorer',
  explorer: 'data_explorer',
  dataset: 'data_explorer',
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function asCleanString(value: unknown, maxLen = 5000): string {
  if (typeof value === 'string') return value.trim().slice(0, maxLen);
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  return '';
}

function asFiniteNumber(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim()) {
    const cleaned = value.replace(/[$,%\s,]/g, '');
    const parsed = Number(cleaned);
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
}

function normalizePriority(value: unknown): ChecklistPriority {
  const raw = asCleanString(value, 20).toLowerCase();
  if (raw === 'high' || raw === 'urgent' || raw === 'p0' || raw === 'p1') return 'high';
  if (raw === 'low' || raw === 'p3') return 'low';
  return 'medium';
}

function normalizeSchemaVersion(raw: Record<string, unknown>): WidgetSchemaVersion {
  const v = asCleanString(raw.schemaVersion ?? raw.version, 8);
  return v === '2' || v === '2.0' ? '2' : '1';
}

export function extractReadableFallbackText(raw: unknown): string {
  if (typeof raw === 'string') return raw.slice(0, 800);
  if (!isRecord(raw)) return '';
  const parts: string[] = [];
  const title = asCleanString(raw.title, 200);
  const subtitle = asCleanString(raw.subtitle, 300);
  const question = asCleanString(raw.question, 300);
  if (title) parts.push(`Title: ${title}`);
  if (subtitle) parts.push(subtitle);
  if (question) parts.push(`Question: ${question}`);
  return parts.join('\n').slice(0, 800);
}

export function resolveCanonicalWidgetType(raw: Record<string, unknown>): WidgetType | null {
  const rawType = asCleanString(raw.type ?? raw.widgetType, 64)
    .toLowerCase()
    .replace(/[\s-]+/g, '_');

  if (rawType && ALIAS_TO_CANONICAL[rawType]) {
    return ALIAS_TO_CANONICAL[rawType];
  }

  // Structural inference for backward compatibility when type is omitted
  if (Array.isArray(raw.questions)) return 'quiz';
  if (Array.isArray(raw.cards) && !Array.isArray(raw.columns)) return 'flashcard';
  if (Array.isArray(raw.columns) && Array.isArray(raw.cards)) return 'kanban';
  if (Array.isArray(raw.columns) && Array.isArray(raw.rows)) return 'table';
  if (typeof raw.formula === 'string' || Array.isArray(raw.outputs)) return 'calculator';
  if (Array.isArray(raw.fields)) return 'form';
  if (Array.isArray(raw.options) && (raw.question || raw.title)) return 'question';
  if (Array.isArray(raw.steps)) {
    const first = raw.steps[0];
    if (isRecord(first) && ('summary' in first || 'detail' in first) && !('role' in first) && !('label' in first)) {
      return 'progressive';
    }
    return 'diagram';
  }
  if (Array.isArray(raw.items)) return 'checklist';
  if (Array.isArray(raw.data)) return 'chart';
  if (typeof raw.content === 'string' && raw.content.includes('<svg')) return 'svg';

  return null;
}

export function validateAndNormalizeWidget(rawInput: unknown): WidgetValidationResult {
  if (!isRecord(rawInput)) {
    return {
      ok: false,
      error: 'Widget payload must be a JSON object.',
      readableFallback: extractReadableFallbackText(rawInput),
    };
  }

  try {
    const serializedLen = JSON.stringify(rawInput).length;
    if (serializedLen > MAX_WIDGET_JSON_BYTES) {
      return {
        ok: false,
        error: `Widget payload exceeds size limit (${Math.round(MAX_WIDGET_JSON_BYTES / 1024)} KB).`,
        readableFallback: extractReadableFallbackText(rawInput),
      };
    }
  } catch {
    return { ok: false, error: 'Widget payload could not be serialized safely.' };
  }

  const canonicalType = resolveCanonicalWidgetType(rawInput);
  if (!canonicalType) {
    return {
      ok: false,
      error: `Unsupported or unrecognized widget type${rawInput.type ? ` "${String(rawInput.type)}"` : ''}.`,
      readableFallback: extractReadableFallbackText(rawInput),
    };
  }

  const schemaVersion = normalizeSchemaVersion(rawInput);
  const title = asCleanString(rawInput.title, 180) || undefined;
  const subtitle = asCleanString(rawInput.subtitle, 280) || undefined;
  const persistState = rawInput.persistState === false ? false : true;
  const warnings: string[] = [];

  switch (canonicalType) {
    case 'checklist': {
      const rawItems = Array.isArray(rawInput.items) ? rawInput.items : [];
      if (rawItems.length > MAX_CHECKLIST_ITEMS) {
        warnings.push(`Checklist capped at ${MAX_CHECKLIST_ITEMS} items.`);
      }
      const items: ChecklistItemData[] = rawItems.slice(0, MAX_CHECKLIST_ITEMS).flatMap((item, idx): ChecklistItemData[] => {
        if (typeof item === 'string' && item.trim()) {
          return [{ id: `task_${idx + 1}`, text: item.trim().slice(0, 400), done: false, priority: 'medium' }];
        }
        if (!isRecord(item)) return [];
        const text = asCleanString(item.text ?? item.label ?? item.title, 400);
        if (!text) return [];
        return [
          {
            id: asCleanString(item.id, 64) || `task_${idx + 1}`,
            text,
            done: Boolean(item.done ?? item.checked ?? item.completed),
            priority: normalizePriority(item.priority),
            category: asCleanString(item.category ?? item.tag, 60) || undefined,
          },
        ];
      });
      return {
        ok: true,
        warnings,
        widget: { type: 'checklist', schemaVersion, title, subtitle, persistState, items },
      };
    }

    case 'diagram': {
      const rawSteps = Array.isArray(rawInput.steps)
        ? rawInput.steps
        : Array.isArray(rawInput.nodes)
          ? rawInput.nodes
          : [];
      if (rawSteps.length > MAX_DIAGRAM_STEPS) {
        warnings.push(`Diagram capped at ${MAX_DIAGRAM_STEPS} nodes.`);
      }
      const steps: DiagramStepData[] = rawSteps.slice(0, MAX_DIAGRAM_STEPS).flatMap((step, idx) => {
        if (!isRecord(step)) return [];
        const label = asCleanString(step.label ?? step.title ?? step.name, 160);
        if (!label) return [];
        const connectsTo = Array.isArray(step.connectsTo)
          ? step.connectsTo.map(c => asCleanString(c, 64)).filter(Boolean)
          : undefined;
        return [
          {
            id: asCleanString(step.id, 64) || `node_${idx + 1}`,
            label,
            role: asCleanString(step.role ?? step.subtitle ?? step.type, 100) || undefined,
            status: asCleanString(step.status, 40) || undefined,
            latency: asCleanString(step.latency, 40) || undefined,
            detail: asCleanString(step.detail ?? step.description ?? step.summary, 1200) || 'No node details provided.',
            connectsTo,
          },
        ];
      });
      return {
        ok: true,
        warnings,
        widget: { type: 'diagram', schemaVersion, title, subtitle, persistState, steps },
      };
    }

    case 'progressive': {
      const rawSteps = Array.isArray(rawInput.steps) ? rawInput.steps : [];
      const steps: ProgressiveStepData[] = rawSteps.slice(0, MAX_PROGRESSIVE_STEPS).flatMap((step, idx) => {
        if (!isRecord(step)) return [];
        const stepTitle = asCleanString(step.title ?? step.label, 180) || `Step ${idx + 1}`;
        const summary = asCleanString(step.summary ?? step.subtitle, 400);
        const detail = asCleanString(step.detail ?? step.description ?? step.content, 2000);
        if (!summary && !detail) return [];
        const takeaways = Array.isArray(step.takeaways)
          ? step.takeaways.map(t => asCleanString(t, 240)).filter(Boolean).slice(0, 6)
          : undefined;
        return [
          {
            title: stepTitle,
            summary: summary || detail.slice(0, 140),
            detail: detail || summary,
            takeaways,
          },
        ];
      });
      return {
        ok: true,
        warnings,
        widget: { type: 'progressive', schemaVersion, title, subtitle, persistState, steps },
      };
    }

    case 'table': {
      const rawCols = Array.isArray(rawInput.columns) ? rawInput.columns : [];
      const columns = rawCols.slice(0, MAX_TABLE_COLS).map(c => asCleanString(c, 120)).filter(Boolean);
      const rawRows = Array.isArray(rawInput.rows) ? rawInput.rows : [];
      if (rawRows.length > MAX_TABLE_ROWS) {
        warnings.push(`Table capped at ${MAX_TABLE_ROWS} rows.`);
      }
      const rows: string[][] = rawRows.slice(0, MAX_TABLE_ROWS).flatMap(row => {
        if (Array.isArray(row)) {
          return [row.slice(0, MAX_TABLE_COLS).map(cell => asCleanString(cell, 500))];
        }
        if (isRecord(row) && columns.length > 0) {
          return [columns.map(col => asCleanString(row[col], 500))];
        }
        return [];
      });
      const pageSizeNum = asFiniteNumber(rawInput.pageSize);
      const pageSize = pageSizeNum && pageSizeNum >= 3 && pageSizeNum <= 100 ? Math.round(pageSizeNum) : 10;
      return {
        ok: true,
        warnings,
        widget: {
          type: 'table',
          schemaVersion,
          title,
          subtitle,
          persistState,
          columns,
          rows,
          searchable: rawInput.searchable !== false,
          sortable: rawInput.sortable !== false,
          pageSize,
        },
      };
    }

    case 'svg': {
      const rawSvg = asCleanString(rawInput.content ?? rawInput.svg, 125_000);
      const safe = sanitizeSvgSafe(rawSvg);
      if (!safe.ok) {
        return {
          ok: false,
          error: safe.error || 'SVG content could not be sanitized.',
          readableFallback: title || 'Invalid SVG graphic.',
        };
      }
      if (safe.blockedElements.length > 0) {
        warnings.push(`Removed unsupported SVG elements: ${safe.blockedElements.join(', ')}`);
      }
      return {
        ok: true,
        warnings,
        widget: { type: 'svg', schemaVersion, title, subtitle, persistState, content: safe.svg },
      };
    }

    case 'chart': {
      const rawTypeToken = asCleanString(rawInput.type, 40).toLowerCase();
      let rawChartKind = asCleanString(rawInput.chartType ?? rawInput.variant, 40).toLowerCase();
      if (!rawChartKind && rawTypeToken.endsWith('_chart')) {
        rawChartKind = rawTypeToken.replace(/_chart$/, '');
      }
      const allowedKinds: ChartKind[] = ['bar', 'line', 'area', 'pie', 'donut', 'comparison'];
      const chartType: ChartKind = allowedKinds.includes(rawChartKind as ChartKind)
        ? (rawChartKind as ChartKind)
        : 'bar';

      const sourceArray = Array.isArray(rawInput.data)
        ? rawInput.data
        : Array.isArray(rawInput.items)
          ? rawInput.items
          : [];

      const data: ChartDatum[] = sourceArray.slice(0, MAX_CHART_POINTS).flatMap((pt, idx) => {
        if (!isRecord(pt)) return [];
        const label = asCleanString(pt.label ?? pt.name ?? pt.x, 80) || `Item ${idx + 1}`;
        const value = asFiniteNumber(pt.value ?? pt.y ?? pt.count ?? pt.score);
        if (value === null) return [];
        const secondaryValue = asFiniteNumber(pt.secondaryValue ?? pt.compare ?? pt.baseline ?? pt.target);
        return [
          {
            label,
            value,
            ...(secondaryValue !== null ? { secondaryValue } : {}),
            ...(asCleanString(pt.category, 60) ? { category: asCleanString(pt.category, 60) } : {}),
          },
        ];
      });

      return {
        ok: true,
        warnings,
        widget: {
          type: 'chart',
          schemaVersion,
          title,
          subtitle,
          persistState,
          chartType,
          data,
          xAxisLabel: asCleanString(rawInput.xAxisLabel, 80) || undefined,
          yAxisLabel: asCleanString(rawInput.yAxisLabel, 80) || undefined,
          primarySeriesLabel: asCleanString(rawInput.primarySeriesLabel, 60) || undefined,
          secondarySeriesLabel: asCleanString(rawInput.secondarySeriesLabel, 60) || undefined,
          valuePrefix: asCleanString(rawInput.valuePrefix ?? rawInput.prefix, 12) || undefined,
          valueSuffix: asCleanString(rawInput.valueSuffix ?? rawInput.suffix, 12) || undefined,
        },
      };
    }

    case 'calculator': {
      const rawType = asCleanString(rawInput.type, 40).toLowerCase();
      const rawVariant = asCleanString(rawInput.variant, 40).toLowerCase() || rawType;
      const variant: CalculatorVariant =
        rawVariant === 'split_bill' || rawVariant === 'loan' || rawVariant === 'compound_interest'
          ? rawVariant
          : 'custom';

      const rawInputs = Array.isArray(rawInput.inputs) ? rawInput.inputs : [];
      const inputs: CalculatorInputData[] = rawInputs.slice(0, 12).flatMap((inp, idx) => {
        if (!isRecord(inp)) return [];
        const id = asCleanString(inp.id, 40).replace(/[^a-zA-Z0-9_]/g, '') || `var_${idx + 1}`;
        const label = asCleanString(inp.label, 80) || id;
        const min = asFiniteNumber(inp.min) ?? 0;
        const max = asFiniteNumber(inp.max) ?? Math.max(min + 100, (asFiniteNumber(inp.value) ?? 10) * 2);
        const rawVal = asFiniteNumber(inp.value) ?? min;
        const clampedVal = Math.min(Math.max(rawVal, min), max);
        const step = Math.max(0.0001, asFiniteNumber(inp.step) ?? 1);
        return [
          {
            id,
            label,
            value: clampedVal,
            min,
            max,
            step,
            prefix: asCleanString(inp.prefix, 10) || undefined,
            suffix: asCleanString(inp.suffix, 10) || undefined,
          },
        ];
      });

      const inputIds = inputs.map(i => i.id);
      const outputs: CalculatorOutputData[] = Array.isArray(rawInput.outputs)
        ? rawInput.outputs.slice(0, 8).flatMap((out, idx) => {
            if (!isRecord(out)) return [];
            const formula = asCleanString(out.formula, 400);
            const label = asCleanString(out.label, 80) || `Result ${idx + 1}`;
            if (!formula) return [];
            const check = validateSafeFormula(formula, inputIds.length > 0 ? inputIds : undefined);
            if (!check.valid) {
              warnings.push(`Ignored invalid output formula "${label}": ${check.error}`);
              return [];
            }
            return [
              {
                id: asCleanString(out.id, 40) || `out_${idx + 1}`,
                label,
                formula,
                prefix: asCleanString(out.prefix, 10) || undefined,
                suffix: asCleanString(out.suffix, 10) || undefined,
                decimals: asFiniteNumber(out.decimals) ?? undefined,
              },
            ];
          })
        : [];

      let formula = asCleanString(rawInput.formula, 400) || undefined;
      if (formula && variant === 'custom') {
        const check = validateSafeFormula(formula, inputIds.length > 0 ? inputIds : undefined);
        if (!check.valid) {
          return {
            ok: false,
            error: `Invalid calculator formula: ${check.error}`,
            readableFallback: `${title || 'Calculator'} — formula "${formula}" is invalid.`,
          };
        }
      }

      if (variant === 'custom' && inputs.length === 0 && !formula && outputs.length === 0) {
        return {
          ok: false,
          error: 'Calculator widget requires either a preset variant, inputs, or a formula.',
          readableFallback: title || 'Incomplete calculator specification.',
        };
      }

      const initialValues: Record<string, number> = {};
      if (isRecord(rawInput.initialValues)) {
        for (const [k, v] of Object.entries(rawInput.initialValues)) {
          const num = asFiniteNumber(v);
          if (num !== null) initialValues[k] = num;
        }
      }

      return {
        ok: true,
        warnings,
        widget: {
          type: 'calculator',
          schemaVersion,
          title,
          subtitle,
          persistState,
          variant,
          inputs,
          formula,
          resultLabel: asCleanString(rawInput.resultLabel, 80) || undefined,
          prefix: asCleanString(rawInput.prefix, 10) || undefined,
          suffix: asCleanString(rawInput.suffix, 10) || undefined,
          outputs: outputs.length > 0 ? outputs : undefined,
          initialValues: Object.keys(initialValues).length > 0 ? initialValues : undefined,
        },
      };
    }

    case 'form': {
      const rawFields = Array.isArray(rawInput.fields) ? rawInput.fields : [];
      const allowedTypes: FormFieldType[] = ['text', 'number', 'select', 'checkbox', 'radio', 'range'];
      const fields: FormFieldData[] = rawFields.slice(0, MAX_FORM_FIELDS).flatMap((f, idx) => {
        if (!isRecord(f)) return [];
        const label = asCleanString(f.label, 120);
        if (!label) return [];
        const fTypeRaw = asCleanString(f.type, 24).toLowerCase() as FormFieldType;
        const fieldType: FormFieldType = allowedTypes.includes(fTypeRaw) ? fTypeRaw : 'text';
        const options = Array.isArray(f.options)
          ? f.options.map(o => asCleanString(o, 120)).filter(Boolean).slice(0, 30)
          : undefined;
        let defaultValue: string | number | boolean | undefined;
        if (typeof f.defaultValue === 'boolean' || typeof f.defaultValue === 'number' || typeof f.defaultValue === 'string') {
          defaultValue = f.defaultValue;
        }
        return [
          {
            id: asCleanString(f.id, 64) || `field_${idx + 1}`,
            label,
            type: fieldType,
            placeholder: asCleanString(f.placeholder, 160) || undefined,
            required: Boolean(f.required),
            options,
            defaultValue,
            min: asFiniteNumber(f.min) ?? undefined,
            max: asFiniteNumber(f.max) ?? undefined,
            step: asFiniteNumber(f.step) ?? undefined,
          },
        ];
      });
      return {
        ok: true,
        warnings,
        widget: {
          type: 'form',
          schemaVersion,
          title,
          subtitle,
          persistState,
          submitLabel: asCleanString(rawInput.submitLabel, 60) || undefined,
          fields,
        },
      };
    }

    case 'question': {
      const questionText = asCleanString(rawInput.question ?? rawInput.title, 400);
      const rawOpts = Array.isArray(rawInput.options) ? rawInput.options : [];
      const options: QuestionOptionData[] = rawOpts.slice(0, 20).flatMap((opt, idx) => {
        if (typeof opt === 'string' && opt.trim()) {
          return [{ id: `opt_${idx + 1}`, label: opt.trim().slice(0, 200) }];
        }
        if (!isRecord(opt)) return [];
        const label = asCleanString(opt.label ?? opt.text, 200);
        if (!label) return [];
        return [
          {
            id: asCleanString(opt.id, 64) || `opt_${idx + 1}`,
            label,
            description: asCleanString(opt.description, 240) || undefined,
            isCorrect: typeof opt.isCorrect === 'boolean' ? opt.isCorrect : undefined,
          },
        ];
      });
      return {
        ok: true,
        warnings,
        widget: {
          type: 'question',
          schemaVersion,
          title,
          subtitle,
          persistState,
          question: questionText || 'Please choose an option:',
          options,
          isMultiSelect: Boolean(rawInput.isMultiSelect ?? rawInput.multiSelect),
          quizMode: Boolean(rawInput.quizMode) || options.some(o => typeof o.isCorrect === 'boolean'),
          explanation: asCleanString(rawInput.explanation, 600) || undefined,
        },
      };
    }

    case 'quiz': {
      const rawQuestions = Array.isArray(rawInput.questions)
        ? rawInput.questions
        : Array.isArray(rawInput.items)
          ? rawInput.items
          : [];
      const questions: QuizQuestionData[] = rawQuestions.slice(0, MAX_QUIZ_QUESTIONS).flatMap((q, qIdx) => {
        if (!isRecord(q)) return [];
        const questionText = asCleanString(q.question ?? q.prompt ?? q.title, 400);
        const rawOpts = Array.isArray(q.options) ? q.options : [];
        const options: QuestionOptionData[] = rawOpts.slice(0, 12).flatMap((opt, oIdx) => {
          if (typeof opt === 'string' && opt.trim()) {
            const correctIdx = asFiniteNumber(q.correctIndex);
            return [{ id: `q${qIdx}_o${oIdx}`, label: opt.trim().slice(0, 200), isCorrect: correctIdx === oIdx }];
          }
          if (!isRecord(opt)) return [];
          const label = asCleanString(opt.label ?? opt.text, 200);
          if (!label) return [];
          return [
            {
              id: asCleanString(opt.id, 64) || `q${qIdx}_o${oIdx}`,
              label,
              description: asCleanString(opt.description, 200) || undefined,
              isCorrect: Boolean(opt.isCorrect ?? opt.correct),
            },
          ];
        });
        if (!questionText || options.length < 2) return [];
        const correctCount = options.filter(o => o.isCorrect).length;
        return [
          {
            id: asCleanString(q.id, 64) || `quiz_q_${qIdx + 1}`,
            question: questionText,
            options,
            isMultiSelect: Boolean(q.isMultiSelect) || correctCount > 1,
            explanation: asCleanString(q.explanation, 500) || undefined,
          },
        ];
      });
      return {
        ok: true,
        warnings,
        widget: {
          type: 'quiz',
          schemaVersion,
          title,
          subtitle,
          persistState,
          questions,
          instantFeedback: rawInput.instantFeedback !== false,
        },
      };
    }

    case 'flashcard': {
      const rawCards = Array.isArray(rawInput.cards)
        ? rawInput.cards
        : Array.isArray(rawInput.items)
          ? rawInput.items
          : [];
      const cards: FlashcardItemData[] = rawCards.slice(0, MAX_FLASHCARDS).flatMap((card, idx) => {
        if (!isRecord(card)) return [];
        const front = asCleanString(card.front ?? card.term ?? card.question, 600);
        const back = asCleanString(card.back ?? card.definition ?? card.answer, 1000);
        if (!front || !back) return [];
        return [
          {
            id: asCleanString(card.id, 64) || `fc_${idx + 1}`,
            front,
            back,
            hint: asCleanString(card.hint, 240) || undefined,
            category: asCleanString(card.category, 60) || undefined,
          },
        ];
      });
      return {
        ok: true,
        warnings,
        widget: { type: 'flashcard', schemaVersion, title, subtitle, persistState, cards },
      };
    }

    case 'kanban': {
      const rawCols = Array.isArray(rawInput.columns) ? rawInput.columns : [];
      const columns: KanbanColumnData[] = rawCols.slice(0, MAX_KANBAN_COLUMNS).flatMap((col, idx) => {
        if (typeof col === 'string' && col.trim()) {
          return [{ id: col.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_'), title: col.trim().slice(0, 60) }];
        }
        if (!isRecord(col)) return [];
        const colTitle = asCleanString(col.title ?? col.label ?? col.name, 60);
        if (!colTitle) return [];
        return [
          {
            id: asCleanString(col.id, 64) || `col_${idx + 1}`,
            title: colTitle,
          },
        ];
      });

      const validColIds = new Set(columns.map(c => c.id));
      const rawCards = Array.isArray(rawInput.cards)
        ? rawInput.cards
        : Array.isArray(rawInput.tasks)
          ? rawInput.tasks
          : [];

      const cards: KanbanCardData[] = rawCards.slice(0, MAX_KANBAN_CARDS).flatMap((card, idx) => {
        if (!isRecord(card)) return [];
        const cardTitle = asCleanString(card.title ?? card.text, 200);
        if (!cardTitle || columns.length === 0) return [];
        const requestedCol = asCleanString(card.columnId ?? card.column ?? card.status, 64);
        const matchedCol = validColIds.has(requestedCol)
          ? requestedCol
          : columns.find(c => c.title.toLowerCase() === requestedCol.toLowerCase())?.id || columns[0].id;
        return [
          {
            id: asCleanString(card.id, 64) || `kb_${idx + 1}`,
            title: cardTitle,
            description: asCleanString(card.description ?? card.detail, 400) || undefined,
            priority: normalizePriority(card.priority),
            columnId: matchedCol,
            tag: asCleanString(card.tag ?? card.category, 40) || undefined,
          },
        ];
      });

      return {
        ok: true,
        warnings,
        widget: { type: 'kanban', schemaVersion, title, subtitle, persistState, columns, cards },
      };
    }

    case 'data_explorer': {
      const rawCols = Array.isArray(rawInput.columns) ? rawInput.columns : [];
      const columns = rawCols.slice(0, MAX_TABLE_COLS).map(c => asCleanString(c, 120)).filter(Boolean);
      const rawRows = Array.isArray(rawInput.rows) ? rawInput.rows : [];
      const rows: (string | number)[][] = rawRows.slice(0, MAX_TABLE_ROWS).flatMap(row => {
        if (Array.isArray(row)) {
          return [
            row.slice(0, MAX_TABLE_COLS).map(cell => (typeof cell === 'number' && Number.isFinite(cell) ? cell : asCleanString(cell, 300))),
          ];
        }
        if (isRecord(row) && columns.length > 0) {
          return [
            columns.map(col => {
              const v = row[col];
              return typeof v === 'number' && Number.isFinite(v) ? v : asCleanString(v, 300);
            }),
          ];
        }
        return [];
      });
      const pageSizeNum = asFiniteNumber(rawInput.pageSize);
      return {
        ok: true,
        warnings,
        widget: {
          type: 'data_explorer',
          schemaVersion,
          title,
          subtitle,
          persistState,
          columns,
          rows,
          defaultView: rawInput.defaultView === 'chart' ? 'chart' : 'table',
          labelColumn: asCleanString(rawInput.labelColumn, 120) || undefined,
          valueColumn: asCleanString(rawInput.valueColumn, 120) || undefined,
          pageSize: pageSizeNum && pageSizeNum >= 5 && pageSizeNum <= 100 ? Math.round(pageSizeNum) : 12,
        },
      };
    }
  }
}
