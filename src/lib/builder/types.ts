import type { ChartKind, NormalizedWidgetData } from '../widgets/types.ts';

export const TOOL_SCHEMA_VERSION = '1' as const;

export type ToolSchemaVersion = typeof TOOL_SCHEMA_VERSION;

export type ToolComponentCategory =
  | 'basic'
  | 'inputs'
  | 'actions'
  | 'data'
  | 'widgets';

export type ToolComponentType =
  // Basic
  | 'heading'
  | 'text'
  | 'divider'
  | 'card'
  | 'image'
  // Inputs
  | 'text_input'
  | 'number_input'
  | 'checkbox'
  | 'switch'
  | 'select'
  | 'radio_group'
  | 'slider'
  | 'date_input'
  // Actions
  | 'button'
  | 'reset_button'
  | 'submit_button'
  // Data & Visualization
  | 'table'
  | 'chart'
  | 'progress'
  | 'stat_card'
  // Interactive Widgets (wrapping existing 13-widget runtime)
  | 'widget_checklist'
  | 'widget_calculator'
  | 'widget_quiz'
  | 'widget_flashcard'
  | 'widget_kanban'
  | 'widget_data_explorer'
  | 'widget_diagram'
  | 'widget_progressive';

export type ComponentWidth = 'full' | 'half' | 'third';
export type ComponentSpacing = 'compact' | 'normal' | 'relaxed';
export type ComponentAlign = 'left' | 'center' | 'right';
export type ComponentAccent = 'amber' | 'stone' | 'emerald' | 'sky' | 'rose';

export type VisibilityOperator =
  | 'equals'
  | 'not_equals'
  | 'is_truthy'
  | 'is_falsy'
  | 'gt'
  | 'lt';

export interface ToolVisibilityCondition {
  dependsOnKey: string;
  operator: VisibilityOperator;
  value?: string | number | boolean;
}

export type ToolBindingKind =
  | 'formula'
  | 'source'
  | 'progress_from_checkboxes';

export interface ToolBinding {
  id: string;
  targetComponentId: string;
  targetProp: 'value' | 'progress' | 'chart';
  kind: ToolBindingKind;
  expression?: string;
  sourceKeys?: string[];
}

export type ToolActionType =
  | 'set_value'
  | 'reset_all'
  | 'submit_tool'
  | 'increment'
  | 'toggle_bool'
  | 'send_to_chat';

export interface ToolAction {
  id: string;
  sourceComponentId: string;
  trigger: 'click';
  actionType: ToolActionType;
  targetKey?: string;
  value?: string | number | boolean;
  stepDelta?: number;
  messageTemplate?: string;
}

export interface ChartSeriesItem {
  label: string;
  value: number;
  secondaryValue?: number;
  /** Optional key or safeFormula expression to compute value dynamically from runtime inputs */
  valueBinding?: string;
}

export interface ToolComponentProps {
  // Common display props
  text?: string;
  subtitle?: string;
  level?: 'h1' | 'h2' | 'h3';
  src?: string;
  alt?: string;
  aspect?: 'auto' | '16:9' | '4:3' | '1:1';
  // Input props
  placeholder?: string;
  defaultValue?: string | number | boolean;
  required?: boolean;
  min?: number;
  max?: number;
  step?: number;
  options?: string[];
  prefix?: string;
  suffix?: string;
  // Action button props
  buttonVariant?: 'primary' | 'secondary' | 'subtle';
  // Stat card & Progress props
  formula?: string;
  decimals?: number;
  progressMode?: 'fixed' | 'formula' | 'checkboxes';
  progressSourceKeys?: string[];
  // Table props
  columns?: string[];
  rows?: Array<Array<string | number>>;
  searchable?: boolean;
  // Chart props
  chartType?: ChartKind;
  chartData?: ChartSeriesItem[];
  primarySeriesLabel?: string;
  secondarySeriesLabel?: string;
  // Embedded existing widget payload
  widgetConfig?: NormalizedWidgetData | Record<string, unknown>;
}

export interface ToolComponent {
  id: string;
  key: string;
  type: ToolComponentType;
  label: string;
  width: ComponentWidth;
  spacing: ComponentSpacing;
  align?: ComponentAlign;
  accentColor?: ComponentAccent;
  hidden?: boolean;
  visibilityCondition?: ToolVisibilityCondition;
  props: ToolComponentProps;
}

export type ToolPrimitiveValue = string | number | boolean;

export interface ToolDocument {
  id: string;
  ownerId: string;
  name: string;
  description: string;
  schemaVersion: ToolSchemaVersion;
  components: ToolComponent[];
  bindings: ToolBinding[];
  actions: ToolAction[];
  defaultValues: Record<string, ToolPrimitiveValue>;
  isTemplate?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ToolValidationSuccess {
  ok: true;
  tool: ToolDocument;
  warnings: string[];
}

export interface ToolValidationFailure {
  ok: false;
  error: string;
}

export type ToolValidationResult = ToolValidationSuccess | ToolValidationFailure;

export interface ToolRuntimeResult {
  state: Record<string, ToolPrimitiveValue>;
  computed: Record<string, number>;
  visibility: Record<string, boolean>;
  chartSeriesByComponent: Record<string, ChartSeriesItem[]>;
  progressByComponent: Record<string, number>;
  errors: Record<string, string>;
}
