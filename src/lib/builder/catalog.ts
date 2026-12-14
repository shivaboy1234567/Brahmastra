import type {
  ComponentWidth,
  ToolComponent,
  ToolComponentCategory,
  ToolComponentProps,
  ToolComponentType,
  ToolDocument,
} from './types.ts';
import { TOOL_SCHEMA_VERSION } from './types.ts';

export interface BuilderComponentSpec {
  type: ToolComponentType;
  label: string;
  category: ToolComponentCategory;
  description: string;
  keywords: string[];
  defaultWidth: ComponentWidth;
  defaultLabel: string;
  defaultKeyPrefix: string;
  defaultProps: ToolComponentProps;
  supportsValue: boolean;
  supportsFormula: boolean;
  supportsAction: boolean;
}

export const BUILDER_CATEGORIES: { id: 'all' | ToolComponentCategory; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'basic', label: 'Basic' },
  { id: 'inputs', label: 'Inputs' },
  { id: 'actions', label: 'Actions' },
  { id: 'data', label: 'Data & Charts' },
  { id: 'widgets', label: 'Widgets' },
];

export const BUILDER_COMPONENT_CATALOG: BuilderComponentSpec[] = [
  // Basic
  {
    type: 'heading',
    label: 'Heading',
    category: 'basic',
    description: 'Section or tool title heading',
    keywords: ['title', 'h1', 'h2', 'header'],
    defaultWidth: 'full',
    defaultLabel: 'Section Heading',
    defaultKeyPrefix: 'heading',
    defaultProps: { text: 'My Interactive Tool', level: 'h2' },
    supportsValue: false,
    supportsFormula: false,
    supportsAction: false,
  },
  {
    type: 'text',
    label: 'Text Block',
    category: 'basic',
    description: 'Supporting instructions or body paragraph',
    keywords: ['paragraph', 'note', 'copy', 'label'],
    defaultWidth: 'full',
    defaultLabel: 'Text',
    defaultKeyPrefix: 'text',
    defaultProps: { text: 'Adjust the fields below to calculate results in real time.' },
    supportsValue: false,
    supportsFormula: false,
    supportsAction: false,
  },
  {
    type: 'divider',
    label: 'Divider',
    category: 'basic',
    description: 'Subtle horizontal hairline separator',
    keywords: ['line', 'separator', 'hr', 'spacer'],
    defaultWidth: 'full',
    defaultLabel: 'Divider',
    defaultKeyPrefix: 'divider',
    defaultProps: {},
    supportsValue: false,
    supportsFormula: false,
    supportsAction: false,
  },
  {
    type: 'card',
    label: 'Info Card',
    category: 'basic',
    description: 'Callout container for structured notes or conditional content',
    keywords: ['panel', 'box', 'callout', 'section'],
    defaultWidth: 'full',
    defaultLabel: 'Summary Note',
    defaultKeyPrefix: 'card',
    defaultProps: {
      subtitle: 'Highlight details or show conditional guidance based on user selections.',
      text: 'Configure visibility rules in Data & Logic to reveal this card dynamically.',
    },
    supportsValue: false,
    supportsFormula: false,
    supportsAction: false,
  },
  {
    type: 'image',
    label: 'Image',
    category: 'basic',
    description: 'Safe external or asset image with fallback frame',
    keywords: ['photo', 'media', 'picture', 'illustration'],
    defaultWidth: 'full',
    defaultLabel: 'Tool Visual',
    defaultKeyPrefix: 'image',
    defaultProps: {
      src: '',
      alt: 'Illustration preview',
      aspect: '16:9',
    },
    supportsValue: false,
    supportsFormula: false,
    supportsAction: false,
  },

  // Inputs
  {
    type: 'text_input',
    label: 'Text Input',
    category: 'inputs',
    description: 'Single-line text entry field',
    keywords: ['input', 'string', 'name', 'field'],
    defaultWidth: 'half',
    defaultLabel: 'Project Name',
    defaultKeyPrefix: 'text_field',
    defaultProps: { placeholder: 'Enter text…', defaultValue: '', required: false },
    supportsValue: true,
    supportsFormula: false,
    supportsAction: false,
  },
  {
    type: 'number_input',
    label: 'Number Input',
    category: 'inputs',
    description: 'Numeric field usable directly inside formulas',
    keywords: ['num', 'amount', 'price', 'currency', 'count'],
    defaultWidth: 'half',
    defaultLabel: 'Amount',
    defaultKeyPrefix: 'amount',
    defaultProps: { defaultValue: 100, min: 0, max: 1000000, step: 1, prefix: '', suffix: '' },
    supportsValue: true,
    supportsFormula: false,
    supportsAction: false,
  },
  {
    type: 'checkbox',
    label: 'Checkbox',
    category: 'inputs',
    description: 'Boolean check box usable for progress and conditions',
    keywords: ['check', 'boolean', 'agree', 'task'],
    defaultWidth: 'half',
    defaultLabel: 'Include bonus buffer',
    defaultKeyPrefix: 'is_enabled',
    defaultProps: { defaultValue: false },
    supportsValue: true,
    supportsFormula: false,
    supportsAction: false,
  },
  {
    type: 'switch',
    label: 'Switch',
    category: 'inputs',
    description: 'Toggle switch for binary modes or conditional panels',
    keywords: ['toggle', 'on', 'off', 'mode'],
    defaultWidth: 'half',
    defaultLabel: 'Annual Billing',
    defaultKeyPrefix: 'switch_mode',
    defaultProps: { defaultValue: true },
    supportsValue: true,
    supportsFormula: false,
    supportsAction: false,
  },
  {
    type: 'select',
    label: 'Select Dropdown',
    category: 'inputs',
    description: 'Dropdown choice list driving conditional visibility or labels',
    keywords: ['dropdown', 'picker', 'menu', 'choice'],
    defaultWidth: 'half',
    defaultLabel: 'Category',
    defaultKeyPrefix: 'category',
    defaultProps: {
      options: ['Starter', 'Growth', 'Enterprise'],
      defaultValue: 'Growth',
      required: false,
    },
    supportsValue: true,
    supportsFormula: false,
    supportsAction: false,
  },
  {
    type: 'radio_group',
    label: 'Radio Group',
    category: 'inputs',
    description: 'Single-choice segmented option group',
    keywords: ['radio', 'options', 'choice'],
    defaultWidth: 'full',
    defaultLabel: 'Priority Tier',
    defaultKeyPrefix: 'priority_tier',
    defaultProps: {
      options: ['Standard', 'Expedited', 'Critical'],
      defaultValue: 'Standard',
    },
    supportsValue: true,
    supportsFormula: false,
    supportsAction: false,
  },
  {
    type: 'slider',
    label: 'Slider',
    category: 'inputs',
    description: 'Interactive range slider synced with number formulas & charts',
    keywords: ['range', 'percentage', 'rate', 'scale'],
    defaultWidth: 'half',
    defaultLabel: 'Rate (%)',
    defaultKeyPrefix: 'rate',
    defaultProps: { defaultValue: 15, min: 0, max: 100, step: 1, suffix: '%' },
    supportsValue: true,
    supportsFormula: false,
    supportsAction: false,
  },
  {
    type: 'date_input',
    label: 'Date Input',
    category: 'inputs',
    description: 'Calendar date picker',
    keywords: ['calendar', 'deadline', 'day', 'schedule'],
    defaultWidth: 'half',
    defaultLabel: 'Target Date',
    defaultKeyPrefix: 'target_date',
    defaultProps: { defaultValue: '' },
    supportsValue: true,
    supportsFormula: false,
    supportsAction: false,
  },

  // Actions
  {
    type: 'button',
    label: 'Action Button',
    category: 'actions',
    description: 'Runs a configured action (update a value, increment, toggle, or send summary)',
    keywords: ['cta', 'trigger', 'click', 'action'],
    defaultWidth: 'third',
    defaultLabel: 'Apply Preset',
    defaultKeyPrefix: 'btn_action',
    defaultProps: { buttonVariant: 'secondary' },
    supportsValue: false,
    supportsFormula: false,
    supportsAction: true,
  },
  {
    type: 'reset_button',
    label: 'Reset Button',
    category: 'actions',
    description: 'Restores all inputs in the tool back to default values',
    keywords: ['clear', 'restore', 'defaults'],
    defaultWidth: 'third',
    defaultLabel: 'Reset Values',
    defaultKeyPrefix: 'btn_reset',
    defaultProps: { buttonVariant: 'subtle' },
    supportsValue: false,
    supportsFormula: false,
    supportsAction: true,
  },
  {
    type: 'submit_button',
    label: 'Submit Button',
    category: 'actions',
    description: 'Validates required fields and submits summary or sends to chat',
    keywords: ['send', 'complete', 'form', 'submit'],
    defaultWidth: 'third',
    defaultLabel: 'Submit Results',
    defaultKeyPrefix: 'btn_submit',
    defaultProps: { buttonVariant: 'primary' },
    supportsValue: false,
    supportsFormula: false,
    supportsAction: true,
  },

  // Data & Visualization
  {
    type: 'stat_card',
    label: 'Statistic Card',
    category: 'data',
    description: 'Live metric calculated safely via formula or input binding',
    keywords: ['kpi', 'metric', 'formula', 'output', 'total'],
    defaultWidth: 'half',
    defaultLabel: 'Calculated Total',
    defaultKeyPrefix: 'total_metric',
    defaultProps: {
      formula: 'amount * (1 + rate / 100)',
      prefix: '$',
      suffix: '',
      decimals: 2,
      subtitle: 'Live computed metric',
    },
    supportsValue: false,
    supportsFormula: true,
    supportsAction: false,
  },
  {
    type: 'progress',
    label: 'Progress Indicator',
    category: 'data',
    description: 'Bar tracking completion from checkboxes, formula, or value',
    keywords: ['percent', 'bar', 'completion', 'status'],
    defaultWidth: 'full',
    defaultLabel: 'Completion Progress',
    defaultKeyPrefix: 'progress_bar',
    defaultProps: {
      progressMode: 'checkboxes',
      progressSourceKeys: [],
      defaultValue: 50,
    },
    supportsValue: false,
    supportsFormula: true,
    supportsAction: false,
  },
  {
    type: 'chart',
    label: 'Chart',
    category: 'data',
    description: 'Bar, line, area, pie, or donut chart driven by static or live-bound data',
    keywords: ['graph', 'analytics', 'bar', 'line', 'pie'],
    defaultWidth: 'full',
    defaultLabel: 'Breakdown Chart',
    defaultKeyPrefix: 'tool_chart',
    defaultProps: {
      chartType: 'bar',
      primarySeriesLabel: 'Value',
      chartData: [
        { label: 'Core', value: 120 },
        { label: 'Variable', value: 80 },
        { label: 'Reserve', value: 45 },
      ],
    },
    supportsValue: false,
    supportsFormula: false,
    supportsAction: false,
  },
  {
    type: 'table',
    label: 'Table',
    category: 'data',
    description: 'Sortable, searchable data table',
    keywords: ['grid', 'spreadsheet', 'rows', 'matrix'],
    defaultWidth: 'full',
    defaultLabel: 'Reference Table',
    defaultKeyPrefix: 'tool_table',
    defaultProps: {
      columns: ['Item', 'Category', 'Amount'],
      rows: [
        ['Compute', 'Infra', 240],
        ['Storage', 'Infra', 95],
        ['Domain', 'Ops', 24],
      ],
      searchable: true,
    },
    supportsValue: false,
    supportsFormula: false,
    supportsAction: false,
  },

  // Existing Interactive Widgets embedded cleanly
  {
    type: 'widget_checklist',
    label: 'Checklist Widget',
    category: 'widgets',
    description: 'Full Checklist Pro mini-app with add/edit/filter/export',
    keywords: ['todo', 'tasks', 'checklist'],
    defaultWidth: 'full',
    defaultLabel: 'Action Checklist',
    defaultKeyPrefix: 'checklist_widget',
    defaultProps: {
      widgetConfig: {
        type: 'checklist',
        schemaVersion: '2',
        title: 'Action Checklist',
        persistState: false,
        items: [
          { id: 'c1', text: 'Define initial requirements', done: true, priority: 'high', category: 'Plan' },
          { id: 'c2', text: 'Test bindings and formulas', done: false, priority: 'medium', category: 'Build' },
        ],
      },
    },
    supportsValue: false,
    supportsFormula: false,
    supportsAction: false,
  },
  {
    type: 'widget_calculator',
    label: 'Calculator Widget',
    category: 'widgets',
    description: 'Multi-slider safe-formula Calculator Pro block',
    keywords: ['calc', 'math', 'sliders'],
    defaultWidth: 'full',
    defaultLabel: 'Formula Calculator',
    defaultKeyPrefix: 'calculator_widget',
    defaultProps: {
      widgetConfig: {
        type: 'calculator',
        schemaVersion: '2',
        title: 'Margin & Profit Calculator',
        variant: 'custom',
        persistState: false,
        inputs: [
          { id: 'revenue', label: 'Revenue', value: 5000, min: 0, max: 50000, step: 100, prefix: '$' },
          { id: 'cost', label: 'Expenses', value: 1800, min: 0, max: 50000, step: 100, prefix: '$' },
        ],
        formula: 'revenue - cost',
        resultLabel: 'Net Profit',
        prefix: '$',
      },
    },
    supportsValue: false,
    supportsFormula: false,
    supportsAction: false,
  },
  {
    type: 'widget_quiz',
    label: 'Quiz Widget',
    category: 'widgets',
    description: 'Multi-question assessment with instant scoring & explanations',
    keywords: ['test', 'quiz', 'questions'],
    defaultWidth: 'full',
    defaultLabel: 'Quick Assessment',
    defaultKeyPrefix: 'quiz_widget',
    defaultProps: {
      widgetConfig: {
        type: 'quiz',
        schemaVersion: '2',
        title: 'Knowledge Check',
        instantFeedback: true,
        persistState: false,
        questions: [
          {
            id: 'q1',
            question: 'Which property makes calculations reactive without eval()?',
            isMultiSelect: false,
            options: [
              { id: 'a', label: 'Safe formula expressions', isCorrect: true },
              { id: 'b', label: 'Raw HTML strings', isCorrect: false },
            ],
            explanation: 'Safe AST formula evaluation parses math deterministically without executing arbitrary code.',
          },
        ],
      },
    },
    supportsValue: false,
    supportsFormula: false,
    supportsAction: false,
  },
  {
    type: 'widget_flashcard',
    label: 'Flashcards Widget',
    category: 'widgets',
    description: 'Interactive study deck with hints and mastery tracking',
    keywords: ['study', 'cards', 'deck'],
    defaultWidth: 'full',
    defaultLabel: 'Study Deck',
    defaultKeyPrefix: 'flashcard_widget',
    defaultProps: {
      widgetConfig: {
        type: 'flashcard',
        schemaVersion: '2',
        title: 'Key Concepts Deck',
        persistState: false,
        cards: [
          { id: 'f1', front: 'Data Binding', back: 'Connects input state to a computed stat, chart, or progress bar.', category: 'Builder' },
          { id: 'f2', front: 'Conditional Visibility', back: 'Shows or hides a block based on another component value.', category: 'Logic' },
        ],
      },
    },
    supportsValue: false,
    supportsFormula: false,
    supportsAction: false,
  },
  {
    type: 'widget_kanban',
    label: 'Kanban Widget',
    category: 'widgets',
    description: 'Draggable multi-column workflow board',
    keywords: ['board', 'sprint', 'columns', 'cards'],
    defaultWidth: 'full',
    defaultLabel: 'Workflow Board',
    defaultKeyPrefix: 'kanban_widget',
    defaultProps: {
      widgetConfig: {
        type: 'kanban',
        schemaVersion: '2',
        title: 'Execution Board',
        persistState: false,
        columns: [
          { id: 'todo', title: 'To Do' },
          { id: 'doing', title: 'In Progress' },
          { id: 'done', title: 'Done' },
        ],
        cards: [
          { id: 'k1', title: 'Review tool bindings', columnId: 'todo', priority: 'high', tag: 'Setup' },
          { id: 'k2', title: 'Save to Firebase', columnId: 'done', priority: 'medium', tag: 'Sync' },
        ],
      },
    },
    supportsValue: false,
    supportsFormula: false,
    supportsAction: false,
  },
  {
    type: 'widget_data_explorer',
    label: 'Data Explorer Widget',
    category: 'widgets',
    description: 'Combined table/chart dataset explorer with summary stats',
    keywords: ['dataset', 'metrics', 'analytics', 'csv'],
    defaultWidth: 'full',
    defaultLabel: 'Dataset Explorer',
    defaultKeyPrefix: 'explorer_widget',
    defaultProps: {
      widgetConfig: {
        type: 'data_explorer',
        schemaVersion: '2',
        title: 'Metrics Explorer',
        columns: ['Channel', 'Monthly Visits', 'Signups'],
        rows: [
          ['Organic', 4200, 310],
          ['Referral', 1850, 195],
          ['Direct', 2900, 240],
        ],
        defaultView: 'table',
        labelColumn: 'Channel',
        valueColumn: 'Signups',
        pageSize: 10,
      },
    },
    supportsValue: false,
    supportsFormula: false,
    supportsAction: false,
  },
  {
    type: 'widget_diagram',
    label: 'Diagram Widget',
    category: 'widgets',
    description: 'Interactive step-by-step architecture & flow inspector',
    keywords: ['flow', 'architecture', 'nodes'],
    defaultWidth: 'full',
    defaultLabel: 'Flow Diagram',
    defaultKeyPrefix: 'diagram_widget',
    defaultProps: {
      widgetConfig: {
        type: 'diagram',
        schemaVersion: '2',
        title: 'Process Flow',
        steps: [
          { id: 's1', label: 'Input Capture', status: 'Active', detail: 'Collects structured input from user fields.', connectsTo: ['s2'] },
          { id: 's2', label: 'Rule Engine', status: 'Verified', detail: 'Evaluates safe formulas and visibility rules.' },
        ],
      },
    },
    supportsValue: false,
    supportsFormula: false,
    supportsAction: false,
  },
  {
    type: 'widget_progressive',
    label: 'Progressive Guide Widget',
    category: 'widgets',
    description: 'Guided walkthrough with step scrubber & key takeaways',
    keywords: ['guide', 'tutorial', 'steps'],
    defaultWidth: 'full',
    defaultLabel: 'Step Guide',
    defaultKeyPrefix: 'progressive_widget',
    defaultProps: {
      widgetConfig: {
        type: 'progressive',
        schemaVersion: '2',
        title: 'Interactive Walkthrough',
        steps: [
          {
            title: 'Step 1: Add Inputs',
            summary: 'Drop sliders, numbers, or checkboxes onto the canvas.',
            detail: 'Each input receives a clean variable key you can use inside formulas and conditions.',
            takeaways: ['Drag & drop or click Add', 'Edit keys anytime in Inspector'],
          },
          {
            title: 'Step 2: Connect Results',
            summary: 'Bind Statistic Cards, Charts, and Progress Bars to inputs.',
            detail: 'Formulas update live as users adjust controls in Preview or saved mode.',
            takeaways: ['Powered by safeFormula', 'Zero arbitrary code execution'],
          },
        ],
      },
    },
    supportsValue: false,
    supportsFormula: false,
    supportsAction: false,
  },
];

