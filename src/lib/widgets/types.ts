export type WidgetType =
  | 'checklist'
  | 'diagram'
  | 'progressive'
  | 'table'
  | 'svg'
  | 'chart'
  | 'calculator'
  | 'form'
  | 'question'
  | 'quiz'
  | 'flashcard'
  | 'kanban'
  | 'data_explorer';

export type WidgetSchemaVersion = '1' | '2';

export type WidgetCategory =
  | 'productivity'
  | 'data'
  | 'learning'
  | 'visuals'
  | 'tools';

export type WidgetActionType =
  | 'checklist_progress'
  | 'calculator_result'
  | 'quiz_result'
  | 'flashcard_progress'
  | 'kanban_summary'
  | 'form_submit'
  | 'question_answer'
  | 'data_explorer_analyze';

export interface WidgetActionEvent {
  widgetType: WidgetType;
  widgetId?: string;
  actionType: WidgetActionType;
  summary: string;
  data: Record<string, unknown>;
}

export type WidgetPalette =
  | 'warm'
  | 'ocean'
  | 'forest'
  | 'sunset'
  | 'violet'
  | 'monochrome';

export type WidgetSize = 'compact' | 'standard' | 'wide';
export type WidgetDensity = 'compact' | 'comfortable' | 'spacious';
export type WidgetPreset =
  | 'minimal'
  | 'editorial'
  | 'dashboard'
  | 'playful'
  | 'professional';
export type WidgetEmphasis = 'subtle' | 'balanced' | 'bold';

export interface WidgetAppearance {
  palette?: WidgetPalette;
  primaryColor?: string;
  secondaryColor?: string;
  accentColor?: string;
  colors?: string[];
  size?: WidgetSize;
  density?: WidgetDensity;
  preset?: WidgetPreset;
  emphasis?: WidgetEmphasis;
}

export interface WidgetBaseData {
  type: WidgetType;
  schemaVersion: WidgetSchemaVersion;
  title?: string;
  subtitle?: string;
  persistState?: boolean;
  appearance?: WidgetAppearance;
}

export type ChecklistPriority = 'low' | 'medium' | 'high';

export interface ChecklistItemData {
  id: string;
  text: string;
  done: boolean;
  priority: ChecklistPriority;
  category?: string;
}

export interface ChecklistWidgetData extends WidgetBaseData {
  type: 'checklist';
  items: ChecklistItemData[];
}

export interface DiagramStepData {
  id: string;
  label: string;
  role?: string;
  status?: string;
  latency?: string;
  detail: string;
  connectsTo?: string[];
}

export interface DiagramWidgetData extends WidgetBaseData {
  type: 'diagram';
  steps: DiagramStepData[];
}

export interface ProgressiveStepData {
  title: string;
  summary: string;
  detail: string;
  takeaways?: string[];
}

export interface ProgressiveWidgetData extends WidgetBaseData {
  type: 'progressive';
  steps: ProgressiveStepData[];
}

export interface TableWidgetData extends WidgetBaseData {
  type: 'table';
  columns: string[];
  rows: string[][];
  searchable: boolean;
  sortable: boolean;
  pageSize: number;
}

export interface SvgWidgetData extends WidgetBaseData {
  type: 'svg';
  content: string;
}

export type ChartKind = 'bar' | 'line' | 'area' | 'pie' | 'donut' | 'comparison';
export type ChartOrientation = 'vertical' | 'horizontal';
export type ChartLegendPosition = 'top' | 'bottom' | 'right';
export type ChartValueFormat = 'auto' | 'compact' | 'standard' | 'currency' | 'percent';

export interface ChartDatum {
  label: string;
  value: number;
  secondaryValue?: number;
  category?: string;
}

