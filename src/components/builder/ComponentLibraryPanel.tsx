import React, { useMemo, useState } from 'react';
import {
  Activity,
  BarChart3,
  BookOpen,
  Calendar,
  CheckSquare,
  Code2,
  Database,
  FileText,
  GripVertical,
  Hash,
  Heading1,
  HelpCircle,
  Image as ImageIcon,
  Kanban,
  Layers,
  ListChecks,
  Minus,
  MousePointerClick,
  Network,
  Plus,
  RotateCcw,
  Search,
  Send,
  SlidersHorizontal,
  Sparkles,
  SquareStack,
  Table as TableIcon,
  ToggleRight,
  Type,
} from 'lucide-react';
import {
  BUILDER_CATEGORIES,
  BUILDER_COMPONENT_CATALOG,
  type BuilderComponentSpec,
} from '../../lib/builder/catalog.ts';
import type { ToolComponentCategory, ToolComponentType } from '../../lib/builder/types.ts';

interface ComponentLibraryPanelProps {
  onAddComponent: (type: ToolComponentType) => void;
}

const TYPE_ICONS: Record<ToolComponentType, React.ComponentType<{ className?: string }>> = {
  heading: Heading1,
  text: Type,
  divider: Minus,
  card: SquareStack,
  image: ImageIcon,
  text_input: FileText,
  number_input: Hash,
  checkbox: CheckSquare,
  switch: ToggleRight,
  select: ListChecks,
  radio_group: HelpCircle,
  slider: SlidersHorizontal,
  date_input: Calendar,
  button: MousePointerClick,
  reset_button: RotateCcw,
  submit_button: Send,
  table: TableIcon,
  chart: BarChart3,
  progress: Activity,
  stat_card: Sparkles,
  widget_checklist: CheckSquare,
  widget_calculator: Code2,
  widget_quiz: ListChecks,
  widget_flashcard: BookOpen,
  widget_kanban: Kanban,
  widget_data_explorer: Database,
  widget_diagram: Network,
  widget_progressive: Layers,
};

export const ComponentLibraryPanel: React.FC<ComponentLibraryPanelProps> = ({
  onAddComponent,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [activeCategory, setActiveCategory] = useState<'all' | ToolComponentCategory>('all');

  const filteredSpecs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return BUILDER_COMPONENT_CATALOG.filter(spec => {
      if (activeCategory !== 'all' && spec.category !== activeCategory) return false;
      if (!q) return true;
      return (
        spec.label.toLowerCase().includes(q) ||
        spec.description.toLowerCase().includes(q) ||
        spec.keywords.some(k => k.includes(q))
      );
    });
  }, [searchQuery, activeCategory]);

  const handleDragStart = (e: React.DragEvent, spec: BuilderComponentSpec) => {
    e.dataTransfer.setData('application/x-brahmastra-component-type', spec.type);
    e.dataTransfer.effectAllowed = 'copy';
  };

  return (
    <div className="h-full flex flex-col bg-[#F7F6F3] dark:bg-[#141416] border-r border-[var(--border-hairline)] min-h-0">
      {/* Search + Category Filter */}
      <div className="p-3 border-b border-[var(--border-hairline)] space-y-2.5 shrink-0">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400">
            Components ({filteredSpecs.length})
          </span>
          <span className="text-[11px] text-stone-400">Drag or + Add</span>
        </div>

        <div className="relative">
          <Search className="w-3.5 h-3.5 text-stone-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            placeholder="Search inputs, charts, widgets…"
            aria-label="Search component library"
            className="w-full pl-8 pr-2.5 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700/80 bg-white dark:bg-stone-900 text-xs text-stone-900 dark:text-stone-100 placeholder-stone-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
          />
        </div>

        <div className="flex items-center gap-1 overflow-x-auto no-scrollbar pb-0.5">
          {BUILDER_CATEGORIES.map(cat => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setActiveCategory(cat.id)}
              className={`px-2 py-1 rounded-md text-[11px] font-medium whitespace-nowrap transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 ${
                activeCategory === cat.id
                  ? 'bg-amber-400 text-stone-950 font-semibold'
                  : 'text-stone-600 dark:text-stone-300 hover:bg-stone-200/70 dark:hover:bg-stone-800'
              }`}
            >
              {cat.label}
            </button>
          ))}
        </div>
      </div>

      {/* Component Items */}
      <div className="flex-1 overflow-y-auto p-2.5 space-y-1.5 min-h-0">
        {filteredSpecs.length === 0 ? (
          <div className="py-10 text-center px-3 space-y-2">
            <p className="text-xs text-stone-500 dark:text-stone-400">
              No components match &ldquo;{searchQuery}&rdquo;.
            </p>
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setActiveCategory('all');
              }}
              className="px-2.5 py-1 rounded-lg border border-stone-200 dark:border-stone-700 text-xs text-stone-600 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer"
            >
              Reset filter
            </button>
          </div>
        ) : (
          filteredSpecs.map(spec => {
            const Icon = TYPE_ICONS[spec.type] || Sparkles;
            return (
              <div
                key={spec.type}
                draggable
                onDragStart={e => handleDragStart(e, spec)}
                className="group flex items-start gap-2.5 p-2.5 rounded-xl bg-white dark:bg-[#1B1B1F] border border-stone-200/80 dark:border-stone-800 hover:border-amber-400/70 dark:hover:border-amber-400/50 transition-all shadow-2xs cursor-grab active:cursor-grabbing"
              >
                <div className="flex items-center gap-1 pt-0.5 shrink-0 text-stone-300 dark:text-stone-600 group-hover:text-stone-400">
                  <GripVertical className="w-3.5 h-3.5" />
                  <div className="w-7 h-7 rounded-lg bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300 flex items-center justify-center group-hover:bg-amber-400/15 group-hover:text-amber-600 dark:group-hover:text-amber-400 transition-colors">
                    <Icon className="w-3.5 h-3.5" />
                  </div>
                </div>

                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="text-xs font-semibold text-stone-900 dark:text-stone-100 truncate">
                      {spec.label}
                    </span>
                    <button
                      type="button"
                      onClick={() => onAddComponent(spec.type)}
                      aria-label={`Add ${spec.label}`}
                      className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-stone-100 dark:bg-stone-800 hover:bg-amber-400 hover:text-stone-950 text-stone-700 dark:text-stone-200 transition-colors shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
                    >
                      <Plus className="w-3 h-3" />
                      <span>Add</span>
                    </button>
                  </div>
                  <p className="text-[11px] text-stone-500 dark:text-stone-400 mt-0.5 line-clamp-2 leading-snug">
                    {spec.description}
                  </p>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
