import React, { useState } from 'react';
import {
  Check,
  Copy,
  Edit2,
  FilePlus2,
  FolderOpen,
  LayoutTemplate,
  Trash2,
  X,
} from 'lucide-react';
import { STARTER_TOOL_TEMPLATES } from '../../lib/builder/catalog.ts';
import type { ToolDocument } from '../../lib/builder/types.ts';

interface SavedToolsDrawerProps {
  isOpen: boolean;
  ownerId: string;
  savedTools: ToolDocument[];
  isLoading: boolean;
  activeToolId: string;
  onClose: () => void;
  onStartBlank: () => void;
  onOpenTool: (tool: ToolDocument) => void;
  onDuplicateTool: (tool: ToolDocument) => Promise<void>;
  onRenameTool: (tool: ToolDocument, newName: string) => Promise<void>;
  onDeleteTool: (toolId: string) => Promise<void>;
}

export const SavedToolsDrawer: React.FC<SavedToolsDrawerProps> = ({
  isOpen,
  ownerId,
  savedTools,
  isLoading,
  activeToolId,
  onClose,
  onStartBlank,
  onOpenTool,
  onDuplicateTool,
  onRenameTool,
  onDeleteTool,
}) => {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleUseTemplate = (tpl: Omit<ToolDocument, 'ownerId' | 'createdAt' | 'updatedAt'>) => {
    const now = new Date().toISOString();
    const cloned: ToolDocument = {
      ...JSON.parse(JSON.stringify(tpl)),
      id: `tool_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      ownerId,
      isTemplate: false,
      createdAt: now,
      updatedAt: now,
    };
    onOpenTool(cloned);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-3 bg-black/50 backdrop-blur-xs">
      <div className="w-full max-w-2xl max-h-[85dvh] rounded-2xl border border-[var(--border-strong)] bm-canvas shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-[var(--border-hairline)] bm-card flex items-center justify-between">
          <div className="flex items-center gap-2">
            <FolderOpen className="w-4 h-4 text-amber-500" />
            <h3 className="text-sm font-semibold text-stone-900 dark:text-stone-100">
              Saved Tools &amp; Templates
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Saved Tools"
            className="p-1.5 rounded-lg text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-6">
          {/* Blank Action */}
          <div className="flex items-center justify-between p-3.5 rounded-xl border border-dashed border-amber-400/60 bg-amber-50/40 dark:bg-amber-950/15">
            <div>
              <div className="text-xs font-semibold text-stone-900 dark:text-stone-100">
                Start with a Blank Canvas
              </div>
              <div className="text-[11px] text-stone-500 dark:text-stone-400">
                Build a custom tool from scratch by dragging inputs, formulas, and charts.
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                onStartBlank();
                onClose();
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-stone-950 text-xs font-semibold cursor-pointer shrink-0"
            >
              <FilePlus2 className="w-3.5 h-3.5" />
              <span>Blank Tool</span>
            </button>
          </div>

          {/* Starter Templates */}
          <div className="space-y-2.5">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400">
              <LayoutTemplate className="w-3.5 h-3.5 text-amber-500" />
              <span>Starter Templates ({STARTER_TOOL_TEMPLATES.length})</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {STARTER_TOOL_TEMPLATES.map(tpl => (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => handleUseTemplate(tpl)}
                  className="p-3 rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900/70 hover:border-amber-400 text-left transition-all cursor-pointer flex flex-col justify-between gap-2"
                >
                  <div>
                    <div className="text-xs font-semibold text-stone-900 dark:text-stone-100">
                      {tpl.name}
                    </div>
                    <p className="text-[11px] text-stone-500 dark:text-stone-400 mt-1 line-clamp-3 leading-snug">
                      {tpl.description}
                    </p>
                  </div>
                  <span className="text-[11px] font-semibold text-amber-600 dark:text-amber-400">
                    Use template →
                  </span>
                </button>
              ))}
            </div>
          </div>

          {/* User Saved Tools */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400">
              <span>Your Saved Tools ({savedTools.length})</span>
              {isLoading && <span className="text-amber-600">Syncing…</span>}
            </div>

            {savedTools.length === 0 ? (
              <div className="p-6 rounded-xl border border-[var(--border-hairline)] text-center text-xs text-stone-500 dark:text-stone-400">
                No saved custom tools yet. Click <strong>Save Tool</strong> in the workspace toolbar to keep your work across sessions.
              </div>
            ) : (
              <div className="space-y-2">
                {savedTools.map(item => {
                  const isCurrent = item.id === activeToolId;
                  const isEditing = editingId === item.id;
                  const isBusy = busyId === item.id;

                  return (
                    <div
                      key={item.id}
                      className={`p-3 rounded-xl border flex items-center justify-between gap-3 ${
                        isCurrent
                          ? 'border-amber-400 bg-amber-50/40 dark:bg-amber-950/15'
                          : 'border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900/70'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        {isEditing ? (
                          <form
                            onSubmit={async e => {
                              e.preventDefault();
                              if (!editName.trim()) return;
                              setBusyId(item.id);
                              try {
                                await onRenameTool(item, editName.trim());
                                setEditingId(null);
                              } finally {
                                setBusyId(null);
                              }
                            }}
                            className="flex items-center gap-1.5"
                          >
                            <input
                              type="text"
                              value={editName}
                              onChange={e => setEditName(e.target.value)}
                              autoFocus
                              className="flex-1 px-2 py-1 rounded border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 text-xs text-stone-900 dark:text-stone-100"
                            />
                            <button
                              type="submit"
                              disabled={isBusy}
                              aria-label="Save tool rename"
                              className="p-1 text-emerald-600 hover:bg-emerald-50 rounded cursor-pointer"
                            >
                              <Check className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingId(null)}
                              aria-label="Cancel rename"
                              className="p-1 text-stone-400 hover:text-stone-700 rounded cursor-pointer"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </form>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              onOpenTool(item);
                              onClose();
                            }}
                            className="w-full text-left cursor-pointer"
                          >
                            <div className="flex items-center gap-2">
                              <span className="text-xs font-semibold text-stone-900 dark:text-stone-100 truncate">
                                {item.name}
                              </span>
                              {isCurrent && (
                                <span className="text-[10px] font-semibold text-amber-600 dark:text-amber-400">
                                  Active
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-stone-500 dark:text-stone-400 tabular-nums mt-0.5">
                              {item.components.length} blocks · Updated{' '}
                              {new Date(item.updatedAt).toLocaleDateString()}
                            </div>
                          </button>
                        )}
                      </div>

                      {!isEditing && (
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => {
                              setEditingId(item.id);
                              setEditName(item.name);
                            }}
                            title="Rename tool"
                            aria-label="Rename tool"
                            className="p-1.5 rounded-lg text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={async () => {
                              setBusyId(item.id);
                              try {
                                await onDuplicateTool(item);
                              } finally {
                                setBusyId(null);
                              }
                            }}
                            title="Duplicate tool"
                            aria-label="Duplicate tool"
                            className="p-1.5 rounded-lg text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer"
                          >
                            <Copy className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={async () => {
                              setBusyId(item.id);
                              try {
                                await onDeleteTool(item.id);
                              } finally {
                                setBusyId(null);
                              }
                            }}
                            title="Delete tool"
                            aria-label="Delete tool"
                            className="p-1.5 rounded-lg text-stone-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
