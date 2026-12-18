import {
  CHAT_CONNECTION_TIMEOUT_MS,
  CHAT_STREAM_IDLE_TIMEOUT_MS,
  createReasoningStreamState,
  finalizeReasoningStream,
  processUpstreamDelta,
} from '../lib/streamConfig.ts';
import type { ValidatedFileArtifact } from '../lib/fileArtifacts.ts';
import {
  buildStepIdempotencyKey,
  computeTaskOverallStatus,
  sanitizeStepArgumentsForDisplay,
  TaskPlan,
  TaskStep,
} from '../lib/tasks/types.ts';
import type {
  ActivityEvent,
  AttachedFilePayload,
  SearchSource,
} from '../types/chat.ts';
import { normalizeUrlKey } from './search.ts';
import {
  CustomToolCallRequest,
  ToolExecutionContext,
  UniversalToolCallResult,
} from './toolEngine.ts';
import { UNIVERSAL_TOOL_REGISTRY, WebToolOutput } from './tools.ts';

export interface TaskExecutorCallbacks {
  onTaskUpdate: (plan: TaskPlan) => void;
  onActivity: (event: ActivityEvent) => void;
  onSearchStatus: (status: { status: 'searching' | 'completed' | 'failed'; query: string }) => void;
  onSearchResults: (sources: SearchSource[]) => void;
  onChunk: (content: string) => void;
}

export interface ExecuteTaskPlanParams {
  taskPlan: TaskPlan;
  apiKey?: string;
  tavilyApiKey?: string;
  baseUrl?: string;
  model: string;
  modelName: string;
  systemPrompt: string;
  historyMessages?: Array<{ role: 'user' | 'assistant'; content: string }>;
  activeFiles?: AttachedFilePayload[];
  webSearchEnabled: boolean;
  temperature?: number;
  maxTokens?: number;
  topP?: number;
  maxConcurrency?: number;
  retryBackoffMs?: number;
  abortSignal?: AbortSignal;
  /** Optional override tool runner for deterministic testing while keeping UNIVERSAL_TOOL_REGISTRY as default */
  toolRunner?: (
    req: CustomToolCallRequest,
    context: ToolExecutionContext
  ) => Promise<UniversalToolCallResult<any>>;
  /** Optional custom correction handler */
  recoveryRepairFn?: (
    step: TaskStep,
    error: string,
    toolResult: UniversalToolCallResult<any>
  ) => Promise<Record<string, unknown> | null>;
  skipFinalLlmSynthesis?: boolean;
  callbacks: TaskExecutorCallbacks;
}

export interface ExecuteTaskPlanResult {
  ok: boolean;
  aborted?: boolean;
  taskPlan: TaskPlan;
  sources: SearchSource[];
  artifacts: ValidatedFileArtifact[];
  executedStepsCount: number;
  skippedCompletedStepsCount: number;
  recoveredStepsCount: number;
  failedStepsCount: number;
  blockedStepsCount: number;
  assistantText: string;
  error?: string;
}

export interface FailureClassification {
  recoverable: boolean;
  kind: 'permanent' | 'transient' | 'argument_fix';
  cause: string;
}

const PERMANENT_ERROR_PATTERNS: RegExp[] = [
  /web access is disabled/i,
  /permission/i,
  /denied/i,
  /requires explicit user confirmation/i,
  /invalid_api_key/i,
  /invalid.*api key/i,
  /quota_exceeded/i,
  /unsafe/i,
  /private.*ip/i,
  /blocked.*redirect/i,
  /permissionerror/i,
  /not found among active files/i,
  /no uploaded files/i,
  /unsupported file/i,
  /is not registered/i,
];

const TRANSIENT_ERROR_PATTERNS: RegExp[] = [
  /timeout/i,
  /timed out/i,
  /etimedout/i,
  /econnreset/i,
  /network_error/i,
  /network error/i,
  /rate_limited/i,
  /rate limit/i,
  /too many requests/i,
  /server_error/i,
  /http 5\d\d/i,
  /\b429\b/,
  /\b502\b|\b503\b|\b504\b/,
];

/**
 * Classifies whether a step failure is permanent or potentially recoverable.
 */