export function getComponentSpec(type: ToolComponentType): BuilderComponentSpec | undefined {
  return BUILDER_COMPONENT_CATALOG.find(spec => spec.type === type);
}

export function createComponentId(): string {
  return `cmp_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

export function generateUniqueKey(prefix: string, existing: ToolComponent[]): string {
  const cleanPrefix = prefix.replace(/[^a-zA-Z0-9_]/g, '_').replace(/^[^a-zA-Z_]+/, '') || 'field';
  const used = new Set(existing.map(c => c.key));
  if (!used.has(cleanPrefix)) return cleanPrefix;
  let counter = 2;
  while (used.has(`${cleanPrefix}_${counter}`)) {
    counter++;
  }
  return `${cleanPrefix}_${counter}`;
}

export function createComponentInstance(
  type: ToolComponentType,
  existing: ToolComponent[]
): ToolComponent {
  const spec = getComponentSpec(type) || BUILDER_COMPONENT_CATALOG[0];
  const id = createComponentId();
  const key = generateUniqueKey(spec.defaultKeyPrefix, existing);
  const propsCopy = JSON.parse(JSON.stringify(spec.defaultProps)) as ToolComponentProps;

  return {
    id,
    key,
    type: spec.type,
    label: spec.defaultLabel,
    width: spec.defaultWidth,
    spacing: 'normal',
    align: 'left',
    accentColor: 'amber',
    props: propsCopy,
  };
}

export function createBlankTool(ownerId: string, name = 'Untitled Tool'): ToolDocument {
  const now = new Date().toISOString();
  return {
    id: `tool_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    ownerId,
    name,
    description: 'Custom interactive tool built with Brahmāstra Widget Studio 2.0',
    schemaVersion: TOOL_SCHEMA_VERSION,
    components: [],
    bindings: [],
    actions: [],
    defaultValues: {},
    createdAt: now,
    updatedAt: now,
  };
}

