import { BUILDER_COMPONENT_CATALOG } from './catalog.ts';
import type {
  ToolAction,
  ToolComponent,
  ToolDocument,
  ToolValidationResult,
} from './types.ts';
import { TOOL_SCHEMA_VERSION } from './types.ts';
import { validateAndNormalizeToolDocument } from './validator.ts';

const COMPONENT_TYPE_LIST = BUILDER_COMPONENT_CATALOG.map(c => c.type).join(', ');

export function buildAiToolSystemPrompt(): string {
  return `You are an expert no-code visual tool architect for Brahmāstra Widget Studio 2.0.
Your job is to output STRICT, VALID JSON representing an interactive ToolDocument (schemaVersion "1").
Output ONLY raw JSON (no prose, no markdown explanation outside JSON).

ALLOWED COMPONENT TYPES:
${COMPONENT_TYPE_LIST}

TOOL DOCUMENT SCHEMA:
{
  "name": "Short descriptive tool title",
  "description": "1-sentence description",
  "schemaVersion": "1",
  "defaultValues": { "<componentKey>": <string|number|boolean> },
  "components": [
    {
      "id": "cmp_unique",
      "key": "snake_case_identifier",
      "type": "<allowed type>",
      "label": "Human label",
      "width": "full" | "half" | "third",
      "spacing": "compact" | "normal" | "relaxed",
      "align": "left" | "center" | "right",
      "accentColor": "amber" | "stone" | "emerald" | "sky" | "rose",
      "visibilityCondition": {
        "dependsOnKey": "<other component key>",
        "operator": "equals" | "not_equals" | "is_truthy" | "is_falsy" | "gt" | "lt",
        "value": "<optional comparison value>"
      },
      "props": {
        // heading/text/card: text, subtitle, level ("h1"|"h2"|"h3")
        // image: src (https URL), alt, aspect ("auto"|"16:9"|"4:3"|"1:1")
        // text_input/number_input/slider/date_input: placeholder, defaultValue, required, min, max, step, prefix, suffix
        // checkbox/switch: defaultValue (boolean)
        // select/radio_group: options (string[]), defaultValue, required
        // button/reset_button/submit_button: buttonVariant ("primary"|"secondary"|"subtle")
        // stat_card: formula, prefix, suffix, decimals, subtitle
        // progress: progressMode ("fixed"|"formula"|"checkboxes"), formula, progressSourceKeys, defaultValue
        // table: columns (string[]), rows (array of rows), searchable (boolean)
        // chart: chartType ("bar"|"line"|"area"|"pie"|"donut"|"comparison"), primarySeriesLabel, secondarySeriesLabel, chartData ([{ label, value, secondaryValue?, valueBinding? }])
        // widget_*: widgetConfig (valid Brahmāstra widget JSON for that type)
      }
    }
  ],
  "bindings": [],
  "actions": [
    {
      "id": "act_unique",
      "sourceComponentId": "<id of button/reset_button/submit_button>",
      "trigger": "click",
      "actionType": "reset_all" | "set_value" | "increment" | "toggle_bool" | "submit_tool" | "send_to_chat",
      "targetKey": "<optional input component key>",
      "value": <optional primitive>,
      "stepDelta": <optional number>
    }
  ]
}

CRITICAL FORMULA & SAFETY RULES:
1. All stat_card.props.formula, progress.props.formula, and chartData[].valueBinding MUST use safe arithmetic ONLY: +, -, *, /, ^, parentheses, numbers, variable keys matching component keys, and functions pow, sqrt, round, floor, ceil, abs, min, max, log.
2. NEVER use ternary (? :), comparison operators (>, <, ==), or JavaScript code in formulas.
3. For visibility rules, use visibilityCondition instead of formulas.
4. For reset_button, add a matching action with actionType "reset_all". For submit_button, add actionType "submit_tool" or "send_to_chat".
5. NEVER include sensitive field keys like password, apiKey, token, secret, or ssn in defaultValues.
6. Every button action's sourceComponentId MUST match a component's "id" in the same document.`;
}

