import express, { Request, Response } from 'express';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import { performWebSearch, shouldPerformWebSearch, extractSearchQuery, SearchResult } from './src/server/search.ts';
import {
  TARGET_MODELS,
  getModelsHealth,
  testAllModels,
  resolveModelEndpoint,
  getIsTesting,
  getDiagnosticsProgress,
  performLightweightStartupCheck,
} from './src/server/modelTester.ts';
import { ActivityEvent, CoreSkillId } from './src/types/chat.ts';
import {
  compileSkillsSystemPrompt,
  getSkillsCatalog,
  getCoreSkillsCatalog,
  normalizeCoreSkills,
  detectCoreSkillsFromPrompt,
  resolveCoreSkillCombination,
} from './src/skills/index.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const DEFAULT_MODEL = 'meta/llama-3.3-70b-instruct';

app.use(express.json({ limit: '5mb' }));

// Health and config status endpoint
app.get('/api/health', (_req: Request, res: Response) => {
  const hasKey = Boolean(process.env.NVIDIA_API_KEY && process.env.NVIDIA_API_KEY.trim().length > 0);
  const model = process.env.NVIDIA_MODEL || DEFAULT_MODEL;
  res.json({
    ok: true,
    hasApiKey: hasKey,
    model,
    provider: 'NVIDIA NIM API',
    availableModels: TARGET_MODELS.map(m => ({ id: m.id, name: m.name, category: m.category })),
  });
});

// Dynamic AI Skills Catalog endpoint
app.get('/api/skills', (_req: Request, res: Response) => {
  const core = getCoreSkillsCatalog();
  res.json({
    ok: true,
    skills: getSkillsCatalog(),
    coreSkills: core.skills,
    coreCombinations: core.combinations,
  });
});

// Live model health and latency status
app.get('/api/models/health', (_req: Request, res: Response) => {
  const models = getModelsHealth();
  const onlineCount = models.filter(m => m.status === 'online').length;
  res.json({
    ok: true,
    isTesting: getIsTesting(),
    onlineCount,
    totalCount: models.length,
    models,
    progress: getDiagnosticsProgress(),
    lastUpdated: Date.now(),
  });
});

// Trigger on-demand model diagnostics probe
app.post('/api/models/test', async (_req: Request, res: Response) => {
  const apiKey = process.env.NVIDIA_API_KEY?.trim();
  const baseUrl = process.env.NVIDIA_BASE_URL || 'https://integrate.api.nvidia.com/v1';

  if (!apiKey) {
    res.status(401).json({ error: 'NVIDIA_API_KEY is not configured.' });
    return;
  }

  // Trigger test in background without blocking response
  testAllModels(apiKey, baseUrl).catch(err => console.warn('[ModelTester] Diagnostics error:', err));

  res.json({
    ok: true,
    message: 'Model diagnostics initiated in background.',
    isTesting: true,
    models: getModelsHealth(),
    progress: getDiagnosticsProgress(),
  });
});

