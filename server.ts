import express, { Request, Response } from 'express';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import { SearchSource, ActivityEvent, EffortLevel, AttachedFilePayload } from './src/types/chat.ts';
import {
  TARGET_MODELS,
  getModelsHealth,
  testAllModels,
  retrySingleModel,
  resolveModelEndpoint,
  isSupportedModelId,
  getIsTesting,
  getDiagnosticsProgress,
  performLightweightStartupCheck,
  syncCatalogAvailabilityFromEndpoint,
} from './src/server/modelTester.ts';
import {
  DEFAULT_MODEL_ID,
  getCatalogModel,
  getEffectiveRequestParams,
} from './src/lib/models/catalog.ts';
import {
  compileSkillsSystemPrompt,
  getSkillsCatalog,
} from './src/skills/index.ts';
import { requireFirebaseAuth, AuthenticatedRequest } from './src/server/auth.ts';
import { SlidingWindowRateLimiter, createRateLimitMiddleware } from './src/server/rateLimit.ts';
import { detectAssistantCapability } from './src/assistant/capabilities.ts';
import { buildConversationContext, ContextMessageInput } from './src/assistant/context.ts';
import {
  evaluateDeterministicExpression,
  extractCalculatorExpression,
  inspectAttachedFilesBatch,
} from './src/server/tools.ts';
import { validateServerAttachments } from './src/lib/fileUpload.ts';
import { parseUploadedFilesBatch } from './src/server/fileExpert.ts';
import {
  buildAiToolSystemPrompt,
  buildAiToolUserPrompt,
  resolveAiToolResponse,
} from './src/lib/builder/aiPrompt.ts';
import { validateAndNormalizeToolDocument } from './src/lib/builder/validator.ts';
import { SSE_KEEPALIVE_INTERVAL_MS } from './src/lib/streamConfig.ts';
import { runNvidiaChatWithWebTool } from './src/server/nvidiaWebLoop.ts';
import { shouldCreateTaskPlan, createTaskExecutionPlan } from './src/server/taskPlanner.ts';
import { executeTaskPlan } from './src/server/taskExecutor.ts';
import {
  compactTaskPlanForPersistence,
  isAllowedTaskTool,
  prepareTaskPlanForResume,
  TaskPlan,
} from './src/lib/tasks/types.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const DEFAULT_MODEL = DEFAULT_MODEL_ID;

app.use(express.json({ limit: '10mb' }));

// Per-user/IP sliding-window rate limiters
const chatRateLimiter = new SlidingWindowRateLimiter(60_000, 20);
const fileInspectRateLimiter = new SlidingWindowRateLimiter(60_000, 30);
const diagnosticsRateLimiter = new SlidingWindowRateLimiter(60_000, 4);
const singleModelProbeRateLimiter = new SlidingWindowRateLimiter(60_000, 15);

const ALLOWED_EFFORTS = new Set<EffortLevel>(['low', 'mid', 'high', 'max']);

// Public health and non-sensitive capability metadata endpoint
app.get('/api/health', (_req: Request, res: Response) => {
  const hasKey = Boolean(process.env.NVIDIA_API_KEY && process.env.NVIDIA_API_KEY.trim().length > 0);
  const model = process.env.NVIDIA_MODEL || DEFAULT_MODEL;
  res.json({
    ok: true,
    hasApiKey: hasKey,
    model,
    provider: 'NVIDIA NIM API',
    availableModels: TARGET_MODELS.map(m => ({
      id: m.id,
      name: m.name,
      publisher: m.publisher,
      tier: m.tier,
      category: m.category,
    })),
  });
});

// Dynamic AI Skills Catalog endpoint
app.get('/api/skills', (_req: Request, res: Response) => {
  res.json({
    ok: true,
    skills: getSkillsCatalog(),
  });
});