export interface ChartWidgetData extends WidgetBaseData {
  type: 'chart';
  chartType: ChartKind;
  data: ChartDatum[];
  xAxisLabel?: string;
  yAxisLabel?: string;
  primarySeriesLabel?: string;
  secondarySeriesLabel?: string;
  valuePrefix?: string;
  valueSuffix?: string;
  orientation?: ChartOrientation;
  height?: number;
  showLegend?: boolean;
  legendPosition?: ChartLegendPosition;
  showGrid?: boolean;
  showDataLabels?: boolean;
  showAxisLabels?: boolean;
  valueFormat?: ChartValueFormat;
  primaryColor?: string;
  secondaryColor?: string;
}

export type CalculatorVariant = 'custom' | 'split_bill' | 'loan' | 'compound_interest';

export interface CalculatorInputData {
  id: string;
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  prefix?: string;
  suffix?: string;
}

export interface CalculatorOutputData {
  id: string;
  label: string;
  formula: string;
  prefix?: string;
  suffix?: string;
  decimals?: number;
}

export interface CalculatorWidgetData extends WidgetBaseData {
  type: 'calculator';
  variant: CalculatorVariant;
  inputs: CalculatorInputData[];
  formula?: string;
  resultLabel?: string;
  prefix?: string;
  suffix?: string;
  outputs?: CalculatorOutputData[];
  initialValues?: Record<string, number>;
}

export type FormFieldType = 'text' | 'number' | 'select' | 'checkbox' | 'radio' | 'range';

export interface FormFieldData {
  id: string;
  label: string;
  type: FormFieldType;
  placeholder?: string;
  required?: boolean;
  options?: string[];
  defaultValue?: string | number | boolean;
  min?: number;
  max?: number;
  step?: number;
}

export interface FormWidgetData extends WidgetBaseData {
  type: 'form';
  submitLabel?: string;
  fields: FormFieldData[];
}

export interface QuestionOptionData {
  id: string;
  label: string;
  description?: string;
  isCorrect?: boolean;
}

export interface QuestionWidgetData extends WidgetBaseData {
  type: 'question';
  question: string;
  options: QuestionOptionData[];
  isMultiSelect: boolean;
  quizMode: boolean;
  explanation?: string;
}

export interface QuizQuestionData {
  id: string;
  question: string;
  options: QuestionOptionData[];
  isMultiSelect: boolean;
  explanation?: string;
}

export interface QuizWidgetData extends WidgetBaseData {
  type: 'quiz';
  questions: QuizQuestionData[];
  instantFeedback?: boolean;
}

export interface FlashcardItemData {
  id: string;
  front: string;
  back: string;
  hint?: string;
  category?: string;
}

export interface FlashcardWidgetData extends WidgetBaseData {
  type: 'flashcard';
  cards: FlashcardItemData[];
}

export interface KanbanCardData {
  id: string;
  title: string;
  description?: string;
  priority: ChecklistPriority;
  columnId: string;
  tag?: string;
}

export interface KanbanColumnData {
  id: string;
  title: string;
}

export interface KanbanWidgetData extends WidgetBaseData {
  type: 'kanban';
  columns: KanbanColumnData[];
  cards: KanbanCardData[];
}

export interface DataExplorerWidgetData extends WidgetBaseData {
  type: 'data_explorer';
  columns: string[];
  rows: (string | number)[][];
  defaultView?: 'table' | 'chart';
  labelColumn?: string;
  valueColumn?: string;
  pageSize: number;
}

export type NormalizedWidgetData =
  | ChecklistWidgetData
  | DiagramWidgetData
  | ProgressiveWidgetData
  | TableWidgetData
  | SvgWidgetData
  | ChartWidgetData
  | CalculatorWidgetData
  | FormWidgetData
  | QuestionWidgetData
  | QuizWidgetData
  | FlashcardWidgetData
  | KanbanWidgetData
  | DataExplorerWidgetData;

export interface WidgetValidationSuccess {
  ok: true;
  widget: NormalizedWidgetData;
  warnings: string[];
}

export interface WidgetValidationFailure {
  ok: false;
  error: string;
  readableFallback?: string;
}

export type WidgetValidationResult = WidgetValidationSuccess | WidgetValidationFailure;
