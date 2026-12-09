import React, { useState, useEffect, useRef } from 'react';
import { useAuth } from '../context/AuthContext.tsx';
import { Navbar } from './Navbar.tsx';
import { Sidebar } from './Sidebar.tsx';
import { ChatComposer } from './ChatComposer.tsx';
import { MessageItem } from './MessageItem.tsx';
import {
  Conversation,
  ChatMessage,
  EffortLevel,
  CoreSkillId,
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
  Terminal,
  Sparkles,
  Key,
  AlertTriangle,
  CheckSquare,
  Network,
  Table as TableIcon,
  Code2,
  BookOpen,
  Layers,
  Eraser,
} from 'lucide-react';
import { WidgetCreatorModal } from './WidgetCreatorModal.tsx';
import { CORE_SKILLS, CORE_SKILL_COMBINATIONS, normalizeCoreSkills } from '../skills/core_skills.ts';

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

  // Last model selected by user, or default (migrates retired models)
  const [selectedModel, setSelectedModel] = useState<string>(() => {
    try {
      const stored = localStorage.getItem(LAST_MODEL_STORAGE_KEY);
      if (stored && stored !== 'openai/gpt-oss-20b') {
        return stored;
      }
      return 'meta/llama-3.3-70b-instruct';
    } catch {
      return 'meta/llama-3.3-70b-instruct';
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
  const [activeCoreSkills, setActiveCoreSkills] = useState<CoreSkillId[]>([]);
  const [emptyStateTab, setEmptyStateTab] = useState<'core' | 'widgets'>('core');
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

  // Persist selected model to localStorage whenever it changes
  useEffect(() => {
    try {
      localStorage.setItem(LAST_MODEL_STORAGE_KEY, selectedModel);
    } catch {
      // ignore
    }
  }, [selectedModel]);

  // Persist Show Work preference to localStorage
  useEffect(() => {
    try {
      localStorage.setItem(SHOW_WORK_STORAGE_KEY, String(showWork));
    } catch {
      // ignore
    }
  }, [showWork]);

  // Clean up polling ref on unmount
  useEffect(() => {
    return () => {
      isPollingDiagnosticsRef.current = false;
    };
  }, []);

  // Persist sidebar collapsed state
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

  // Load conversations on mount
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

  // Fetch backend server status & models health
  useEffect(() => {
    let mounted = true;

    const fetchServerStatus = async () => {
      try {
        const [healthRes, modelsRes] = await Promise.all([
          fetch('/api/health'),
          fetch('/api/models/health'),
        ]);

        if (mounted && healthRes.ok) {
          const hData: ServerHealth = await healthRes.json();
          setServerHealth(hData);
        }

        if (mounted && modelsRes.ok) {
          const mData: ModelsHealthResponse = await modelsRes.json();
          if (Array.isArray(mData.models)) {
            setModelsHealth(mData.models);

            // Accurate Model Fallback:
            // Do NOT switch models just because of temporary timeout, checking state, server error, or rate limits.
            // Only apply fallback when the model has confirmed terminal unavailability ('retired', 'not_found', 'offline').
            const current = mData.models.find(m => m.id === selectedModel);
            const terminalUnavailableStatuses = ['retired', 'not_found', 'offline'];

            if (current && terminalUnavailableStatuses.includes(current.status)) {
              const verifiedOnline = mData.models
                .filter(m => m.status === 'online' && typeof m.latencyMs === 'number' && m.latencyMs > 0)
                .sort((a, b) => (a.latencyMs || 9999) - (b.latencyMs || 9999));

              if (verifiedOnline.length > 0) {
                console.log(`[SmartFallback] Model ${selectedModel} is confirmed unavailable (${current.status}: ${current.error || 'EOL'}). Switching to verified online model: ${verifiedOnline[0].id}`);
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

  // Re-check models on demand with robust polling and overall deadline
  const handleRecheckModels = async () => {
    if (isPollingDiagnosticsRef.current) return;

    try {
      isPollingDiagnosticsRef.current = true;
      setIsTestingModels(true);

      const triggerRes = await fetch('/api/models/test', { method: 'POST' });
      if (!triggerRes.ok) {
        const errJson = await triggerRes.json().catch(() => ({}));
        console.warn('Diagnostics probe trigger error:', errJson);
        setIsTestingModels(false);
        isPollingDiagnosticsRef.current = false;
        return;
      }

      // Poll dynamically while backend is legitimately testing (up to 45 polls * 2s = 90s)
      const maxPolls = 45;
      for (let i = 0; i < maxPolls; i++) {
        if (!isPollingDiagnosticsRef.current) break;

        await new Promise(r => setTimeout(r, 2000));
        if (!isPollingDiagnosticsRef.current) break;

        const res = await fetch('/api/models/health');
        if (res.ok) {
          const data: ModelsHealthResponse = await res.json();
          if (Array.isArray(data.models)) {
            setModelsHealth(data.models);
          }
          // Backend finished testing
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
  const onlineModels = modelsHealth
    .filter(m => m.status === 'online')
    .sort((a, b) => (a.latencyMs || 9999) - (b.latencyMs || 9999));
  const topOnlineModel = onlineModels[0];

  const activeConversation = conversations.find(c => c.id === activeConversationId);

  // Auto-scroll when messages update
  useEffect(() => {
    if (activeConversation?.messages && activeConversation.messages.length > 0) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [activeConversation?.messages, isGenerating]);

  // Create a brand new conversation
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

  // Select existing conversation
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

  // Delete conversation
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

  // Rename conversation
  const handleRenameConversation = async (id: string, newTitle: string) => {
    const updated = conversations.map(c => {
      if (c.id === id) {
        const u = { ...c, title: newTitle, updatedAt: new Date().toISOString() };
        persistConversation(userId, u);
        return u;
      }
      return c;
    });
    setConversations(updated);
  };

  // Pin/Unpin conversation
  const handleTogglePinConversation = async (id: string) => {
    const updated = conversations.map(c => {
      if (c.id === id) {
        const u = { ...c, pinned: !c.pinned, updatedAt: new Date().toISOString() };
        persistConversation(userId, u);
        return u;
      }
      return c;
    });
    setConversations(updated);
  };

  // Effort change
  const handleEffortChange = (newEffort: EffortLevel) => {
    setEffort(newEffort);
    if (activeConversation) {
      const updated = { ...activeConversation, effort: newEffort, updatedAt: new Date().toISOString() };
      persistConversation(userId, updated);
      setConversations(prev => prev.map(c => (c.id === updated.id ? updated : c)));
    }
  };

  const handleToggleCoreSkill = (skillId: CoreSkillId) => {
    setActiveCoreSkills(prev =>
      prev.includes(skillId)
        ? prev.filter(id => id !== skillId)
        : normalizeCoreSkills([...prev, skillId])
    );
  };

  const handleClearCoreSkills = () => {
    setActiveCoreSkills([]);
  };

  // Core stream executor with first-token connection timeout & per-token chunk watchdog
  const executeChatStream = async (
    targetConv: Conversation,
    webSearch: boolean,
    coreSkillsOverride?: CoreSkillId[]
  ) => {
    setApiError(null);
    setSearchStatus(null);

    const streamStartTime = Date.now();
    let thinkingStartTime: number | null = null;
    let thinkingEndTime: number | null = null;
    let serverTotalDurationMs: number | null = null;
    const requestedSkills = coreSkillsOverride ?? activeCoreSkills;

    // Placeholder assistant message
    const assistantMessageId = `msg_${streamStartTime}_a`;
    const placeholderAssistant: ChatMessage = {
      id: assistantMessageId,
      role: 'assistant',
      content: '',
      createdAt: new Date(streamStartTime).toISOString(),
      sources: [],
      activities: [],
      coreSkills: requestedSkills.length > 0 ? requestedSkills : undefined,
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

    // Filter out invalid, empty, or error messages
    const sanitizedHistory = targetConv.messages
      .filter(
        m =>
          !m.error &&
          m.content &&
          m.content.trim().length > 0 &&
          !m.content.startsWith('⚠️ Request failed')
      )
      .map(m => ({ role: m.role, content: m.content }));

    // Client-side first-token timeout: 45 seconds to establish connection and receive headers
    let firstTokenTimeout: NodeJS.Timeout | null = setTimeout(() => {
      controller.abort(new Error('Connection timed out waiting for NVIDIA model response (>45s).'));
    }, 45000);

    // Watchdog for subsequent streaming chunks: resets on every token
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
    let messageCoreSkills: CoreSkillId[] = [...requestedSkills];

    try {
      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: sanitizedHistory,
          effort,
          webSearch,
          model: selectedModel,
          coreSkills: requestedSkills,
        }),
        signal: controller.signal,
      });

      // Clear initial connection timeout once headers arrive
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

        // Reset watchdog whenever new bytes arrive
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
          } else if (eventType === 'core_skills') {
            try {
              const skillData = JSON.parse(dataStr);
              if (Array.isArray(skillData?.skills)) {
                messageCoreSkills = normalizeCoreSkills(skillData.skills);
                setConversations(prev =>
                  prev.map(c => {
                    if (c.id !== targetConv.id) return c;
                    return {
                      ...c,
                      messages: c.messages.map(m =>
                        m.id === assistantMessageId ? { ...m, coreSkills: messageCoreSkills } : m
                      ),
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

                // Track thinking tags timing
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
                          coreSkills: messageCoreSkills.length > 0 ? messageCoreSkills : m.coreSkills,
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

      // Persist finalized conversation in UI state with accurate duration metrics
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
            coreSkills: messageCoreSkills.length > 0 ? messageCoreSkills : undefined,
            totalDurationMs: finalTotalDurationMs,
            thinkingDurationMs: finalThinkingDurationMs,
          },
        ],
      };

      setConversations(prev => prev.map(c => (c.id === finalConversation.id ? finalConversation : c)));

      // Persist to storage safely (DB errors never destroy completed UI message)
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

      // Finalize any running activities on error or user abortion so spinners stop cleanly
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
        console.log('Generation stopped by user.');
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

      // Mark error on assistant message only if network/stream failed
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

  // Send message
  const handleSendMessage = async (
    text: string,
    webSearch: boolean,
    coreSkillsOverride?: CoreSkillId[]
  ) => {
    if (!text.trim() || isGenerating) return;

    const userMessage: ChatMessage = {
      id: `msg_${Date.now()}_u`,
      role: 'user',
      content: text,
      createdAt: new Date().toISOString(),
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

    await executeChatStream(targetConv, webSearch, coreSkillsOverride);
  };

  // Stop generation
  const handleStopGeneration = () => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      setIsGenerating(false);
      setSearchStatus(null);
    }
  };

  // Regenerate last response cleanly without stale state or duplicate user messages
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

    const lastAssistantSkills = lastAssistantIdx >= 0 ? msgs[lastAssistantIdx].coreSkills : undefined;
    const prunedMessages = lastAssistantIdx >= 0 ? msgs.slice(0, lastAssistantIdx) : msgs;
    if (prunedMessages.length === 0) return;

    const targetConv: Conversation = {
      ...activeConversation,
      updatedAt: new Date().toISOString(),
      messages: prunedMessages,
    };

    setConversations(prev => prev.map(c => (c.id === targetConv.id ? targetConv : c)));
    await executeChatStream(targetConv, false, lastAssistantSkills);
  };

  const isEmptyConversation = !activeConversation || activeConversation.messages.length === 0;

  return (
    <div className="flex h-screen h-[100dvh] max-h-[100dvh] overflow-hidden bg-[#FBFBFA] dark:bg-[#181816] text-stone-900 dark:text-stone-100 font-sans w-full">
      {/* Sidebar with Rail and grouped time history */}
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

      {/* Main chat viewport */}
      <div className="flex-1 flex flex-col h-full overflow-hidden relative min-w-0">
        {/* Top bar (56px) with quiet chrome */}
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
        {activeModelHealth && (activeModelHealth.status === 'offline' || activeModelHealth.status === 'retired' || activeModelHealth.status === 'not_found' || activeModelHealth.status === 'unauthorized') && topOnlineModel && (
          <div className="bg-amber-50 dark:bg-amber-950/40 border-b border-amber-200/80 dark:border-amber-800/60 px-4 py-2 flex items-center justify-between text-xs text-amber-900 dark:text-amber-200 shrink-0">
            <div className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-rose-500 shrink-0" />
              <span>
                <strong>{selectedModel.split('/')[1] || selectedModel}</strong> is {activeModelHealth.error || 'unavailable'}.
              </span>
            </div>
            <button
              type="button"
              onClick={() => setSelectedModel(topOnlineModel.id)}
              className="font-semibold underline ml-2 shrink-0 hover:text-amber-700 dark:hover:text-amber-100 cursor-pointer"
            >
              Switch to {topOnlineModel.name} ({topOnlineModel.latencyMs}ms) →
            </button>
          </div>
        )}

        {/* Temporary rate-limit notice banner (informative, does not force model swap) */}
        {activeModelHealth?.status === 'rate_limited' && (
          <div className="bg-amber-50/80 dark:bg-amber-950/30 border-b border-amber-200/60 dark:border-amber-800/40 px-4 py-1.5 flex items-center justify-between text-xs text-amber-900 dark:text-amber-200 shrink-0">
            <div className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-amber-400 shrink-0" />
              <span>
                <strong>Rate limit notice:</strong> {activeModelHealth.error}. Responses might take slightly longer.
              </span>
            </div>
            {topOnlineModel && topOnlineModel.id !== selectedModel && (
              <button
                type="button"
                onClick={() => setSelectedModel(topOnlineModel.id)}
                className="font-medium underline ml-2 shrink-0 hover:text-amber-700 dark:hover:text-amber-100 cursor-pointer"
              >
                Switch to {topOnlineModel.name} →
              </button>
            )}
          </div>
        )}

        {/* Missing API Key warning banner */}
        {serverHealth && !serverHealth.hasApiKey && (
          <div className="bg-amber-50 dark:bg-amber-950/40 border-b border-amber-200/80 dark:border-amber-800/60 px-4 py-2 flex items-center justify-between text-xs text-amber-900 dark:text-amber-200 shrink-0">
            <div className="flex items-center gap-2">
              <Key className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
              <span>
                <strong>NVIDIA_API_KEY required:</strong> Add key to .env or environment secrets to generate real answers from NVIDIA NIM.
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
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
              <span>{apiError}</span>
            </div>
            <button
              type="button"
              onClick={() => setApiError(null)}
              className="text-stone-500 hover:text-stone-800 dark:hover:text-stone-200 p-1 cursor-pointer"
            >
              ✕
            </button>
          </div>
        )}

        {/* Content area: Centered empty state or Active message thread */}
        <div className="flex-1 overflow-y-auto smooth-scroll">
          {isEmptyConversation ? (
            /* ChatGPT-Inspired Centered Empty State */
            <div className="min-h-full flex flex-col items-center justify-center px-3.5 py-4 sm:p-6 text-center max-w-3xl mx-auto">
              {/* Logo Mark: Small yellow dot / sun above the greeting */}
              <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-amber-400/20 border border-amber-400/40 flex items-center justify-center mb-3 sm:mb-5 shadow-xs">
                <span className="w-3 h-3 sm:w-3.5 sm:h-3.5 rounded-full bg-amber-400 shadow-sm" />
              </div>

              {/* Headline */}
              <h1 className="text-xl sm:text-3xl font-medium tracking-tight text-stone-900 dark:text-stone-100 mb-3 sm:mb-6">
                What can I help with?
              </h1>

              {/* Mobile-Friendly Compact Skill Chips (Horizontal on mobile, clean cards on sm+) */}
              <div className="w-full max-w-2xl mb-3 sm:mb-6">
                {/* Mobile horizontal strip */}
                <div className="flex sm:hidden items-center gap-1.5 overflow-x-auto no-scrollbar py-1 px-1 justify-start">
                  {CORE_SKILL_COMBINATIONS.map(combo => (
                    <button
                      key={combo.id}
                      type="button"
                      onClick={() => {
                        setActiveCoreSkills(combo.skills);
                        setInitialPrompt(combo.examplePrompt);
                      }}
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white dark:bg-[#20201e] border border-stone-200/80 dark:border-stone-800 text-stone-700 dark:text-stone-300 text-xs font-medium shrink-0 active:scale-95 shadow-2xs"
                    >
                      <BookOpen className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                      <span>{combo.label}</span>
                    </button>
                  ))}
                </div>

                {/* Desktop grid with clean Core Skills / Interactive Widgets switcher */}
                <div className="hidden sm:block">
                  <div className="flex items-center justify-between mb-2.5 px-1">
                    <div className="flex items-center gap-1 p-0.5 rounded-lg bg-stone-100 dark:bg-stone-800/80 border border-stone-200/60 dark:border-stone-700/60">
                      <button
                        type="button"
                        onClick={() => setEmptyStateTab('core')}
                        className={`px-3 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                          emptyStateTab === 'core'
                            ? 'bg-white dark:bg-[#232321] text-stone-900 dark:text-stone-100 shadow-2xs'
                            : 'text-stone-500 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-200'
                        }`}
                      >
                        Core AI Skills
                      </button>
                      <button
                        type="button"
                        onClick={() => setEmptyStateTab('widgets')}
                        className={`px-3 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                          emptyStateTab === 'widgets'
                            ? 'bg-white dark:bg-[#232321] text-stone-900 dark:text-stone-100 shadow-2xs'
                            : 'text-stone-500 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-200'
                        }`}
                      >
                        Interactive Widgets
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => setIsWidgetCreatorOpen(true)}
                      className="flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-amber-400 text-stone-950 hover:bg-amber-300 active:scale-95 transition-all shadow-2xs cursor-pointer"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>Component Creator</span>
                    </button>
                  </div>

                  {emptyStateTab === 'core' ? (
                    <div className="space-y-2.5 text-left">
                      <div className="grid grid-cols-3 gap-2">
                        {CORE_SKILLS.map(skill => {
                          const Icon = skill.id === 'note' ? BookOpen : skill.id === 'arrange' ? Layers : Eraser;
                          const isSelected = activeCoreSkills.includes(skill.id);
                          return (
                            <button
                              key={skill.id}
                              type="button"
                              onClick={() => {
                                handleToggleCoreSkill(skill.id);
                                if (!isSelected && !initialPrompt) {
                                  setInitialPrompt(skill.examplePrompt);
                                }
                              }}
                              className={`p-3 rounded-xl border transition-all text-left cursor-pointer ${
                                isSelected
                                  ? 'bg-amber-400/15 dark:bg-amber-400/10 border-amber-400 shadow-xs'
                                  : 'bg-white dark:bg-[#20201e] border-stone-200/80 dark:border-stone-800 hover:border-amber-400/80'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2 mb-1">
                                <div className="flex items-center gap-1.5">
                                  <Icon className={`w-4 h-4 shrink-0 ${isSelected ? 'text-amber-600 dark:text-amber-400' : 'text-stone-400'}`} />
                                  <span className="text-xs font-semibold text-stone-900 dark:text-stone-100">
                                    {skill.name}
                                  </span>
                                </div>
                                <span className="text-[11px] text-stone-400 truncate">{skill.corePrinciple}</span>
                              </div>
                              <p className="text-xs text-stone-500 dark:text-stone-400 line-clamp-2 leading-relaxed">
                                {skill.purpose}
                              </p>
                            </button>
                          );
                        })}
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        {CORE_SKILL_COMBINATIONS.map(combo => (
                          <button
                            key={combo.id}
                            type="button"
                            onClick={() => {
                              setActiveCoreSkills(combo.skills);
                              setInitialPrompt(combo.examplePrompt);
                            }}
                            className="p-2.5 rounded-xl bg-white dark:bg-[#20201e] border border-stone-200/80 dark:border-stone-800 hover:border-amber-400/80 dark:hover:border-amber-400/60 active:scale-98 transition-all text-left cursor-pointer"
                          >
                            <div className="flex items-center justify-between gap-2 mb-0.5">
                              <span className="text-xs font-semibold text-stone-900 dark:text-stone-100">
                                {combo.label}
                              </span>
                              <span className="text-[11px] text-amber-700 dark:text-amber-400 font-medium truncate">
                                {combo.outcome}
                              </span>
                            </div>
                            <p className="text-xs text-stone-500 dark:text-stone-400 line-clamp-1">
                              {combo.description}
                            </p>
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 gap-2 sm:gap-2.5 text-left">
                      {STARTER_PROMPTS.map((card, i) => {
                        const Icon = card.icon;
                        return (
                          <button
                            key={i}
                            type="button"
                            onClick={() => handleSendMessage(card.prompt, false)}
                            className="p-3 rounded-xl bg-white dark:bg-[#20201e] border border-stone-200/80 dark:border-stone-800 hover:border-amber-400/80 dark:hover:border-amber-400/60 active:scale-98 transition-all text-left group shadow-xs cursor-pointer hover:shadow-sm"
                          >
                            <div className="flex items-center gap-2 mb-1">
                              <Icon className="w-4 h-4 text-stone-400 group-hover:text-amber-500 transition-colors shrink-0" />
                              <span className="text-xs font-semibold text-stone-900 dark:text-stone-100">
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
                  )}
                </div>
              </div>

              {/* Centered Composer directly below suggestion cards */}
              <div className="w-full">
                <ChatComposer
                  onSendMessage={handleSendMessage}
                  onStopGeneration={handleStopGeneration}
                  isGenerating={isGenerating}
                  effort={effort}
                  onEffortChange={handleEffortChange}
                  activeCoreSkills={activeCoreSkills}
                  onToggleCoreSkill={handleToggleCoreSkill}
                  onClearCoreSkills={handleClearCoreSkills}
                  searchStatus={searchStatus}
                  initialPrompt={initialPrompt}
                  isCentered={true}
                  onOpenWidgetCreator={() => setIsWidgetCreatorOpen(true)}
                />
              </div>
            </div>
          ) : (
            /* Active Message Thread */
            <div className="pb-4">
              {activeConversation.messages.map((msg, index) => {
                const isLastAssistant =
                  msg.role === 'assistant' &&
                  index === activeConversation.messages.length - 1;

                return (
                  <MessageItem
                    key={msg.id}
                    message={msg}
                    isStreaming={isLastAssistant && isGenerating}
                    onRegenerate={handleRegenerate}
                    canRegenerate={isLastAssistant && !isGenerating}
                    onSendMessage={(prompt, coreSkillsOverride) =>
                      handleSendMessage(prompt, false, coreSkillsOverride)
                    }
                    globalShowWork={showWork}
                  />
                );
              })}
              <div ref={messagesEndRef} />
            </div>
          )}
        </div>

        {/* Pinned Bottom Composer when inside an active conversation */}
        {!isEmptyConversation && (
          <div className="shrink-0 bg-transparent">
            <ChatComposer
              onSendMessage={handleSendMessage}
              onStopGeneration={handleStopGeneration}
              isGenerating={isGenerating}
              effort={effort}
              onEffortChange={handleEffortChange}
              activeCoreSkills={activeCoreSkills}
              onToggleCoreSkill={handleToggleCoreSkill}
              onClearCoreSkills={handleClearCoreSkills}
              searchStatus={searchStatus}
              initialPrompt={initialPrompt}
              onOpenWidgetCreator={() => setIsWidgetCreatorOpen(true)}
            />
          </div>
        )}

        {/* Interactive Widget Creator Modal */}
        <WidgetCreatorModal
          isOpen={isWidgetCreatorOpen}
          onClose={() => setIsWidgetCreatorOpen(false)}
          onInsertPrompt={prompt => handleSendMessage(prompt, false)}
        />
      </div>
    </div>
  );
};