export function classifyStepFailure(
  step: TaskStep,
  res: UniversalToolCallResult<any>
): FailureClassification {
  const errText = `${res.error || ''} ${res.summary || ''}`.trim();

  if (res.status === 'denied' || (res.permission && !res.permission.allowed)) {
    return {
      recoverable: false,
      kind: 'permanent',
      cause: res.permission?.reason || errText || 'Operation denied by permission policy.',
    };
  }

  for (const rx of PERMANENT_ERROR_PATTERNS) {
    if (rx.test(errText)) {
      return {
        recoverable: false,
        kind: 'permanent',
        cause: errText || 'Permanent configuration or input constraint.',
      };
    }
  }

  for (const rx of TRANSIENT_ERROR_PATTERNS) {
    if (rx.test(errText) || res.status === 'timed_out') {
      return {
        recoverable: true,
        kind: 'transient',
        cause: errText || 'Transient network or timeout error.',
      };
    }
  }

  // Argument / code execution mistakes can receive 1 bounded correction attempt
  if (
    step.tool === 'code_executor' &&
    /\b(syntaxerror|nameerror|referenceerror|typeerror|valueerror|zerodivisionerror|exited with code)\b/i.test(
      errText
    )
  ) {
    return {
      recoverable: true,
      kind: 'argument_fix',
      cause: `Code error: ${errText.slice(0, 180)}`,
    };
  }

  if (
    step.tool === 'file' &&
    /\b(not found|missing|required|output_filename|invalid)\b/i.test(errText) &&
    !/no uploaded files/i.test(errText)
  ) {
    return {
      recoverable: true,
      kind: 'argument_fix',
      cause: `File argument issue: ${errText.slice(0, 180)}`,
    };
  }

  if (step.tool === 'web' && /\b(query|empty|invalid)\b/i.test(errText)) {
    return {
      recoverable: true,
      kind: 'argument_fix',
      cause: `Web search query issue: ${errText.slice(0, 180)}`,
    };
  }

  return {
    recoverable: false,
    kind: 'permanent',
    cause: errText || 'Execution failed without a recoverable cause.',
  };
}

function serializeToolOutputText(tool: TaskStep['tool'], res: UniversalToolCallResult<any>): string {
  if (!res.ok) return '';
  if (tool === 'web') {
    const webData = res.result as WebToolOutput | undefined;
    if (!webData) return res.summary;
    if (webData.action === 'open_page') {
      return `[${webData.pageTitle || webData.url}]\n${(webData.extractedText || '').slice(0, 2600)}`;
    }
    const items = (webData.sources || []).map(
      (s, idx) => `[${idx + 1}] ${s.title} (${s.url}): ${s.snippet}`
    );
    return items.join('\n').slice(0, 3000) || res.summary;
  }

  if (tool === 'code_executor') {
    const codeData = res.result as { stdout?: string; stderr?: string; testsPassed?: boolean } | undefined;
    const out = (codeData?.stdout || '').trim();
    return out ? out.slice(0, 2500) : res.summary;
  }

  if (tool === 'file') {
    const fileData = res.result as {
      content?: string;
      matches?: Array<{ sourceRef: string; excerpt: string }>;
      comparison?: { summaryTable?: unknown; excerpts?: Array<{ filename: string; excerpt: string }> };
      createdArtifact?: ValidatedFileArtifact;
      files?: Array<{ name: string; summary: string }>;
    } | undefined;
    if (!fileData) return res.summary;
    if (fileData.createdArtifact) {
      return `Created ${fileData.createdArtifact.filename}: ${fileData.createdArtifact.content.slice(0, 1800)}`;
    }
    if (fileData.content) return fileData.content.slice(0, 3000);
    if (fileData.comparison?.excerpts) {
      return fileData.comparison.excerpts
        .map(e => `=== ${e.filename} ===\n${e.excerpt}`)
        .join('\n\n')
        .slice(0, 3000);
    }
    if (fileData.matches && fileData.matches.length > 0) {
      return fileData.matches
        .map(m => `[${m.sourceRef}] ${m.excerpt}`)
        .join('\n')
        .slice(0, 2500);
    }
    if (fileData.files) {
      return fileData.files.map(f => `${f.name}: ${f.summary}`).join('\n');
    }
  }

  return res.summary;
}

function resolveTemplateValue(
  value: unknown,
  completedSteps: Map<string, TaskStep>
): unknown {
  if (typeof value === 'string') {
    return value.replace(/\{\{\s*([a-zA-Z0-9_-]+)\.(output|summary)\s*\}\}/g, (_m, depId, field) => {
      const dep = completedSteps.get(depId);
      if (!dep) return '';
      if (field === 'summary') return dep.outputSummary || '';
      return dep.outputText || dep.outputSummary || '';
    });
  }
  if (Array.isArray(value)) {
    return value.map(item => resolveTemplateValue(item, completedSteps));
  }
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = resolveTemplateValue(v, completedSteps);
    }
    return out;
  }
  return value;
}

function buildStepArgumentsWithDependencies(
  step: TaskStep,
  completedSteps: Map<string, TaskStep>
): Record<string, unknown> {
  const resolved = resolveTemplateValue(step.arguments || {}, completedSteps) as Record<
    string,
    unknown
  >;

  if (step.tool === 'code_executor' && step.dependsOn.length > 0 && typeof resolved.code === 'string') {
    const codeStr = resolved.code;
    const depPayload: Record<string, string> = {};
    for (const depId of step.dependsOn) {
      const dep = completedSteps.get(depId);
      if (dep) {
        depPayload[depId] = dep.outputText || dep.outputSummary || '';
      }
    }

    const usesStepOutputs = /\bSTEP_OUTPUTS\b/.test(codeStr);
    const usesContextInputs = /\bCONTEXT_INPUTS\b/.test(codeStr);

    if (usesStepOutputs || usesContextInputs) {
      const jsonLiteral = JSON.stringify(depPayload);
      const listLiteral = JSON.stringify(Object.values(depPayload));
      if (resolved.language === 'python') {
        const prefix = `import json as _bm_json\nSTEP_OUTPUTS = _bm_json.loads(${JSON.stringify(
          jsonLiteral
        )})\nCONTEXT_INPUTS = _bm_json.loads(${JSON.stringify(listLiteral)})\n`;
        resolved.code = `${prefix}${codeStr}`;
      } else if (resolved.language === 'javascript') {
        const prefix = `const STEP_OUTPUTS = ${jsonLiteral};\nconst CONTEXT_INPUTS = ${listLiteral};\n`;
        resolved.code = `${prefix}${codeStr}`;
      }
    }
  }

  return resolved;
}

