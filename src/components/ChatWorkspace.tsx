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
import { getAuthHeaders } from '../lib/firebase.ts';
import {
  DEFAULT_MODEL_ID,
  getCatalogModel,
  isCatalogModelId,
  resolveCatalogModelId,
} from '../lib/models/catalog.ts';
import {
  Terminal,
  Sparkles,
  Key,
  AlertTriangle,
  CheckSquare,
  Network,
  Table as TableIcon,
  Code2,
  X,
} from 'lucide-react';
import { WidgetCreatorModal } from './WidgetCreatorModal.tsx';
import type { WidgetActionEvent } from '../lib/widgets/types.ts';
import {
  formatWidgetActionMessage,
  validateWidgetActionEvent,
} from '../lib/widgets/helpers.ts';

interface ChatWorkspaceProps {
  isDark: boolean;
  onToggleDark: () => void;
}

const STARTER_PROMPTS = [
  {
    title: 'Checkboxes – Task Checklist',
    description: 'Dynamic to-do list with clickable checkboxes and progress tracking',
    prompt: 'Create an interactive task checklist for our launch sprint with progress tracking, priorities, and clickable task checkboxes.',
    icon: CheckSquare,
  },
  {
    title: 'SVG Graphics – Architecture Sketch',
    description: 'Crisp scalable vector diagram of event-driven microservices',
    prompt: 'Draw a high-resolution SVG diagram sketching a microservices event-driven architecture with client, gateway, Kafka bus, and inference worker services.',
    icon: Code2,
  },
  {
    title: 'Interactive Diagram – Lifecycle Explorer',
    description: 'Explore multi-stage request lifecycle with clickable inspection nodes',
    prompt: 'Create an interactive diagram showing how a user request travels through our edge proxy, server, and NVIDIA NIM inference model with latency metrics for each step.',
    icon: Network,
  },
  {
    title: 'Progressive Responses – How It Works',
    description: 'Live step-by-step interactive explanation with playback simulation',
    prompt: 'Provide a progressive live explanation of how MoE (Mixture of Experts) dynamic token routing works with interactive playback and key takeaways.',
    icon: Sparkles,
  },
  {
    title: 'Table Diagram – Model Benchmark',
    description: 'Filterable and sortable comparison matrix with CSV export',
    prompt: 'Generate an interactive table diagram comparing top LLM architectures on context window, TTFT latency, and recommended use cases.',
    icon: TableIcon,
  },
  {
    title: 'Calculators & Mini-Tools',
    description: 'Live dinner bill splitter and compound growth financial calculator',
    prompt: 'Show me an interactive bill splitting calculator for a dinner of 5 people with tip, and demonstrate compound interest with a live calculator widget.',
    icon: Terminal,
  },
];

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
  const [isTestingModels, setIsTestingModels] = useState(false);
  const [searchStatus, setSearchStatus] = useState<{ status: string; query: string } | null>(null);
  const [serverHealth, setServerHealth] = useState<ServerHealth | null>(null);
  const [apiError, setApiError] = useState<string | null>(null);
  const [initialPrompt, setInitialPrompt] = useState<string>('');
  const [isWidgetCreatorOpen, setIsWidgetCreatorOpen] = useState(false);

  const abortControllerRef = useRef<AbortController | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const isPollingDiagnosticsRef = useRef(false);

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

  useEffect(() => {
    let mounted = true;
    async function load() {
      const convs = await fetchUserConversations(userId);
      if (mounted) {
        setConversations(convs);
        if (convs.length > 0 && !activeConversationId) {
          setActiveConversationId(convs[0].id);
          setEffort(convs[0].effort || 'mid');
        }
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

      const maxPolls = 45;
      for (let i = 0; i < maxPolls; i++) {
        if (!isPollingDiagnosticsRef.current) break;

        await new Promise(r => setTimeout(r, 2000));
        if (!isPollingDiagnosticsRef.current) break;

        const pollHeaders = await getAuthHeaders();
        const res = await fetch('/api/models/health', { headers: pollHeaders });
        if (res.ok) {
          const data: ModelsHealthResponse = await res.json();
          if (Array.isArray(data.models)) {
            setModelsHealth(data.models);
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
      abortControllerRef.current?.abort();
      setIsGenerating(false);
    }
    setActiveConversationId(null);
    setApiError(null);
    setSearchStatus(null);
    setInitialPrompt('');
  };

  const handleSelectConversation = (id: string) => {
    if (isGenerating) {
      abortControllerRef.current?.abort();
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

    let firstTokenTimeout: NodeJS.Timeout | null = setTimeout(() => {
      controller.abort(new Error('Connection timed out waiting for NVIDIA model response (>45s).'));
    }, 45000);

    let streamWatchdog: NodeJS.Timeout | null = null;
    const resetStreamWatchdog = () => {
      if (streamWatchdog) clearTimeout(streamWatchdog);
      streamWatchdog = setTimeout(() => {
        controller.abort(new Error('Streaming token timeout (no tokens received for >45s).'));
      }, 45000);
    };

    let accumulatedContent = '';
    let messageSources: SearchSource[] = [];
    let messageActivities: ActivityEvent[] = [];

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
        if (done) break;

        resetStreamWatchdog();

        streamBuffer += decoder.decode(value, { stream: true });
        const events = streamBuffer.split('\n\n');
        streamBuffer = events.pop() || '';

        for (const evt of events) {
          const lines = evt.split('\n');
          let eventType = 'message';
          let dataStr = '';

          for (const line of lines) {
            if (line.startsWith('event:')) {
              eventType = line.slice(6).trim();
            } else if (line.startsWith('data:')) {
              dataStr = line.slice(5).trim();
            }
          }

          if (eventType === 'activity') {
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
              setSearchStatus(statusData);
            } catch {
              // ignore
            }
          } else if (eventType === 'search_results') {
            try {
              const resData = JSON.parse(dataStr);
              if (Array.isArray(resData.sources)) {
                messageSources = resData.sources;
                setSearchStatus(null);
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
            totalDurationMs: finalTotalDurationMs,
            thinkingDurationMs: finalThinkingDurationMs,
          },
        ],
      };

      setConversations(prev => prev.map(c => (c.id === finalConversation.id ? finalConversation : c)));

      try {
        await persistConversation(userId, finalConversation);
      } catch (storageErr) {
        console.warn('Storage persistence warning (UI message preserved):', storageErr);
      }
    } catch (err: unknown) {
      const errorMessage =
        controller.signal.reason?.message ||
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

      if (controller.signal.aborted && !controller.signal.reason) {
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
      abortControllerRef.current.abort();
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
          onRecheckModels={handleRecheckModels}
          isTestingModels={isTestingModels}
          effort={effort}
          onEffortChange={handleEffortChange}
          showWork={showWork}
          onToggleShowWork={() => setShowWork(prev => !prev)}
          onNewChat={handleNewChat}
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
            <div className="min-h-full flex flex-col items-center justify-center px-3.5 py-6 sm:p-8 text-center max-w-3xl mx-auto">
              <div className="w-9 h-9 rounded-full bg-amber-400/20 border border-amber-400/40 flex items-center justify-center mb-4 shadow-2xs">
                <span className="w-3.5 h-3.5 rounded-full bg-amber-400" />
              </div>

              <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-stone-900 dark:text-stone-100 mb-2">
                What can I help with?
              </h1>
              <p className="text-xs sm:text-sm text-stone-500 dark:text-stone-400 mb-5 sm:mb-7">
                {selectedModelMeta
                  ? `${selectedModelMeta.displayName} · ${selectedModelMeta.publisher}`
                  : activeModelDisplayName}
              </p>

              {/* Starter Prompts */}
              <div className="w-full max-w-2xl mb-4 sm:mb-6">
                {/* Mobile horizontal strip */}
                <div className="flex sm:hidden items-center gap-1.5 overflow-x-auto no-scrollbar py-1 px-1 justify-start">
                  {STARTER_PROMPTS.map((card, i) => {
                    const Icon = card.icon;
                    return (
                      <button
                        key={i}
                        type="button"
                        onClick={() => handleSendMessage(card.prompt, false)}
                        className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bm-card text-stone-700 dark:text-stone-300 text-xs font-medium shrink-0 active:scale-95 shadow-2xs"
                      >
                        <Icon className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                        <span>{card.title.split('–')[0].trim()}</span>
                      </button>
                    );
                  })}
                </div>

                {/* Desktop interactive capabilities grid */}
                <div className="hidden sm:block">
                  <div className="flex items-center justify-between mb-2.5 px-0.5">
                    <span className="text-xs font-medium text-stone-500 dark:text-stone-400">
                      Interactive Widgets
                    </span>

                    <button
                      type="button"
                      onClick={() => setIsWidgetCreatorOpen(true)}
                      className="flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-semibold bg-amber-400 text-stone-950 hover:bg-amber-300 active:scale-98 transition-all shadow-2xs cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>Widget Studio</span>
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5 text-left">
                    {STARTER_PROMPTS.map((card, i) => {
                      const Icon = card.icon;
                      return (
                        <button
                          key={i}
                          type="button"
                          onClick={() => handleSendMessage(card.prompt, false)}
                          className="p-3.5 rounded-2xl bm-card hover:border-amber-400/80 dark:hover:border-amber-400/60 active:scale-99 transition-all text-left group shadow-2xs cursor-pointer hover:shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
                        >
                          <div className="flex items-center gap-2 mb-1">
                            <Icon className="w-4 h-4 text-stone-400 group-hover:text-amber-500 transition-colors shrink-0" />
                            <span className="text-xs font-semibold text-stone-900 dark:text-stone-100 truncate">
                              {card.title}
                            </span>
                          </div>
                          <p className="text-xs text-stone-500 dark:text-stone-400 line-clamp-1 leading-relaxed">
                            {card.description}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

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
                  onOpenWidgetCreator={() => setIsWidgetCreatorOpen(true)}
                />
              </div>
            </div>
          ) : (
            /* Active Message Thread with generous bottom clearance above composer */
            <div className="pt-2 pb-10 sm:pb-14">
              {activeConversation.messages.map((msg, index) => {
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
                  />
                );
              })}
              <div ref={messagesEndRef} className="h-2" />
            </div>
          )}
        </div>

        {/* Pinned Bottom Composer when inside an active conversation */}
        {!isEmptyConversation && (
          <div className="shrink-0 bg-gradient-to-t from-[#FBFBFA] via-[#FBFBFA]/95 to-transparent dark:from-[#161614] dark:via-[#161614]/95 pt-1">
            <ChatComposer
              onSendMessage={handleSendMessage}
              onStopGeneration={handleStopGeneration}
              isGenerating={isGenerating}
              effort={effort}
              onEffortChange={handleEffortChange}
              searchStatus={searchStatus}
              initialPrompt={initialPrompt}
              onOpenWidgetCreator={() => setIsWidgetCreatorOpen(true)}
            />
          </div>
        )}

        <WidgetCreatorModal
          isOpen={isWidgetCreatorOpen}
          onClose={() => setIsWidgetCreatorOpen(false)}
          onInsertPrompt={prompt => handleSendMessage(prompt, false)}
        />
      </div>
    </div>
  );
};