// Protected: Live model health and latency status
app.get('/api/models/health', requireFirebaseAuth, (_req: AuthenticatedRequest, res: Response) => {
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

// Protected + rate-limited: Trigger on-demand model diagnostics probe
app.post(
  '/api/models/test',
  requireFirebaseAuth,
  createRateLimitMiddleware(diagnosticsRateLimiter, 'Too many diagnostics runs.'),
  async (_req: AuthenticatedRequest, res: Response) => {
    const apiKey = process.env.NVIDIA_API_KEY?.trim();
    const baseUrl = process.env.NVIDIA_BASE_URL || 'https://integrate.api.nvidia.com/v1';

    if (!apiKey) {
      res.status(401).json({ error: 'NVIDIA_API_KEY is not configured.' });
      return;
    }

    testAllModels(apiKey, baseUrl).catch(err => console.warn('[ModelTester] Diagnostics error:', err));

    res.json({
      ok: true,
      message: 'Model diagnostics initiated in background.',
      isTesting: true,
      models: getModelsHealth(),
      progress: getDiagnosticsProgress(),
    });
  }
);

// Protected + rate-limited: Retry live probe for a single catalog model
app.post(
  '/api/models/probe',
  requireFirebaseAuth,
  createRateLimitMiddleware(singleModelProbeRateLimiter, 'Too many single-model probes.'),
  async (req: AuthenticatedRequest, res: Response) => {
    const rawModelId = typeof req.body?.modelId === 'string' ? req.body.modelId.trim() : '';
    if (!rawModelId || !isSupportedModelId(rawModelId)) {
      res.status(400).json({ error: 'Unsupported or invalid model ID.' });
      return;
    }

    if (getIsTesting()) {
      res.status(409).json({
        error: 'A full model diagnostics run is already in progress.',
        isTesting: true,
        progress: getDiagnosticsProgress(),
      });
      return;
    }

    const apiKey = process.env.NVIDIA_API_KEY?.trim();
    const baseUrl = process.env.NVIDIA_BASE_URL || 'https://integrate.api.nvidia.com/v1';
    if (!apiKey) {
      res.status(401).json({ error: 'NVIDIA_API_KEY is not configured.' });
      return;
    }

    const result = await retrySingleModel(rawModelId, apiKey, baseUrl);
    if (!result) {
      res.status(404).json({ error: 'Model not found in catalog.' });
      return;
    }

    const models = getModelsHealth();
    res.json({
      ok: true,
      model: result,
      models,
      onlineCount: models.filter(m => m.status === 'online').length,
      totalCount: models.length,
      progress: getDiagnosticsProgress(),
    });
  }
);

// Protected + rate-limited: Server-side File Expert extraction & security inspection
app.post(
  '/api/files/inspect',
  requireFirebaseAuth,
  createRateLimitMiddleware(fileInspectRateLimiter, 'File inspection rate limit reached.'),
  async (req: AuthenticatedRequest, res: Response) => {
    const rawFiles = req.body?.files;
    if (!Array.isArray(rawFiles) || rawFiles.length === 0) {
      res.status(400).json({ error: 'No files were provided for inspection.' });
      return;
    }

    try {
      const result = await parseUploadedFilesBatch(rawFiles);
      if (result.files.length === 0) {
        res.status(422).json({
          ok: false,
          error: result.errors[0] || 'Could not extract readable content from the uploaded file.',
          errors: result.errors,
          warnings: result.warnings,
        });
        return;
      }

      res.json({
        ok: true,
        files: result.files,
        errors: result.errors,
        warnings: result.warnings,
      });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      res.status(422).json({
        ok: false,
        error: message || 'File inspection failed.',
      });
    }
  }
);

// Protected + rate-limited: Chat completions proxy endpoint with SSE streaming, tools & Show Work
app.post(
  '/api/chat',
  requireFirebaseAuth,
  createRateLimitMiddleware(chatRateLimiter, 'Chat rate limit reached.'),
  async (req: AuthenticatedRequest, res: Response) => {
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

    const {
      messages,
      effort: rawEffort = 'mid',
      webSearch = false,
      model: requestedModel,
      attachments: rawAttachments,
      conversationId: rawConversationId,
      messageId: rawMessageId,
    } = req.body || {};

    const safeConversationId =
      typeof rawConversationId === 'string' && rawConversationId.trim().length > 0 && rawConversationId.trim().length <= 128
        ? rawConversationId.trim()
        : undefined;
    const safeMessageId =
      typeof rawMessageId === 'string' && rawMessageId.trim().length > 0 && rawMessageId.trim().length <= 128
        ? rawMessageId.trim()
        : undefined;

    const effort: EffortLevel = ALLOWED_EFFORTS.has(rawEffort) ? rawEffort : 'mid';
    const userModel = typeof requestedModel === 'string' && requestedModel.trim()
      ? requestedModel.trim()
      : defaultModel;

    // Security: strict model catalog allowlist + character validation
    if (!/^[a-zA-Z0-9_\-\.\/]+$/.test(userModel) || userModel.length > 120 || !isSupportedModelId(userModel)) {
      res.status(400).json({
        error: 'Unsupported or invalid model identifier specified. Please choose a model from the Brahmāstra catalog.',
      });
      return;
    }

    const model = resolveModelEndpoint(userModel);

    if (!Array.isArray(messages) || messages.length === 0 || messages.length > 100) {
      res.status(400).json({ error: 'Invalid request: "messages" must be an array with 1 to 100 entries.' });
      return;
    }

    // Security: strictly whitelist 'user' and 'assistant' roles from client (reject/ignore client 'system' injection)
    const sanitizedMessages: ContextMessageInput[] = [];
    for (const m of messages) {
      if (!m || typeof m !== 'object') continue;
      const role = m.role === 'assistant' ? 'assistant' : m.role === 'user' ? 'user' : null;
      if (!role || typeof m.content !== 'string') continue;

      const trimmed = m.content.trim();
      if (!trimmed || trimmed.length > 50_000 || trimmed.startsWith('⚠️ Request failed')) {
        continue;
      }

      const historicalAttachments = Array.isArray(m.attachments)
        ? validateServerAttachments(m.attachments).valid
        : undefined;

      sanitizedMessages.push({
        role,
        content: trimmed,
        ...(historicalAttachments && historicalAttachments.length > 0
          ? { attachments: historicalAttachments }
          : {}),
      });
    }

    if (sanitizedMessages.length === 0 || !sanitizedMessages.some(m => m.role === 'user')) {
      res.status(400).json({ error: 'No valid user messages provided in conversation history.' });
      return;
    }

    // Validate explicit uploaded attachments before opening SSE stream
    const hasIncomingAttachments = Array.isArray(rawAttachments) && rawAttachments.length > 0;
    const hasRawBinaryIncoming =
      hasIncomingAttachments &&
      rawAttachments.some(
        (a: unknown) => Boolean(a && typeof a === 'object' && typeof (a as any).base64Data === 'string')
      );

    let validatedIncomingAttachments: AttachedFilePayload[] = [];
    let incomingAttachmentErrors: string[] = [];
    if (hasIncomingAttachments) {
      if (hasRawBinaryIncoming) {
        const parsedBatch = await parseUploadedFilesBatch(rawAttachments);
        validatedIncomingAttachments = parsedBatch.files;
        incomingAttachmentErrors = [...parsedBatch.errors, ...parsedBatch.warnings];
      } else {
        const validated = validateServerAttachments(rawAttachments);
        validatedIncomingAttachments = validated.valid;
        incomingAttachmentErrors = validated.errors;
      }
    }

    if (hasIncomingAttachments && validatedIncomingAttachments.length === 0) {
      res.status(400).json({
        error: incomingAttachmentErrors[0] || 'Uploaded file(s) could not be read or validated.',
        code: 'INVALID_ATTACHMENTS',
      });
      return;
    }

    const hasHistoricalAttachments = sanitizedMessages.some(
      m => Array.isArray(m.attachments) && m.attachments.length > 0
    );

    // Set SSE response headers
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const abortController = new AbortController();
    let keepaliveTimer: NodeJS.Timeout | null = setInterval(() => {
      if (!res.writableEnded && !abortController.signal.aborted) {
        res.write(': keepalive\n\n');
        if (typeof (res as any).flush === 'function') (res as any).flush();
      }
    }, SSE_KEEPALIVE_INTERVAL_MS);

    res.on('close', () => {
      if (keepaliveTimer) {
        clearInterval(keepaliveTimer);
        keepaliveTimer = null;
      }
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
            durationMs: Math.max(1, completedTime - act.startTime),
            error: reason,
          };
          emitActivity(updated);
        }
      }
    };

    const initStart = Date.now();
    const initEventId = `act_init_${initStart}`;

    try {
      const lastUserMessage = [...sanitizedMessages].reverse().find(m => m.role === 'user')?.content || '';

      emitActivity({
        id: initEventId,
        type: 'init',
        title: 'Understanding the request',
        detail: 'Analyzing prompt, history, and tool needs',
        status: 'running',
        startTime: initStart,
      });

      // 1. Route assistant capability (Web Search is strictly controlled by the composer toggle)
      const isWebSearchEnabled = webSearch === true;
      const capabilityStart = Date.now();
      const capability = detectAssistantCapability({
        message: lastUserMessage,
        webSearchToggle: isWebSearchEnabled,
        hasAttachments: validatedIncomingAttachments.length > 0,
        hasHistoricalAttachments,
      });
      const capabilityEnd = Date.now();
      emitActivity({
        id: `act_cap_${capabilityStart}`,
        type: 'capability_route',
        title: `Capability: ${capability.label}`,
        detail: capability.suggestedTools.length > 0
          ? `Active tools: ${capability.suggestedTools.join(', ')}`
          : 'Direct assistant reasoning',
        status: 'completed',
        startTime: capabilityStart,
        completedTime: capabilityEnd,
        durationMs: Math.max(1, capabilityEnd - capabilityStart),
      });

      // 2. Real uploaded file inspection via File Expert tool
      let fileToolAddendum = '';
      if (hasIncomingAttachments) {
        const readStart = Date.now();
        const readEventId = `act_file_read_${readStart}`;
        emitActivity({
          id: readEventId,
          type: 'file_inspect',
          title: 'Reading uploaded files',
          detail: `Validating ${rawAttachments.length} attachment${rawAttachments.length === 1 ? '' : 's'}`,
          status: 'running',
          startTime: readStart,
        });

        const inspectResult = await inspectAttachedFilesBatch(
          hasRawBinaryIncoming ? rawAttachments : validatedIncomingAttachments,
          lastUserMessage
        );
        const readEnd = Date.now();

        if (inspectResult.ok) {
          emitActivity({
            id: readEventId,
            type: 'file_inspect',
            toolName: 'file',
            title: `Extracted ${inspectResult.data.files.length} uploaded file${inspectResult.data.files.length === 1 ? '' : 's'}`,
            detail: inspectResult.data.summaries.map(s => s.name).join(', '),
            status: 'completed',
            startTime: readStart,
            completedTime: readEnd,
            durationMs: Math.max(1, readEnd - readStart),
            resultSummary: 'Verified signatures and extracted structured sections',
          });

          for (let i = 0; i < inspectResult.data.summaries.length; i++) {
            const summary = inspectResult.data.summaries[i];
            const fStart = Date.now();
            const isSheet = summary.extension === '.xlsx' || summary.extension === '.csv';
            const stepTitle = summary.extension === '.pdf'
              ? `Extracted PDF pages (${summary.name})`
              : summary.extension === '.docx'
              ? `Extracted Word structure (${summary.name})`
              : summary.extension === '.pptx'
              ? `Extracted slide deck (${summary.name})`
              : isSheet
              ? `Analysed spreadsheet data (${summary.name})`
              : `Indexed file lines (${summary.name})`;

            emitActivity({
              id: `act_file_${i}_${fStart}`,
              type: 'file_inspect',
              title: stepTitle,
              detail: summary.summary,
              status: 'completed',
              startTime: fStart,
              completedTime: fStart + Math.max(1, inspectResult.durationMs),
              durationMs: Math.max(1, inspectResult.durationMs),
              resultSummary: summary.partialNote
                ? summary.partialNote
                : summary.statsSummary
                ? summary.statsSummary
                : summary.truncated
                ? 'Extracted bounded content with chunk index'
                : 'Full structured content ready',
            });
          }

          if (inspectResult.data.files.length >= 2) {
            const cmpTime = Date.now();
            emitActivity({
              id: `act_file_cmp_${cmpTime}`,
              type: 'file_inspect',
              title: 'Comparing uploaded files',
              detail: inspectResult.data.files.map(f => f.name).join(' vs '),
              status: 'completed',
              startTime: cmpTime,
              completedTime: cmpTime + 1,
              durationMs: 1,
              resultSummary: `${inspectResult.data.files.length} sources prepared for cross-file comparison`,
            });
          }

          for (let i = 0; i < inspectResult.data.warnings.length; i++) {
            const warn = inspectResult.data.warnings[i];
            const wTime = Date.now();
            emitActivity({
              id: `act_file_warn_${i}_${wTime}`,
              type: 'file_inspect',
              title: 'Skipped invalid attachment or security warning',
              detail: warn,
              status: 'failed',
              startTime: wTime,
              completedTime: wTime + 1,
              durationMs: 1,
              error: warn,
            });
          }
        } else {
          emitActivity({
            id: readEventId,
            type: 'file_inspect',
            title: 'File extraction failed',
            detail: inspectResult.error || 'Could not process uploaded files',
            status: 'failed',
            startTime: readStart,
            completedTime: readEnd,
            durationMs: Math.max(1, readEnd - readStart),
            error: inspectResult.error,
          });
        }
      }

      // 3. Deterministic math fast-path (supplements code_executor when expression is directly solvable)
      let calculatorAddendum = '';
      if (capability.primary === 'calculations_tools' || capability.suggestedTools.includes('code_executor')) {
        const expr = extractCalculatorExpression(lastUserMessage);
        if (expr) {
          const calcStart = Date.now();
          const calcId = `act_calc_${calcStart}`;
          const calcResult = evaluateDeterministicExpression(expr);
          const calcEnd = Date.now();

          if (calcResult.ok && calcResult.formatted) {
            emitActivity({
              id: calcId,
              type: 'tool_call',
              title: 'Evaluated calculation',
              detail: `${calcResult.expression} = ${calcResult.formatted}`,
              status: 'completed',
              startTime: calcStart,
              completedTime: calcEnd,
              durationMs: Math.max(1, calcEnd - calcStart),
              resultSummary: `Verified numeric result: ${calcResult.formatted}`,
            });
            calculatorAddendum = `\n\nVERIFIED ARITHMETIC PRE-CHECK:\nExpression: ${calcResult.expression}\nExact Result: ${calcResult.formatted}`;
          }
        }
      }

      // 4. Build smart conversation context (preserving multi-turn files for follow-ups & comparison)
      const builtContext = buildConversationContext(sanitizedMessages, validatedIncomingAttachments);

      if (!hasIncomingAttachments && builtContext.activeFiles.length >= 2) {
        const cmpHistTime = Date.now();
        emitActivity({
          id: `act_file_hist_cmp_${cmpHistTime}`,
          type: 'file_inspect',
          title: 'Comparing conversation files',
          detail: builtContext.activeFiles.map(f => f.name).join(' vs '),
          status: 'completed',
          startTime: cmpHistTime,
          completedTime: cmpHistTime + 1,
          durationMs: 1,
          resultSummary: 'Retained multi-turn file context for comparison',
        });
      }

      const initEnd = Date.now();
      emitActivity({
        id: initEventId,
        type: 'init',
        title: 'Context prepared',
        detail: builtContext.summarizedTurns > 0
          ? `Prepared ${builtContext.messages.length} context messages (${builtContext.summarizedTurns} earlier turns summarized)`
          : `Validated conversation history (${sanitizedMessages.length} messages)`,
        status: 'completed',
        startTime: initStart,
        completedTime: initEnd,
        durationMs: Math.max(1, initEnd - initStart),
        resultSummary: 'Ready for inference',
      });

      // 5. Record genuine model selection
      const catalogModel = getCatalogModel(model);
      const modelMatched = TARGET_MODELS.find(m => m.id === model || m.id === userModel);
      const modelName = modelMatched?.name || userModel.split('/')[1] || userModel;
      const modelPublisher = modelMatched?.publisher || 'NVIDIA NIM';
      const supportsToolCalling = Boolean(catalogModel?.toolCallingSupport);
      const modelStart = Date.now();
      emitActivity({
        id: `act_model_${modelStart}`,
        type: 'model_select',
        title: `Selected ${modelName}`,
        detail: `${modelPublisher} via NVIDIA NIM (${effort} reasoning effort)`,
        status: 'completed',
        startTime: modelStart,
        completedTime: modelStart + 1,
        durationMs: 1,
        resultSummary: `Target: ${model}`,
      });

      // 6. Construct modular system prompt
      const baseSkillsPrompt = compileSkillsSystemPrompt(effort, capability);
      const systemPrompt = `${baseSkillsPrompt}${calculatorAddendum}${fileToolAddendum}`;
      const { temperature, max_tokens, top_p } = getEffectiveRequestParams(model, effort);

      // 7. Automatic Task Planning vs. Direct Assistant Flow
      const writeSse = (event: string, payload: unknown) => {
        if (res.writableEnded) return;
        res.write(`event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`);
        if (typeof (res as any).flush === 'function') (res as any).flush();
      };

      const planDecision = shouldCreateTaskPlan({
        message: lastUserMessage,
        capability,
        webSearchEnabled: isWebSearchEnabled,
        activeFiles: builtContext.activeFiles,
      });

      let plannedTask: TaskPlan | null = null;
      if (planDecision.usePlanner) {
        const planStart = Date.now();
        plannedTask = await createTaskExecutionPlan({
          userId: req.authUser?.uid || 'local',
          conversationId: safeConversationId,
          messageId: safeMessageId,
          message: lastUserMessage,
          effort,
          model,
          webSearchEnabled: isWebSearchEnabled,
          activeFiles: builtContext.activeFiles,
          capability,
          apiKey,
          baseUrl,
          abortSignal: abortController.signal,
        });

        if (plannedTask && plannedTask.steps.length > 0) {
          const planEnd = Date.now();
          emitActivity({
            id: `act_plan_${planStart}`,
            type: 'capability_route',
            title: 'Created task execution plan',
            detail: `${plannedTask.steps.length} steps · ${plannedTask.goal}`,
            status: 'completed',
            startTime: planStart,
            completedTime: planEnd,
            durationMs: Math.max(1, planEnd - planStart),
            resultSummary: planDecision.reason,
          });
        }
      }

      if (plannedTask && plannedTask.steps.length > 0) {
        const taskExecResult = await executeTaskPlan({
          taskPlan: plannedTask,
          apiKey,
          tavilyApiKey: process.env.TAVILY_API_KEY?.trim(),
          baseUrl,
          model,
          modelName,
          systemPrompt,
          historyMessages: builtContext.messages.map(m => ({
            role: m.role === 'assistant' ? 'assistant' : 'user',
            content: m.content,
          })),
          activeFiles: builtContext.activeFiles,
          webSearchEnabled: isWebSearchEnabled,
          temperature,
          maxTokens: max_tokens,
          topP: top_p,
          abortSignal: abortController.signal,
          callbacks: {
            onTaskUpdate: updatedPlan =>
              writeSse('task_update', {
                taskPlan: compactTaskPlanForPersistence(updatedPlan),
              }),
            onActivity: emitActivity,
            onSearchStatus: statusPayload => writeSse('search_status', statusPayload),
            onSearchResults: (sources: SearchSource[]) => writeSse('search_results', { sources }),
            onChunk: content => writeSse('chunk', { content }),
          },
        });

        console.log(
          `[POST /api/chat][TaskPlanner] User: ${req.authUser?.uid}, Steps: ${plannedTask.steps.length}, Executed: ${taskExecResult.executedStepsCount}, Recovered: ${taskExecResult.recoveredStepsCount}, Failed: ${taskExecResult.failedStepsCount}, Status: ${taskExecResult.taskPlan.status}`
        );

        if (taskExecResult.aborted || abortController.signal.aborted) {
          markRunningActivitiesInterrupted('Generation stopped by user');
          res.end();
          return;
        }

        const totalExecutionMs = Math.max(1, Date.now() - initStart);
        writeSse('done', { totalDurationMs: totalExecutionMs });
        res.end();
        return;
      }

      // Simple requests continue using the fast normal assistant flow
      const chatResult = await runNvidiaChatWithWebTool({
        apiKey,
        tavilyApiKey: process.env.TAVILY_API_KEY?.trim(),
        baseUrl,
        model,
        modelName,
        supportsToolCalling,
        webSearchEnabled: isWebSearchEnabled,
        lastUserMessage,
        systemPrompt,
        historyMessages: builtContext.messages.map(m => ({
          role: m.role === 'assistant' ? 'assistant' : 'user',
          content: m.content,
        })),
        activeFiles: builtContext.activeFiles,
        capabilityPrimary: capability.primary,
        temperature,
        maxTokens: max_tokens,
        topP: top_p,
        abortSignal: abortController.signal,
        callbacks: {
          onActivity: emitActivity,
          onSearchStatus: statusPayload => writeSse('search_status', statusPayload),
          onSearchResults: (sources: SearchSource[]) => writeSse('search_results', { sources }),
          onChunk: content => writeSse('chunk', { content }),
        },
      });

      console.log(
        `[POST /api/chat] User: ${req.authUser?.uid}, Capability: ${capability.primary}, Model: ${model}, WebSearch: ${isWebSearchEnabled}, WebCalls: ${chatResult.searchCallsExecuted}, ToolCalls: ${chatResult.toolCallsExecuted}, OK: ${chatResult.ok}`
      );

      if (chatResult.aborted || abortController.signal.aborted) {
        markRunningActivitiesInterrupted('Generation stopped by user');
        res.end();
        return;
      }

      if (!chatResult.ok) {
        const userError = chatResult.error || 'Chat inference failed.';
        writeSse('error', {
          error: userError,
          ...(chatResult.errorDetails ? { details: chatResult.errorDetails } : {}),
        });
        res.end();
        return;
      }

      const totalExecutionMs = Math.max(1, Date.now() - initStart);
      writeSse('done', { totalDurationMs: totalExecutionMs });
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
      if (!res.writableEnded) {
        res.write(`event: error\ndata: ${JSON.stringify({ error: message })}\n\n`);
        res.end();
      }
    } finally {
      if (keepaliveTimer) {
        clearInterval(keepaliveTimer);
        keepaliveTimer = null;
      }
    }
  }
);