async function attemptModelCodeRepair(params: {
  apiKey?: string;
  baseUrl?: string;
  model: string;
  step: TaskStep;
  error: string;
  abortSignal?: AbortSignal;
}): Promise<Record<string, unknown> | null> {
  if (!params.apiKey || !params.baseUrl) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10_000);
  timer.unref?.();
  const onParentAbort = () => controller.abort();
  params.abortSignal?.addEventListener('abort', onParentAbort);

  try {
    const url = `${params.baseUrl.replace(/\/+$/, '')}/chat/completions`;
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${params.apiKey}`,
      },
      body: JSON.stringify({
        model: params.model,
        messages: [
          {
            role: 'system',
            content:
              'Fix the failing tool arguments and return STRICT JSON only with key "arguments" matching the same schema. Do not wrap in prose.',
          },
          {
            role: 'user',
            content: JSON.stringify({
              tool: params.step.tool,
              title: params.step.title,
              previousArguments: params.step.arguments,
              error: params.error,
            }),
          },
        ],
        temperature: 0.1,
        max_tokens: 900,
        stream: false,
      }),
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const json = (await res.json().catch(() => null)) as {
      choices?: Array<{ message?: { content?: string } }>;
    } | null;
    const raw = json?.choices?.[0]?.message?.content;
    if (!raw) return null;
    const stripped = raw
      .replace(/```(?:json)?\s*\n?/gi, '')
      .replace(/```/g, '')
      .trim();
    const parsed = JSON.parse(stripped) as { arguments?: unknown };
    if (parsed && parsed.arguments && typeof parsed.arguments === 'object' && !Array.isArray(parsed.arguments)) {
      return parsed.arguments as Record<string, unknown>;
    }
    return null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
    params.abortSignal?.removeEventListener('abort', onParentAbort);
  }
}

async function applyDeterministicOrAssistedRecovery(params: {
  step: TaskStep;
  classification: FailureClassification;
  resolvedArgs: Record<string, unknown>;
  toolResult: UniversalToolCallResult<any>;
  activeFiles: AttachedFilePayload[];
  apiKey?: string;
  baseUrl?: string;
  model: string;
  abortSignal?: AbortSignal;
  recoveryRepairFn?: ExecuteTaskPlanParams['recoveryRepairFn'];
}): Promise<{ repairedArgs: Record<string, unknown>; note: string } | null> {
  const { step, classification, resolvedArgs, toolResult } = params;

  if (classification.kind === 'transient') {
    if (step.tool === 'web' && resolvedArgs.action !== 'open_page') {
      const currentMax =
        typeof resolvedArgs.max_results === 'number' ? resolvedArgs.max_results : 5;
      return {
        repairedArgs: {
          ...resolvedArgs,
          max_results: Math.max(2, Math.min(3, currentMax - 1)),
        },
        note: 'Retrying web request with smaller result batch after transient failure.',
      };
    }
    return {
      repairedArgs: { ...resolvedArgs },
      note: 'Retrying step after transient failure.',
    };
  }

  if (classification.kind === 'argument_fix') {
    if (params.recoveryRepairFn) {
      const customFix = await params.recoveryRepairFn(
        step,
        toolResult.error || 'Failed',
        toolResult
      );
      if (customFix) {
        return {
          repairedArgs: customFix,
          note: 'Corrected step parameters and re-running.',
        };
      }
    }

    if (step.tool === 'web') {
      const q = String(resolvedArgs.query || step.title || 'overview')
        .replace(/["'`]/g, '')
        .trim()
        .slice(0, 120);
      if (q) {
        return {
          repairedArgs: { ...resolvedArgs, action: 'search', query: q, max_results: 4 },
          note: 'Refined web search query before retrying.',
        };
      }
    }

    if (step.tool === 'file') {
      if (
        (resolvedArgs.operation === 'create' || resolvedArgs.operation === 'transform') &&
        !resolvedArgs.output_filename
      ) {
        return {
          repairedArgs: { ...resolvedArgs, output_filename: 'task_output.md' },
          note: 'Supplied default output filename before retrying.',
        };
      }
      if (resolvedArgs.operation === 'read' && params.activeFiles.length > 0) {
        return {
          repairedArgs: { ...resolvedArgs, filename: params.activeFiles[0].name },
          note: `Matched active file "${params.activeFiles[0].name}" before retrying.`,
        };
      }
    }

    if (step.tool === 'code_executor') {
      const modelFixed = await attemptModelCodeRepair({
        apiKey: params.apiKey,
        baseUrl: params.baseUrl,
        model: params.model,
        step: { ...step, arguments: resolvedArgs },
        error: toolResult.error || 'Execution error',
        abortSignal: params.abortSignal,
      });
      if (modelFixed) {
        return {
          repairedArgs: modelFixed,
          note: 'Corrected code after execution error and re-running.',
        };
      }
    }
  }

  return null;
}