export function buildAiToolUserPrompt(options: {
  mode: 'generate' | 'modify';
  instruction: string;
  currentTool?: ToolDocument;
}): string {
  const cleanInstruction = options.instruction.trim();
  if (options.mode === 'modify' && options.currentTool) {
    const compactCurrent = {
      id: options.currentTool.id,
      name: options.currentTool.name,
      description: options.currentTool.description,
      defaultValues: options.currentTool.defaultValues,
      components: options.currentTool.components,
      bindings: options.currentTool.bindings,
      actions: options.currentTool.actions,
    };

    return `Modify the existing ToolDocument below according to this user request:
"${cleanInstruction}"

REQUIREMENTS FOR TARGETED MODIFICATION:
- Preserve all existing unrelated components, their exact "id" values, their "key" values, bindings, and actions.
- Only add, update, or remove components/actions strictly needed to fulfill the user request.
- Return the complete updated ToolDocument JSON (keeping all preserved components intact) OR a targeted patch object:
  { "name"?, "description"?, "addComponents"?: [...], "updateComponents"?: [{ "id": "...", ...fields }], "removeComponentIds"?: ["..."], "addActions"?: [...], "removeActionIds"?: ["..."] }.

CURRENT TOOL JSON:
${JSON.stringify(compactCurrent, null, 2)}`;
  }

  return `Create a polished, genuinely functional interactive ToolDocument for this request:
"${cleanInstruction}"

Include a clear heading, interactive inputs with sensible defaultValues, reactive stat_card/progress/chart bindings where helpful, and reset/submit buttons wired via actions.`;
}

export function extractToolJsonFromResponse(rawText: string): unknown | null {
  if (typeof rawText !== 'string' || !rawText.trim()) return null;

  let text = rawText.trim();

  // Strip reasoning blocks if a reasoning model emits <think>...</think>
  text = text.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();

  // Prefer fenced JSON block if present
  const fenceMatch = text.match(/```(?:json)?\s*\n?([\s\S]*?)```/i);
  if (fenceMatch && fenceMatch[1]) {
    text = fenceMatch[1].trim();
  }

  try {
    return JSON.parse(text);
  } catch {
    // Fallback: slice outermost {...}
    const firstBrace = text.indexOf('{');
    const lastBrace = text.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      const candidate = text.slice(firstBrace, lastBrace + 1);
      try {
        return JSON.parse(candidate);
      } catch {
        return null;
      }
    }
    return null;
  }
}

function isPatchObject(obj: Record<string, unknown>): boolean {
  return (
    !Array.isArray(obj.components) &&
    (Array.isArray(obj.addComponents) ||
      Array.isArray(obj.updateComponents) ||
      Array.isArray(obj.removeComponentIds) ||
      Array.isArray(obj.addActions) ||
      Array.isArray(obj.removeActionIds))
  );
}

