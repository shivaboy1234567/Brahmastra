import React from 'react';
import type {
  NormalizedWidgetData,
  WidgetCategory,
  WidgetType,
} from '../../lib/widgets/types.ts';
import { ChecklistWidget } from './ChecklistWidget.tsx';
import { DiagramWidget } from './DiagramWidget.tsx';
import { ProgressiveWidget } from './ProgressiveWidget.tsx';
import { TableWidget } from './TableWidget.tsx';
import { SvgWidget } from './SvgWidget.tsx';
import { ChartWidget } from './ChartWidget.tsx';
import { CalculatorWidget } from './CalculatorWidget.tsx';
import { FormWidget } from './FormWidget.tsx';
import { QuestionsWidget } from './QuestionsWidget.tsx';
import { QuizWidget } from './QuizWidget.tsx';
import { FlashcardWidget } from './FlashcardWidget.tsx';
import { KanbanWidget } from './KanbanWidget.tsx';
import { DataExplorerWidget } from './DataExplorerWidget.tsx';
import type { WidgetRuntimeContextProps } from './widgetProps.ts';

export interface WidgetRegistryEntry {
  type: WidgetType;
  label: string;
  category: WidgetCategory;
  persistsState: boolean;
  render: (widget: NormalizedWidgetData, ctx: WidgetRuntimeContextProps) => React.ReactNode;
}

export const WIDGET_REGISTRY: Record<WidgetType, WidgetRegistryEntry> = {
  checklist: {
    type: 'checklist',
    label: 'Checklist Pro',
    category: 'productivity',
    persistsState: true,
    render: (widget, ctx) =>
      widget.type === 'checklist' ? <ChecklistWidget widget={widget} {...ctx} /> : null,
  },
  diagram: {
    type: 'diagram',
    label: 'Interactive Diagram',
    category: 'visuals',
    persistsState: false,
    render: (widget, ctx) =>
      widget.type === 'diagram' ? <DiagramWidget widget={widget} {...ctx} /> : null,
  },
  progressive: {
    type: 'progressive',
    label: 'Progressive Guide',
    category: 'learning',
    persistsState: false,
    render: (widget, ctx) =>
      widget.type === 'progressive' ? <ProgressiveWidget widget={widget} {...ctx} /> : null,
  },
  table: {
    type: 'table',
    label: 'Table Pro',
    category: 'data',
    persistsState: false,
    render: (widget, ctx) =>
      widget.type === 'table' ? <TableWidget widget={widget} {...ctx} /> : null,
  },
  svg: {
    type: 'svg',
    label: 'SVG Viewer Pro',
    category: 'visuals',
    persistsState: false,
    render: (widget, ctx) =>
      widget.type === 'svg' ? <SvgWidget widget={widget} {...ctx} /> : null,
  },
  chart: {
    type: 'chart',
    label: 'Chart Pro',
    category: 'data',
    persistsState: false,
    render: (widget, ctx) =>
      widget.type === 'chart' ? <ChartWidget widget={widget} {...ctx} /> : null,
  },
  calculator: {
    type: 'calculator',
    label: 'Calculator Pro',
    category: 'tools',
    persistsState: true,
    render: (widget, ctx) =>
      widget.type === 'calculator' ? <CalculatorWidget widget={widget} {...ctx} /> : null,
  },
  form: {
    type: 'form',
    label: 'Dynamic Form Pro',
    category: 'tools',
    persistsState: true,
    render: (widget, ctx) =>
      widget.type === 'form' ? <FormWidget widget={widget} {...ctx} /> : null,
  },
  question: {
    type: 'question',
    label: 'Question & Choice',
    category: 'learning',
    persistsState: false,
    render: (widget, ctx) =>
      widget.type === 'question' ? <QuestionsWidget widget={widget} {...ctx} /> : null,
  },
  quiz: {
    type: 'quiz',
    label: 'Quiz Engine',
    category: 'learning',
    persistsState: true,
    render: (widget, ctx) =>
      widget.type === 'quiz' ? <QuizWidget widget={widget} {...ctx} /> : null,
  },
  flashcard: {
    type: 'flashcard',
    label: 'Flashcard Deck',
    category: 'learning',
    persistsState: true,
    render: (widget, ctx) =>
      widget.type === 'flashcard' ? <FlashcardWidget widget={widget} {...ctx} /> : null,
  },
  kanban: {
    type: 'kanban',
    label: 'Kanban Board',
    category: 'productivity',
    persistsState: true,
    render: (widget, ctx) =>
      widget.type === 'kanban' ? <KanbanWidget widget={widget} {...ctx} /> : null,
  },
  data_explorer: {
    type: 'data_explorer',
    label: 'Data Explorer',
    category: 'data',
    persistsState: false,
    render: (widget, ctx) =>
      widget.type === 'data_explorer' ? <DataExplorerWidget widget={widget} {...ctx} /> : null,
  },
};