function buildFallbackSynthesisText(plan: TaskPlan): string {
  const completed = plan.steps.filter(s => s.status === 'completed');
  const failed = plan.steps.filter(s => s.status === 'failed');
  const blocked = plan.steps.filter(s => s.status === 'blocked');

  const lines: string[] = [];
  if (completed.length > 0) {
    lines.push(`Completed ${completed.length} of ${plan.steps.length} planned steps for: **${plan.goal}**`);
    for (const s of completed) {
      lines.push(`\n### ${s.title}\n${s.outputText || s.outputSummary || 'Done.'}`);
      if (Array.isArray(s.artifacts) && s.artifacts.length > 0) {
        for (const art of s.artifacts) {
          lines.push(
            `\n\`\`\`file\n${JSON.stringify(
              {
                filename: art.filename,
                ...(art.title ? { title: art.title } : {}),
                ...(art.description ? { description: art.description } : {}),
                content: art.content,
              },
              null,
              2
            )}\n\`\`\``
          );
        }
      }
    }
  }

  if (failed.length > 0 || blocked.length > 0) {
    lines.push('\n### Unresolved Steps');
    for (const f of failed) {
      lines.push(`- **${f.title}** (Failed): ${f.error || 'Step could not complete.'}`);
    }
    for (const b of blocked) {
      lines.push(`- **${b.title}** (Blocked): ${b.blockedReason || 'Waiting on failed prerequisite.'}`);
    }
  }

  return lines.join('\n').trim() || 'Task execution finished.';
}