function applyDeltaPatch(
  baseTool: ToolDocument,
  patch: Record<string, unknown>
): ToolDocument {
  let components: ToolComponent[] = JSON.parse(JSON.stringify(baseTool.components));
  let actions: ToolAction[] = JSON.parse(JSON.stringify(baseTool.actions));
  const defaultValues = { ...baseTool.defaultValues };

  if (Array.isArray(patch.removeComponentIds)) {
    const removeSet = new Set(patch.removeComponentIds.map(String));
    components = components.filter(c => !removeSet.has(c.id));
    actions = actions.filter(a => !removeSet.has(a.sourceComponentId));
  }

  if (Array.isArray(patch.updateComponents)) {
    for (const upd of patch.updateComponents) {
      if (!upd || typeof upd !== 'object') continue;
      const u = upd as Record<string, unknown>;
      const idx = components.findIndex(c => c.id === u.id || (typeof u.key === 'string' && c.key === u.key));
      if (idx >= 0) {
        const existing = components[idx];
        components[idx] = {
          ...existing,
          ...(typeof u.label === 'string' ? { label: u.label } : {}),
          ...(typeof u.width === 'string' ? { width: u.width as ToolComponent['width'] } : {}),
          ...(typeof u.spacing === 'string' ? { spacing: u.spacing as ToolComponent['spacing'] } : {}),
          ...(typeof u.align === 'string' ? { align: u.align as ToolComponent['align'] } : {}),
          ...(typeof u.accentColor === 'string' ? { accentColor: u.accentColor as ToolComponent['accentColor'] } : {}),
          ...(u.visibilityCondition !== undefined
            ? { visibilityCondition: u.visibilityCondition as ToolComponent['visibilityCondition'] }
            : {}),
          props: {
            ...existing.props,
            ...(u.props && typeof u.props === 'object' ? (u.props as Record<string, unknown>) : {}),
          },
        };
      }
    }
  }

  if (Array.isArray(patch.addComponents)) {
    for (const rawAdd of patch.addComponents) {
      if (!rawAdd || typeof rawAdd !== 'object') continue;
      const added = rawAdd as ToolComponent;
      components.push(added);
      if (added.key && added.props?.defaultValue !== undefined) {
        defaultValues[added.key] = added.props.defaultValue;
      }
    }
  }

  if (Array.isArray(patch.removeActionIds)) {
    const rmActions = new Set(patch.removeActionIds.map(String));
    actions = actions.filter(a => !rmActions.has(a.id));
  }

  if (Array.isArray(patch.addActions)) {
    for (const rawAct of patch.addActions) {
      if (rawAct && typeof rawAct === 'object') {
        actions.push(rawAct as ToolAction);
      }
    }
  }

  return {
    ...baseTool,
    name: typeof patch.name === 'string' && patch.name.trim() ? patch.name.trim() : baseTool.name,
    description:
      typeof patch.description === 'string' ? patch.description.trim() : baseTool.description,
    schemaVersion: TOOL_SCHEMA_VERSION,
    components,
    actions,
    defaultValues,
    updatedAt: new Date().toISOString(),
  };
}

export function resolveAiToolResponse(
  rawText: string,
  options: {
    mode: 'generate' | 'modify';
    ownerId: string;
    baseTool?: ToolDocument;
  }
): ToolValidationResult {
  const parsed = extractToolJsonFromResponse(rawText);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return {
      ok: false,
      error: 'AI response did not contain a valid JSON tool object.',
    };
  }

  const obj = parsed as Record<string, unknown>;

  if (options.mode === 'modify' && options.baseTool) {
    let mergedCandidate: unknown;
    if (isPatchObject(obj)) {
      mergedCandidate = applyDeltaPatch(options.baseTool, obj);
    } else {
      // Preserve base tool identity & timestamps on full document replacement
      mergedCandidate = {
        ...obj,
        id: options.baseTool.id,
        ownerId: options.ownerId,
        createdAt: options.baseTool.createdAt,
        updatedAt: new Date().toISOString(),
      };
    }
    const res = validateAndNormalizeToolDocument(mergedCandidate, options.ownerId);
    if (!res.ok) return res;
    if (res.tool.components.length === 0 && options.baseTool.components.length > 0) {
      return {
        ok: false,
        error: 'Modification produced an empty component list and was rejected to protect your tool.',
      };
    }
    return res;
  }

  const candidate = {
    ...obj,
    id: `tool_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    ownerId: options.ownerId,
    schemaVersion: TOOL_SCHEMA_VERSION,
  };

  const validated = validateAndNormalizeToolDocument(candidate, options.ownerId);
  if (!validated.ok) return validated;

  if (validated.tool.components.length === 0) {
    return {
      ok: false,
      error: 'Generated tool contained no components. Try describing the inputs and outputs you want.',
    };
  }

  return validated;
}
