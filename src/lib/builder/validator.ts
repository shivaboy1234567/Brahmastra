import { validateSafeFormula } from '../safeFormula.ts';
import { validateAndNormalizeWidget } from '../widgets/validator.ts';
import { isSensitiveFieldKey } from '../widgets/persistence.ts';
import { BUILDER_COMPONENT_CATALOG } from './catalog.ts';
import {
  ComponentAccent,
  ComponentAlign,
  ComponentSpacing,
  ComponentWidth,
  TOOL_SCHEMA_VERSION,
  ToolAction,
  ToolActionType,
  ToolBinding,
  ToolComponent,
  ToolComponentProps,
  ToolComponentType,
  ToolDocument,
  ToolPrimitiveValue,
  ToolValidationResult,
  ToolVisibilityCondition,
  VisibilityOperator,
} from './types.ts';

const MAX_TOOL_BYTES = 220 * 1024;
const MAX_COMPONENTS = 60;
const MAX_BINDINGS = 60;
const MAX_ACTIONS = 60;

const ALLOWED_COMPONENT_TYPES = new Set<ToolComponentType>(
  BUILDER_COMPONENT_CATALOG.map(c => c.type)
);

const ALLOWED_WIDTHS = new Set<ComponentWidth>(['full', 'half', 'third']);
const ALLOWED_SPACINGS = new Set<ComponentSpacing>(['compact', 'normal', 'relaxed']);
const ALLOWED_ALIGNS = new Set<ComponentAlign>(['left', 'center', 'right']);
const ALLOWED_ACCENTS = new Set<ComponentAccent>(['amber', 'stone', 'emerald', 'sky', 'rose']);
const ALLOWED_OPERATORS = new Set<VisibilityOperator>([
  'equals',
  'not_equals',
  'is_truthy',
  'is_falsy',
  'gt',
  'lt',
]);
const ALLOWED_ACTIONS = new Set<ToolActionType>([
  'set_value',
  'reset_all',
  'submit_tool',
  'increment',
  'toggle_bool',
  'send_to_chat',
]);

function cleanId(raw: unknown, fallback: string): string {
  if (typeof raw === 'string') {
    const trimmed = raw.trim().replace(/[^a-zA-Z0-9_-]/g, '_');
    if (trimmed.length > 0 && trimmed.length <= 128) return trimmed;
  }
  return fallback;
}

function cleanVarKey(raw: unknown, fallback: string, used: Set<string>): string {
  let candidate =
    typeof raw === 'string'
      ? raw.trim().replace(/[^a-zA-Z0-9_]/g, '_').replace(/^[^a-zA-Z_]+/, '')
      : '';
  if (!candidate) candidate = fallback;
  if (candidate.length > 48) candidate = candidate.slice(0, 48);
  let unique = candidate;
  let idx = 2;
  while (used.has(unique)) {
    unique = `${candidate}_${idx++}`;
  }
  used.add(unique);
  return unique;
}

function cleanString(raw: unknown, maxLen: number, fallback = ''): string {
  if (typeof raw !== 'string') return fallback;
  return raw.slice(0, maxLen);
}

export function isSafeImageUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return true;
  if (trimmed.startsWith('/')) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function cleanPrimitive(val: unknown): ToolPrimitiveValue | undefined {
  if (typeof val === 'string') return val.slice(0, 2000);
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'boolean') return val;
  return undefined;
}

function normalizeVisibility(raw: unknown): ToolVisibilityCondition | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const obj = raw as Record<string, unknown>;
  const dependsOnKey = typeof obj.dependsOnKey === 'string' ? obj.dependsOnKey.trim() : '';
  const operator = obj.operator as VisibilityOperator;
  if (!dependsOnKey || !ALLOWED_OPERATORS.has(operator)) return undefined;
  const value = cleanPrimitive(obj.value);
  return {
    dependsOnKey,
    operator,
    ...(value !== undefined ? { value } : {}),
  };
}