async function synthesizeFinalAnswer(params: {
  plan: TaskPlan;
  apiKey?: string;
  baseUrl?: string;
  model: string;
  modelName: string;
  systemPrompt: string;
  historyMessages?: Array<{ role: 'user' | 'assistant'; content: string }>;
  temperature: number;
  maxTokens: number;
  topP?: number;
  abortSignal?: AbortSignal;
  skipLlmSynthesis?: boolean;
  onChunk: (c: string) => void;
}): Promise<string> {
  const { plan } = params;

  if (params.skipLlmSynthesis || !params.apiKey || !params.baseUrl) {
    const text = buildFallbackSynthesisText(plan);
    params.onChunk(text);
    return text;
  }

  const completedReport = plan.steps.map(s => ({
    id: s.id,
    title: s.title,
    tool: s.tool,
    status: s.status,
    ...(s.recoveryAttempted ? { recovered: true, recoveryNote: s.recoveryNote } : {}),
    ...(s.status === 'completed'
      ? { summary: s.outputSummary, output: (s.outputText || '').slice(0, 2200) }
      : s.status === 'failed'
      ? { error: s.error }
      : s.status === 'blocked'
      ? { blockedReason: s.blockedReason }
      : {}),
  }));

  const artifactsToPreserve = plan.steps.flatMap(s => s.artifacts || []);
  const artifactBlocks = artifactsToPreserve
    .map(
      art =>
        `\`\`\`file\n${JSON.stringify(
          {
            filename: art.filename,
            ...(art.title ? { title: art.title } : {}),
            ...(art.description ? { description: art.description } : {}),
            content: art.content,
          },
          null,
          2
        )}\n\`\`\``
    )
    .join('\n\n');

  const synthesisInstruction = `${params.systemPrompt}

TASK EXECUTION REPORT (Verified Results Only):
Goal: ${plan.goal}
Overall Status: ${plan.status}
${plan.resumedFromCheckpoint ? 'Note: Resumed from saved checkpoint; completed steps were preserved without duplication.\n' : ''}
Steps:
${JSON.stringify(completedReport, null, 2)}

SYNTHESIS RULES:
1. Deliver the complete, helpful final response to the user's request based strictly on the verified step outputs above.
2. NEVER output \`\`\`tool_call blocks; all steps have finished executing.
3. If any step failed or was blocked, state what succeeded cleanly and honestly explain the unresolved failures or blocked dependencies without fabricating missing facts.
4. Cite exact URLs from completed web results when referencing online sources.
5. ${artifactBlocks ? 'Include any created downloadable ```file block below verbatim if helpful for download.' : 'Keep formatting crisp and clear.'}
6. Keep any verification or synthesis deliberation inside internal reasoning; send only the polished final message to the user without narrating internal plan steps.`;

  const controller = new AbortController();
  const connTimer = setTimeout(() => controller.abort(new Error('Synthesis timeout')), CHAT_CONNECTION_TIMEOUT_MS);
  connTimer.unref?.();
  const onParentAbort = () => controller.abort();
  params.abortSignal?.addEventListener('abort', onParentAbort);

  const nvidiaUrl = `${params.baseUrl.replace(/\/+$/, '')}/chat/completions`;
  const messagesPayload = [
    { role: 'system', content: synthesisInstruction },
    ...(params.historyMessages || []).slice(-6),
    {
      role: 'user',
      content: `Synthesize the final answer for: "${plan.originalRequest}".${
        artifactBlocks ? `\n\nCreated file artifact(s) to surface:\n${artifactBlocks}` : ''
      }`,
    },
  ];

  try {
    const response = await fetch(nvidiaUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${params.apiKey}`,
        'Accept': 'text/event-stream',
      },
      body: JSON.stringify({
        model: params.model,
        messages: messagesPayload,
        temperature: params.temperature,
        max_tokens: params.maxTokens,
        ...(typeof params.topP === 'number' ? { top_p: params.topP } : {}),
        stream: true,
      }),
      signal: controller.signal,
    });

    clearTimeout(connTimer);

    if (!response.ok || !response.body) {
      const fallback = buildFallbackSynthesisText(plan);
      params.onChunk(fallback);
      return fallback;
    }

    const streamState = createReasoningStreamState();
    const reader = response.body.getReader();
    const decoder = new TextDecoder('utf-8');
    let buffer = '';
    let streamedVisible = '';
    let idleTimer: ReturnType<typeof setTimeout> | null = null;

    const resetIdle = () => {
      if (idleTimer) clearTimeout(idleTimer);
      idleTimer = setTimeout(() => reader.cancel().catch(() => {}), CHAT_STREAM_IDLE_TIMEOUT_MS);
    };

    const emitRaw = (rawChunk: string) => {
      streamedVisible += rawChunk;
      params.onChunk(rawChunk);
    };

    const handleLine = (rawLine: string) => {
      const trimmed = rawLine.trim();
      if (!trimmed || !trimmed.startsWith('data:')) return;
      const dataStr = trimmed.slice(5).trim();
      if (!dataStr || dataStr === '[DONE]') return;
      try {
        const parsed = JSON.parse(dataStr);
        const choice = parsed?.choices?.[0];
        if (!choice) return;
        const delta = choice.delta || choice.message;
        if (!delta) return;
        const chunks = processUpstreamDelta(
          {
            content: delta.content,
            reasoning: delta.reasoning_content || delta.reasoning,
            text: choice.text,
          },
          streamState
        );
        for (const c of chunks) emitRaw(c);
      } catch {
        // skip
      }
    };

    resetIdle();
    try {
      while (true) {
        if (params.abortSignal?.aborted) {
          await reader.cancel().catch(() => {});
          break;
        }
        const { done, value } = await reader.read();
        if (done) {
          buffer += decoder.decode();
          for (const line of buffer.split(/\r?\n/)) handleLine(line);
          break;
        }
        resetIdle();
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split(/\r?\n/);
        buffer = lines.pop() || '';
        for (const line of lines) handleLine(line);
      }
    } finally {
      if (idleTimer) clearTimeout(idleTimer);
    }

    for (const closing of finalizeReasoningStream(streamState)) {
      emitRaw(closing);
    }

    if (!streamState.accumulatedContent.trim()) {
      const fallback = buildFallbackSynthesisText(plan);
      params.onChunk(fallback);
      return fallback;
    }

    return streamedVisible;
  } catch {
    const fallback = buildFallbackSynthesisText(plan);
    params.onChunk(fallback);
    return fallback;
  } finally {
    clearTimeout(connTimer);
    params.abortSignal?.removeEventListener('abort', onParentAbort);
  }
}

/**
 * Executes a validated TaskPlan DAG sequentially & in parallel via the existing
 * Universal Tool Engine (`web`, `file`, `code_executor`), with bounded recovery,
 * branch isolation, checkpoint callbacks, and resume support.
 */
