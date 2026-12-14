import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  Eye,
  FolderOpen,
  Layers,
  Loader2,
  Monitor,
  Pencil,
  Redo2,
  Save,
  Send,
  Sliders,
  Smartphone,
  Sparkles,
  Undo2,
  X,
} from 'lucide-react';
import {
  createBlankTool,
  createComponentInstance,
  STARTER_TOOL_TEMPLATES,
} from '../../lib/builder/catalog.ts';
import {
  buildInitialToolRuntimeState,
  evaluateToolRuntime,
  executeToolAction,
} from '../../lib/builder/engine.ts';
import {
  clearToolDraft,
  deleteUserTool,
  duplicateUserTool,
  listUserTools,
  loadToolDraft,
  renameUserTool,
  saveToolDraft,
  saveUserTool,
} from '../../lib/builder/persistence.ts';
import type {
  ComponentWidth,
  ToolAction,
  ToolComponent,
  ToolComponentType,
  ToolDocument,
  ToolPrimitiveValue,
} from '../../lib/builder/types.ts';
import { AiToolAssistantBar } from './AiToolAssistantBar.tsx';
import { CanvasPanel } from './CanvasPanel.tsx';
import { ComponentLibraryPanel } from './ComponentLibraryPanel.tsx';
import { PropertiesInspectorPanel } from './PropertiesInspectorPanel.tsx';
import { SavedToolsDrawer } from './SavedToolsDrawer.tsx';

function moveComponentAtIndex<T>(items: T[], fromIndex: number, toIndex: number): T[] {
  if (
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= items.length ||
    toIndex >= items.length ||
    fromIndex === toIndex
  ) {
    return items;
  }
  const copy = [...items];
  const [moved] = copy.splice(fromIndex, 1);
  copy.splice(toIndex, 0, moved);
  return copy;
}

interface ToolBuilderModalProps {
  isOpen: boolean;
  onClose: () => void;
  userId: string;
  selectedModel?: string;
  initialTool?: ToolDocument | null;
  onSendToChat?: (text: string) => void;
  onOpenQuickWidgets?: () => void;
}