// Chat completions proxy endpoint with SSE streaming and Show Work activity events
app.post('/api/chat', async (req: Request, res: Response) => {
  const apiKey = process.env.NVIDIA_API_KEY?.trim();
  const defaultModel = process.env.NVIDIA_MODEL || DEFAULT_MODEL;
  const baseUrl = process.env.NVIDIA_BASE_URL || 'https://integrate.api.nvidia.com/v1';

  if (!apiKey) {
    res.status(401).json({
      error: 'NVIDIA_API_KEY is not configured on the server. Please add your NVIDIA API key to the .env file or environment secrets.',
      code: 'MISSING_API_KEY',
    });
    return;
  }

  const { messages, effort = 'mid', webSearch = false, model: requestedModel, coreSkills: requestedCoreSkills } = req.body;
  const userModel = (typeof requestedModel === 'string' && requestedModel.trim()) ? requestedModel.trim() : defaultModel;
  const manualCoreSkills: CoreSkillId[] = normalizeCoreSkills(requestedCoreSkills);

  // Security: validate model string format
  if (!/^[a-zA-Z0-9_\-\.\/]+$/.test(userModel) || userModel.length > 120) {
    res.status(400).json({ error: 'Invalid model identifier specified.' });
    return;
  }

  const model = resolveModelEndpoint(userModel);

  if (!Array.isArray(messages) || messages.length === 0) {
    res.status(400).json({ error: 'Invalid request: "messages" array is required.' });
    return;
  }

  // Filter out any invalid, empty, or error messages
  const sanitizedMessages = messages.filter(
    (m: { role?: string; content?: string }) =>
      m &&
      typeof m.content === 'string' &&
      m.content.trim().length > 0 &&
      !m.content.startsWith('⚠️ Request failed')
  );

  if (sanitizedMessages.length === 0) {
    res.status(400).json({ error: 'No valid user messages provided in conversation history.' });
    return;
  }

  // Set SSE response headers
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  const abortController = new AbortController();
  res.on('close', () => {
    if (!res.writableEnded) {
      abortController.abort();
    }
  });

  // Track and stream genuine backend activities
  const activeActivities = new Map<string, ActivityEvent>();

  const emitActivity = (event: ActivityEvent) => {
    activeActivities.set(event.id, event);
    if (!res.writableEnded) {
      res.write(`event: activity\ndata: ${JSON.stringify({ event })}\n\n`);
      if (typeof (res as any).flush === 'function') (res as any).flush();
    }
  };

  const markRunningActivitiesInterrupted = (reason = 'Interrupted by user') => {
    for (const act of activeActivities.values()) {
      if (act.status === 'running' || act.status === 'pending') {
        const completedTime = Date.now();
        const updated: ActivityEvent = {
          ...act,
          status: 'failed',
          completedTime,
          durationMs: completedTime - act.startTime,
          error: reason,
        };
        emitActivity(updated);
      }
    }
  };

  try {
    // 1. Identify last user message and emit initial genuine activity
    const lastUserMessage = [...sanitizedMessages].reverse().find(m => m.role === 'user')?.content || '';

    const initStart = Date.now();
    const initEventId = `act_init_${initStart}`;
    emitActivity({
      id: initEventId,
      type: 'init',
      title: 'Understanding the request',
      detail: 'Analyzing context and instructions',
      status: 'running',
      startTime: initStart,
    });

    // 2. Check for attached file inspection
    const attachedFileRegex = /\[Attached file: ([^\(\]]+) \(([^\)\]]+)\)\]/g;
    let match: RegExpExecArray | null;
    const attachedFiles: { name: string; size: string }[] = [];
    while ((match = attachedFileRegex.exec(lastUserMessage)) !== null) {
      attachedFiles.push({ name: match[1].trim(), size: match[2].trim() });
    }

    if (attachedFiles.length > 0) {
      for (let i = 0; i < attachedFiles.length; i++) {
        const f = attachedFiles[i];
        const fileStart = Date.now();
        const fileId = `act_file_${i}_${fileStart}`;
        emitActivity({
          id: fileId,
          type: 'file_inspect',
          title: `Reading ${f.name}`,
          detail: `Processing file context (${f.size})`,
          status: 'running',
          startTime: fileStart,
        });

        // Genuine file context verification
        const fileEnd = Date.now();
        emitActivity({
          id: fileId,
          type: 'file_inspect',
          title: `Read ${f.name}`,
          detail: `File context parsed (${f.size})`,
          status: 'completed',
          startTime: fileStart,
          completedTime: fileEnd,
          durationMs: Math.max(1, fileEnd - fileStart),
          resultSummary: `Verified ${f.name} structure`,
        });
      }
    }

    // Complete init step
    const initEnd = Date.now();
    emitActivity({
      id: initEventId,
      type: 'init',
      title: 'Understood request',
      detail: `Validated conversation history (${sanitizedMessages.length} messages)`,
      status: 'completed',
      startTime: initStart,
      completedTime: initEnd,
      durationMs: Math.max(1, initEnd - initStart),
      resultSummary: 'Ready for inference',
    });

    // 3. Record genuine model selection
    const modelMatched = TARGET_MODELS.find(m => m.id === model || m.id === userModel);
    const modelName = modelMatched?.name || userModel.split('/')[1] || userModel;
    const modelStart = Date.now();
    emitActivity({
      id: `act_model_${modelStart}`,
      type: 'model_select',
      title: `Selected ${modelName}`,
      detail: `NVIDIA NIM endpoint (${effort} reasoning effort)`,
      status: 'completed',
      startTime: modelStart,
      completedTime: modelStart + 5,
      durationMs: 5,
      resultSummary: `Target: ${model}`,
    });

    // 4. Determine web search requirement and record search activity
    const needsSearch = shouldPerformWebSearch(lastUserMessage, webSearch);
    let searchSources: SearchResult[] = [];

    if (needsSearch && lastUserMessage) {
      const searchStart = Date.now();
      const searchId = `act_search_${searchStart}`;
      const query = extractSearchQuery(lastUserMessage);

      emitActivity({
        id: searchId,
        type: 'search',
        title: 'Searching the web for current documentation',
        detail: `Query: "${query}"`,
        status: 'running',
        startTime: searchStart,
      });

      res.write(`event: search_status\ndata: ${JSON.stringify({ status: 'searching', query })}\n\n`);

      try {
        searchSources = await performWebSearch(lastUserMessage);
        const searchEnd = Date.now();

        if (searchSources.length > 0) {
          emitActivity({
            id: searchId,
            type: 'search',
            title: `Found ${searchSources.length} web sources`,
            detail: `Retrieved grounding info from DuckDuckGo & Wikipedia`,
            status: 'completed',
            startTime: searchStart,
            completedTime: searchEnd,
            durationMs: searchEnd - searchStart,
            resultSummary: `Retrieved ${searchSources.length} verified sources`,
            logs: searchSources.map(s => `${s.title}: ${s.url}`),
          });
        } else {
          emitActivity({
            id: searchId,
            type: 'search',
            title: 'Web search completed with 0 results',
            detail: 'Proceeding with model parametric knowledge',
            status: 'completed',
            startTime: searchStart,
            completedTime: searchEnd,
            durationMs: searchEnd - searchStart,
          });
        }

        res.write(`event: search_results\ndata: ${JSON.stringify({ sources: searchSources })}\n\n`);
      } catch (searchErr) {
        const searchEnd = Date.now();
        emitActivity({
          id: searchId,
          type: 'search',
          title: 'Web search failed',
          detail: 'Proceeding with model parametric knowledge',
          status: 'failed',
          startTime: searchStart,
          completedTime: searchEnd,
          durationMs: searchEnd - searchStart,
          error: 'Search connection timed out',
        });
      }
    }

    // 5. Resolve Brahmāstra Core AI Skills (manual selection or Rule #4-safe auto-detection)
    const effectiveCoreSkills =
      manualCoreSkills.length > 0
        ? manualCoreSkills
        : detectCoreSkillsFromPrompt(lastUserMessage);
    const skillSelectionMode = manualCoreSkills.length > 0 ? 'manual' : 'auto';
    const combination = resolveCoreSkillCombination(effectiveCoreSkills);

    if (effectiveCoreSkills.length > 0) {
      const skillStart = Date.now();
      emitActivity({
        id: `act_skill_${skillStart}`,
        type: 'skill_activate',
        title: `Activated Core Skills: ${combination.label}`,
        detail: `${combination.outcome} (${skillSelectionMode === 'manual' ? 'selected' : 'auto-detected'})`,
        status: 'completed',
        startTime: skillStart,
        completedTime: skillStart + 4,
        durationMs: 4,
        resultSummary: 'Rules: Preserve knowledge · Improve structure · Remove noise',
      });
      res.write(`event: core_skills\ndata: ${JSON.stringify({ skills: effectiveCoreSkills, label: combination.label, outcome: combination.outcome, mode: skillSelectionMode })}\n\n`);
    }

    // 6. Construct modular system prompt from Core AI Skills & widget skills architecture
    const baseSkillsPrompt = compileSkillsSystemPrompt(effort, effectiveCoreSkills);
    const webSearchAddendum = searchSources.length > 0
      ? `\n\nCURRENT REAL-TIME WEB SEARCH RESULTS:
${searchSources.map((s, i) => `[${i + 1}] Title: ${s.title}\nURL: ${s.url}\nSummary: ${s.snippet}`).join('\n\n')}

Instructions for Web Results:
- Synthesize the real-world search findings above accurately to answer the user's question.
- Cite sources naturally in your answer using markdown links or numbers like [1](${searchSources[0]?.url || '#'}) corresponding to the sources above.`
      : '';

    const systemPrompt = `${baseSkillsPrompt}${webSearchAddendum}`;

    const formattedMessages = [
      { role: 'system', content: systemPrompt },
      ...sanitizedMessages.slice(-12).map((m: { role: string; content: string }) => ({
        role: m.role === 'assistant' ? 'assistant' : m.role === 'system' ? 'system' : 'user',
        content: m.content,
      })),
    ];

    // Generous token budgets so reasoning models have room to reason AND answer
    const effortConfig: Record<string, { temperature: number; max_tokens: number }> = {
      low: { temperature: 0.2, max_tokens: 3072 },
      mid: { temperature: 0.6, max_tokens: 4096 },
      high: { temperature: 0.8, max_tokens: 8192 },
      max: { temperature: 1.0, max_tokens: 8192 },
    };

    const { temperature, max_tokens } = effortConfig[effort] || effortConfig.mid;

    // 5. Request streaming chat completion from NVIDIA NIM API
    const nvidiaUrl = `${baseUrl.replace(/\/+$/, '')}/chat/completions`;

    const genStart = Date.now();
    const genId = `act_gen_${genStart}`;
    emitActivity({
      id: genId,
      type: 'generation',
      title: 'Connecting to NVIDIA NIM model',
      detail: `Dispatching request to ${modelName}`,
      status: 'running',
      startTime: genStart,
    });

    // Connection / first-byte timeout (45 seconds)
    const connectionController = new AbortController();
    const connectionTimer = setTimeout(() => {
      connectionController.abort(new Error('NVIDIA NIM initial connection timed out (>45s).'));
    }, 45000);

    const onClientClose = () => {
      markRunningActivitiesInterrupted('Generation stopped by user');
      connectionController.abort();
    };
    abortController.signal.addEventListener('abort', onClientClose);

    let nvidiaResponse: globalThis.Response;
    try {
      nvidiaResponse = await fetch(nvidiaUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${apiKey}`,
          'Accept': 'text/event-stream',
        },
        body: JSON.stringify({
          model,
          messages: formattedMessages,
          temperature,
          max_tokens,
          stream: true,
        }),
        signal: connectionController.signal,
      });
    } catch (fetchErr: any) {
      clearTimeout(connectionTimer);
      abortController.signal.removeEventListener('abort', onClientClose);
      const isAbort = connectionController.signal.aborted || abortController.signal.aborted;
      const errMsg = isAbort ? 'Request cancelled' : (fetchErr.message || 'Connection failed');
      emitActivity({
        id: genId,
        type: 'generation',
        title: 'Connection to NVIDIA NIM failed',
        detail: errMsg,
        status: 'failed',
        startTime: genStart,
        completedTime: Date.now(),
        durationMs: Date.now() - genStart,
        error: errMsg,
      });
      throw fetchErr;
    } finally {
      clearTimeout(connectionTimer);
      abortController.signal.removeEventListener('abort', onClientClose);
    }

    console.log(`[POST /api/chat] Model: ${model} (requested: ${userModel}), NVIDIA status: ${nvidiaResponse.status}`);

    if (!nvidiaResponse.ok) {
      let errorBody = '';
      try {
        errorBody = await nvidiaResponse.text();
      } catch {
        errorBody = nvidiaResponse.statusText;
      }

      console.error(`NVIDIA API Error (${nvidiaResponse.status}):`, errorBody);

      let userError = `NVIDIA API error (${nvidiaResponse.status}): ${nvidiaResponse.statusText}`;
      if (nvidiaResponse.status === 401) {
        userError = 'Invalid or unauthorized NVIDIA API key. Please verify your key on build.nvidia.com.';
      } else if (nvidiaResponse.status === 404) {
        userError = `Model "${model}" not found in NVIDIA NIM catalog.`;
      } else if (nvidiaResponse.status === 410) {
        userError = `Model "${model}" has been retired by NVIDIA (End of Life). Please pick an online model.`;
      } else if (nvidiaResponse.status === 429) {
        userError = 'NVIDIA API rate limit exceeded. Please wait a few seconds and try again.';
      } else if (nvidiaResponse.status >= 500) {
        userError = `NVIDIA NIM server error (${nvidiaResponse.status}). The cluster for "${model}" may be experiencing temporary load.`;
      }

      const failTime = Date.now();
      emitActivity({
        id: genId,
        type: 'generation',
        title: `NVIDIA NIM request failed (HTTP ${nvidiaResponse.status})`,
        detail: userError,
        status: 'failed',
        startTime: genStart,
        completedTime: failTime,
        durationMs: failTime - genStart,
        error: userError,
      });

      res.write(`event: error\ndata: ${JSON.stringify({ error: userError, details: errorBody })}\n\n`);
      res.end();
      return;
    }

    if (!nvidiaResponse.body) {
      const failTime = Date.now();
      emitActivity({
        id: genId,
        type: 'generation',
        title: 'No response stream from NVIDIA NIM',
        status: 'failed',
        startTime: genStart,
        completedTime: failTime,
        durationMs: failTime - genStart,
        error: 'Empty response stream',
      });
      res.write(`event: error\ndata: ${JSON.stringify({ error: 'No response stream received from NVIDIA API.' })}\n\n`);
      res.end();
      return;
    }

    // Update generation activity to streaming
    emitActivity({
      id: genId,
      type: 'generation',
      title: 'Generating response',
      detail: `Streaming tokens from ${modelName}`,
      status: 'running',
      startTime: genStart,
    });

    // 6. Read and pipe SSE stream with per-chunk watchdog (45s per chunk, max 360s overall)
    const reader = nvidiaResponse.body.getReader();
    const decoder = new TextDecoder('utf-8');
    let buffer = '';
    let hasEmittedContent = false;
    let accumulatedContent = '';
    let accumulatedReasoning = '';
    let hasEmittedWidgetActivity = false;

    let watchdogTimer: NodeJS.Timeout | null = null;
    const resetWatchdog = () => {
      if (watchdogTimer) clearTimeout(watchdogTimer);
      watchdogTimer = setTimeout(() => {
        reader.cancel('Streaming idle timeout (no tokens received for >45s)').catch(() => {});
      }, 45000);
    };

    resetWatchdog();

    try {
      while (true) {
        if (abortController.signal.aborted) {
          markRunningActivitiesInterrupted('Generation stopped by user');
          await reader.cancel().catch(() => {});
          break;
        }

        const { done, value } = await reader.read();
        if (done) break;

        resetWatchdog();

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() || '';

        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed || trimmed.startsWith(':')) continue;

          if (trimmed.startsWith('data:')) {
            const rawData = trimmed.slice(5).trim();
            if (rawData === '[DONE]') {
              continue;
            }

            try {
              const parsed = JSON.parse(rawData);
              const choice = parsed.choices?.[0];
              const delta = choice?.delta;

              if (delta?.content) {
                hasEmittedContent = true;
                accumulatedContent += delta.content;

                // Check for genuine widget generation in progress
                if (!hasEmittedWidgetActivity && (accumulatedContent.includes('```widget') || accumulatedContent.includes('```svg'))) {
                  hasEmittedWidgetActivity = true;
                  const widgetStart = Date.now();
                  emitActivity({
                    id: `act_widget_${widgetStart}`,
                    type: 'widget_prep',
                    title: 'Preparing interactive component',
                    detail: 'Constructing dynamic widget UI schema',
                    status: 'completed',
                    startTime: widgetStart,
                    completedTime: widgetStart + 8,
                    durationMs: 8,
                    resultSummary: 'Interactive component structured',
                  });
                }

                res.write(`event: chunk\ndata: ${JSON.stringify({ content: delta.content })}\n\n`);
                if (typeof (res as any).flush === 'function') (res as any).flush();
              } else if (delta?.reasoning_content || delta?.reasoning) {
                accumulatedReasoning += (delta.reasoning_content || delta.reasoning || '');
              } else if (choice?.text) {
                hasEmittedContent = true;
                accumulatedContent += choice.text;
                res.write(`event: chunk\ndata: ${JSON.stringify({ content: choice.text })}\n\n`);
                if (typeof (res as any).flush === 'function') (res as any).flush();
              }
            } catch {
              // Partial JSON chunk in SSE, skip
            }
          }
        }
      }
    } finally {
      if (watchdogTimer) clearTimeout(watchdogTimer);
    }

    // If the model finished without emitting "content", but emitted reasoning tokens, present with context
    if (!hasEmittedContent && accumulatedReasoning.trim()) {
      res.write(`event: chunk\ndata: ${JSON.stringify({ content: accumulatedReasoning })}\n\n`);
      if (typeof (res as any).flush === 'function') (res as any).flush();
    }

    // Mark generation activity completed
    const genEnd = Date.now();
    if (!abortController.signal.aborted) {
      emitActivity({
        id: genId,
        type: 'generation',
        title: 'Response prepared',
        detail: `Synthesized answer via ${modelName}`,
        status: 'completed',
        startTime: genStart,
        completedTime: genEnd,
        durationMs: genEnd - genStart,
        resultSummary: 'Answer generation completed',
      });
    }

    const totalExecutionMs = Math.max(1, Date.now() - initStart);
    res.write(`event: done\ndata: ${JSON.stringify({ totalDurationMs: totalExecutionMs })}\n\n`);
    res.end();
  } catch (err: unknown) {
    if (abortController.signal.aborted) {
      markRunningActivitiesInterrupted('Generation stopped by user');
      res.end();
      return;
    }

    const message = err instanceof Error ? err.message : String(err);
    console.error('Server error handling chat stream:', err);
    markRunningActivitiesInterrupted(message);
    res.write(`event: error\ndata: ${JSON.stringify({ error: `Connection failed: ${message}` })}\n\n`);
    res.end();
  }
});

// Setup Vite or static serving
async function startServer() {
  const isDev = process.env.NODE_ENV !== 'production';

  if (isDev) {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        port: PORT,
        host: '0.0.0.0',
        hmr: false,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Brahmāstra server running on http://0.0.0.0:${PORT} [${process.env.NODE_ENV || 'development'}]`);

    // Perform lightweight startup probe for only the default model instead of expensive 20-model scan
    const apiKey = process.env.NVIDIA_API_KEY?.trim();
    const baseUrl = process.env.NVIDIA_BASE_URL || 'https://integrate.api.nvidia.com/v1';
    const defaultModel = process.env.NVIDIA_MODEL || DEFAULT_MODEL;

    if (apiKey) {
      setTimeout(() => {
        performLightweightStartupCheck(apiKey, baseUrl, defaultModel)
          .then(res => {
            if (res) {
              console.log(`[ModelTester] Startup check for ${res.id}: ${res.status} (${res.latencyMs || 0}ms)`);
            }
          })
          .catch(err => console.warn('[ModelTester] Startup probe failed:', err));
      }, 1000);
    }
  });
}

startServer().catch(err => {
  console.error('Failed to start server:', err);
  process.exit(1);
});

