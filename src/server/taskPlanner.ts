import type { CapabilityRoute } from '../assistant/capabilities.ts';
import type { AttachedFilePayload, EffortLevel } from '../types/chat.ts';
import {
  buildStepIdempotencyKey,
  compactTaskFilesForSnapshot,
  isAllowedTaskTool,
  TaskPlan,
  TaskStep,
  TaskToolName,
} from '../lib/tasks/types.ts';

export const MAX_TASK_PLAN_STEPS = 8;

export interface TaskPlanDecision {
  usePlanner: boolean;
  reason: string;
}

export interface CreateTaskPlanParams {
  userId: string;
  conversationId?: string;
  messageId?: string;
  message: string;
  effort: EffortLevel;
  model: string;
  webSearchEnabled: boolean;
  activeFiles?: AttachedFilePayload[];
  capability?: CapabilityRoute;
  apiKey?: string;
  baseUrl?: string;
  abortSignal?: AbortSignal;
  useModelPlanner?: boolean;
}

const SIMPLE_EXCLUSION_PATTERNS: RegExp[] = [
  /^(hi|hello|hey|good\s+(morning|afternoon|evening)|thanks|thank you|bye|ok|okay)[!.?\s]*$/i,
  /^what is\s+\d+\s*[\+\-\*\/]\s*\d+\??$/i,
  /^(define|what is|who is|when was|where is)\s+[a-z0-9\s,'"-]{2,45}\??$/i,
  /^(explain|summarize)\s+(how\s+)?[a-z0-9\s,'"-]{2,45}(\s+works)?\??$/i,
];

/**
 * Discriminates genuine multi-step co-worker tasks from simple single-turn questions.
 * Simple questions continue through the fast direct assistant flow without spawning unnecessary plans.
 */
export function shouldCreateTaskPlan(params: {
  message: string;
  capability?: CapabilityRoute;
  webSearchEnabled?: boolean;
  activeFiles?: AttachedFilePayload[];
}): TaskPlanDecision {
  const trimmed = (params.message || '').trim();
  if (!trimmed || trimmed.length < 18) {
    return { usePlanner: false, reason: 'Short or trivial prompt handled directly.' };
  }

  for (const simpleRx of SIMPLE_EXCLUSION_PATTERNS) {
    if (simpleRx.test(trimmed)) {
      return { usePlanner: false, reason: 'Simple single-answer question does not need a task plan.' };
    }
  }

  const lower = trimmed.toLowerCase();
  const hasFiles = (params.activeFiles?.length ?? 0) > 0;
  const webEnabled = Boolean(params.webSearchEnabled);

  const wantsWeb =
    webEnabled &&
    /\b(research|search|look up|latest|current|news|compare online|open page|fetch url|benchmark|sources?|pricing|docs)\b/i.test(
      lower
    );
  const wantsFileReadOrCompare =
    hasFiles &&
    /\b(file|files|pdf|docx|xlsx|pptx|csv|json|document|spreadsheet|deck|compare|analyze|analyse|extract|summarize|review|inspect)\b/i.test(
      lower
    );
  const wantsFileCreateOrExport =
    /\b(create|generate|export|convert|save|produce|build)\s+(a\s+|an\s+|the\s+)?(csv|json|markdown|md|report|summary file|clean(?:ed)?\s+file|downloadable\s+file)\b/i.test(
      lower
    );
  const wantsCodeExec =
    /\b(run|execute|test|verify|compute|calculate|benchmark|simulate|debug|python|javascript|node\.js|script|unit tests?)\b/i.test(
      lower
    );

  const activeSignals = [
    wantsWeb,
    wantsFileReadOrCompare,
    wantsFileCreateOrExport,
    wantsCodeExec,
  ].filter(Boolean).length;

  const hasExplicitMultiStepConnector =
    /\b(and then|after that|followed by|step by step|first\b[\s\S]{1,140}\bthen\b|finally\b)\b/i.test(lower) ||
    /(?:^|\n)\s*(?:1\.|step\s*1\b)[\s\S]{4,240}(?:2\.|step\s*2\b)/i.test(lower);

  const hasMultipleIndependentTargets =
    /\bcompare\b[\s\S]{3,120}\b(and|vs\.?|versus)\b/i.test(lower) &&
    (wantsWeb || (params.activeFiles?.length ?? 0) >= 2 || wantsCodeExec);

  if (activeSignals >= 2) {
    return {
      usePlanner: true,
      reason: 'Cross-tool workflow detected across research, files, or sandbox execution.',
    };
  }

  if (hasExplicitMultiStepConnector && (activeSignals >= 1 || trimmed.length > 70)) {
    return {
      usePlanner: true,
      reason: 'Explicit multi-step sequential dependencies detected.',
    };
  }

  if (hasMultipleIndependentTargets) {
    return {
      usePlanner: true,
      reason: 'Multi-source comparison / parallel investigation workflow detected.',
    };
  }

  if ((params.activeFiles?.length ?? 0) >= 2 && /\b(compare|diff|difference|conflict|merge|export)\b/i.test(lower)) {
    return {
      usePlanner: true,
      reason: 'Multi-file comparison and transformation task detected.',
    };
  }

  return { usePlanner: false, reason: 'Single-pass assistant flow is optimal.' };
}

/**
 * Topological cycle detection & dependency sanitization so a malformed or cyclic plan never deadlocks.
 */
export function validateTaskPlanDag(rawSteps: TaskStep[]): {
  valid: boolean;
  steps: TaskStep[];
  errors: string[];
} {
  const errors: string[] = [];
  const bounded = rawSteps.slice(0, MAX_TASK_PLAN_STEPS);
  const seenIds = new Set<string>();
  const normalized: TaskStep[] = [];

  for (let i = 0; i < bounded.length; i++) {
    const s = bounded[i];
    if (!isAllowedTaskTool(s.tool)) {
      errors.push(`Rejected unsupported tool "${String(s.tool)}".`);
      continue;
    }

    const baseId = typeof s.id === 'string' && /^[a-zA-Z0-9_-]{1,64}$/.test(s.id.trim())
      ? s.id.trim()
      : `step_${i + 1}`;
    const uniqueId = seenIds.has(baseId) ? `${baseId}_${i + 1}` : baseId;
    seenIds.add(uniqueId);

    const args =
      s.arguments && typeof s.arguments === 'object' && !Array.isArray(s.arguments)
        ? s.arguments
        : {};

    normalized.push({
      id: uniqueId,
      title: String(s.title || `Step ${normalized.length + 1}`).trim().slice(0, 140),
      description: String(s.description || s.title || '').trim().slice(0, 320),
      tool: s.tool,
      arguments: args,
      dependsOn: Array.isArray(s.dependsOn)
        ? Array.from(
            new Set(
              s.dependsOn
                .filter((d): d is string => typeof d === 'string' && d.trim().length > 0)
                .map(d => d.trim())
            )
          )
        : [],
      status: s.status || 'planned',
      retryCount: Math.max(0, Number(s.retryCount) || 0),
      maxRetries: Math.min(2, Math.max(0, Number(s.maxRetries ?? 1))),
      idempotencyKey: s.idempotencyKey || buildStepIdempotencyKey(s.tool, args),
      ...(s.outputSummary ? { outputSummary: s.outputSummary } : {}),
      ...(s.outputText ? { outputText: s.outputText } : {}),
      ...(s.error ? { error: s.error } : {}),
      ...(s.blockedReason ? { blockedReason: s.blockedReason } : {}),
      ...(typeof s.startedAt === 'number' ? { startedAt: s.startedAt } : {}),
      ...(typeof stepSafeTimestamp(s.completedAt) === 'number' ? { completedAt: s.completedAt } : {}),
      ...(typeof s.durationMs === 'number' ? { durationMs: s.durationMs } : {}),
    });
  }

  // Strip invalid or self dependencies
  const validIdSet = new Set(normalized.map(s => s.id));
  const positionIndex = new Map(normalized.map((s, idx) => [s.id, idx]));

  for (const step of normalized) {
    step.dependsOn = step.dependsOn.filter(dep => dep !== step.id && validIdSet.has(dep));
  }

  // Break any cycle deterministically using Kahn's topological sort
  const inDegree = new Map<string, number>();
  const adj = new Map<string, string[]>();
  for (const step of normalized) {
    inDegree.set(step.id, step.dependsOn.length);
    for (const dep of step.dependsOn) {
      const list = adj.get(dep) || [];
      list.push(step.id);
      adj.set(dep, list);
    }
  }

  const queue: string[] = [];
  for (const [id, deg] of inDegree.entries()) {
    if (deg === 0) queue.push(id);
  }

  let visited = 0;
  while (queue.length > 0) {
    const curr = queue.shift()!;
    visited++;
    for (const next of adj.get(curr) || []) {
      const nextDeg = (inDegree.get(next) || 0) - 1;
      inDegree.set(next, nextDeg);
      if (nextDeg === 0) queue.push(next);
    }
  }

  if (visited < normalized.length) {
    errors.push('Detected dependency cycle in plan; normalized backward dependencies.');
    for (const step of normalized) {
      const myPos = positionIndex.get(step.id) ?? 0;
      step.dependsOn = step.dependsOn.filter(dep => (positionIndex.get(dep) ?? 999) < myPos);
    }
  }

  return {
    valid: normalized.length > 0 && errors.length === 0,
    steps: normalized,
    errors,
  };
}

function stepSafeTimestamp(val: unknown): number | undefined {
  return typeof val === 'number' && Number.isFinite(val) && val > 0 ? val : undefined;
}

function stripJsonFences(raw: string): string {
  const withoutThink = raw.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
  const fenced = /```(?:json|task_plan)?\s*\n([\s\S]*?)```/i.exec(withoutThink);
  if (fenced) return fenced[1].trim();
  const firstBrace = withoutThink.indexOf('{');
  const lastBrace = withoutThink.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    return withoutThink.slice(firstBrace, lastBrace + 1);
  }
  return withoutThink;
}

function buildFallbackTaskSteps(params: {
  message: string;
  webSearchEnabled: boolean;
  activeFiles: AttachedFilePayload[];
}): TaskStep[] {
  const trimmed = params.message.trim();
  const lower = trimmed.toLowerCase();
  const steps: TaskStep[] = [];
  const researchStepIds: string[] = [];

  // 1. Inspect / compare attached files first if present
  if (params.activeFiles.length >= 2) {
    const compareId = 'step_compare_files';
    steps.push({
      id: compareId,
      title: `Compare ${params.activeFiles.length} uploaded files`,
      description: `Compare ${params.activeFiles.map(f => f.name).join(', ')}`,
      tool: 'file',
      arguments: {
        operation: 'compare',
        filenames: params.activeFiles.map(f => f.name),
        query: trimmed.slice(0, 180),
      },
      dependsOn: [],
      status: 'planned',
      retryCount: 0,
      maxRetries: 1,
    });
    researchStepIds.push(compareId);
  } else if (params.activeFiles.length === 1) {
    const readId = 'step_read_file';
    steps.push({
      id: readId,
      title: `Inspect ${params.activeFiles[0].name}`,
      description: `Extract relevant sections from ${params.activeFiles[0].name}`,
      tool: 'file',
      arguments: {
        operation: 'read',
        filename: params.activeFiles[0].name,
        query: trimmed.slice(0, 180),
      },
      dependsOn: [],
      status: 'planned',
      retryCount: 0,
      maxRetries: 1,
    });
    researchStepIds.push(readId);
  }

  // 2. Web research steps (split distinct compared topics to run in parallel when requested)
  const compareWebMatch =
    params.webSearchEnabled &&
    /\bcompare\s+([a-z0-9.\-+\s]{2,45}?)\s+(?:and|vs\.?|versus)\s+([a-z0-9.\-+\s]{2,45}?)(?:\s+(?:and|then|for|in|on|with|,|\.)|$)/i.exec(
      trimmed
    );

  if (compareWebMatch && params.webSearchEnabled) {
    const topicA = compareWebMatch[1].trim();
    const topicB = compareWebMatch[2].trim();
    const webAId = 'step_web_1';
    const webBId = 'step_web_2';
    steps.push(
      {
        id: webAId,
        title: `Research ${topicA}`,
        description: `Search web sources for ${topicA}`,
        tool: 'web',
        arguments: { action: 'search', query: topicA, max_results: 4 },
        dependsOn: [],
        status: 'planned',
        retryCount: 0,
        maxRetries: 1,
      },
      {
        id: webBId,
        title: `Research ${topicB}`,
        description: `Search web sources for ${topicB}`,
        tool: 'web',
        arguments: { action: 'search', query: topicB, max_results: 4 },
        dependsOn: [],
        status: 'planned',
        retryCount: 0,
        maxRetries: 1,
      }
    );
    researchStepIds.push(webAId, webBId);
  } else if (
    /\b(research|search|look up|latest|current|fetch url|pricing|benchmark)\b/i.test(lower) &&
    (params.webSearchEnabled || /\b(search online|web search)\b/i.test(lower))
  ) {
    const webId = 'step_web_research';
    steps.push({
      id: webId,
      title: 'Research information online',
      description: `Search web for: ${trimmed.slice(0, 120)}`,
      tool: 'web',
      arguments: {
        action: 'search',
        query: trimmed.replace(/\n+/g, ' ').slice(0, 180),
        max_results: 5,
      },
      dependsOn: [],
      status: 'planned',
      retryCount: 0,
      maxRetries: 1,
    });
    researchStepIds.push(webId);
  }

  // 3. Sandbox computation / verification step
  if (/\b(run|execute|test|verify|compute|calculate|benchmark|python|javascript|script)\b/i.test(lower)) {
    const usePy = /\b(python|pandas|statistics|math)\b/i.test(lower) || !/\b(javascript|js|node)\b/i.test(lower);
    const codeId = 'step_code_verify';
    steps.push({
      id: codeId,
      title: usePy ? 'Verify calculations in Python sandbox' : 'Run verification in JavaScript sandbox',
      description: 'Execute isolated verification script using gathered context',
      tool: 'code_executor',
      arguments: {
        language: usePy ? 'python' : 'javascript',
        code: usePy
          ? `import json\nprint("Verification ready for context items:", len(CONTEXT_INPUTS if "CONTEXT_INPUTS" in globals() else []))`
          : `console.log("Verification ready");`,
      },
      dependsOn: [...researchStepIds],
      status: 'planned',
      retryCount: 0,
      maxRetries: 1,
    });
    researchStepIds.push(codeId);
  }

  // 4. Downloadable file generation step when requested
  if (/\b(csv|json|report|markdown|md|export|save|create a file|downloadable)\b/i.test(lower)) {
    const ext = lower.includes('csv')
      ? 'csv'
      : lower.includes('json')
      ? 'json'
      : 'md';
    const outName = `task_output.${ext}`;
    const placeholderContent =
      ext === 'json'
        ? JSON.stringify({ goal: trimmed.slice(0, 120), status: 'generated' }, null, 2)
        : ext === 'csv'
        ? 'item,detail\nsummary,"Generated from verified steps"\n'
        : `# Task Report\n\nGoal: ${trimmed.slice(0, 200)}\n`;

    steps.push({
      id: 'step_create_output',
      title: `Create downloadable ${outName}`,
      description: 'Package verified results into a safe downloadable file',
      tool: 'file',
      arguments: {
        operation: 'create',
        output_filename: outName,
        output_title: 'Task Output',
        output_content: placeholderContent,
      },
      dependsOn: [...researchStepIds],
      status: 'planned',
      retryCount: 0,
      maxRetries: 1,
    });
  }

  return steps;
}

async function generatePlanViaNvidia(params: {
  apiKey: string;
  baseUrl: string;
  model: string;
  message: string;
  webSearchEnabled: boolean;
  activeFiles: AttachedFilePayload[];
  abortSignal?: AbortSignal;
}): Promise<{ goal: string; steps: TaskStep[] } | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(new Error('Planner timeout')), 15_000);
  timer.unref?.();
  const onParentAbort = () => controller.abort();
  params.abortSignal?.addEventListener('abort', onParentAbort);

  const fileList =
    params.activeFiles.length > 0
      ? params.activeFiles.map(f => `${f.name} (${f.extension}, ${f.lineCount} lines)`).join(', ')
      : 'None';

  const plannerPrompt = `You are Brahmāstra's internal Task Planner. Break the user's goal into the minimum clear, concrete DAG of tool steps.

STRICT RULES:
1. Allowed tools ONLY: "web", "file", "code_executor". NEVER invent other tool names.
2. Independent steps that do not depend on each other MUST have "dependsOn": [] so they run in parallel.
3. Dependent steps MUST list prerequisite step IDs in "dependsOn" (e.g. ["step_1"]). Reference prerequisite text via {{step_1.output}} only when helpful.
4. Web tool is ${params.webSearchEnabled ? 'ENABLED' : 'DISABLED'}.
5. Active uploaded files: ${fileList}.
6. Maximum ${MAX_TASK_PLAN_STEPS} steps. If the request needs 0 tool calls, return { "goal": "...", "steps": [] }.
7. Return STRICT JSON only matching:
{
  "goal": "Concise summary of desired outcome",
  "steps": [
    {
      "id": "step_1",
      "title": "Short user-friendly title",
      "description": "What this step accomplishes",
      "tool": "web | file | code_executor",
      "arguments": { },
      "dependsOn": []
    }
  ]
}`;

  try {
    const nvidiaUrl = `${params.baseUrl.replace(/\/+$/, '')}/chat/completions`;
    const response = await fetch(nvidiaUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${params.apiKey}`,
      },
      body: JSON.stringify({
        model: params.model,
        messages: [
          { role: 'system', content: plannerPrompt },
          { role: 'user', content: params.message },
        ],
        temperature: 0.15,
        max_tokens: 1400,
        stream: false,
      }),
      signal: controller.signal,
    });

    if (!response.ok) return null;
    const payload = (await response.json().catch(() => null)) as {
      choices?: Array<{ message?: { content?: string } }>;
    } | null;
    const raw = payload?.choices?.[0]?.message?.content;
    if (!raw || typeof raw !== 'string') return null;

    const cleaned = stripJsonFences(raw);
    const parsed = JSON.parse(cleaned) as { goal?: unknown; steps?: unknown };
    if (!parsed || !Array.isArray(parsed.steps)) return null;

    const candidateSteps: TaskStep[] = [];
    for (let i = 0; i < parsed.steps.length; i++) {
      const s = parsed.steps[i] as Record<string, unknown>;
      if (!s || typeof s !== 'object' || !isAllowedTaskTool(s.tool)) continue;
      const args =
        s.arguments && typeof s.arguments === 'object' && !Array.isArray(s.arguments)
          ? (s.arguments as Record<string, unknown>)
          : {};
      candidateSteps.push({
        id: typeof s.id === 'string' && s.id.trim() ? s.id.trim() : `step_${i + 1}`,
        title: typeof s.title === 'string' && s.title.trim() ? s.title.trim() : `Step ${i + 1}`,
        description:
          typeof s.description === 'string' && s.description.trim()
            ? s.description.trim()
            : typeof s.title === 'string'
            ? s.title.trim()
            : '',
        tool: s.tool,
        arguments: args,
        dependsOn: Array.isArray(s.dependsOn)
          ? s.dependsOn.filter((d): d is string => typeof d === 'string')
          : [],
        status: 'planned',
        retryCount: 0,
        maxRetries: 1,
      });
    }

    if (candidateSteps.length === 0) {
      return {
        goal: typeof parsed.goal === 'string' && parsed.goal.trim() ? parsed.goal.trim() : params.message.slice(0, 140),
        steps: [],
      };
    }

    return {
      goal: typeof parsed.goal === 'string' && parsed.goal.trim() ? parsed.goal.trim() : params.message.slice(0, 140),
      steps: candidateSteps,
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
    params.abortSignal?.removeEventListener('abort', onParentAbort);
  }
}

/**
 * Generates an internal validated DAG execution plan ready for immediate execution (no approval pause).
 */
export async function createTaskExecutionPlan(
  params: CreateTaskPlanParams
): Promise<TaskPlan | null> {
  const activeFiles = params.activeFiles || [];
  let goal = params.message.trim().slice(0, 160);
  let rawSteps: TaskStep[] = [];

  if (params.useModelPlanner !== false && params.apiKey && params.baseUrl) {
    const modelResult = await generatePlanViaNvidia({
      apiKey: params.apiKey,
      baseUrl: params.baseUrl,
      model: params.model,
      message: params.message,
      webSearchEnabled: params.webSearchEnabled,
      activeFiles,
      abortSignal: params.abortSignal,
    });

    if (modelResult) {
      goal = modelResult.goal;
      rawSteps = modelResult.steps;
      // Model determined no multi-step tool DAG is necessary
      if (rawSteps.length === 0) {
        return null;
      }
    }
  }

  if (rawSteps.length === 0) {
    rawSteps = buildFallbackTaskSteps({
      message: params.message,
      webSearchEnabled: params.webSearchEnabled,
      activeFiles,
    });
  }

  if (rawSteps.length === 0) {
    return null;
  }

  const dagCheck = validateTaskPlanDag(rawSteps);
  if (dagCheck.steps.length === 0) {
    return null;
  }

  const nowIso = new Date().toISOString();
  const taskId = `task_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

  return {
    taskId,
    userId: params.userId,
    ...(params.conversationId ? { conversationId: params.conversationId } : {}),
    ...(params.messageId ? { messageId: params.messageId } : {}),
    originalRequest: params.message,
    goal,
    status: 'planned',
    steps: dagCheck.steps,
    sources: [],
    createdAt: nowIso,
    updatedAt: nowIso,
    lastCheckpointAt: nowIso,
    contextSnapshot: {
      model: params.model,
      effort: params.effort,
      webSearchEnabled: params.webSearchEnabled,
      ...(activeFiles.length > 0 ? { activeFiles: compactTaskFilesForSnapshot(activeFiles) } : {}),
    },
  };
}
