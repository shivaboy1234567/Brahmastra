import React, { useState, useEffect, useRef } from 'react';
import { useAuth } from '../context/AuthContext.tsx';
import { Navbar } from './Navbar.tsx';
import { Sidebar } from './Sidebar.tsx';
import { ChatComposer } from './ChatComposer.tsx';
import { MessageItem } from './MessageItem.tsx';
import {
  AttachedFilePayload,
  Conversation,
  ChatMessage,
  DiagnosticsProgress,
  EffortLevel,
  SearchSource,
  ServerHealth,
  ModelStatus,
  ModelsHealthResponse,
  ActivityEvent,
} from '../types/chat.ts';
import {
  fetchUserConversations,
  persistConversation,
  deleteUserConversation,
  generateTitle,
} from '../lib/chatStorage.ts';
import {
  persistTask,
  findInterruptedTasks,
} from '../lib/taskStorage.ts';
import type { TaskPlan } from '../lib/tasks/types.ts';
import { getAuthHeaders } from '../lib/firebase.ts';
import {
  DEFAULT_MODEL_ID,
  getCatalogModel,
  isCatalogModelId,
  resolveCatalogModelId,
} from '../lib/models/catalog.ts';
import {
  Key,
  AlertTriangle,
  X,
} from 'lucide-react';
import { BrandMark } from './BrandMark.tsx';
import type { WidgetActionEvent } from '../lib/widgets/types.ts';
import {
  formatWidgetActionMessage,
  validateWidgetActionEvent,
} from '../lib/widgets/helpers.ts';
import {
  CHAT_CONNECTION_TIMEOUT_MS,
  CHAT_STREAM_IDLE_TIMEOUT_MS,
} from '../lib/streamConfig.ts';

const USER_CANCELLED_REASON = 'USER_CANCELLED';

interface ChatWorkspaceProps {
  isDark: boolean;
  onToggleDark: () => void;
}

const LAST_MODEL_STORAGE_KEY = 'brahmastra_last_model';
const SIDEBAR_COLLAPSED_KEY = 'brahmastra_sidebar_collapsed';
const SHOW_WORK_STORAGE_KEY = 'brahmastra_show_work';