export async function executeTaskPlan(
  params: ExecuteTaskPlanParams
): Promise<ExecuteTaskPlanResult> {
  const startTime = Date.now();
  const maxConcurrency = Math.max(1, Math.min(5, params.maxConcurrency ?? 3));
  const retryBackoffMs = Math.max(0, Math.min(2000, params.retryBackoffMs ?? 120));
  const activeFiles = params.activeFiles || [];

  const plan: TaskPlan = {
    ...params.taskPlan,
    steps: params.taskPlan.steps.map(s => ({ ...s, dependsOn: [...(s.dependsOn || [])] })),
    sources: [...(params.taskPlan.sources || [])],
  };

  const stepMap = new Map<string, TaskStep>(plan.steps.map(s => [s.id, s]));
  const completedStepsMap = new Map<string, TaskStep>();
  const completedIdempotencyMap = new Map<string, TaskStep>();
  const accumulatedSources: SearchSource[] = [];
  const seenSourceUrls = new Set<string>();
  const collectedArtifacts: ValidatedFileArtifact[] = [];
  const turnCache = new Map<string, unknown>();

  const appendUniqueSources = (incoming: SearchSource[] | undefined) => {
    if (!Array.isArray(incoming) || incoming.length === 0) return;
    let added = false;
    for (const src of incoming) {
      const key = normalizeUrlKey(src.url);
      if (seenSourceUrls.has(key)) continue;
      seenSourceUrls.add(key);
      accumulatedSources.push(src);
      added = true;
    }
    if (added) {
      plan.sources = [...accumulatedSources];
      params.callbacks.onSearchResults([...accumulatedSources]);
    }
  };

  appendUniqueSources(plan.sources);

  let skippedCompletedStepsCount = 0;
  for (const step of plan.steps) {
    if (step.status === 'completed') {
      skippedCompletedStepsCount++;
      completedStepsMap.set(step.id, step);
      const key = step.idempotencyKey || buildStepIdempotencyKey(step.tool, step.arguments);
      completedIdempotencyMap.set(key, step);
      if (step.sources) appendUniqueSources(step.sources);
      if (step.artifacts) collectedArtifacts.push(...step.artifacts);
    }
  }

  const toolContext: ToolExecutionContext = {
    tavilyApiKey: params.tavilyApiKey,
    webSearchEnabled: params.webSearchEnabled,
    activeFiles,
    userQuery: plan.originalRequest,
    abortSignal: params.abortSignal,
    turnCache,
  };

  const runTool =
    params.toolRunner ||
    ((req: CustomToolCallRequest, ctx: ToolExecutionContext) =>
      UNIVERSAL_TOOL_REGISTRY.executeCall(req, ctx));

  const emitCheckpoint = () => {
    const nowIso = new Date().toISOString();
    plan.status = computeTaskOverallStatus(plan.steps);
    plan.updatedAt = nowIso;
    plan.lastCheckpointAt = nowIso;
    params.callbacks.onTaskUpdate({
      ...plan,
      steps: plan.steps.map(s => ({ ...s })),
      sources: [...accumulatedSources],
    });
  };

  let executedStepsCount = 0;
  let recoveredStepsCount = 0;

  const runSingleStep = async (step: TaskStep) => {
    if (params.abortSignal?.aborted) return;

    const resolvedArgs = buildStepArgumentsWithDependencies(step, completedStepsMap);
    const idempKey = buildStepIdempotencyKey(step.tool, resolvedArgs);
    step.idempotencyKey = idempKey;

    // Duplicate call prevention across steps / resumed checkpoints
    const existingCompleted = completedIdempotencyMap.get(idempKey);
    if (existingCompleted) {
      step.status = 'completed';
      step.completedAt = Date.now();
      step.durationMs = 1;
      step.outputSummary = existingCompleted.outputSummary
        ? `${existingCompleted.outputSummary} (reused prior verified output)`
        : 'Reused prior verified step output';
      step.outputText = existingCompleted.outputText;
      step.sources = existingCompleted.sources;
      step.artifacts = existingCompleted.artifacts;
      completedStepsMap.set(step.id, step);
      emitCheckpoint();
      return;
    }

    executedStepsCount++;
    step.status = 'running';
    step.startedAt = Date.now();
    emitCheckpoint();

    const actId = `act_task_${step.id}_${step.startedAt}`;
    params.callbacks.onActivity({
      id: actId,
      type: step.tool === 'web' ? 'search' : step.tool === 'code_executor' ? 'code_verify' : 'file_inspect',
      toolName: step.tool,
      callId: step.id,
      title: step.title,
      detail: step.description,
      status: 'running',
      startTime: step.startedAt,
      technicalDetails: {
        argumentsSummary: sanitizeStepArgumentsForDisplay(step.tool, resolvedArgs),
      },
    });

    if (step.tool === 'web' && (resolvedArgs.query || resolvedArgs.url)) {
      params.callbacks.onSearchStatus({
        status: 'searching',
        query: String(resolvedArgs.query || resolvedArgs.url),
      });
    }

    let currentArgs = resolvedArgs;
    let lastResult: UniversalToolCallResult<any>;

    while (true) {
      if (params.abortSignal?.aborted) {
        step.status = 'planned';
        emitCheckpoint();
        return;
      }

      lastResult = await runTool(
        {
          callId: `${step.id}_try_${step.retryCount + 1}`,
          name: step.tool,
          arguments: currentArgs,
        },
        toolContext
      );

      if (lastResult.ok) {
        break;
      }

      const classification = classifyStepFailure(step, lastResult);
      const canAttemptRecovery =
        classification.recoverable && step.retryCount < Math.max(0, Math.min(2, step.maxRetries));

      if (!canAttemptRecovery) {
        step.status = 'failed';
        step.completedAt = Date.now();
        step.durationMs = Math.max(1, step.completedAt - (step.startedAt || step.completedAt));
        step.error = lastResult.error || classification.cause;
        if (step.tool === 'web' && (currentArgs.query || currentArgs.url)) {
          params.callbacks.onSearchStatus({
            status: 'failed',
            query: String(currentArgs.query || currentArgs.url),
          });
        }
        params.callbacks.onActivity({
          id: actId,
          type: step.tool === 'web' ? 'search' : step.tool === 'code_executor' ? 'code_verify' : 'file_inspect',
          toolName: step.tool,
          callId: step.id,
          title: step.title,
          detail: step.description,
          status: 'failed',
          startTime: step.startedAt || step.completedAt,
          completedTime: step.completedAt,
          durationMs: step.durationMs,
          error: step.error,
          technicalDetails: {
            argumentsSummary: sanitizeStepArgumentsForDisplay(step.tool, currentArgs),
          },
        });
        emitCheckpoint();
        return;
      }

      // Transition to Recovering state and apply bounded correction
      step.status = 'recovering';
      step.recoveryAttempted = true;
      step.retryCount++;
      step.recoveryNote = `Recovering (${step.retryCount}/${step.maxRetries}): ${classification.cause}`;
      emitCheckpoint();

      params.callbacks.onActivity({
        id: actId,
        type: step.tool === 'web' ? 'search' : step.tool === 'code_executor' ? 'code_verify' : 'file_inspect',
        toolName: step.tool,
        callId: step.id,
        title: `Recovering: ${step.title}`,
        detail: step.recoveryNote,
        status: 'running',
        startTime: step.startedAt || Date.now(),
      });

      const repair = await applyDeterministicOrAssistedRecovery({
        step,
        classification,
        resolvedArgs: currentArgs,
        toolResult: lastResult,
        activeFiles,
        apiKey: params.apiKey,
        baseUrl: params.baseUrl,
        model: params.model,
        abortSignal: params.abortSignal,
        recoveryRepairFn: params.recoveryRepairFn,
      });

      if (!repair) {
        step.status = 'failed';
        step.completedAt = Date.now();
        step.durationMs = Math.max(1, step.completedAt - (step.startedAt || step.completedAt));
        step.error = lastResult.error || classification.cause;
        emitCheckpoint();
        return;
      }

      step.recoveryNote = repair.note;
      currentArgs = repair.repairedArgs;
      if (retryBackoffMs > 0) {
        await new Promise(resolve => setTimeout(resolve, retryBackoffMs));
      }
    }

    // Step succeeded
    const completedAt = Date.now();
    step.status = 'completed';
    step.completedAt = completedAt;
    step.durationMs = Math.max(1, completedAt - (step.startedAt || completedAt));
    step.outputSummary = lastResult.summary;
    step.outputText = serializeToolOutputText(step.tool, lastResult);
    step.error = undefined;

    if (step.recoveryAttempted) {
      recoveredStepsCount++;
    }

    if (step.tool === 'web' && lastResult.result) {
      const webOut = lastResult.result as WebToolOutput;
      if (Array.isArray(webOut.sources) && webOut.sources.length > 0) {
        step.sources = webOut.sources;
        appendUniqueSources(webOut.sources);
      }
      if (currentArgs.query || currentArgs.url) {
        params.callbacks.onSearchStatus({
          status: 'completed',
          query: String(currentArgs.query || currentArgs.url),
        });
      }
    }

    if (step.tool === 'file' && lastResult.result?.createdArtifact) {
      const art = lastResult.result.createdArtifact as ValidatedFileArtifact;
      step.artifacts = [art];
      collectedArtifacts.push(art);
    }

    completedStepsMap.set(step.id, step);
    completedIdempotencyMap.set(idempKey, step);

    params.callbacks.onActivity({
      id: actId,
      type: step.tool === 'web' ? 'search' : step.tool === 'code_executor' ? 'code_verify' : 'file_output',
      toolName: step.tool,
      callId: step.id,
      title: step.title,
      detail: step.description,
      status: 'completed',
      startTime: step.startedAt || completedAt,
      completedTime: completedAt,
      durationMs: step.durationMs,
      resultSummary: step.recoveryAttempted
        ? `${step.outputSummary} (recovered automatically)`
        : step.outputSummary,
      ...(lastResult.logs ? { logs: lastResult.logs } : {}),
      technicalDetails: {
        argumentsSummary: sanitizeStepArgumentsForDisplay(step.tool, currentArgs),
        ...(step.outputText ? { resultPreview: step.outputText.slice(0, 400) } : {}),
        ...(lastResult.metrics ? { metrics: lastResult.metrics } : {}),
      },
    });

    emitCheckpoint();
  };

  // Emit initial planned checkpoint immediately so UI renders the plan right away
  emitCheckpoint();

  // Wave scheduler: propagate blocked dependencies, execute independent ready steps in bounded parallel pool
  while (true) {
    if (params.abortSignal?.aborted) {
      plan.updatedAt = new Date().toISOString();
      return {
        ok: false,
        aborted: true,
        taskPlan: plan,
        sources: accumulatedSources,
        artifacts: collectedArtifacts,
        executedStepsCount,
        skippedCompletedStepsCount,
        recoveredStepsCount,
        failedStepsCount: plan.steps.filter(s => s.status === 'failed').length,
        blockedStepsCount: plan.steps.filter(s => s.status === 'blocked').length,
        assistantText: '',
      };
    }

    // 1. Propagate blocked status transitively
    let newlyBlocked = false;
    for (const step of plan.steps) {
      if (step.status !== 'planned') continue;
      for (const depId of step.dependsOn) {
        const depStep = stepMap.get(depId);
        if (!depStep) continue;
        if (depStep.status === 'failed' || depStep.status === 'blocked') {
          step.status = 'blocked';
          step.blockedReason =
            depStep.status === 'failed'
              ? `Blocked because prerequisite "${depStep.title}" failed.`
              : `Blocked because prerequisite "${depStep.title}" was blocked.`;
          newlyBlocked = true;
          params.callbacks.onActivity({
            id: `act_blocked_${step.id}_${Date.now()}`,
            type: 'tool_call',
            toolName: step.tool,
            callId: step.id,
            title: `Blocked: ${step.title}`,
            detail: step.blockedReason,
            status: 'failed',
            startTime: Date.now(),
            completedTime: Date.now() + 1,
            durationMs: 1,
            error: step.blockedReason,
          });
          break;
        }
      }
    }
    if (newlyBlocked) {
      emitCheckpoint();
      continue;
    }

    // 2. Find ready planned steps (all deps completed)
    const readySteps = plan.steps.filter(
      step =>
        step.status === 'planned' &&
        step.dependsOn.every(depId => stepMap.get(depId)?.status === 'completed')
    );

    if (readySteps.length === 0) {
      // Safety net: if any step stays 'planned' due to missing prerequisite ID, mark blocked
      const stuckSteps = plan.steps.filter(s => s.status === 'planned');
      if (stuckSteps.length > 0) {
        for (const s of stuckSteps) {
          s.status = 'blocked';
          s.blockedReason = 'Blocked because required prerequisite output is unavailable.';
        }
        emitCheckpoint();
      }
      break;
    }

    // 3. Execute ready steps in parallel up to maxConcurrency
    let cursor = 0;
    const worker = async () => {
      while (true) {
        if (params.abortSignal?.aborted) break;
        const idx = cursor++;
        if (idx >= readySteps.length) break;
        await runSingleStep(readySteps[idx]);
      }
    };

    const workersCount = Math.min(maxConcurrency, readySteps.length);
    await Promise.all(Array.from({ length: workersCount }, () => worker()));
  }

  // Finalize plan status & timestamps
  const failedStepsCount = plan.steps.filter(s => s.status === 'failed').length;
  const blockedStepsCount = plan.steps.filter(s => s.status === 'blocked').length;
  const nowIso = new Date().toISOString();
  plan.status = computeTaskOverallStatus(plan.steps);
  plan.completedAt = nowIso;
  plan.updatedAt = nowIso;
  plan.lastCheckpointAt = nowIso;
  plan.totalDurationMs = Math.max(1, Date.now() - startTime);

  const synthStart = Date.now();
  const synthId = `act_task_synth_${synthStart}`;
  params.callbacks.onActivity({
    id: synthId,
    type: 'generation',
    title: 'Synthesizing task results',
    detail: `Preparing final response from ${plan.steps.filter(s => s.status === 'completed').length} completed steps`,
    status: 'running',
    startTime: synthStart,
  });

  const assistantText = await synthesizeFinalAnswer({
    plan,
    apiKey: params.apiKey,
    baseUrl: params.baseUrl,
    model: params.model,
    modelName: params.modelName,
    systemPrompt: params.systemPrompt,
    historyMessages: params.historyMessages,
    temperature: params.temperature ?? 0.3,
    maxTokens: params.maxTokens ?? 4096,
    topP: params.topP,
    abortSignal: params.abortSignal,
    skipLlmSynthesis: params.skipFinalLlmSynthesis,
    onChunk: params.callbacks.onChunk,
  });

  plan.finalSummary = assistantText.slice(0, 600);
  emitCheckpoint();

  const synthEnd = Date.now();
  params.callbacks.onActivity({
    id: synthId,
    type: 'generation',
    title: 'Task response completed',
    detail: `Synthesized via ${params.modelName}`,
    status: 'completed',
    startTime: synthStart,
    completedTime: synthEnd,
    durationMs: Math.max(1, synthEnd - synthStart),
    resultSummary:
      failedStepsCount > 0 || blockedStepsCount > 0
        ? `Completed with ${failedStepsCount} failed and ${blockedStepsCount} blocked steps`
        : 'All planned steps completed',
  });

  return {
    ok: true,
    taskPlan: plan,
    sources: accumulatedSources,
    artifacts: collectedArtifacts,
    executedStepsCount,
    skippedCompletedStepsCount,
    recoveredStepsCount,
    failedStepsCount,
    blockedStepsCount,
    assistantText,
  };
}