function makeStarterDefaultTool(userId: string): ToolDocument {
  const tpl = STARTER_TOOL_TEMPLATES[0];
  const now = new Date().toISOString();
  return {
    ...JSON.parse(JSON.stringify(tpl)),
    id: `tool_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    ownerId: userId,
    isTemplate: false,
    createdAt: now,
    updatedAt: now,
  };
}

export const ToolBuilderModal: React.FC<ToolBuilderModalProps> = ({
  isOpen,
  onClose,
  userId,
  selectedModel,
  initialTool,
  onSendToChat,
  onOpenQuickWidgets,
}) => {
  const [tool, setTool] = useState<ToolDocument>(() =>
    initialTool ? JSON.parse(JSON.stringify(initialTool)) : createBlankTool(userId)
  );
  const [past, setPast] = useState<ToolDocument[]>([]);
  const [future, setFuture] = useState<ToolDocument[]>([]);
  const [selectedComponentId, setSelectedComponentId] = useState<string | null>(null);
  const [mode, setMode] = useState<'edit' | 'preview'>('edit');
  const [viewportWidth, setViewportWidth] = useState<'desktop' | 'mobile'>('desktop');
  const [mobilePanel, setMobilePanel] = useState<'components' | 'canvas' | 'inspector'>('canvas');

  const [runtimeState, setRuntimeState] = useState<Record<string, ToolPrimitiveValue>>({});
  const [toast, setToast] = useState<{ type: 'info' | 'error'; message: string } | null>(null);
  const [savedTools, setSavedTools] = useState<ToolDocument[]>([]);
  const [isLoadingSaved, setIsLoadingSaved] = useState(false);
  const [isSavedDrawerOpen, setIsSavedDrawerOpen] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [recoverableDraft, setRecoverableDraft] = useState<ToolDocument | null>(null);

  const aiInputRef = useRef<HTMLInputElement | null>(null);

  // Initialize when opened or when an explicit initialTool is injected
  useEffect(() => {
    if (!isOpen) return;

    if (initialTool) {
      const cloned: ToolDocument = JSON.parse(JSON.stringify(initialTool));
      setTool(cloned);
      setPast([]);
      setFuture([]);
      setSelectedComponentId(cloned.components[0]?.id || null);
      setRuntimeState(buildInitialToolRuntimeState(cloned));
      setHasUnsavedChanges(true);
      setRecoverableDraft(null);
      return;
    }

    const draft = loadToolDraft(userId);
    if (draft && draft.components.length > 0) {
      setRecoverableDraft(draft);
    } else {
      setRecoverableDraft(null);
    }

    const starter = makeStarterDefaultTool(userId);
    setTool(prev => (prev.components.length > 0 ? prev : starter));
    setRuntimeState(prev =>
      Object.keys(prev).length > 0 ? prev : buildInitialToolRuntimeState(starter)
    );
  }, [isOpen, initialTool, userId]);

  // Load saved tools from Firestore/local cache on open
  useEffect(() => {
    if (!isOpen) return;
    let mounted = true;
    setIsLoadingSaved(true);
    listUserTools(userId)
      .then(list => {
        if (mounted) setSavedTools(list);
      })
      .finally(() => {
        if (mounted) setIsLoadingSaved(false);
      });
    return () => {
      mounted = false;
    };
  }, [isOpen, userId]);

  // Autosave draft locally while editing
  useEffect(() => {
    if (!isOpen || !hasUnsavedChanges) return;
    const timer = setTimeout(() => {
      saveToolDraft(userId, tool);
    }, 600);
    return () => clearTimeout(timer);
  }, [isOpen, hasUnsavedChanges, tool, userId]);

  const showToast = useCallback((message: string, type: 'info' | 'error' = 'info') => {
    setToast({ message, type });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(t);
  }, [toast]);

  const commitToolChange = useCallback((updater: (prev: ToolDocument) => ToolDocument) => {
    setTool(prev => {
      const next = updater(prev);
      setPast(p => [...p.slice(-39), prev]);
      setFuture([]);
      setHasUnsavedChanges(true);
      return {
        ...next,
        updatedAt: new Date().toISOString(),
      };
    });
  }, []);

  const handleUndo = useCallback(() => {
    setPast(p => {
      if (p.length === 0) return p;
      const previous = p[p.length - 1];
      setFuture(f => [tool, ...f]);
      setTool(previous);
      setRuntimeState(buildInitialToolRuntimeState(previous));
      setHasUnsavedChanges(true);
      return p.slice(0, -1);
    });
  }, [tool]);

  const handleRedo = useCallback(() => {
    setFuture(f => {
      if (f.length === 0) return f;
      const next = f[0];
      setPast(p => [...p, tool]);
      setTool(next);
      setRuntimeState(buildInitialToolRuntimeState(next));
      setHasUnsavedChanges(true);
      return f.slice(1);
    });
  }, [tool]);

  // Keyboard shortcuts for Undo / Redo
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select') return;

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) {
          handleRedo();
        } else {
          handleUndo();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, handleUndo, handleRedo]);

  // Keep runtime state populated for newly added inputs without clobbering existing user values
  useEffect(() => {
    const defaults = buildInitialToolRuntimeState(tool);
    setRuntimeState(prev => {
      let changed = false;
      const next = { ...prev };
      for (const [k, v] of Object.entries(defaults)) {
        if (!(k in next)) {
          next[k] = v;
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [tool]);

  const runtime = useMemo(
    () => evaluateToolRuntime(tool, runtimeState),
    [tool, runtimeState]
  );

  const selectedComponent = useMemo(
    () => tool.components.find(c => c.id === selectedComponentId) || null,
    [tool.components, selectedComponentId]
  );

  const handleAddComponent = (type: ToolComponentType, insertIndex?: number) => {
    const instance = createComponentInstance(type, tool.components);
    commitToolChange(prev => {
      const nextComponents = [...prev.components];
      if (typeof insertIndex === 'number' && insertIndex >= 0 && insertIndex <= nextComponents.length) {
        nextComponents.splice(insertIndex, 0, instance);
      } else {
        nextComponents.push(instance);
      }

      const nextActions = [...prev.actions];
      if (type === 'reset_button') {
        nextActions.push({
          id: `act_${Date.now().toString(36)}`,
          sourceComponentId: instance.id,
          trigger: 'click',
          actionType: 'reset_all',
        });
      } else if (type === 'submit_button') {
        nextActions.push({
          id: `act_${Date.now().toString(36)}`,
          sourceComponentId: instance.id,
          trigger: 'click',
          actionType: 'submit_tool',
        });
      }

      const nextDefaults = { ...prev.defaultValues };
      if (instance.props.defaultValue !== undefined) {
        nextDefaults[instance.key] = instance.props.defaultValue;
      }

      return {
        ...prev,
        components: nextComponents,
        actions: nextActions,
        defaultValues: nextDefaults,
      };
    });

    if (instance.props.defaultValue !== undefined) {
      setRuntimeState(prev => ({ ...prev, [instance.key]: instance.props.defaultValue! }));
    }
    setSelectedComponentId(instance.id);
    setMobilePanel('canvas');
  };

  const handleReorderComponent = (fromIndex: number, toIndex: number) => {
    commitToolChange(prev => ({
      ...prev,
      components: moveComponentAtIndex(prev.components, fromIndex, toIndex),
    }));
  };

  const handleDuplicateComponent = (id: string) => {
    const source = tool.components.find(c => c.id === id);
    if (!source) return;
    const fresh = createComponentInstance(source.type, tool.components);
    const cloned: ToolComponent = {
      ...JSON.parse(JSON.stringify(source)),
      id: fresh.id,
      key: fresh.key,
      label: `${source.label} Copy`,
    };
    commitToolChange(prev => {
      const idx = prev.components.findIndex(c => c.id === id);
      const next = [...prev.components];
      next.splice(idx + 1, 0, cloned);
      return { ...prev, components: next };
    });
    setSelectedComponentId(cloned.id);
  };

  const handleDeleteComponent = (id: string) => {
    commitToolChange(prev => ({
      ...prev,
      components: prev.components.filter(c => c.id !== id),
      actions: prev.actions.filter(a => a.sourceComponentId !== id),
      bindings: prev.bindings.filter(b => b.targetComponentId !== id),
    }));
    if (selectedComponentId === id) {
      setSelectedComponentId(null);
    }
  };

  const handleUpdateComponent = (id: string, updater: (comp: ToolComponent) => ToolComponent) => {
    commitToolChange(prev => {
      const nextComponents = prev.components.map(c => (c.id === id ? updater(c) : c));
      const updatedComp = nextComponents.find(c => c.id === id);
      const nextDefaults = { ...prev.defaultValues };
      if (updatedComp && updatedComp.props.defaultValue !== undefined) {
        nextDefaults[updatedComp.key] = updatedComp.props.defaultValue;
      }
      return {
        ...prev,
        components: nextComponents,
        defaultValues: nextDefaults,
      };
    });
  };

  const handleUpsertAction = (
    sourceComponentId: string,
    action: Omit<ToolAction, 'id' | 'sourceComponentId' | 'trigger'> | null
  ) => {
    commitToolChange(prev => {
      const remaining = prev.actions.filter(a => a.sourceComponentId !== sourceComponentId);
      if (!action) return { ...prev, actions: remaining };
      return {
        ...prev,
        actions: [
          ...remaining,
          {
            id: `act_${Date.now().toString(36)}`,
            sourceComponentId,
            trigger: 'click',
            ...action,
          },
        ],
      };
    });
  };

  const handleTriggerAction = (componentId: string) => {
    const comp = tool.components.find(c => c.id === componentId);
    const configured = tool.actions.find(a => a.sourceComponentId === componentId);
    const actionToRun: Pick<ToolAction, 'actionType' | 'targetKey' | 'value' | 'stepDelta' | 'messageTemplate'> =
      configured || {
        actionType:
          comp?.type === 'reset_button'
            ? 'reset_all'
            : comp?.type === 'submit_button'
              ? 'submit_tool'
              : 'send_to_chat',
      };

    const outcome = executeToolAction(tool, actionToRun, runtimeState);
    setRuntimeState(outcome.nextState);

    if (outcome.validationErrors && outcome.validationErrors.length > 0) {
      showToast(outcome.validationErrors[0], 'error');
      return;
    }

    if (outcome.chatSummary && onSendToChat && mode === 'preview') {
      onSendToChat(outcome.chatSummary);
      showToast('Sent interactive tool summary to chat.');
      return;
    }

    if (outcome.notification) {
      showToast(outcome.notification);
    }
  };

  const handleSaveTool = async () => {
    if (isSaving) return;
    setIsSaving(true);
    try {
      const saved = await saveUserTool(userId, tool);
      setTool(saved);
      setHasUnsavedChanges(false);
      clearToolDraft(userId);
      setRecoverableDraft(null);
      setSavedTools(prev => {
        const exists = prev.some(t => t.id === saved.id);
        return exists ? prev.map(t => (t.id === saved.id ? saved : t)) : [saved, ...prev];
      });
      showToast(
        userId === 'guest'
          ? 'Tool saved locally in browser storage.'
          : 'Tool saved to your account.'
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to save tool.', 'error');
    } finally {
      setIsSaving(false);
    }
  };

  const handleOpenSavedTool = (loaded: ToolDocument) => {
    const copy: ToolDocument = JSON.parse(JSON.stringify(loaded));
    setTool(copy);
    setPast([]);
    setFuture([]);
    setSelectedComponentId(copy.components[0]?.id || null);
    setRuntimeState(buildInitialToolRuntimeState(copy));
    setHasUnsavedChanges(false);
    setRecoverableDraft(null);
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bm-canvas flex flex-col overflow-hidden">
      {/* Top Studio Bar */}
      <header className="px-3 sm:px-4 py-2.5 border-b border-[var(--border-hairline)] bm-card flex items-center justify-between gap-2 shrink-0">
        {/* Left: Back & Editable Tool Title */}
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 text-xs font-medium text-stone-700 dark:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Back</span>
          </button>

          <div className="flex items-center gap-1.5 min-w-0 flex-1 max-w-xs">
            <Sparkles className="w-4 h-4 text-amber-500 shrink-0 hidden sm:block" />
            <input
              type="text"
              aria-label="Tool title"
              value={tool.name}
              maxLength={120}
              onChange={e =>
                commitToolChange(prev => ({
                  ...prev,
                  name: e.target.value,
                }))
              }
              className="w-full px-2 py-1 rounded-lg border border-transparent hover:border-stone-200 dark:hover:border-stone-700 focus:border-amber-400 bg-transparent text-xs sm:text-sm font-semibold text-stone-900 dark:text-stone-100 focus:outline-none truncate"
            />
          </div>
        </div>

        {/* Center: Mode & Responsive Viewport */}
        <div className="hidden md:flex items-center gap-1.5 shrink-0">
          <div className="inline-flex rounded-lg border border-stone-200 dark:border-stone-700 p-0.5 bg-stone-100/70 dark:bg-stone-900">
            <button
              type="button"
              onClick={() => setMode('edit')}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer transition-colors ${
                mode === 'edit'
                  ? 'bg-white dark:bg-stone-800 text-stone-900 dark:text-stone-100 shadow-2xs'
                  : 'text-stone-500 dark:text-stone-400'
              }`}
            >
              <Pencil className="w-3 h-3" />
              <span>Edit</span>
            </button>
            <button
              type="button"
              onClick={() => setMode('preview')}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer transition-colors ${
                mode === 'preview'
                  ? 'bg-amber-400 text-stone-950 font-semibold shadow-2xs'
                  : 'text-stone-500 dark:text-stone-400'
              }`}
            >
              <Eye className="w-3 h-3" />
              <span>Preview</span>
            </button>
          </div>

          <div className="inline-flex rounded-lg border border-stone-200 dark:border-stone-700 p-0.5 bg-stone-100/70 dark:bg-stone-900">
            <button
              type="button"
              onClick={() => setViewportWidth('desktop')}
              title="Desktop width"
              aria-label="Desktop preview width"
              className={`p-1 rounded-md cursor-pointer ${
                viewportWidth === 'desktop'
                  ? 'bg-white dark:bg-stone-800 text-stone-900 dark:text-stone-100 shadow-2xs'
                  : 'text-stone-400'
              }`}
            >
              <Monitor className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setViewportWidth('mobile')}
              title="Mobile width"
              aria-label="Mobile preview width"
              className={`p-1 rounded-md cursor-pointer ${
                viewportWidth === 'mobile'
                  ? 'bg-white dark:bg-stone-800 text-stone-900 dark:text-stone-100 shadow-2xs'
                  : 'text-stone-400'
              }`}
            >
              <Smartphone className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Right: Undo/Redo, Templates & Saved, Quick Widgets, Save, Send */}
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            disabled={past.length === 0}
            onClick={handleUndo}
            title="Undo (Ctrl/Cmd+Z)"
            aria-label="Undo"
            className="hidden sm:inline-flex p-1.5 rounded-lg border border-stone-200 dark:border-stone-700 text-stone-600 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800 disabled:opacity-35 cursor-pointer"
          >
            <Undo2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            disabled={future.length === 0}
            onClick={handleRedo}
            title="Redo (Ctrl/Cmd+Shift+Z)"
            aria-label="Redo"
            className="hidden sm:inline-flex p-1.5 rounded-lg border border-stone-200 dark:border-stone-700 text-stone-600 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800 disabled:opacity-35 cursor-pointer"
          >
            <Redo2 className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => setIsSavedDrawerOpen(true)}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 text-xs font-medium text-stone-700 dark:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer"
          >
            <FolderOpen className="w-3.5 h-3.5 text-amber-500" />
            <span className="hidden sm:inline">Library</span>
          </button>

          {onOpenQuickWidgets && (
            <button
              type="button"
              onClick={onOpenQuickWidgets}
              className="hidden xl:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 text-xs font-medium text-stone-600 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer"
            >
              <Layers className="w-3.5 h-3.5" />
              <span>13 Widgets</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleSaveTool}
            disabled={isSaving}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-stone-950 text-xs font-semibold cursor-pointer shadow-2xs"
          >
            {isSaving ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : hasUnsavedChanges ? (
              <Save className="w-3.5 h-3.5" />
            ) : (
              <Check className="w-3.5 h-3.5" />
            )}
            <span>{isSaving ? 'Saving…' : hasUnsavedChanges ? 'Save Tool' : 'Saved'}</span>
          </button>

          {onSendToChat && (
            <button
              type="button"
              onClick={() => {
                const res = executeToolAction(tool, { actionType: 'send_to_chat' }, runtimeState);
                if (res.validationErrors?.length) {
                  showToast(res.validationErrors[0], 'error');
                  return;
                }
                if (res.chatSummary) {
                  onSendToChat(res.chatSummary);
                  onClose();
                }
              }}
              title="Send current tool results to chat"
              className="hidden sm:inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 text-xs font-medium text-stone-700 dark:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" />
              <span className="hidden lg:inline">Use in Chat</span>
            </button>
          )}
        </div>
      </header>

      {/* AI Generation & Targeted Modification Bar */}
      <AiToolAssistantBar
        currentTool={tool}
        selectedModel={selectedModel}
        inputRef={aiInputRef}
        onApplyTool={(nextTool, summary) => {
          commitToolChange(() => nextTool);
          setSelectedComponentId(nextTool.components[0]?.id || null);
          setRuntimeState(buildInitialToolRuntimeState(nextTool));
          showToast(summary);
        }}
      />

      {/* Recoverable Local Draft Banner */}
      {recoverableDraft && (
        <div className="px-4 py-2 border-b border-amber-300/60 bg-amber-50 dark:bg-amber-950/30 flex items-center justify-between gap-2 text-xs text-amber-900 dark:text-amber-200 shrink-0">
          <span className="truncate">
            Recovered unsaved draft: <strong>{recoverableDraft.name}</strong> (
            {recoverableDraft.components.length} blocks)
          </span>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                handleOpenSavedTool(recoverableDraft);
                setHasUnsavedChanges(true);
              }}
              className="px-2.5 py-1 rounded-md bg-amber-400 text-stone-950 font-semibold cursor-pointer"
            >
              Restore Draft
            </button>
            <button
              type="button"
              onClick={() => {
                clearToolDraft(userId);
                setRecoverableDraft(null);
              }}
              aria-label="Dismiss draft"
              className="p-1 text-stone-500 hover:text-stone-800 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Toast Notification */}
      {toast && (
        <div
          className={`px-4 py-1.5 border-b flex items-center justify-between text-xs shrink-0 ${
            toast.type === 'error'
              ? 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200'
              : 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200'
          }`}
        >
          <div className="flex items-center gap-1.5">
            {toast.type === 'error' ? (
              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
            ) : (
              <Check className="w-3.5 h-3.5 shrink-0" />
            )}
            <span>{toast.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setToast(null)}
            className="p-0.5 opacity-70 hover:opacity-100 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Mobile Mode & Panel Switcher */}
      <div className="flex lg:hidden items-center justify-between gap-2 px-3 py-2 border-b border-[var(--border-hairline)] bg-stone-50 dark:bg-[#16161A] shrink-0">
        <div className="flex items-center gap-1 flex-1">
          {(
            [
              { id: 'components', label: 'Add' },
              { id: 'canvas', label: 'Canvas' },
              { id: 'inspector', label: 'Inspect' },
            ] as const
          ).map(tab => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setMobilePanel(tab.id)}
              className={`flex-1 py-1.5 rounded-lg text-xs font-medium cursor-pointer ${
                mobilePanel === tab.id
                  ? 'bg-amber-400 text-stone-950 font-semibold'
                  : 'text-stone-600 dark:text-stone-300 bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() => {
            const nextMode = mode === 'edit' ? 'preview' : 'edit';
            setMode(nextMode);
            if (nextMode === 'preview') setMobilePanel('canvas');
          }}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-xs font-semibold text-stone-800 dark:text-stone-100 cursor-pointer shrink-0"
        >
          {mode === 'edit' ? (
            <>
              <Eye className="w-3.5 h-3.5 text-amber-500" />
              <span>Preview</span>
            </>
          ) : (
            <>
              <Sliders className="w-3.5 h-3.5 text-amber-500" />
              <span>Edit</span>
            </>
          )}
        </button>
      </div>

      {/* Main Three-Panel Workspace */}
      <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 overflow-hidden">
        {/* Left: Component Library */}
        {mode === 'edit' && (
          <div
            className={`lg:col-span-3 min-h-0 overflow-hidden ${
              mobilePanel === 'components' ? 'block' : 'hidden lg:block'
            }`}
          >
            <ComponentLibraryPanel onAddComponent={type => handleAddComponent(type)} />
          </div>
        )}

        {/* Center: Visual Canvas */}
        <div
          className={`${
            mode === 'preview' ? 'lg:col-span-12' : 'lg:col-span-6'
          } min-h-0 overflow-hidden ${
            mobilePanel === 'canvas' || mode === 'preview' ? 'block' : 'hidden lg:block'
          }`}
        >
          <CanvasPanel
            tool={tool}
            runtime={runtime}
            mode={mode}
            viewportWidth={viewportWidth}
            selectedComponentId={selectedComponentId}
            onSelectComponent={id => {
              setSelectedComponentId(id);
              if (id && window.innerWidth < 1024) {
                setMobilePanel('inspector');
              }
            }}
            onDropNewComponent={handleAddComponent}
            onReorderComponent={handleReorderComponent}
            onDuplicateComponent={handleDuplicateComponent}
            onDeleteComponent={handleDeleteComponent}
            onResizeWidth={(id, width: ComponentWidth) =>
              handleUpdateComponent(id, c => ({ ...c, width }))
            }
            onUpdateRuntimeValue={(key, val) =>
              setRuntimeState(prev => ({ ...prev, [key]: val }))
            }
            onTriggerAction={handleTriggerAction}
            onOpenTemplates={() => setIsSavedDrawerOpen(true)}
            onFocusAiBar={() => aiInputRef.current?.focus()}
            onAddStarterComponent={() => {
              handleAddComponent('heading');
              handleAddComponent('number_input');
            }}
            onSendMessage={msg => {
              onSendToChat?.(msg);
              onClose();
            }}
          />
        </div>

        {/* Right: Properties & Logic Inspector */}
        {mode === 'edit' && (
          <div
            className={`lg:col-span-3 min-h-0 overflow-hidden ${
              mobilePanel === 'inspector' ? 'block' : 'hidden lg:block'
            }`}
          >
            <PropertiesInspectorPanel
              tool={tool}
              selectedComponent={selectedComponent}
              onUpdateToolMeta={patch =>
                commitToolChange(prev => ({ ...prev, ...patch }))
              }
              onUpdateComponent={handleUpdateComponent}
              onUpsertAction={handleUpsertAction}
              onDeleteComponent={handleDeleteComponent}
            />
          </div>
        )}
      </div>

      {/* Saved Tools & Templates Modal */}
      <SavedToolsDrawer
        isOpen={isSavedDrawerOpen}
        ownerId={userId}
        savedTools={savedTools}
        isLoading={isLoadingSaved}
        activeToolId={tool.id}
        onClose={() => setIsSavedDrawerOpen(false)}
        onStartBlank={() => {
          const blank = createBlankTool(userId);
          handleOpenSavedTool(blank);
          setHasUnsavedChanges(false);
        }}
        onOpenTool={handleOpenSavedTool}
        onDuplicateTool={async src => {
          const copy = await duplicateUserTool(userId, src);
          setSavedTools(prev => [copy, ...prev]);
          handleOpenSavedTool(copy);
          showToast(`Duplicated "${copy.name}".`);
        }}
        onRenameTool={async (target, newName) => {
          const renamed = await renameUserTool(userId, target, newName);
          setSavedTools(prev => prev.map(t => (t.id === renamed.id ? renamed : t)));
          if (tool.id === renamed.id) {
            setTool(renamed);
          }
        }}
        onDeleteTool={async toolId => {
          await deleteUserTool(userId, toolId);
          setSavedTools(prev => prev.filter(t => t.id !== toolId));
          showToast('Deleted tool.');
        }}
      />
    </div>
  );
};