function normalizeProps(
  type: ToolComponentType,
  rawProps: unknown,
  warnings: string[]
): ToolComponentProps {
  const src = rawProps && typeof rawProps === 'object' ? (rawProps as Record<string, unknown>) : {};
  const out: ToolComponentProps = {};

  if (typeof src.text === 'string') out.text = src.text.slice(0, 4000);
  if (typeof src.subtitle === 'string') out.subtitle = src.subtitle.slice(0, 400);
  if (src.level === 'h1' || src.level === 'h2' || src.level === 'h3') out.level = src.level;
  if (typeof src.placeholder === 'string') out.placeholder = src.placeholder.slice(0, 200);
  if (typeof src.required === 'boolean') out.required = src.required;
  if (typeof src.prefix === 'string') out.prefix = src.prefix.slice(0, 16);
  if (typeof src.suffix === 'string') out.suffix = src.suffix.slice(0, 16);
  if (typeof src.min === 'number' && Number.isFinite(src.min)) out.min = src.min;
  if (typeof src.max === 'number' && Number.isFinite(src.max)) out.max = src.max;
  if (typeof src.step === 'number' && Number.isFinite(src.step) && src.step > 0) out.step = src.step;
  if (typeof src.decimals === 'number' && Number.isFinite(src.decimals)) {
    out.decimals = Math.max(0, Math.min(6, Math.round(src.decimals)));
  }

  const defVal = cleanPrimitive(src.defaultValue);
  if (defVal !== undefined) out.defaultValue = defVal;

  if (Array.isArray(src.options)) {
    out.options = src.options
      .map(o => (typeof o === 'string' ? o.trim().slice(0, 120) : String(o ?? '').trim().slice(0, 120)))
      .filter(Boolean)
      .slice(0, 40);
  }

  if (src.buttonVariant === 'primary' || src.buttonVariant === 'secondary' || src.buttonVariant === 'subtle') {
    out.buttonVariant = src.buttonVariant;
  }

  if (type === 'image') {
    const rawUrl = typeof src.src === 'string' ? src.src.trim().slice(0, 1000) : '';
    if (isSafeImageUrl(rawUrl)) {
      out.src = rawUrl;
    } else {
      out.src = '';
      warnings.push('Blocked unsafe image URL scheme.');
    }
    out.alt = cleanString(src.alt, 200, 'Image preview');
    if (src.aspect === 'auto' || src.aspect === '16:9' || src.aspect === '4:3' || src.aspect === '1:1') {
      out.aspect = src.aspect;
    }
  }

  if (typeof src.formula === 'string') {
    const trimmedFormula = src.formula.trim();
    if (trimmedFormula) {
      const check = validateSafeFormula(trimmedFormula);
      if (check.valid) {
        out.formula = trimmedFormula;
      } else {
        warnings.push(`Invalid formula skipped: ${check.error || 'syntax error'}`);
      }
    }
  }

  if (type === 'progress') {
    out.progressMode =
      src.progressMode === 'checkboxes' || src.progressMode === 'formula' || src.progressMode === 'fixed'
        ? src.progressMode
        : 'fixed';
    if (Array.isArray(src.progressSourceKeys)) {
      out.progressSourceKeys = src.progressSourceKeys
        .filter((k): k is string => typeof k === 'string' && k.trim().length > 0)
        .slice(0, 40);
    }
  }

  if (type === 'table') {
    out.columns = Array.isArray(src.columns)
      ? src.columns.map(c => String(c ?? '').slice(0, 80)).slice(0, 20)
      : ['Column 1', 'Column 2'];
    out.rows = Array.isArray(src.rows)
      ? src.rows.slice(0, 200).map(r =>
          Array.isArray(r)
            ? r.slice(0, 20).map(cell => (typeof cell === 'number' && Number.isFinite(cell) ? cell : String(cell ?? '').slice(0, 240)))
            : []
        )
      : [];
    out.searchable = typeof src.searchable === 'boolean' ? src.searchable : true;
  }

  if (type === 'chart') {
    const validCharts = new Set(['bar', 'line', 'area', 'pie', 'donut', 'comparison']);
    out.chartType =
      typeof src.chartType === 'string' && validCharts.has(src.chartType)
        ? (src.chartType as ToolComponentProps['chartType'])
        : 'bar';
    out.primarySeriesLabel = cleanString(src.primarySeriesLabel, 60, 'Value');
    if (typeof src.secondarySeriesLabel === 'string') {
      out.secondarySeriesLabel = src.secondarySeriesLabel.slice(0, 60);
    }
    out.chartData = Array.isArray(src.chartData)
      ? src.chartData.slice(0, 40).map((item, idx) => {
          const d = item && typeof item === 'object' ? (item as Record<string, unknown>) : {};
          const rawBinding = typeof d.valueBinding === 'string' ? d.valueBinding.trim() : '';
          const validBinding = rawBinding && validateSafeFormula(rawBinding).valid ? rawBinding : undefined;
          return {
            label: cleanString(d.label, 60, `Item ${idx + 1}`),
            value: typeof d.value === 'number' && Number.isFinite(d.value) ? d.value : 0,
            ...(typeof d.secondaryValue === 'number' && Number.isFinite(d.secondaryValue)
              ? { secondaryValue: d.secondaryValue }
              : {}),
            ...(validBinding ? { valueBinding: validBinding } : {}),
          };
        })
      : [];
  }

  if (type.startsWith('widget_')) {
    if (src.widgetConfig && typeof src.widgetConfig === 'object') {
      const wResult = validateAndNormalizeWidget(src.widgetConfig);
      if (wResult.ok) {
        out.widgetConfig = wResult.widget;
      } else {
        warnings.push(`Embedded widget warning: ${wResult.error}`);
        out.widgetConfig = src.widgetConfig as Record<string, unknown>;
      }
    }
  }

  return out;
}