// Protected + rate-limited: Resume interrupted persistent TaskPlan from checkpoint via SSE
app.post(
  '/api/tasks/resume',
  requireFirebaseAuth,
  createRateLimitMiddleware(chatRateLimiter, 'Task resume rate limit reached.'),
  async (req: AuthenticatedRequest, res: Response) => {
    const apiKey = process.env.NVIDIA_API_KEY?.trim();
    const defaultModel = process.env.NVIDIA_MODEL || DEFAULT_MODEL;
    const baseUrl = process.env.NVIDIA_BASE_URL || 'https://integrate.api.nvidia.com/v1';

    if (!apiKey) {
      res.status(401).json({
        error: 'NVIDIA_API_KEY is not configured on the server.',
        code: 'MISSING_API_KEY',
      });
      return;
    }

    const rawTask = req.body?.task;
    if (!rawTask || typeof rawTask !== 'object' || Array.isArray(rawTask)) {
      res.status(400).json({ error: 'Invalid request: "task" object is required.' });
      return;
    }

    const authedUid = req.authUser?.uid;
    if (
      typeof rawTask.userId === 'string' &&
      rawTask.userId.trim() &&
      rawTask.userId !== 'guest' &&
      authedUid &&
      rawTask.userId !== authedUid
    ) {
      res.status(403).json({ error: 'Forbidden: cannot resume a task owned by another user.' });
      return;
    }

    if (
      typeof rawTask.taskId !== 'string' ||
      !rawTask.taskId.trim() ||
      !Array.isArray(rawTask.steps) ||
      rawTask.steps.length === 0 ||
      rawTask.steps.length > 20
    ) {
      res.status(400).json({ error: 'Invalid task checkpoint payload.' });
      return;
    }

    if (!rawTask.steps.every((s: any) => s && typeof s === 'object' && isAllowedTaskTool(s.tool))) {
      res.status(400).json({ error: 'Task plan contains unsupported or invalid tools.' });
      return;
    }

    const requestedModel =
      typeof rawTask.contextSnapshot?.model === 'string' && rawTask.contextSnapshot.model.trim()
        ? rawTask.contextSnapshot.model.trim()
        : defaultModel;

    const safeUserModel =
      /^[a-zA-Z0-9_\-\.\/]+$/.test(requestedModel) &&
      requestedModel.length <= 120 &&
      isSupportedModelId(requestedModel)
        ? requestedModel
        : defaultModel;

    const model = resolveModelEndpoint(safeUserModel);
    const modelMatched = TARGET_MODELS.find(m => m.id === model || m.id === safeUserModel);
    const modelName = modelMatched?.name || safeUserModel.split('/')[1] || safeUserModel;

    const rawEffort = rawTask.contextSnapshot?.effort;
    const effort: EffortLevel = ALLOWED_EFFORTS.has(rawEffort) ? rawEffort : 'mid';
    const webSearchEnabled = Boolean(rawTask.contextSnapshot?.webSearchEnabled);

    const snapshotFilesRaw = Array.isArray(rawTask.contextSnapshot?.activeFiles)
      ? rawTask.contextSnapshot.activeFiles
      : [];
    const activeFiles = validateServerAttachments(snapshotFilesRaw).valid;

    const resumedTask = prepareTaskPlanForResume({
      ...(rawTask as TaskPlan),
      userId: authedUid || rawTask.userId || 'local',
    });

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const abortController = new AbortController();
    let keepaliveTimer: NodeJS.Timeout | null = setInterval(() => {
      if (!res.writableEnded && !abortController.signal.aborted) {
        res.write(': keepalive\n\n');
        if (typeof (res as any).flush === 'function') (res as any).flush();
      }
    }, SSE_KEEPALIVE_INTERVAL_MS);

    res.on('close', () => {
      if (keepaliveTimer) {
        clearInterval(keepaliveTimer);
        keepaliveTimer = null;
      }
      if (!res.writableEnded) {
        abortController.abort();
      }
    });

    const writeSse = (event: string, payload: unknown) => {
      if (res.writableEnded) return;
      res.write(`event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`);
      if (typeof (res as any).flush === 'function') (res as any).flush();
    };

    const emitActivity = (event: ActivityEvent) => {
      writeSse('activity', { event });
    };

    const initStart = Date.now();
    try {
      emitActivity({
        id: `act_resume_${initStart}`,
        type: 'init',
        title: 'Resuming interrupted task',
        detail: `${resumedTask.steps.filter(s => s.status === 'completed').length}/${resumedTask.steps.length} steps already completed`,
        status: 'completed',
        startTime: initStart,
        completedTime: initStart + 1,
        durationMs: 1,
        resultSummary: 'Restored checkpoint without repeating completed work',
      });

      const capability = detectAssistantCapability({
        message: resumedTask.originalRequest || resumedTask.goal,
        webSearchToggle: webSearchEnabled,
        hasAttachments: activeFiles.length > 0,
        hasHistoricalAttachments: false,
      });
      const systemPrompt = compileSkillsSystemPrompt(effort, capability);
      const { temperature, max_tokens, top_p } = getEffectiveRequestParams(model, effort);

      const execResult = await executeTaskPlan({
        taskPlan: resumedTask,
        apiKey,
        tavilyApiKey: process.env.TAVILY_API_KEY?.trim(),
        baseUrl,
        model,
        modelName,
        systemPrompt,
        activeFiles,
        webSearchEnabled,
        temperature,
        maxTokens: max_tokens,
        topP: top_p,
        abortSignal: abortController.signal,
        callbacks: {
          onTaskUpdate: updatedPlan =>
            writeSse('task_update', {
              taskPlan: compactTaskPlanForPersistence(updatedPlan),
            }),
          onActivity: emitActivity,
          onSearchStatus: statusPayload => writeSse('search_status', statusPayload),
          onSearchResults: (sources: SearchSource[]) => writeSse('search_results', { sources }),
          onChunk: content => writeSse('chunk', { content }),
        },
      });

      if (execResult.aborted || abortController.signal.aborted) {
        res.end();
        return;
      }

      writeSse('done', { totalDurationMs: Math.max(1, Date.now() - initStart) });
      res.end();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      if (!res.writableEnded) {
        writeSse('error', { error: msg });
        res.end();
      }
    } finally {
      if (keepaliveTimer) {
        clearInterval(keepaliveTimer);
        keepaliveTimer = null;
      }
    }
  }
);

