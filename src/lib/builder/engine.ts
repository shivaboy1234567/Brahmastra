import { evaluateSafeFormula } from '../safeFormula.ts';
import { isSensitiveFieldKey } from '../widgets/persistence.ts';
import type {
  ChartSeriesItem,
  ToolAction,
  ToolComponent,
  ToolDocument,
  ToolPrimitiveValue,
  ToolRuntimeResult,
  ToolVisibilityCondition,
} from './types.ts';

const INPUT_COMPONENT_TYPES = new Set([
  'text_input',
  'number_input',
  'checkbox',
  'switch',
  'select',
  'radio_group',
  'slider',
  'date_input',
]);

export function isInputComponent(component: ToolComponent): boolean {
  return INPUT_COMPONENT_TYPES.has(component.type);
}

export function buildInitialToolRuntimeState(
  doc: ToolDocument
): Record<string, ToolPrimitiveValue> {
  const state: Record<string, ToolPrimitiveValue> = {};

  for (const comp of doc.components) {
    if (!isInputComponent(comp)) continue;

    const fromDefaults = doc.defaultValues?.[comp.key];
    const fromProps = comp.props.defaultValue;
    const candidate = fromDefaults !== undefined ? fromDefaults : fromProps;

    if (comp.type === 'number_input' || comp.type === 'slider') {
      const n = Number(candidate);
      state[comp.key] = Number.isFinite(n) ? n : comp.props.min ?? 0;
    } else if (comp.type === 'checkbox' || comp.type === 'switch') {
      state[comp.key] = Boolean(candidate);
    } else if (comp.type === 'select' || comp.type === 'radio_group') {
      const opts = comp.props.options || [];
      if (typeof candidate === 'string' && candidate) {
        state[comp.key] = candidate;
      } else {
        state[comp.key] = opts[0] || '';
      }
    } else {
      state[comp.key] = candidate !== undefined ? String(candidate) : '';
    }
  }

  return state;
}

function toNumericVariables(
  state: Record<string, ToolPrimitiveValue>,
  computed: Record<string, number>
): Record<string, number> {
  const vars: Record<string, number> = {};
  for (const [k, v] of Object.entries(state)) {
    if (typeof v === 'number' && Number.isFinite(v)) {
      vars[k] = v;
    } else if (typeof v === 'boolean') {
      vars[k] = v ? 1 : 0;
    } else if (typeof v === 'string' && v.trim() !== '') {
      const num = Number(v);
      if (Number.isFinite(num)) vars[k] = num;
    }
  }
  for (const [k, v] of Object.entries(computed)) {
    if (Number.isFinite(v)) vars[k] = v;
  }
  return vars;
}

export function evaluateVisibilityCondition(
  condition: ToolVisibilityCondition | undefined,
  state: Record<string, ToolPrimitiveValue>,
  computed: Record<string, number>
): boolean {
  if (!condition) return true;
  const rawVal =
    condition.dependsOnKey in state
      ? state[condition.dependsOnKey]
      : computed[condition.dependsOnKey];

  switch (condition.operator) {
    case 'is_truthy':
      return Boolean(rawVal) && rawVal !== 'false' && rawVal !== '0';
    case 'is_falsy':
      return !rawVal || rawVal === 'false' || rawVal === '0';
    case 'equals':
      return String(rawVal ?? '') === String(condition.value ?? '');
    case 'not_equals':
      return String(rawVal ?? '') !== String(condition.value ?? '');
    case 'gt': {
      const a = Number(rawVal);
      const b = Number(condition.value);
      return Number.isFinite(a) && Number.isFinite(b) && a > b;
    }
    case 'lt': {
      const a = Number(rawVal);
      const b = Number(condition.value);
      return Number.isFinite(a) && Number.isFinite(b) && a < b;
    }
    default:
      return true;
  }
}