export const ChatWorkspace: React.FC<ChatWorkspaceProps> = ({ isDark, onToggleDark }) => {
  const { user } = useAuth();
  const userId = user?.uid || 'guest';

  // Last valid catalog model selected by user, or verified DEFAULT_MODEL_ID
  const [selectedModel, setSelectedModel] = useState<string>(() => {
    try {
      const stored = localStorage.getItem(LAST_MODEL_STORAGE_KEY);
      if (stored && isCatalogModelId(stored)) {
        return resolveCatalogModelId(stored);
      }
      return DEFAULT_MODEL_ID;
    } catch {
      return DEFAULT_MODEL_ID;
    }
  });

  // Global Show Work preference (enabled by default)
  const [showWork, setShowWork] = useState<boolean>(() => {
    try {
      const stored = localStorage.getItem(SHOW_WORK_STORAGE_KEY);
      return stored === null ? true : stored === 'true';
    } catch {
      return true;
    }
  });

  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === 'true';
    } catch {
      return false;
    }
  });

  const [isGenerating, setIsGenerating] = useState(false);
  const [effort, setEffort] = useState<EffortLevel>('mid');
  const [modelsHealth, setModelsHealth] = useState<ModelStatus[]>([]);
  const [diagnosticsProgress, setDiagnosticsProgress] = useState<DiagnosticsProgress | null>(null);
  const [isTestingModels, setIsTestingModels] = useState(false);
  const [retryingModelIds, setRetryingModelIds] = useState<Record<string, boolean>>({});
  const [searchStatus, setSearchStatus] = useState<{ status: string; query: string } | null>(null);
  const [serverHealth, setServerHealth] = useState<ServerHealth | null>(null);
  const [apiError, setApiError] = useState<string | null>(null);
  const [initialPrompt, setInitialPrompt] = useState<string>('');

  const abortControllerRef = useRef<AbortController | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const isPollingDiagnosticsRef = useRef(false);
  const resumingTaskIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    try {
      localStorage.setItem(LAST_MODEL_STORAGE_KEY, selectedModel);
    } catch {
      // ignore
    }
  }, [selectedModel]);

  useEffect(() => {
    try {
      localStorage.setItem(SHOW_WORK_STORAGE_KEY, String(showWork));
    } catch {
      // ignore
    }
  }, [showWork]);

  useEffect(() => {
    return () => {
      isPollingDiagnosticsRef.current = false;
    };
  }, []);

  const handleToggleSidebarCollapse = () => {
    setIsSidebarCollapsed(prev => {
      const next = !prev;
      try {
        localStorage.setItem(SIDEBAR_COLLAPSED_KEY, String(next));
      } catch {
        // ignore
      }
      return next;
    });
  };

  const resumeInterruptedTask = async (
    task: TaskPlan,
    loadedConversations: Conversation[]
  ) => {
    if (!task?.taskId || resumingTaskIdsRef.current.has(task.taskId)) return;
    resumingTaskIdsRef.current.add(task.taskId);

    const streamStartTime = Date.now();
    const targetConvId =
      task.conversationId && loadedConversations.some(c => c.id === task.conversationId)
        ? task.conversationId
        : loadedConversations[0]?.id;

    if (!targetConvId) {
      resumingTaskIdsRef.current.delete(task.taskId);
      return;
    }

    const baseConv = loadedConversations.find(c => c.id === targetConvId)!;
    const existingMsgIdx = task.messageId
      ? baseConv.messages.findIndex(m => m.id === task.messageId)
      : -1;
    const assistantMessageId =
      existingMsgIdx >= 0 ? baseConv.messages[existingMsgIdx].id : `msg_${streamStartTime}_a`;

    const existingActivities: ActivityEvent[] =
      existingMsgIdx >= 0 ? [...(baseConv.messages[existingMsgIdx].activities || [])] : [];
    const existingSources: SearchSource[] =
      existingMsgIdx >= 0 ? [...(baseConv.messages[existingMsgIdx].sources || [])] : [...(task.sources || [])];

    const initialConv: Conversation = {
      ...baseConv,
      messages:
        existingMsgIdx >= 0
          ? baseConv.messages.map((m, idx) =>
              idx === existingMsgIdx ? { ...m, taskPlan: task, error: false } : m
            )
          : [
              ...baseConv.messages,
              {
                id: assistantMessageId,
                role: 'assistant',
                content: '',
                createdAt: new Date(streamStartTime).toISOString(),
                sources: existingSources,
                activities: existingActivities,
                taskPlan: task,
              },
            ],
    };

    setActiveConversationId(targetConvId);
    setConversations(prev => prev.map(c => (c.id === targetConvId ? initialConv : c)));
    setIsGenerating(true);

    const controller = new AbortController();
    abortControllerRef.current = controller;

    let accumulatedContent = '';
    let latestTaskPlan: TaskPlan = task;
    let messageSources: SearchSource[] = existingSources;
    const messageActivities: ActivityEvent[] = existingActivities;

    try {
      const headers = await getAuthHeaders({ 'Content-Type': 'application/json' });
      const response = await fetch('/api/tasks/resume', {
        method: 'POST',
        headers,
        body: JSON.stringify({ task }),
        signal: controller.signal,
      });

      if (!response.ok || !response.body) {
        const errJson = await response.json().catch(() => ({ error: response.statusText }));
        throw new Error(errJson.error || `Resume HTTP ${response.status}`);
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder('utf-8');
      let streamBuffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (value) {
          streamBuffer += decoder.decode(value, { stream: !done });
        } else if (done) {
          streamBuffer += decoder.decode();
        }

        const events = streamBuffer.split(/\r?\n\r?\n/);
        streamBuffer = done ? '' : (events.pop() || '');

        for (const evt of events) {
          if (!evt.trim()) continue;
          const lines = evt.split(/\r?\n/);
          let eventType = 'message';
          let dataStr = '';
          for (const line of lines) {
            if (line.startsWith(':')) continue;
            if (line.startsWith('event:')) eventType = line.slice(6).trim();
            else if (line.startsWith('data:')) dataStr += (dataStr ? '\n' : '') + line.slice(5).trim();
          }
          if (!dataStr) continue;

          if (eventType === 'task_update') {
            try {
              const payload = JSON.parse(dataStr);
              if (payload?.taskPlan) {
                latestTaskPlan = {
                  ...(payload.taskPlan as TaskPlan),
                  conversationId: targetConvId,
                  messageId: assistantMessageId,
                };
                persistTask(userId, latestTaskPlan).catch(() => {});
                setConversations(prev =>
                  prev.map(c =>
                    c.id !== targetConvId
                      ? c
                      : {
                          ...c,
                          messages: c.messages.map(m =>
                            m.id === assistantMessageId ? { ...m, taskPlan: latestTaskPlan } : m
                          ),
                        }
                  )
                );
              }
            } catch {
              // ignore
            }
          } else if (eventType === 'activity') {
            try {
              const actData = JSON.parse(dataStr);
              if (actData?.event) {
                const act = actData.event as ActivityEvent;
                const idx = messageActivities.findIndex(a => a.id === act.id);
                if (idx >= 0) messageActivities[idx] = act;
                else messageActivities.push(act);
                const snap = [...messageActivities];
                setConversations(prev =>
                  prev.map(c =>
                    c.id !== targetConvId
                      ? c
                      : {
                          ...c,
                          messages: c.messages.map(m =>
                            m.id === assistantMessageId ? { ...m, activities: snap } : m
                          ),
                        }
                  )
                );
              }
            } catch {
              // ignore
            }
          } else if (eventType === 'search_results') {
            try {
              const resData = JSON.parse(dataStr);
              if (Array.isArray(resData.sources)) {
                messageSources = resData.sources;
                const snap = [...messageSources];
                setConversations(prev =>
                  prev.map(c =>
                    c.id !== targetConvId
                      ? c
                      : {
                          ...c,
                          messages: c.messages.map(m =>
                            m.id === assistantMessageId ? { ...m, sources: snap } : m
                          ),
                        }
                  )
                );
              }
            } catch {
              // ignore
            }
          } else if (eventType === 'chunk') {
            try {
              const chunkData = JSON.parse(dataStr);
              if (chunkData?.content) {
                accumulatedContent += chunkData.content;
                setConversations(prev =>
                  prev.map(c =>
                    c.id !== targetConvId
                      ? c
                      : {
                          ...c,
                          messages: c.messages.map(m =>
                            m.id === assistantMessageId
                              ? {
                                  ...m,
                                  content: accumulatedContent,
                                  sources: messageSources,
                                  activities: messageActivities,
                                  taskPlan: latestTaskPlan,
                                }
                              : m
                          ),
                        }
                  )
                );
              }
            } catch {
              // ignore
            }
          }
        }

        if (done) break;
      }

      const finalConv: Conversation = {
        ...initialConv,
        updatedAt: new Date().toISOString(),
        messages: initialConv.messages.map(m =>
          m.id === assistantMessageId
            ? {
                ...m,
                content: accumulatedContent || m.content || 'Resumed task finished.',
                sources: messageSources,
                activities: messageActivities,
                taskPlan: latestTaskPlan,
                totalDurationMs: Math.max(1, Date.now() - streamStartTime),
              }
            : m
        ),
      };
      setConversations(prev => prev.map(c => (c.id === targetConvId ? finalConv : c)));
      await persistTask(userId, latestTaskPlan).catch(() => {});
      await persistConversation(userId, finalConv).catch(() => {});
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : String(err);
      if (errMsg && !controller.signal.aborted) {
        console.warn('Auto-resume failed:', errMsg);
      }
    } finally {
      setIsGenerating(false);
      setSearchStatus(null);
      abortControllerRef.current = null;
    }
  };

  useEffect(() => {
    let mounted = true;
    async function load() {
      const convs = await fetchUserConversations(userId);
      if (!mounted) return;
      setConversations(convs);
      if (convs.length > 0 && !activeConversationId) {
        setActiveConversationId(convs[0].id);
        setEffort(convs[0].effort || 'mid');
      }

      try {
        const interrupted = await findInterruptedTasks(userId);
        if (mounted && interrupted.length > 0) {
          await resumeInterruptedTask(interrupted[0], convs);
        }
      } catch (err) {
        console.warn('Interrupted task inspection warning:', err);
      }
    }
    load();
    return () => {
      mounted = false;
    };
  }, [userId]);

  useEffect(() => {
    let mounted = true;

    const fetchServerStatus = async () => {
      try {
        const authHeaders = await getAuthHeaders();
        const [healthRes, modelsRes] = await Promise.all([
          fetch('/api/health'),
          fetch('/api/models/health', { headers: authHeaders }),
        ]);

        if (mounted && healthRes.ok) {
          const hData: ServerHealth = await healthRes.json();
          setServerHealth(hData);
        }

        if (mounted && modelsRes.ok) {
          const mData: ModelsHealthResponse = await modelsRes.json();
          if (mData.progress) {
            setDiagnosticsProgress(mData.progress);
          }
          if (typeof mData.isTesting === 'boolean' && !isPollingDiagnosticsRef.current) {
            setIsTestingModels(mData.isTesting);
          }
          if (Array.isArray(mData.models)) {
            setModelsHealth(mData.models);

            // Only switch away from selectedModel on confirmed terminal statuses; never treat 'unverified' as failed.
            const current = mData.models.find(m => m.id === selectedModel);
            const terminalUnavailableStatuses = ['retired', 'not_found', 'offline'];

            if (current && terminalUnavailableStatuses.includes(current.status)) {
              const verifiedOnline = mData.models
                .filter(m => m.status === 'online' && typeof m.latencyMs === 'number' && m.latencyMs > 0)
                .sort((a, b) => (a.latencyMs || 9999) - (b.latencyMs || 9999));

              if (verifiedOnline.length > 0) {
                setSelectedModel(verifiedOnline[0].id);
              }
            }
          }
        }
      } catch (err) {
        console.warn('Backend health check error:', err);
      }
    };

    fetchServerStatus();
    const interval = setInterval(fetchServerStatus, 15000);

    return () => {
      mounted = false;
      clearInterval(interval);
    };
  }, [selectedModel]);

  const handleRecheckModels = async () => {
    if (isPollingDiagnosticsRef.current) return;

    try {
      isPollingDiagnosticsRef.current = true;
      setIsTestingModels(true);

      const authHeaders = await getAuthHeaders();
      const triggerRes = await fetch('/api/models/test', { method: 'POST', headers: authHeaders });
      if (!triggerRes.ok) {
        const errJson = await triggerRes.json().catch(() => ({}));
        console.warn('Diagnostics probe trigger error:', errJson);
        setIsTestingModels(false);
        isPollingDiagnosticsRef.current = false;
        return;
      }

      const initialData: ModelsHealthResponse = await triggerRes.json().catch(() => ({} as ModelsHealthResponse));
      if (Array.isArray(initialData.models)) {
        setModelsHealth(initialData.models);
      }
      if (initialData.progress) {
        setDiagnosticsProgress(initialData.progress);
      }

      // 120 * 1200ms = 144s ceiling accommodates 15s probe timeouts across full catalog cleanly
      const maxPolls = 120;
      for (let i = 0; i < maxPolls; i++) {
        if (!isPollingDiagnosticsRef.current) break;

        await new Promise(r => setTimeout(r, 1200));
        if (!isPollingDiagnosticsRef.current) break;

        const pollHeaders = await getAuthHeaders();
        const res = await fetch('/api/models/health', { headers: pollHeaders });
        if (res.ok) {
          const data: ModelsHealthResponse = await res.json();
          if (Array.isArray(data.models)) {
            setModelsHealth(data.models);
          }
          if (data.progress) {
            setDiagnosticsProgress(data.progress);
          }
          if (data.isTesting === false) {
            break;
          }
        }
      }
    } catch (err) {
      console.warn('Diagnostics polling failed:', err);
    } finally {
      setIsTestingModels(false);
      isPollingDiagnosticsRef.current = false;
    }
  };

  const handleRetrySingleModel = async (modelId: string) => {
    if (!modelId || isPollingDiagnosticsRef.current || retryingModelIds[modelId]) return;

    setRetryingModelIds(prev => ({ ...prev, [modelId]: true }));
    setModelsHealth(prev =>
      prev.map(m => (m.id === modelId ? { ...m, status: 'checking', error: undefined } : m))
    );

    try {
      const headers = await getAuthHeaders({ 'Content-Type': 'application/json' });
      const res = await fetch('/api/models/probe', {
        method: 'POST',
        headers,
        body: JSON.stringify({ modelId }),
      });

      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.models)) {
          setModelsHealth(data.models);
        } else if (data.model) {
          setModelsHealth(prev => prev.map(m => (m.id === data.model.id ? data.model : m)));
        }
        if (data.progress) {
          setDiagnosticsProgress(data.progress);
        }
      } else {
        const errPayload = await res.json().catch(() => ({}));
        setModelsHealth(prev =>
          prev.map(m =>
            m.id === modelId
              ? {
                  ...m,
                  status: 'offline',
                  error: errPayload.error || `Retry failed (HTTP ${res.status})`,
                  lastChecked: Date.now(),
                }
              : m
          )
        );
      }
    } catch {
      setModelsHealth(prev =>
        prev.map(m =>
          m.id === modelId
            ? { ...m, status: 'offline', error: 'Network error during model retry', lastChecked: Date.now() }
            : m
        )
      );
    } finally {
      setRetryingModelIds(prev => {
        const next = { ...prev };
        delete next[modelId];
        return next;
      });
    }
  };

  const activeModelHealth = modelsHealth.find(m => m.id === selectedModel);
  const selectedModelMeta = getCatalogModel(selectedModel);
  const onlineModels = modelsHealth
    .filter(m => m.status === 'online')
    .sort((a, b) => (a.latencyMs || 9999) - (b.latencyMs || 9999));
  const topOnlineModel = onlineModels[0];

  const activeConversation = conversations.find(c => c.id === activeConversationId);

  useEffect(() => {
    if (activeConversation?.messages && activeConversation.messages.length > 0) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }
  }, [activeConversation?.messages, isGenerating]);

  const handleNewChat = () => {
    if (isGenerating) {
      abortControllerRef.current?.abort(USER_CANCELLED_REASON);
      setIsGenerating(false);
    }
    setActiveConversationId(null);
    setApiError(null);
    setSearchStatus(null);
    setInitialPrompt('');
  };

  const handleSelectConversation = (id: string) => {
    if (isGenerating) {
      abortControllerRef.current?.abort(USER_CANCELLED_REASON);
      setIsGenerating(false);
    }
    setActiveConversationId(id);
    const conv = conversations.find(c => c.id === id);
    if (conv) {
      setEffort(conv.effort || 'mid');
    }
    setApiError(null);
    setSearchStatus(null);
  };

  const handleDeleteConversation = async (id: string) => {
    await deleteUserConversation(userId, id);
    const remaining = conversations.filter(c => c.id !== id);
    setConversations(remaining);
    if (activeConversationId === id) {
      if (remaining.length > 0) {
        setActiveConversationId(remaining[0].id);
        setEffort(remaining[0].effort || 'mid');
      } else {
        handleNewChat();
      }
    }
  };

  const handleRenameConversation = async (id: string, newTitle: string) => {
    const updated = conversations.map(c => {
      if (c.id === id) {
        const u = { ...c, title: newTitle, updatedAt: new Date().toISOString() };
        persistConversation(userId, u).catch(err => console.warn('Rename persistence warning:', err));
        return u;
      }
      return c;
    });
    setConversations(updated);
  };

  const handleTogglePinConversation = async (id: string) => {
    const updated = conversations.map(c => {
      if (c.id === id) {
        const u = { ...c, pinned: !c.pinned, updatedAt: new Date().toISOString() };
        persistConversation(userId, u).catch(err => console.warn('Pin persistence warning:', err));
        return u;
      }
      return c;
    });
    setConversations(updated);
  };

  const handleEffortChange = (newEffort: EffortLevel) => {
    setEffort(newEffort);
    if (activeConversation) {
      const updated = { ...activeConversation, effort: newEffort, updatedAt: new Date().toISOString() };
      persistConversation(userId, updated).catch(err => console.warn('Effort persistence warning:', err));
      setConversations(prev => prev.map(c => (c.id === updated.id ? updated : c)));
    }
  };

  const executeChatStream = async (
    targetConv: Conversation,
    webSearch: boolean,
    currentAttachments?: AttachedFilePayload[]
  ) => {
    setApiError(null);
    setSearchStatus(null);

    const streamStartTime = Date.now();
    let thinkingStartTime: number | null = null;
    let thinkingEndTime: number | null = null;
    let serverTotalDurationMs: number | null = null;

    const assistantMessageId = `msg_${streamStartTime}_a`;
    const placeholderAssistant: ChatMessage = {
      id: assistantMessageId,
      role: 'assistant',
      content: '',
      createdAt: new Date(streamStartTime).toISOString(),
      sources: [],
      activities: [],
      totalDurationMs: 0,
    };

    const convWithAssistant: Conversation = {
      ...targetConv,
      messages: [...targetConv.messages, placeholderAssistant],
    };

    setConversations(prev => prev.map(c => (c.id === convWithAssistant.id ? convWithAssistant : c)));
    setIsGenerating(true);

    const controller = new AbortController();
    abortControllerRef.current = controller;

    const sanitizedHistory = targetConv.messages
      .filter(
        m =>
          !m.error &&
          m.content &&
          m.content.trim().length > 0 &&
          !m.content.startsWith('⚠️ Request failed')
      )
      .map(m => ({
        role: m.role,
        content: m.content,
        ...(m.attachments && m.attachments.length > 0 ? { attachments: m.attachments } : {}),
      }));

    const connectTimeoutSec = Math.round(CHAT_CONNECTION_TIMEOUT_MS / 1000);
    let firstTokenTimeout: ReturnType<typeof setTimeout> | null = setTimeout(() => {
      controller.abort(
        new Error(`Connection timed out waiting for NVIDIA model response (>${connectTimeoutSec}s).`)
      );
    }, CHAT_CONNECTION_TIMEOUT_MS);

    const idleTimeoutSec = Math.round(CHAT_STREAM_IDLE_TIMEOUT_MS / 1000);
    let streamWatchdog: ReturnType<typeof setTimeout> | null = null;
    const resetStreamWatchdog = () => {
      if (streamWatchdog) clearTimeout(streamWatchdog);
      streamWatchdog = setTimeout(() => {
        controller.abort(
          new Error(`Streaming token timeout (no tokens received for >${idleTimeoutSec}s).`)
        );
      }, CHAT_STREAM_IDLE_TIMEOUT_MS);
    };

    let accumulatedContent = '';
    let messageSources: SearchSource[] = [];
    let messageActivities: ActivityEvent[] = [];
    let messageTaskPlan: TaskPlan | undefined = undefined;

    try {
      const headers = await getAuthHeaders({ 'Content-Type': 'application/json' });
      const response = await fetch('/api/chat', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          messages: sanitizedHistory,
          effort,
          webSearch,
          model: selectedModel,
          conversationId: targetConv.id,
          messageId: assistantMessageId,
          ...(currentAttachments && currentAttachments.length > 0 ? { attachments: currentAttachments } : {}),
        }),
        signal: controller.signal,
      });

      if (firstTokenTimeout) {
        clearTimeout(firstTokenTimeout);
        firstTokenTimeout = null;
      }

      if (!response.ok) {
        const errJson = await response.json().catch(() => ({ error: response.statusText }));
        throw new Error(errJson.error || `HTTP ${response.status}`);
      }

      if (!response.body) {
        throw new Error('No readable stream received.');
      }

      resetStreamWatchdog();

      const reader = response.body.getReader();
      const decoder = new TextDecoder('utf-8');
      let streamBuffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (value) {
          resetStreamWatchdog();
          streamBuffer += decoder.decode(value, { stream: !done });
        } else if (done) {
          streamBuffer += decoder.decode();
        }

        const events = streamBuffer.split(/\r?\n\r?\n/);
        streamBuffer = done ? '' : (events.pop() || '');

        for (const evt of events) {
          if (!evt.trim()) continue;
          const lines = evt.split(/\r?\n/);
          let eventType = 'message';
          let dataStr = '';

          for (const line of lines) {
            if (line.startsWith(':')) continue;
            if (line.startsWith('event:')) {
              eventType = line.slice(6).trim();
            } else if (line.startsWith('data:')) {
              dataStr += (dataStr ? '\n' : '') + line.slice(5).trim();
            }
          }

          if (!dataStr) continue;

          if (eventType === 'task_update') {
            try {
              const planData = JSON.parse(dataStr);
              if (planData?.taskPlan) {
                messageTaskPlan = {
                  ...(planData.taskPlan as TaskPlan),
                  conversationId: targetConv.id,
                  messageId: assistantMessageId,
                };
                persistTask(userId, messageTaskPlan).catch(() => {});

                const latestPlan = messageTaskPlan;
                const liveElapsed = Date.now() - streamStartTime;
                setConversations(prev =>
                  prev.map(c => {
                    if (c.id !== targetConv.id) return c;
                    return {
                      ...c,
                      messages: c.messages.map(m => {
                        if (m.id !== assistantMessageId) return m;
                        return {
                          ...m,
                          taskPlan: latestPlan,
                          totalDurationMs: liveElapsed,
                        };
                      }),
                    };
                  })
                );
              }
            } catch {
              // ignore
            }
          } else if (eventType === 'activity') {
            try {
              const actData = JSON.parse(dataStr);
              if (actData?.event) {
                const act = actData.event as ActivityEvent;
                const existingIdx = messageActivities.findIndex(a => a.id === act.id);
                if (existingIdx >= 0) {
                  messageActivities[existingIdx] = act;
                } else {
                  messageActivities.push(act);
                }

                const currentActivitiesSnapshot = [...messageActivities];
                const liveElapsed = Date.now() - streamStartTime;
                setConversations(prev =>
                  prev.map(c => {
                    if (c.id !== targetConv.id) return c;
                    return {
                      ...c,
                      messages: c.messages.map(m => {
                        if (m.id !== assistantMessageId) return m;
                        return {
                          ...m,
                          activities: currentActivitiesSnapshot,
                          totalDurationMs: liveElapsed,
                        };
                      }),
                    };
                  })
                );
              }
            } catch {
              // ignore
            }
          } else if (eventType === 'search_status') {
            try {
              const statusData = JSON.parse(dataStr);
              if (statusData?.status === 'searching' && typeof statusData?.query === 'string') {
                setSearchStatus(statusData);
              } else {
                setSearchStatus(null);
              }
            } catch {
              // ignore
            }
          } else if (eventType === 'search_results') {
            try {
              const resData = JSON.parse(dataStr);
              if (Array.isArray(resData.sources)) {
                messageSources = resData.sources;
                setSearchStatus(null);
                const latestSources = [...messageSources];
                setConversations(prev =>
                  prev.map(c => {
                    if (c.id !== targetConv.id) return c;
                    return {
                      ...c,
                      messages: c.messages.map(m => {
                        if (m.id !== assistantMessageId) return m;
                        return {
                          ...m,
                          sources: latestSources,
                        };
                      }),
                    };
                  })
                );
              }
            } catch {
              // ignore
            }
          } else if (eventType === 'chunk') {
            try {
              const chunkData = JSON.parse(dataStr);
              if (chunkData.content) {
                accumulatedContent += chunkData.content;

                if (!thinkingStartTime && (accumulatedContent.includes('<think>') || accumulatedContent.includes('<thought>'))) {
                  thinkingStartTime = Date.now();
                }
                if (thinkingStartTime && !thinkingEndTime && (accumulatedContent.includes('</think>') || accumulatedContent.includes('</thought>'))) {
                  thinkingEndTime = Date.now();
                }

                const currentElapsed = Date.now() - streamStartTime;
                const currentThinking = thinkingStartTime
                  ? (thinkingEndTime ? thinkingEndTime - thinkingStartTime : Date.now() - thinkingStartTime)
                  : undefined;

                setConversations(prev =>
                  prev.map(c => {
                    if (c.id !== targetConv.id) return c;
                    return {
                      ...c,
                      messages: c.messages.map(m => {
                        if (m.id !== assistantMessageId) return m;
                        return {
                          ...m,
                          content: accumulatedContent,
                          sources: messageSources,
                          activities: messageActivities,
                          totalDurationMs: currentElapsed,
                          thinkingDurationMs: currentThinking,
                        };
                      }),
                    };
                  })
                );
              }
            } catch {
              // ignore
            }
          } else if (eventType === 'error') {
            try {
              const errorData = JSON.parse(dataStr);
              throw new Error(errorData.error || 'Server stream error');
            } catch (e: any) {
              throw new Error(e.message || 'Stream error');
            }
          } else if (eventType === 'done') {
            setSearchStatus(null);
            try {
              const doneData = JSON.parse(dataStr);
              if (typeof doneData?.totalDurationMs === 'number') {
                serverTotalDurationMs = doneData.totalDurationMs;
              }
            } catch {
              // ignore
            }
          }
        }

        if (done) break;
      }

      const finalStreamEndTime = Date.now();
      const finalTotalDurationMs = serverTotalDurationMs || Math.max(1, finalStreamEndTime - streamStartTime);
      const finalThinkingDurationMs = thinkingStartTime
        ? (thinkingEndTime ? thinkingEndTime - thinkingStartTime : finalStreamEndTime - thinkingStartTime)
        : undefined;

      const finalConversation: Conversation = {
        ...targetConv,
        updatedAt: new Date().toISOString(),
        messages: [
          ...targetConv.messages,
          {
            id: assistantMessageId,
            role: 'assistant',
            content: accumulatedContent || 'No response returned from model.',
            createdAt: new Date(streamStartTime).toISOString(),
            sources: messageSources,
            activities: messageActivities,
            ...(messageTaskPlan ? { taskPlan: messageTaskPlan } : {}),
            totalDurationMs: finalTotalDurationMs,
            thinkingDurationMs: finalThinkingDurationMs,
          },
        ],
      };

      setConversations(prev => prev.map(c => (c.id === finalConversation.id ? finalConversation : c)));

      try {
        if (messageTaskPlan) {
          await persistTask(userId, messageTaskPlan);
        }
        await persistConversation(userId, finalConversation);
      } catch (storageErr) {
        console.warn('Storage persistence warning (UI message preserved):', storageErr);
      }
    } catch (err: unknown) {
      const reason = controller.signal.reason;
      const reasonMessage =
        reason instanceof Error ? reason.message : typeof reason === 'string' ? reason : undefined;
      const errorMessage =
        (reasonMessage && reasonMessage !== USER_CANCELLED_REASON ? reasonMessage : undefined) ||
        (err instanceof Error ? err.message : String(err));

      const failElapsedMs = Math.max(1, Date.now() - streamStartTime);

      const finalizedActivities = (messageActivities || []).map(a =>
        a.status === 'running' || a.status === 'pending'
          ? {
              ...a,
              status: 'failed' as const,
              completedTime: Date.now(),
              durationMs: Math.max(1, Date.now() - a.startTime),
              error: errorMessage || 'Operation interrupted',
            }
          : a
      );

      if (controller.signal.aborted && reason === USER_CANCELLED_REASON) {
        setConversations(prev =>
          prev.map(c => {
            if (c.id !== targetConv.id) return c;
            return {
              ...c,
              messages: c.messages.map(m => {
                if (m.id !== assistantMessageId) return m;
                return {
                  ...m,
                  activities: finalizedActivities,
                  totalDurationMs: failElapsedMs,
                };
              }),
            };
          })
        );
        return;
      }

      console.error('Chat error:', errorMessage);
      setApiError(errorMessage);

      setConversations(prev =>
        prev.map(c => {
          if (c.id !== targetConv.id) return c;
          return {
            ...c,
            messages: c.messages.map(m => {
              if (m.id !== assistantMessageId) return m;
              return {
                ...m,
                content: `⚠️ Request failed: ${errorMessage}`,
                activities: finalizedActivities,
                totalDurationMs: failElapsedMs,
                error: true,
              };
            }),
          };
        })
      );
    } finally {
      if (firstTokenTimeout) clearTimeout(firstTokenTimeout);
      if (streamWatchdog) clearTimeout(streamWatchdog);
      setIsGenerating(false);
      setSearchStatus(null);
      abortControllerRef.current = null;
    }
  };

  const handleSendMessage = async (
    text: string,
    webSearch: boolean,
    attachments?: AttachedFilePayload[]
  ) => {
    if ((!text.trim() && (!attachments || attachments.length === 0)) || isGenerating) return;

    const userMessage: ChatMessage = {
      id: `msg_${Date.now()}_u`,
      role: 'user',
      content: text,
      createdAt: new Date().toISOString(),
      usedWebSearch: webSearch,
      ...(attachments && attachments.length > 0 ? { attachments } : {}),
    };

    let targetConv: Conversation;

    if (!activeConversation) {
      const newId = `conv_${Date.now()}`;
      targetConv = {
        id: newId,
        userId,
        title: generateTitle(text),
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        effort,
        messages: [userMessage],
      };
      setActiveConversationId(newId);
      setConversations(prev => [targetConv, ...prev]);
    } else {
      targetConv = {
        ...activeConversation,
        updatedAt: new Date().toISOString(),
        messages: [...activeConversation.messages, userMessage],
      };
      setConversations(prev => prev.map(c => (c.id === targetConv.id ? targetConv : c)));
    }

    await executeChatStream(targetConv, webSearch, attachments);
  };

  const handleStopGeneration = () => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort(USER_CANCELLED_REASON);
      setIsGenerating(false);
      setSearchStatus(null);
    }
  };

  const handleRegenerate = async () => {
    if (!activeConversation || activeConversation.messages.length === 0 || isGenerating) return;

    const msgs = activeConversation.messages;
    let lastAssistantIdx = -1;
    for (let i = msgs.length - 1; i >= 0; i--) {
      if (msgs[i].role === 'assistant') {
        lastAssistantIdx = i;
        break;
      }
    }

    const prunedMessages = lastAssistantIdx >= 0 ? msgs.slice(0, lastAssistantIdx) : msgs;
    if (prunedMessages.length === 0) return;

    const lastUserMsg = [...prunedMessages].reverse().find(m => m.role === 'user');
    const preserveWebSearch = Boolean(lastUserMsg?.usedWebSearch);

    const targetConv: Conversation = {
      ...activeConversation,
      updatedAt: new Date().toISOString(),
      messages: prunedMessages,
    };

    setConversations(prev => prev.map(c => (c.id === targetConv.id ? targetConv : c)));
    await executeChatStream(targetConv, preserveWebSearch, lastUserMsg?.attachments);
  };

  const isEmptyConversation = !activeConversation || activeConversation.messages.length === 0;
  const activeModelDisplayName = selectedModelMeta?.displayName || selectedModel.split('/')[1] || selectedModel;

  return (
    <div className="flex h-screen h-[100dvh] max-h-[100dvh] overflow-hidden bm-canvas text-stone-900 dark:text-stone-100 font-sans w-full">
      {/* Sidebar */}
      <Sidebar
        conversations={conversations}
        activeConversationId={activeConversationId}
        onSelectConversation={handleSelectConversation}
        onNewChat={handleNewChat}
        onDeleteConversation={handleDeleteConversation}
        onRenameConversation={handleRenameConversation}
        onTogglePinConversation={handleTogglePinConversation}
        isOpen={isSidebarOpen}
        onClose={() => setIsSidebarOpen(false)}
        isCollapsed={isSidebarCollapsed}
        onToggleCollapse={handleToggleSidebarCollapse}
        isDark={isDark}
        onToggleDark={onToggleDark}
        showWork={showWork}
        onToggleShowWork={() => setShowWork(prev => !prev)}
      />

      {/* Main chat viewport with min-h-0 so bottom composer never clips or overlaps long scroll threads */}
      <div className="flex-1 flex flex-col h-full min-h-0 overflow-hidden relative min-w-0">
        <Navbar
          isDark={isDark}
          onToggleDark={onToggleDark}
          onToggleSidebar={() => setIsSidebarOpen(!isSidebarOpen)}
          selectedModel={selectedModel}
          onSelectModel={setSelectedModel}
          availableModels={serverHealth?.availableModels}
          modelsHealth={modelsHealth}
          diagnosticsProgress={diagnosticsProgress}
          onRecheckModels={handleRecheckModels}
          onRetryModel={handleRetrySingleModel}
          retryingModelIds={retryingModelIds}
          isTestingModels={isTestingModels}
          effort={effort}
          onEffortChange={handleEffortChange}
          showWork={showWork}
          onToggleShowWork={() => setShowWork(prev => !prev)}
          hasActiveConversation={Boolean(activeConversation && activeConversation.messages.length > 0)}
          onShareChat={() => {
            if (activeConversation) {
              const url = window.location.href;
              navigator.clipboard.writeText(`Brahmāstra: ${activeConversation.title}\n${url}`);
            }
          }}
        />

        {/* Offline / Unavailable model helper banner */}
        {activeModelHealth &&
          (activeModelHealth.status === 'offline' ||
            activeModelHealth.status === 'retired' ||
            activeModelHealth.status === 'not_found' ||
            activeModelHealth.status === 'unauthorized') &&
          topOnlineModel && (
            <div className="bg-amber-50 dark:bg-amber-950/40 border-b border-amber-200/80 dark:border-amber-800/60 px-4 py-2 flex items-center justify-between text-xs text-amber-900 dark:text-amber-200 shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <AlertTriangle className="w-3.5 h-3.5 text-rose-500 shrink-0" />
                <span className="truncate">
                  <strong>{activeModelDisplayName}</strong> is {activeModelHealth.error || 'unavailable'}.
                </span>
              </div>
              <button
                type="button"
                onClick={() => setSelectedModel(topOnlineModel.id)}
                className="font-semibold underline ml-2 shrink-0 hover:text-amber-700 dark:hover:text-amber-100 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 rounded"
              >
                Switch to {topOnlineModel.name} ({topOnlineModel.latencyMs}ms) →
              </button>
            </div>
          )}

        {/* Temporary rate-limit notice banner */}
        {activeModelHealth?.status === 'rate_limited' && (
          <div className="bg-amber-50/80 dark:bg-amber-950/30 border-b border-amber-200/60 dark:border-amber-800/40 px-4 py-1.5 flex items-center justify-between text-xs text-amber-900 dark:text-amber-200 shrink-0">
            <div className="flex items-center gap-2 min-w-0">
              <AlertTriangle className="w-3.5 h-3.5 text-amber-500 shrink-0" />
              <span className="truncate">
                <strong>Rate limit notice:</strong> {activeModelHealth.error}. Responses might take slightly longer.
              </span>
            </div>
            {topOnlineModel && topOnlineModel.id !== selectedModel && (
              <button
                type="button"
                onClick={() => setSelectedModel(topOnlineModel.id)}
                className="font-medium underline ml-2 shrink-0 hover:text-amber-700 dark:hover:text-amber-100 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 rounded"
              >
                Switch to {topOnlineModel.name} →
              </button>
            )}
          </div>
        )}

        {/* Missing API Key warning banner */}
        {serverHealth && !serverHealth.hasApiKey && (
          <div className="bg-amber-50 dark:bg-amber-950/40 border-b border-amber-200/80 dark:border-amber-800/60 px-4 py-2 flex items-center justify-between text-xs text-amber-900 dark:text-amber-200 shrink-0">
            <div className="flex items-center gap-2 min-w-0">
              <Key className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
              <span className="truncate">
                <strong>NVIDIA_API_KEY required:</strong> Add key to <code className="font-mono">.env</code> or server secrets to enable live inference.
              </span>
            </div>
            <a
              href="https://build.nvidia.com"
              target="_blank"
              rel="noreferrer"
              className="font-semibold underline ml-2 shrink-0 hover:text-amber-700 dark:hover:text-amber-100"
            >
              Get API Key →
            </a>
          </div>
        )}

        {/* Global API error notification */}
        {apiError && (
          <div className="bg-rose-50 dark:bg-rose-950/40 border-b border-rose-200/80 dark:border-rose-800/60 px-4 py-2 flex items-center justify-between text-xs text-rose-800 dark:text-rose-200 shrink-0">
            <div className="flex items-center gap-2 min-w-0">
              <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
              <span className="truncate">{apiError}</span>
            </div>
            <button
              type="button"
              onClick={() => setApiError(null)}
              aria-label="Dismiss error"
              className="text-stone-500 hover:text-stone-800 dark:hover:text-stone-200 p-1 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 rounded"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Content area: Centered empty state or Active message thread */}
        <div className="flex-1 min-h-0 overflow-y-auto smooth-scroll scroll-pb-32">
          {isEmptyConversation ? (
            <div className="min-h-full flex flex-col items-center justify-center px-4 py-8 text-center">
              <BrandMark className="w-8 h-8 mb-4" />

              <h1 className="text-2xl sm:text-[28px] font-semibold tracking-tight text-[#18181A] dark:text-[#F3F3F0] mb-2">
                What can I help with?
              </h1>
              <p className="text-sm text-[#5C5C57] dark:text-[#A4A4A0] mb-7 max-w-md leading-relaxed">
                Ask anything, search the web, work with code, or build interactive tools directly in chat.
              </p>

              {/* Centered Composer */}
              <div className="w-full">
                <ChatComposer
                  onSendMessage={handleSendMessage}
                  onStopGeneration={handleStopGeneration}
                  isGenerating={isGenerating}
                  effort={effort}
                  onEffortChange={handleEffortChange}
                  searchStatus={searchStatus}
                  initialPrompt={initialPrompt}
                  isCentered={true}
                />
              </div>
            </div>
          ) : (
            /* Active Message Thread with generous bottom clearance above composer */
            <div className="pt-2 pb-10 sm:pb-14">
              {(() => {
                const conversationUploadedFilenames = Array.from(
                  new Set(
                    activeConversation.messages.flatMap(m => (m.attachments || []).map(a => a.name))
                  )
                );
                return activeConversation.messages.map((msg, index) => {
                  const isLastAssistant =
                    msg.role === 'assistant' &&
                    index === activeConversation.messages.length - 1;

                  return (
                    <MessageItem
                      key={msg.id}
                      message={msg}
                      userId={userId}
                      conversationId={activeConversation.id}
                      isStreaming={isLastAssistant && isGenerating}
                      onRegenerate={handleRegenerate}
                      canRegenerate={isLastAssistant && !isGenerating}
                      onSendMessage={prompt => handleSendMessage(prompt, false)}
                      onWidgetAction={(event: WidgetActionEvent) => {
                        if (!validateWidgetActionEvent(event)) return;
                        handleSendMessage(formatWidgetActionMessage(event), false);
                      }}
                      globalShowWork={showWork}
                      uploadedFilenames={conversationUploadedFilenames}
                    />
                  );
                });
              })()}
              <div ref={messagesEndRef} className="h-2" />
            </div>
          )}
        </div>

        {/* Pinned Bottom Composer when inside an active conversation */}
        {!isEmptyConversation && (
          <div className="shrink-0 bg-gradient-to-t from-[#FAF9F6] via-[#FAF9F6]/95 to-transparent dark:from-[#141416] dark:via-[#141416]/95 pt-1">
            <ChatComposer
              onSendMessage={handleSendMessage}
              onStopGeneration={handleStopGeneration}
              isGenerating={isGenerating}
              effort={effort}
              onEffortChange={handleEffortChange}
              searchStatus={searchStatus}
              initialPrompt={initialPrompt}
            />
          </div>
        )}
      </div>
    </div>
  );
};