export const STARTER_TOOL_TEMPLATES: Omit<ToolDocument, 'ownerId' | 'createdAt' | 'updatedAt'>[] = [
  {
    id: 'tpl_pricing_calculator',
    name: 'SaaS Pricing & Margin Estimator',
    description: 'Live revenue, cost, and net margin tool with sliders, formula stat cards, dynamic chart, and reset.',
    schemaVersion: TOOL_SCHEMA_VERSION,
    isTemplate: true,
    defaultValues: {
      active_users: 250,
      price_per_seat: 29,
      churn_buffer: 10,
      annual_discount: false,
    },
    components: [
      {
        id: 'cmp_head_1',
        key: 'title_header',
        type: 'heading',
        label: 'Header',
        width: 'full',
        spacing: 'compact',
        props: { text: 'SaaS Revenue & Margin Estimator', level: 'h2' },
      },
      {
        id: 'cmp_text_1',
        key: 'intro_copy',
        type: 'text',
        label: 'Intro',
        width: 'full',
        spacing: 'compact',
        props: { text: 'Adjust subscriber volume, seat pricing, and operating buffer to model monthly and annual economics.' },
      },
      {
        id: 'cmp_users',
        key: 'active_users',
        type: 'slider',
        label: 'Active Paying Seats',
        width: 'half',
        spacing: 'normal',
        props: { defaultValue: 250, min: 10, max: 2000, step: 10 },
      },
      {
        id: 'cmp_price',
        key: 'price_per_seat',
        type: 'number_input',
        label: 'Monthly Price / Seat',
        width: 'half',
        spacing: 'normal',
        props: { defaultValue: 29, min: 1, max: 500, step: 1, prefix: '$' },
      },
      {
        id: 'cmp_buffer',
        key: 'churn_buffer',
        type: 'slider',
        label: 'Cost & Infra Overhead (%)',
        width: 'half',
        spacing: 'normal',
        props: { defaultValue: 10, min: 0, max: 60, step: 1, suffix: '%' },
      },
      {
        id: 'cmp_annual',
        key: 'annual_discount',
        type: 'switch',
        label: 'Show Annual Enterprise Note',
        width: 'half',
        spacing: 'normal',
        props: { defaultValue: false },
      },
      {
        id: 'cmp_cond_card',
        key: 'enterprise_note',
        type: 'card',
        label: 'Annual Enterprise Guidance',
        width: 'full',
        spacing: 'normal',
        visibilityCondition: { dependsOnKey: 'annual_discount', operator: 'is_truthy' },
        props: {
          subtitle: 'Annual Commitment Enabled',
          text: 'Annual contracts typically improve cash collection predictability and reduce net churn below 3%.',
        },
      },
      {
        id: 'cmp_stat_mrr',
        key: 'gross_mrr',
        type: 'stat_card',
        label: 'Estimated MRR',
        width: 'third',
        spacing: 'normal',
        accentColor: 'amber',
        props: {
          formula: 'active_users * price_per_seat',
          prefix: '$',
          decimals: 0,
          subtitle: 'Monthly recurring revenue',
        },
      },
      {
        id: 'cmp_stat_net',
        key: 'net_mrr',
        type: 'stat_card',
        label: 'Net After Overhead',
        width: 'third',
        spacing: 'normal',
        accentColor: 'emerald',
        props: {
          formula: 'gross_mrr * (1 - churn_buffer / 100)',
          prefix: '$',
          decimals: 0,
          subtitle: 'Operating margin',
        },
      },
      {
        id: 'cmp_stat_arr',
        key: 'projected_arr',
        type: 'stat_card',
        label: 'Projected ARR',
        width: 'third',
        spacing: 'normal',
        accentColor: 'sky',
        props: {
          formula: 'net_mrr * 12',
          prefix: '$',
          decimals: 0,
          subtitle: 'Annualized run rate',
        },
      },
      {
        id: 'cmp_chart_rev',
        key: 'rev_chart',
        type: 'chart',
        label: 'Monthly Financial Split',
        width: 'full',
        spacing: 'normal',
        props: {
          chartType: 'bar',
          primarySeriesLabel: 'USD ($)',
          chartData: [
            { label: 'Gross MRR', value: 7250, valueBinding: 'gross_mrr' },
            { label: 'Overhead Cost', value: 725, valueBinding: 'gross_mrr * (churn_buffer / 100)' },
            { label: 'Net Margin', value: 6525, valueBinding: 'net_mrr' },
          ],
        },
      },
      {
        id: 'cmp_btn_reset',
        key: 'reset_btn',
        type: 'reset_button',
        label: 'Reset Model',
        width: 'half',
        spacing: 'compact',
        props: { buttonVariant: 'secondary' },
      },
      {
        id: 'cmp_btn_submit',
        key: 'submit_btn',
        type: 'submit_button',
        label: 'Send Estimate to Chat',
        width: 'half',
        spacing: 'compact',
        props: { buttonVariant: 'primary' },
      },
    ],
    bindings: [],
    actions: [
      {
        id: 'act_reset_1',
        sourceComponentId: 'cmp_btn_reset',
        trigger: 'click',
        actionType: 'reset_all',
      },
      {
        id: 'act_submit_1',
        sourceComponentId: 'cmp_btn_submit',
        trigger: 'click',
        actionType: 'submit_tool',
      },
    ],
  },
  {
    id: 'tpl_launch_gate',
    name: 'Release Readiness Gate',
    description: 'Checkboxes dynamically drive completion progress while target environment toggles conditional warnings.',
    schemaVersion: TOOL_SCHEMA_VERSION,
    isTemplate: true,
    defaultValues: {
      target_env: 'Staging',
      chk_tests: true,
      chk_rules: true,
      chk_backup: false,
      chk_perf: false,
    },
    components: [
      {
        id: 'cmp_lg_head',
        key: 'gate_heading',
        type: 'heading',
        label: 'Heading',
        width: 'full',
        spacing: 'compact',
        props: { text: 'Deployment Readiness Gate', level: 'h2' },
      },
      {
        id: 'cmp_lg_env',
        key: 'target_env',
        type: 'select',
        label: 'Target Environment',
        width: 'half',
        spacing: 'normal',
        props: { options: ['Preview', 'Staging', 'Production'], defaultValue: 'Staging', required: true },
      },
      {
        id: 'cmp_lg_date',
        key: 'ship_date',
        type: 'date_input',
        label: 'Scheduled Ship Date',
        width: 'half',
        spacing: 'normal',
        props: { defaultValue: '' },
      },
      {
        id: 'cmp_lg_prod_warn',
        key: 'prod_callout',
        type: 'card',
        label: 'Production Change Control',
        width: 'full',
        spacing: 'normal',
        accentColor: 'rose',
        visibilityCondition: { dependsOnKey: 'target_env', operator: 'equals', value: 'Production' },
        props: {
          subtitle: 'Production Window Selected',
          text: 'Ensure all four readiness checks below reach 100% before approving a production rollout.',
        },
      },
      {
        id: 'cmp_lg_c1',
        key: 'chk_tests',
        type: 'checkbox',
        label: 'Unit & smoke tests passing',
        width: 'half',
        spacing: 'compact',
        props: { defaultValue: true },
      },
      {
        id: 'cmp_lg_c2',
        key: 'chk_rules',
        type: 'checkbox',
        label: 'Security & access rules verified',
        width: 'half',
        spacing: 'compact',
        props: { defaultValue: true },
      },
      {
        id: 'cmp_lg_c3',
        key: 'chk_backup',
        type: 'checkbox',
        label: 'Rollback plan documented',
        width: 'half',
        spacing: 'compact',
        props: { defaultValue: false },
      },
      {
        id: 'cmp_lg_c4',
        key: 'chk_perf',
        type: 'checkbox',
        label: 'Mobile & responsiveness verified',
        width: 'half',
        spacing: 'compact',
        props: { defaultValue: false },
      },
      {
        id: 'cmp_lg_prog',
        key: 'readiness_progress',
        type: 'progress',
        label: 'Checklist Completion',
        width: 'full',
        spacing: 'normal',
        props: {
          progressMode: 'checkboxes',
          progressSourceKeys: ['chk_tests', 'chk_rules', 'chk_backup', 'chk_perf'],
        },
      },
      {
        id: 'cmp_lg_reset',
        key: 'reset_gate',
        type: 'reset_button',
        label: 'Reset Checks',
        width: 'half',
        spacing: 'compact',
        props: { buttonVariant: 'secondary' },
      },
      {
        id: 'cmp_lg_submit',
        key: 'submit_gate',
        type: 'submit_button',
        label: 'Submit Sign-Off',
        width: 'half',
        spacing: 'compact',
        props: { buttonVariant: 'primary' },
      },
    ],
    bindings: [],
    actions: [
      {
        id: 'act_lg_reset',
        sourceComponentId: 'cmp_lg_reset',
        trigger: 'click',
        actionType: 'reset_all',
      },
      {
        id: 'act_lg_submit',
        sourceComponentId: 'cmp_lg_submit',
        trigger: 'click',
        actionType: 'submit_tool',
      },
    ],
  },
  {
    id: 'tpl_monthly_budget',
    name: 'Monthly Budget & Expense Tracker',
    description: 'Track income, housing, utilities, and savings target with instant balance formulas and allocation chart.',
    schemaVersion: TOOL_SCHEMA_VERSION,
    isTemplate: true,
    defaultValues: {
      income: 6000,
      housing: 1950,
      living: 1350,
      savings_goal: 1200,
    },
    components: [
      {
        id: 'cmp_b_head',
        key: 'budget_title',
        type: 'heading',
        label: 'Heading',
        width: 'full',
        spacing: 'compact',
        props: { text: 'Monthly Cashflow Planner', level: 'h2' },
      },
      {
        id: 'cmp_b_inc',
        key: 'income',
        type: 'number_input',
        label: 'Net Monthly Income',
        width: 'half',
        spacing: 'normal',
        props: { defaultValue: 6000, min: 0, max: 500000, step: 100, prefix: '$' },
      },
      {
        id: 'cmp_b_housing',
        key: 'housing',
        type: 'number_input',
        label: 'Housing & Rent',
        width: 'half',
        spacing: 'normal',
        props: { defaultValue: 1950, min: 0, max: 200000, step: 50, prefix: '$' },
      },
      {
        id: 'cmp_b_living',
        key: 'living',
        type: 'number_input',
        label: 'Groceries, Transit & Bills',
        width: 'half',
        spacing: 'normal',
        props: { defaultValue: 1350, min: 0, max: 200000, step: 50, prefix: '$' },
      },
      {
        id: 'cmp_b_sav',
        key: 'savings_goal',
        type: 'slider',
        label: 'Monthly Savings Target',
        width: 'half',
        spacing: 'normal',
        props: { defaultValue: 1200, min: 0, max: 5000, step: 50, prefix: '$' },
      },
      {
        id: 'cmp_b_rem',
        key: 'remaining_cash',
        type: 'stat_card',
        label: 'Discretionary Balance',
        width: 'half',
        spacing: 'normal',
        accentColor: 'emerald',
        props: {
          formula: 'income - housing - living - savings_goal',
          prefix: '$',
          decimals: 0,
          subtitle: 'Left after fixed costs & savings',
        },
      },
      {
        id: 'cmp_b_rate',
        key: 'savings_rate',
        type: 'stat_card',
        label: 'Savings Rate',
        width: 'half',
        spacing: 'normal',
        accentColor: 'amber',
        props: {
          formula: '(savings_goal / max(income, 1)) * 100',
          suffix: '%',
          decimals: 1,
          subtitle: 'Share of net income saved',
        },
      },
      {
        id: 'cmp_b_chart',
        key: 'budget_chart',
        type: 'chart',
        label: 'Allocation Breakdown',
        width: 'full',
        spacing: 'normal',
        props: {
          chartType: 'donut',
          primarySeriesLabel: 'Amount ($)',
          chartData: [
            { label: 'Housing', value: 1950, valueBinding: 'housing' },
            { label: 'Living & Bills', value: 1350, valueBinding: 'living' },
            { label: 'Savings', value: 1200, valueBinding: 'savings_goal' },
            { label: 'Discretionary', value: 1500, valueBinding: 'max(remaining_cash, 0)' },
          ],
        },
      },
    ],
    bindings: [],
    actions: [],
  },
];