export function validateAndNormalizeToolDocument(
  raw: unknown,
  fallbackOwnerId = 'local'
): ToolValidationResult {
  if (!raw || typeof raw !== 'object') {
    return { ok: false, error: 'Tool document must be a JSON object.' };
  }

  try {
    const serialized = JSON.stringify(raw);
    if (serialized.length > MAX_TOOL_BYTES) {
      return { ok: false, error: 'Tool document exceeds maximum allowed size (220 KB).' };
    }
  } catch {
    return { ok: false, error: 'Tool document is not serializable.' };
  }

  const obj = raw as Record<string, unknown>;
  const warnings: string[] = [];

  const name = cleanString(obj.name, 120).trim();
  if (!name) {
    return { ok: false, error: 'Tool document requires a non-empty name.' };
  }

  if (!Array.isArray(obj.components)) {
    return { ok: false, error: 'Tool document must include a "components" array.' };
  }

  if (obj.components.length > MAX_COMPONENTS) {
    return { ok: false, error: `Tool exceeds maximum of ${MAX_COMPONENTS} components.` };
  }

  const usedIds = new Set<string>();
  const usedKeys = new Set<string>();
  const normalizedComponents: ToolComponent[] = [];

  for (let i = 0; i < obj.components.length; i++) {
    const item = obj.components[i];
    if (!item || typeof item !== 'object') {
      return { ok: false, error: `Component at index ${i} is invalid.` };
    }
    const c = item as Record<string, unknown>;
    const rawType = typeof c.type === 'string' ? c.type.trim() : '';
    if (!ALLOWED_COMPONENT_TYPES.has(rawType as ToolComponentType)) {
      return { ok: false, error: `Unsupported component type "${rawType || 'unknown'}" at index ${i}.` };
    }
    const type = rawType as ToolComponentType;

    let id = cleanId(c.id, `cmp_${i + 1}`);
    while (usedIds.has(id)) {
      id = `${id}_${i + 1}`;
    }
    usedIds.add(id);

    const key = cleanVarKey(c.key, `field_${i + 1}`, usedKeys);
    const label = cleanString(c.label, 120, key).trim() || key;

    const width = ALLOWED_WIDTHS.has(c.width as ComponentWidth) ? (c.width as ComponentWidth) : 'full';
    const spacing = ALLOWED_SPACINGS.has(c.spacing as ComponentSpacing)
      ? (c.spacing as ComponentSpacing)
      : 'normal';
    const align = ALLOWED_ALIGNS.has(c.align as ComponentAlign) ? (c.align as ComponentAlign) : 'left';
    const accentColor = ALLOWED_ACCENTS.has(c.accentColor as ComponentAccent)
      ? (c.accentColor as ComponentAccent)
      : 'amber';

    const props = normalizeProps(type, c.props, warnings);
    const visibilityCondition = normalizeVisibility(c.visibilityCondition);

    normalizedComponents.push({
      id,
      key,
      type,
      label,
      width,
      spacing,
      align,
      accentColor,
      ...(c.hidden === true ? { hidden: true } : {}),
      ...(visibilityCondition ? { visibilityCondition } : {}),
      props,
    });
  }

  const componentIds = new Set(normalizedComponents.map(c => c.id));

  // Normalize bindings
  const normalizedBindings: ToolBinding[] = [];
  if (Array.isArray(obj.bindings)) {
    for (let i = 0; i < Math.min(obj.bindings.length, MAX_BINDINGS); i++) {
      const b = obj.bindings[i];
      if (!b || typeof b !== 'object') continue;
      const bObj = b as Record<string, unknown>;
      const targetComponentId = typeof bObj.targetComponentId === 'string' ? bObj.targetComponentId : '';
      if (!componentIds.has(targetComponentId)) continue;
      const expression = typeof bObj.expression === 'string' ? bObj.expression.trim() : undefined;
      if (expression && !validateSafeFormula(expression).valid) {
        warnings.push(`Skipped invalid binding expression "${expression}".`);
        continue;
      }
      normalizedBindings.push({
        id: cleanId(bObj.id, `bind_${i + 1}`),
        targetComponentId,
        targetProp:
          bObj.targetProp === 'progress' || bObj.targetProp === 'chart' || bObj.targetProp === 'value'
            ? bObj.targetProp
            : 'value',
        kind:
          bObj.kind === 'progress_from_checkboxes' || bObj.kind === 'source' || bObj.kind === 'formula'
            ? bObj.kind
            : 'formula',
        ...(expression ? { expression } : {}),
        ...(Array.isArray(bObj.sourceKeys)
          ? { sourceKeys: bObj.sourceKeys.filter((k): k is string => typeof k === 'string') }
          : {}),
      });
    }
  }

  // Normalize actions
  const normalizedActions: ToolAction[] = [];
  if (Array.isArray(obj.actions)) {
    for (let i = 0; i < Math.min(obj.actions.length, MAX_ACTIONS); i++) {
      const a = obj.actions[i];
      if (!a || typeof a !== 'object') continue;
      const aObj = a as Record<string, unknown>;
      const sourceComponentId = typeof aObj.sourceComponentId === 'string' ? aObj.sourceComponentId : '';
      const actionType = aObj.actionType as ToolActionType;
      if (!componentIds.has(sourceComponentId) || !ALLOWED_ACTIONS.has(actionType)) continue;
      const val = cleanPrimitive(aObj.value);
      normalizedActions.push({
        id: cleanId(aObj.id, `act_${i + 1}`),
        sourceComponentId,
        trigger: 'click',
        actionType,
        ...(typeof aObj.targetKey === 'string' && aObj.targetKey.trim()
          ? { targetKey: aObj.targetKey.trim().slice(0, 60) }
          : {}),
        ...(val !== undefined ? { value: val } : {}),
        ...(typeof aObj.stepDelta === 'number' && Number.isFinite(aObj.stepDelta)
          ? { stepDelta: aObj.stepDelta }
          : {}),
        ...(typeof aObj.messageTemplate === 'string'
          ? { messageTemplate: aObj.messageTemplate.slice(0, 300) }
          : {}),
      });
    }
  }

  // Strip any sensitive field defaults from persisted tool definitions
  const cleanDefaults: Record<string, ToolPrimitiveValue> = {};
  if (obj.defaultValues && typeof obj.defaultValues === 'object') {
    for (const [k, v] of Object.entries(obj.defaultValues as Record<string, unknown>)) {
      if (isSensitiveFieldKey(k)) continue;
      const pv = cleanPrimitive(v);
      if (pv !== undefined) {
        cleanDefaults[k.slice(0, 60)] = pv;
      }
    }
  }

  const now = new Date().toISOString();
  const tool: ToolDocument = {
    id: cleanId(obj.id, `tool_${Date.now().toString(36)}`),
    ownerId: cleanString(obj.ownerId, 128, fallbackOwnerId) || fallbackOwnerId,
    name,
    description: cleanString(obj.description, 500, '').trim(),
    schemaVersion: TOOL_SCHEMA_VERSION,
    components: normalizedComponents,
    bindings: normalizedBindings,
    actions: normalizedActions,
    defaultValues: cleanDefaults,
    ...(obj.isTemplate === true ? { isTemplate: true } : {}),
    createdAt: typeof obj.createdAt === 'string' && obj.createdAt ? obj.createdAt.slice(0, 64) : now,
    updatedAt: typeof obj.updatedAt === 'string' && obj.updatedAt ? obj.updatedAt.slice(0, 64) : now,
  };

  return { ok: true, tool, warnings };
}