// Protected + rate-limited: Visual Tool Builder AI generation / targeted modification
app.post(
  '/api/tools/generate',
  requireFirebaseAuth,
  createRateLimitMiddleware(chatRateLimiter, 'Tool generation rate limit reached.'),
  async (req: AuthenticatedRequest, res: Response) => {
    const apiKey = process.env.NVIDIA_API_KEY?.trim();
    const defaultModel = process.env.NVIDIA_MODEL || DEFAULT_MODEL;
    const baseUrl = process.env.NVIDIA_BASE_URL || 'https://integrate.api.nvidia.com/v1';

    if (!apiKey) {
      res.status(401).json({
        error: 'NVIDIA_API_KEY is not configured on the server.',
        code: 'MISSING_API_KEY',
      });
      return;
    }

    const {
      instruction,
      mode: rawMode = 'generate',
      currentTool,
      model: requestedModel,
    } = req.body || {};

    if (typeof instruction !== 'string' || !instruction.trim() || instruction.trim().length > 2000) {
      res.status(400).json({
        error: 'Please enter a tool prompt between 1 and 2,000 characters.',
      });
      return;
    }

    const mode: 'generate' | 'modify' = rawMode === 'modify' ? 'modify' : 'generate';
    const userModel = typeof requestedModel === 'string' && requestedModel.trim()
      ? requestedModel.trim()
      : defaultModel;

    if (!/^[a-zA-Z0-9_\-\.\/]+$/.test(userModel) || userModel.length > 120 || !isSupportedModelId(userModel)) {
      res.status(400).json({
        error: 'Unsupported model identifier specified.',
      });
      return;
    }

    const ownerId = req.authUser?.uid || 'local';
    let baseTool;
    if (mode === 'modify') {
      const baseValidation = validateAndNormalizeToolDocument(currentTool, ownerId);
      if (!baseValidation.ok) {
        res.status(400).json({
          error: `Current tool could not be validated for modification: ${baseValidation.error}`,
        });
        return;
      }
      baseTool = baseValidation.tool;
    }

    const resolvedModel = resolveModelEndpoint(userModel);
    const nvidiaUrl = `${baseUrl.replace(/\/+$/, '')}/chat/completions`;

    const controller = new AbortController();
    const timer = setTimeout(() => {
      controller.abort(new Error('AI tool generation timed out (>45s).'));
    }, 45_000);

    try {
      const response = await fetch(nvidiaUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model: resolvedModel,
          messages: [
            { role: 'system', content: buildAiToolSystemPrompt() },
            {
              role: 'user',
              content: buildAiToolUserPrompt({
                mode,
                instruction: instruction.trim(),
                currentTool: baseTool,
              }),
            },
          ],
          temperature: 0.25,
          max_tokens: 4096,
          stream: false,
        }),
        signal: controller.signal,
      });

      if (!response.ok) {
        const errText = await response.text().catch(() => response.statusText);
        res.status(response.status === 429 ? 429 : 502).json({
          error: `Model request failed (HTTP ${response.status}).`,
          details: errText.slice(0, 400),
        });
        return;
      }

      const payload = (await response.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const rawContent = payload?.choices?.[0]?.message?.content || '';
      const result = resolveAiToolResponse(rawContent, {
        mode,
        ownerId,
        baseTool,
      });

      if (!result.ok) {
        res.status(422).json({
          error: result.error,
        });
        return;
      }

      res.json({
        ok: true,
        tool: result.tool,
        warnings: result.warnings,
      });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      res.status(502).json({
        error: `Could not generate tool: ${message}`,
      });
    } finally {
      clearTimeout(timer);
    }
  }
);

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

    const apiKey = process.env.NVIDIA_API_KEY?.trim();
    const baseUrl = process.env.NVIDIA_BASE_URL || 'https://integrate.api.nvidia.com/v1';
    const defaultModel = process.env.NVIDIA_MODEL || DEFAULT_MODEL;

    // Non-blocking catalog sync from /v1/models (safe fallback on self-hosted endpoints)
    syncCatalogAvailabilityFromEndpoint(baseUrl).catch(() => {});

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
