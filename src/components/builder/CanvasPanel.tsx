import React, { useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Copy,
  EyeOff,
  FilePlus2,
  FolderOpen,
  LayoutGrid,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type {
  ComponentWidth,
  ToolComponent,
  ToolComponentType,
  ToolDocument,
  ToolPrimitiveValue,
  ToolRuntimeResult,
} from '../../lib/builder/types.ts';
import { CanvasComponentRenderer } from './CanvasComponentRenderer.tsx';

interface CanvasPanelProps {
  tool: ToolDocument;
  runtime: ToolRuntimeResult;
  mode: 'edit' | 'preview';
  viewportWidth: 'desktop' | 'mobile';
  selectedComponentId: string | null;
  onSelectComponent: (id: string | null) => void;
  onDropNewComponent: (type: ToolComponentType, insertIndex?: number) => void;
  onReorderComponent: (fromIndex: number, toIndex: number) => void;
  onDuplicateComponent: (id: string) => void;
  onDeleteComponent: (id: string) => void;
  onResizeWidth: (id: string, width: ComponentWidth) => void;
  onUpdateRuntimeValue: (key: string, value: ToolPrimitiveValue) => void;
  onTriggerAction: (componentId: string) => void;
  onOpenTemplates: () => void;
  onFocusAiBar: () => void;
  onAddStarterComponent: () => void;
  onSendMessage?: (text: string) => void;
}

const WIDTH_SPAN_CLASS: Record<ComponentWidth, string> = {
  full: 'col-span-12',
  half: 'col-span-12 sm:col-span-6',
  third: 'col-span-12 sm:col-span-4',
};

const SPACING_CLASS = {
  compact: 'py-0.5',
  normal: 'py-1.5',
  relaxed: 'py-3',
};

export const CanvasPanel: React.FC<CanvasPanelProps> = ({
  tool,
  runtime,
  mode,
  viewportWidth,
  selectedComponentId,
  onSelectComponent,
  onDropNewComponent,
  onReorderComponent,
  onDuplicateComponent,
  onDeleteComponent,
  onResizeWidth,
  onUpdateRuntimeValue,
  onTriggerAction,
  onOpenTemplates,
  onFocusAiBar,
  onAddStarterComponent,
  onSendMessage,
}) => {
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);
  const [isCanvasDragOver, setIsCanvasDragOver] = useState(false);

  const handleDragOverCanvas = (e: React.DragEvent) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
    setIsCanvasDragOver(true);
  };

  const handleDropOnCanvas = (e: React.DragEvent) => {
    e.preventDefault();
    setIsCanvasDragOver(false);
    setDragOverIndex(null);

    const newType = e.dataTransfer.getData('application/x-brahmastra-component-type') as ToolComponentType;
    if (newType) {
      onDropNewComponent(newType);
      return;
    }

    const fromIndexRaw = e.dataTransfer.getData('application/x-brahmastra-reorder-index');
    if (fromIndexRaw !== '') {
      const fromIndex = Number(fromIndexRaw);
      if (Number.isInteger(fromIndex)) {
        onReorderComponent(fromIndex, tool.components.length - 1);
      }
    }
  };

  const handleDropOnItem = (e: React.DragEvent, targetIndex: number) => {
    e.preventDefault();
    e.stopPropagation();
    setIsCanvasDragOver(false);
    setDragOverIndex(null);

    const newType = e.dataTransfer.getData('application/x-brahmastra-component-type') as ToolComponentType;
    if (newType) {
      onDropNewComponent(newType, targetIndex);
      return;
    }

    const fromIndexRaw = e.dataTransfer.getData('application/x-brahmastra-reorder-index');
    if (fromIndexRaw !== '') {
      const fromIndex = Number(fromIndexRaw);
      if (Number.isInteger(fromIndex) && fromIndex !== targetIndex) {
        onReorderComponent(fromIndex, targetIndex);
      }
    }
  };

  const visibleComponents =
    mode === 'preview'
      ? tool.components.filter(c => runtime.visibility[c.id] !== false)
      : tool.components;

  const containerMaxWidth =
    viewportWidth === 'mobile' ? 'max-w-[396px]' : 'max-w-3xl';

  return (
    <div
      className="h-full overflow-y-auto bg-[#F4F3EF] dark:bg-[#0F0F12] p-3 sm:p-6 min-h-0"
      onClick={() => {
        if (mode === 'edit') onSelectComponent(null);
      }}
      onDragOver={mode === 'edit' ? handleDragOverCanvas : undefined}
      onDragLeave={() => {
        setIsCanvasDragOver(false);
        setDragOverIndex(null);
      }}
      onDrop={mode === 'edit' ? handleDropOnCanvas : undefined}
    >
      <div
        onClick={e => e.stopPropagation()}
        className={`mx-auto ${containerMaxWidth} transition-all duration-200 rounded-2xl border bg-[#FBFBFA] dark:bg-[#17171A] shadow-sm min-h-[460px] flex flex-col ${
          isCanvasDragOver && mode === 'edit'
            ? 'border-amber-400 ring-2 ring-amber-400/30'
            : 'border-[var(--border-hairline)]'
        }`}
      >
        {/* Canvas Surface Header */}
        <div className="px-4 sm:px-5 py-3 border-b border-[var(--border-hairline)] flex items-center justify-between gap-2 bg-white/80 dark:bg-[#1C1C20]/80 rounded-t-2xl">
          <div className="min-w-0">
            <div className="text-xs font-semibold text-stone-900 dark:text-stone-100 truncate">
              {tool.name}
            </div>
            {tool.description && (
              <div className="text-[11px] text-stone-500 dark:text-stone-400 truncate">
                {tool.description}
              </div>
            )}
          </div>
          <div className="flex items-center gap-2 text-[11px] text-stone-400 shrink-0 tabular-nums">
            <span>{tool.components.length} blocks</span>
            <span>·</span>
            <span className={mode === 'preview' ? 'text-emerald-600 dark:text-emerald-400 font-medium' : ''}>
              {mode === 'preview' ? 'Live Interactive' : 'Edit Canvas'}
            </span>
          </div>
        </div>

        {/* Empty State */}
        {tool.components.length === 0 ? (
          <div className="flex-1 flex flex-col items-center justify-center p-6 sm:p-10 text-center space-y-4">
            <div className="w-11 h-11 rounded-2xl bg-amber-400/15 border border-amber-400/35 flex items-center justify-center">
              <LayoutGrid className="w-5 h-5 text-amber-500" />
            </div>
            <div className="space-y-1 max-w-sm">
              <h3 className="text-sm font-semibold text-stone-900 dark:text-stone-100">
                Build your interactive tool canvas
              </h3>
              <p className="text-xs text-stone-500 dark:text-stone-400 leading-relaxed">
                Drag or add components from the left panel, start from a ready-made template, or describe what you need in the AI bar above.
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                onClick={onAddStarterComponent}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-stone-950 text-xs font-semibold cursor-pointer shadow-2xs"
              >
                <FilePlus2 className="w-3.5 h-3.5" />
                <span>Add Heading &amp; Input</span>
              </button>
              <button
                type="button"
                onClick={onOpenTemplates}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 hover:bg-stone-50 dark:hover:bg-stone-800 text-stone-700 dark:text-stone-200 text-xs font-medium cursor-pointer"
              >
                <FolderOpen className="w-3.5 h-3.5 text-amber-500" />
                <span>Start from Template</span>
              </button>
              <button
                type="button"
                onClick={onFocusAiBar}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 hover:bg-stone-50 dark:hover:bg-stone-800 text-stone-700 dark:text-stone-200 text-xs font-medium cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5 text-amber-500" />
                <span>Generate with AI</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="p-4 sm:p-5 grid grid-cols-12 gap-3 items-start">
            {visibleComponents.map((comp: ToolComponent) => {
              const realIndex = tool.components.findIndex(c => c.id === comp.id);
              const isSelected = mode === 'edit' && selectedComponentId === comp.id;
              const isHiddenInPreview = runtime.visibility[comp.id] === false;
              const spanClass =
                viewportWidth === 'mobile' ? 'col-span-12' : WIDTH_SPAN_CLASS[comp.width || 'full'];

              return (
                <div
                  key={comp.id}
                  draggable={mode === 'edit'}
                  onDragStart={e => {
                    if (mode !== 'edit') return;
                    e.stopPropagation();
                    e.dataTransfer.setData('application/x-brahmastra-reorder-index', String(realIndex));
                    e.dataTransfer.effectAllowed = 'move';
                  }}
                  onDragOver={e => {
                    if (mode !== 'edit') return;
                    e.preventDefault();
                    e.stopPropagation();
                    setDragOverIndex(realIndex);
                  }}
                  onDrop={e => {
                    if (mode !== 'edit') return;
                    handleDropOnItem(e, realIndex);
                  }}
                  onClick={e => {
                    if (mode === 'edit') {
                      e.stopPropagation();
                      onSelectComponent(comp.id);
                    }
                  }}
                  className={`${spanClass} ${SPACING_CLASS[comp.spacing || 'normal']} group relative rounded-xl transition-all ${
                    mode === 'edit'
                      ? `p-2.5 border cursor-pointer ${
                          isSelected
                            ? 'border-amber-400 ring-2 ring-amber-400/25 bg-white dark:bg-[#1E1E24] shadow-xs'
                            : dragOverIndex === realIndex
                              ? 'border-amber-400 border-dashed bg-amber-50/40 dark:bg-amber-950/15'
                              : 'border-transparent hover:border-stone-300/80 dark:hover:border-stone-700/80 hover:bg-white/60 dark:hover:bg-stone-900/30'
                        }`
                      : ''
                  }`}
                >
                  {/* Edit Mode Inline Floating Controls */}
                  {mode === 'edit' && (
                    <div
                      className={`flex items-center justify-between gap-1 mb-1.5 transition-opacity ${
                        isSelected || isHiddenInPreview
                          ? 'opacity-100'
                          : 'opacity-0 group-hover:opacity-100'
                      }`}
                    >
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="text-[10px] font-mono text-stone-400 truncate">
                          {comp.type} · {comp.key}
                        </span>
                        {isHiddenInPreview && (
                          <span className="inline-flex items-center gap-0.5 text-[10px] text-amber-600 dark:text-amber-400 font-medium">
                            <EyeOff className="w-2.5 h-2.5" />
                            <span>Hidden by condition</span>
                          </span>
                        )}
                      </div>

                      <div
                        className="flex items-center gap-0.5 shrink-0"
                        onClick={e => e.stopPropagation()}
                      >
                        <select
                          aria-label={`Width for ${comp.label}`}
                          value={comp.width}
                          onChange={e => onResizeWidth(comp.id, e.target.value as ComponentWidth)}
                          className="text-[10px] bg-stone-100 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded px-1 py-0.5 text-stone-600 dark:text-stone-300 cursor-pointer"
                        >
                          <option value="full">100%</option>
                          <option value="half">50%</option>
                          <option value="third">33%</option>
                        </select>
                        <button
                          type="button"
                          disabled={realIndex <= 0}
                          onClick={() => onReorderComponent(realIndex, realIndex - 1)}
                          className="p-1 rounded text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-800 disabled:opacity-30 cursor-pointer"
                          title="Move up"
                          aria-label="Move component up"
                        >
                          <ArrowUp className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          disabled={realIndex >= tool.components.length - 1}
                          onClick={() => onReorderComponent(realIndex, realIndex + 1)}
                          className="p-1 rounded text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-800 disabled:opacity-30 cursor-pointer"
                          title="Move down"
                          aria-label="Move component down"
                        >
                          <ArrowDown className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDuplicateComponent(comp.id)}
                          className="p-1 rounded text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer"
                          title="Duplicate component"
                          aria-label="Duplicate component"
                        >
                          <Copy className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteComponent(comp.id)}
                          className="p-1 rounded text-stone-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer"
                          title="Delete component"
                          aria-label="Delete component"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  )}

                  <div className={mode === 'edit' && isHiddenInPreview ? 'opacity-50' : ''}>
                    <CanvasComponentRenderer
                      component={comp}
                      runtime={runtime}
                      mode={mode}
                      toolId={tool.id}
                      onUpdateValue={onUpdateRuntimeValue}
                      onTriggerAction={onTriggerAction}
                      onSendMessage={onSendMessage}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