/**
 * Converts any legacy/Pro widget sample payload (13 widget types) into an editable ToolDocument.
 */
export function convertWidgetTemplateToToolDocument(
  sampleWidget: Record<string, unknown>,
  ownerId: string,
  title: string,
  description = 'Customized from Brahmāstra Widget template'
): ToolDocument {
  const base = createBlankTool(ownerId, title);
  base.description = description;
  const widgetType = String(sampleWidget.type || '');
  const components: ToolComponent[] = [];

  const heading = createComponentInstance('heading', components);
  heading.props.text = String(sampleWidget.title || title);
  heading.props.level = 'h2';
  components.push(heading);

  const directWidgetMap: Record<string, ToolComponentType> = {
    checklist: 'widget_checklist',
    calculator: 'widget_calculator',
    quiz: 'widget_quiz',
    flashcard: 'widget_flashcard',
    kanban: 'widget_kanban',
    data_explorer: 'widget_data_explorer',
    diagram: 'widget_diagram',
    progressive: 'widget_progressive',
  };

  if (directWidgetMap[widgetType]) {
    const cmp = createComponentInstance(directWidgetMap[widgetType], components);
    cmp.label = String(sampleWidget.title || title);
    cmp.props.widgetConfig = JSON.parse(JSON.stringify(sampleWidget));
    components.push(cmp);
    base.components = components;
    return base;
  }

  if (widgetType === 'table') {
    const tbl = createComponentInstance('table', components);
    tbl.label = String(sampleWidget.title || 'Table');
    if (Array.isArray(sampleWidget.columns)) {
      tbl.props.columns = sampleWidget.columns.map(c => String(c));
    }
    if (Array.isArray(sampleWidget.rows)) {
      tbl.props.rows = sampleWidget.rows as Array<Array<string | number>>;
    }
    tbl.props.searchable = sampleWidget.searchable !== false;
    components.push(tbl);
    base.components = components;
    return base;
  }

  if (widgetType === 'chart') {
    const ch = createComponentInstance('chart', components);
    ch.label = String(sampleWidget.title || 'Chart');
    if (typeof sampleWidget.chartType === 'string') {
      ch.props.chartType = sampleWidget.chartType as ToolComponentProps['chartType'];
    }
    if (typeof sampleWidget.primarySeriesLabel === 'string') {
      ch.props.primarySeriesLabel = sampleWidget.primarySeriesLabel;
    }
    if (typeof sampleWidget.secondarySeriesLabel === 'string') {
      ch.props.secondarySeriesLabel = sampleWidget.secondarySeriesLabel;
    }
    if (Array.isArray(sampleWidget.data)) {
      ch.props.chartData = sampleWidget.data.map((d: any, idx: number) => ({
        label: String(d?.label ?? `Item ${idx + 1}`),
        value: typeof d?.value === 'number' ? d.value : 0,
        ...(typeof d?.secondaryValue === 'number' ? { secondaryValue: d.secondaryValue } : {}),
      }));
    }
    components.push(ch);
    base.components = components;
    return base;
  }

  if (widgetType === 'form' && Array.isArray(sampleWidget.fields)) {
    for (const rawField of sampleWidget.fields as Array<Record<string, unknown>>) {
      const fType = String(rawField.type || 'text');
      const targetType: ToolComponentType =
        fType === 'number'
          ? 'number_input'
          : fType === 'range'
            ? 'slider'
            : fType === 'checkbox'
              ? 'checkbox'
              : fType === 'select'
                ? 'select'
                : fType === 'radio'
                  ? 'radio_group'
                  : fType === 'date'
                    ? 'date_input'
                    : 'text_input';
      const cmp = createComponentInstance(targetType, components);
      cmp.label = String(rawField.label || cmp.label);
      if (typeof rawField.id === 'string' && rawField.id.trim()) {
        cmp.key = generateUniqueKey(rawField.id, components);
      }
      if (rawField.defaultValue !== undefined) {
        cmp.props.defaultValue = rawField.defaultValue as string | number | boolean;
        base.defaultValues[cmp.key] = rawField.defaultValue as string | number | boolean;
      }
      if (typeof rawField.required === 'boolean') cmp.props.required = rawField.required;
      if (typeof rawField.min === 'number') cmp.props.min = rawField.min;
      if (typeof rawField.max === 'number') cmp.props.max = rawField.max;
      if (typeof rawField.step === 'number') cmp.props.step = rawField.step;
      if (Array.isArray(rawField.options)) {
        cmp.props.options = rawField.options.map(o => String(o));
      }
      components.push(cmp);
    }

    const resetBtn = createComponentInstance('reset_button', components);
    resetBtn.width = 'half';
    const submitBtn = createComponentInstance('submit_button', components);
    submitBtn.width = 'half';
    submitBtn.label = String(sampleWidget.submitLabel || 'Submit Form');
    components.push(resetBtn, submitBtn);
    base.components = components;
    base.actions = [
      { id: 'act_conv_reset', sourceComponentId: resetBtn.id, trigger: 'click', actionType: 'reset_all' },
      { id: 'act_conv_submit', sourceComponentId: submitBtn.id, trigger: 'click', actionType: 'submit_tool' },
    ];
    return base;
  }

  if (widgetType === 'question') {
    const promptText = createComponentInstance('text', components);
    promptText.props.text = String(sampleWidget.question || 'Select an option below:');
    components.push(promptText);

    const opts = Array.isArray(sampleWidget.options)
      ? (sampleWidget.options as Array<Record<string, unknown>>).map(o => String(o?.label || o || '')).filter(Boolean)
      : ['Option A', 'Option B'];

    const radio = createComponentInstance('radio_group', components);
    radio.key = 'selected_choice';
    radio.label = 'Your Answer';
    radio.props.options = opts;
    radio.props.defaultValue = opts[0] || '';
    base.defaultValues[radio.key] = opts[0] || '';
    components.push(radio);

    const submitBtn = createComponentInstance('submit_button', components);
    submitBtn.width = 'full';
    submitBtn.label = 'Send Selection to Chat';
    components.push(submitBtn);
    base.components = components;
    base.actions = [
      { id: 'act_q_submit', sourceComponentId: submitBtn.id, trigger: 'click', actionType: 'send_to_chat' },
    ];
    return base;
  }

  // Fallback for svg or custom payloads: create structured summary + note card
  const noteCard = createComponentInstance('card', components);
  noteCard.label = String(sampleWidget.title || title);
  noteCard.props.subtitle = `Converted from ${widgetType || 'widget'} template`;
  noteCard.props.text = 'Add sliders, inputs, charts, or calculators from the left panel to expand this tool.';
  components.push(noteCard);
  base.components = components;
  return base;
}