export function evaluateToolRuntime(
  doc: ToolDocument,
  state: Record<string, ToolPrimitiveValue>
): ToolRuntimeResult {
  const computed: Record<string, number> = {};
  const errors: Record<string, string> = {};

  // Multi-pass evaluation (up to 3 passes) so downstream stat_cards can reference upstream stat_cards
  const formulaComponents = doc.components.filter(
    c => (c.type === 'stat_card' || c.type === 'progress') && c.props.formula
  );

  for (let pass = 0; pass < 3; pass++) {
    const vars = toNumericVariables(state, computed);

    for (const comp of formulaComponents) {
      if (comp.type === 'progress' && comp.props.progressMode !== 'formula') continue;
      if (!comp.props.formula) continue;
      const result = evaluateSafeFormula(comp.props.formula, vars);
      if (result !== null) {
        computed[comp.key] = result;
        delete errors[comp.id];
      } else if (pass === 2) {
        errors[comp.id] = 'Formula could not be evaluated with current inputs.';
      }
    }

    for (const binding of doc.bindings) {
      if (binding.kind !== 'formula' || !binding.expression) continue;
      const targetComp = doc.components.find(c => c.id === binding.targetComponentId);
      if (!targetComp) continue;
      const res = evaluateSafeFormula(binding.expression, vars);
      if (res !== null) {
        computed[targetComp.key] = res;
      }
    }
  }

  const allVars = toNumericVariables(state, computed);

  // Compute progress percentages
  const progressByComponent: Record<string, number> = {};
  for (const comp of doc.components) {
    if (comp.type !== 'progress') continue;
    const mode = comp.props.progressMode || 'fixed';
    if (mode === 'checkboxes') {
      const explicitKeys = comp.props.progressSourceKeys || [];
      const checkboxKeys =
        explicitKeys.length > 0
          ? explicitKeys
          : doc.components
              .filter(c => c.type === 'checkbox' || c.type === 'switch')
              .map(c => c.key);
      if (checkboxKeys.length === 0) {
        progressByComponent[comp.id] = 0;
      } else {
        const doneCount = checkboxKeys.filter(k => Boolean(state[k])).length;
        progressByComponent[comp.id] = Math.round((doneCount / checkboxKeys.length) * 100);
      }
    } else if (mode === 'formula') {
      const val = computed[comp.key] ?? 0;
      progressByComponent[comp.id] = Math.max(0, Math.min(100, Math.round(val)));
    } else {
      const raw = Number(comp.props.defaultValue ?? 0);
      progressByComponent[comp.id] = Number.isFinite(raw) ? Math.max(0, Math.min(100, raw)) : 0;
    }
  }

  // Compute chart series with optional safeFormula valueBinding
  const chartSeriesByComponent: Record<string, ChartSeriesItem[]> = {};
  for (const comp of doc.components) {
    if (comp.type !== 'chart') continue;
    const sourceData = comp.props.chartData || [];
    chartSeriesByComponent[comp.id] = sourceData.map(point => {
      if (point.valueBinding) {
        const evaluated = evaluateSafeFormula(point.valueBinding, allVars);
        if (evaluated !== null) {
          return { ...point, value: Number(evaluated.toFixed(2)) };
        }
      }
      return point;
    });
  }

  // Evaluate visibility per component
  const visibility: Record<string, boolean> = {};
  for (const comp of doc.components) {
    if (comp.hidden) {
      visibility[comp.id] = false;
      continue;
    }
    visibility[comp.id] = evaluateVisibilityCondition(
      comp.visibilityCondition,
      state,
      computed
    );
  }

  return {
    state,
    computed,
    visibility,
    chartSeriesByComponent,
    progressByComponent,
    errors,
  };
}

export interface ActionExecutionOutcome {
  nextState: Record<string, ToolPrimitiveValue>;
  notification?: string;
  validationErrors?: string[];
  chatSummary?: string;
}

export function executeToolAction(
  doc: ToolDocument,
  action: Pick<ToolAction, 'actionType' | 'targetKey' | 'value' | 'stepDelta' | 'messageTemplate'>,
  currentState: Record<string, ToolPrimitiveValue>
): ActionExecutionOutcome {
  switch (action.actionType) {
    case 'reset_all':
      return {
        nextState: buildInitialToolRuntimeState(doc),
        notification: 'Inputs restored to default values.',
      };

    case 'set_value': {
      if (!action.targetKey || action.value === undefined) {
        return { nextState: currentState };
      }
      return {
        nextState: { ...currentState, [action.targetKey]: action.value },
        notification: `Updated ${action.targetKey}.`,
      };
    }

    case 'increment': {
      if (!action.targetKey) return { nextState: currentState };
      const cur = Number(currentState[action.targetKey] ?? 0);
      const delta = typeof action.stepDelta === 'number' ? action.stepDelta : 1;
      const next = Number.isFinite(cur) ? cur + delta : delta;
      return {
        nextState: { ...currentState, [action.targetKey]: next },
      };
    }

    case 'toggle_bool': {
      if (!action.targetKey) return { nextState: currentState };
      return {
        nextState: { ...currentState, [action.targetKey]: !Boolean(currentState[action.targetKey]) },
      };
    }

    case 'submit_tool':
    case 'send_to_chat': {
      const evaluated = evaluateToolRuntime(doc, currentState);
      const missing: string[] = [];

      for (const comp of doc.components) {
        if (!isInputComponent(comp)) continue;
        if (!evaluated.visibility[comp.id]) continue;
        if (!comp.props.required) continue;

        const val = currentState[comp.key];
        if (val === undefined || val === '' || val === false) {
          missing.push(`${comp.label} is required.`);
        }
      }

      if (missing.length > 0) {
        return {
          nextState: currentState,
          validationErrors: missing,
          notification: missing[0],
        };
      }

      const lines: string[] = [`Tool Summary (${doc.name}):`];
      for (const comp of doc.components) {
        if (!evaluated.visibility[comp.id]) continue;
        if (isInputComponent(comp)) {
          if (isSensitiveFieldKey(comp.key) || isSensitiveFieldKey(comp.label)) continue;
          const val = currentState[comp.key];
          lines.push(`- ${comp.label}: ${String(val ?? '')}`);
        } else if (comp.type === 'stat_card') {
          const val = evaluated.computed[comp.key];
          if (typeof val === 'number' && Number.isFinite(val)) {
            const formatted = `${comp.props.prefix || ''}${val.toFixed(comp.props.decimals ?? 2)}${comp.props.suffix || ''}`;
            lines.push(`- ${comp.label}: ${formatted}`);
          }
        } else if (comp.type === 'progress') {
          const pct = evaluated.progressByComponent[comp.id] ?? 0;
          lines.push(`- ${comp.label}: ${pct}%`);
        }
      }

      const chatSummary =
        action.messageTemplate && action.messageTemplate.trim()
          ? `${action.messageTemplate.trim()}\n\n${lines.join('\n')}`
          : lines.join('\n');

      return {
        nextState: currentState,
        notification: action.actionType === 'send_to_chat' ? 'Sent summary to chat.' : 'Tool submitted successfully.',
        chatSummary,
      };
    }

    default:
      return { nextState: currentState };
  }
}
