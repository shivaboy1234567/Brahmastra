import { AttachedFilePayload } from '../types/chat.ts';

export type CanonicalToolName = 'web' | 'file' | 'code_executor';

export type ToolPermissionLevel =
  | 'read_only'
  | 'sandbox_compute'
  | 'external_network'
  | 'sensitive';

export interface ToolPermissionDecision {
  allowed: boolean;
  level: ToolPermissionLevel;
  reason: string;
  requiresExplicitApproval?: boolean;
}

export interface ToolExecutionContext {
  tavilyApiKey?: string;
  tavilyTimeoutMs?: number;
  webSearchEnabled?: boolean;
  activeFiles?: AttachedFilePayload[];
  userQuery?: string;
  allowSensitiveOperations?: boolean;
  abortSignal?: AbortSignal;
  /** Optional per-turn query/page cache shared across calls in a turn */
  turnCache?: Map<string, unknown>;
}

export interface UniversalToolExecutionOutcome<TData = unknown> {
  ok: boolean;
  summary: string;
  data?: TData;
  error?: string;
  errorCode?: string;
  retryable?: boolean;
  retryAfterSec?: number;
  logs?: string[];
  metrics?: string[];
}

export interface UniversalToolDefinition<TInput = unknown, TOutput = unknown> {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
  permissionLevel: ToolPermissionLevel;
  timeoutMs: number;
  retryable?: boolean;
  maxRetries?: number;
  validateInput: (
    rawInput: unknown,
    context?: ToolExecutionContext
  ) => { valid: true; data: TInput } | { valid: false; error: string };
  evaluatePermission?: (
    input: TInput,
    context?: ToolExecutionContext
  ) => ToolPermissionDecision;
  execute: (
    input: TInput,
    context: ToolExecutionContext
  ) => Promise<UniversalToolExecutionOutcome<TOutput>>;
}

export interface CustomToolCallRequest {
  callId: string;
  name: string;
  arguments: unknown;
  rawSource?: 'native' | 'custom_json';
}

export interface UniversalToolCallResult<TData = unknown> {
  callId: string;
  name: string;
  ok: boolean;
  status: 'completed' | 'failed' | 'denied' | 'timed_out';
  summary: string;
  result?: TData;
  error?: string;
  durationMs: number;
  attempts: number;
  permission: ToolPermissionDecision;
  logs?: string[];
  metrics?: string[];
}

export interface ToolAuditLogEntry {
  timestamp: string;
  callId: string;
  toolName: string;
  status: UniversalToolCallResult['status'];
  permissionLevel: ToolPermissionLevel;
  allowed: boolean;
  attempts: number;
  durationMs: number;
  summary: string;
  error?: string;
}

export interface ParsedCustomToolCalls {
  validCalls: CustomToolCallRequest[];
  invalidCalls: Array<{
    callId: string;
    name: string;
    error: string;
    rawSnippet: string;
  }>;
  hasToolCallSyntax: boolean;
  cleanedText: string;
}

export interface ExecuteBatchOptions {
  parallel?: boolean;
  maxConcurrency?: number;
  onToolStart?: (req: CustomToolCallRequest, tool?: UniversalToolDefinition<any, any>) => void;
  onToolComplete?: (res: UniversalToolCallResult<any>, req: CustomToolCallRequest) => void;
}

const DEFAULT_MAX_CONCURRENCY = 3;

/**
 * Normalizes minor harmless JSON formatting issues (trailing commas, smart quotes around keys)
 * without ever guessing missing brackets or corrupt payloads.
 */
function normalizeRelaxedJson(raw: string): string {
  return raw
    .replace(/^\uFEFF/, '')
    .trim()
    .replace(/,\s*([}\]])/g, '$1');
}

function generateCallId(index: number): string {
  return `call_json_${Date.now()}_${index + 1}`;
}

function coerceToolCallObject(
  candidate: unknown,
  index: number
):
  | { ok: true; request: CustomToolCallRequest }
  | { ok: false; callId: string; name: string; error: string } {
  if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) {
    return {
      ok: false,
      callId: generateCallId(index),
      name: 'unknown',
      error: 'Tool call entry must be a JSON object with `tool` (or `name`) and `arguments`.',
    };
  }

  const obj = candidate as Record<string, unknown>;
  const rawCallId =
    typeof obj.call_id === 'string' && obj.call_id.trim()
      ? obj.call_id.trim()
      : typeof obj.callId === 'string' && obj.callId.trim()
      ? obj.callId.trim()
      : typeof obj.id === 'string' && obj.id.trim()
      ? obj.id.trim()
      : generateCallId(index);

  const rawName =
    typeof obj.tool === 'string'
      ? obj.tool.trim()
      : typeof obj.name === 'string'
      ? obj.name.trim()
      : '';

  if (!rawName) {
    return {
      ok: false,
      callId: rawCallId,
      name: 'unknown',
      error: 'Missing required `tool` or `name` field in tool call JSON.',
    };
  }

  let parsedArgs: unknown = obj.arguments !== undefined ? obj.arguments : obj.args ?? obj.input;
  if (parsedArgs === undefined) {
    // Allow flat `{ tool: "web", query: "..." }` only if explicit extra keys exist besides metadata keys
    const reserved = new Set(['tool', 'name', 'call_id', 'callId', 'id']);
    const remainingEntries = Object.entries(obj).filter(([k]) => !reserved.has(k));
    if (remainingEntries.length > 0) {
      parsedArgs = Object.fromEntries(remainingEntries);
    } else {
      parsedArgs = {};
    }
  } else if (typeof parsedArgs === 'string') {
    const trimmedArgs = parsedArgs.trim();
    if (trimmedArgs) {
      try {
        parsedArgs = JSON.parse(normalizeRelaxedJson(trimmedArgs));
      } catch {
        return {
          ok: false,
          callId: rawCallId,
          name: rawName,
          error: 'Malformed JSON string inside `arguments`.',
        };
      }
    } else {
      parsedArgs = {};
    }
  }

  if (!parsedArgs || typeof parsedArgs !== 'object' || Array.isArray(parsedArgs)) {
    return {
      ok: false,
      callId: rawCallId,
      name: rawName,
      error: '`arguments` must be a JSON object.',
    };
  }

  return {
    ok: true,
    request: {
      callId: rawCallId,
      name: rawName,
      arguments: parsedArgs,
      rawSource: 'custom_json',
    },
  };
}

function tryParseToolPayload(
  rawJson: string,
  baseIndex: number
):
  | { parsed: true; entries: Array<ReturnType<typeof coerceToolCallObject>> }
  | { parsed: false; error: string } {
  const attempts = [rawJson.trim(), normalizeRelaxedJson(rawJson)];
  let value: unknown;
  let parsedOk = false;
  let lastErr = 'Invalid JSON';

  for (const candidate of attempts) {
    if (!candidate) continue;
    try {
      value = JSON.parse(candidate);
      parsedOk = true;
      break;
    } catch (err) {
      lastErr = err instanceof Error ? err.message : String(err);
    }
  }

  if (!parsedOk) {
    return { parsed: false, error: lastErr };
  }

  if (Array.isArray(value)) {
    return {
      parsed: true,
      entries: value.map((item, idx) => coerceToolCallObject(item, baseIndex + idx)),
    };
  }

  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    if (Array.isArray(record.tool_calls)) {
      return {
        parsed: true,
        entries: record.tool_calls.map((item, idx) => coerceToolCallObject(item, baseIndex + idx)),
      };
    }
    if (Array.isArray(record.calls)) {
      return {
        parsed: true,
        entries: record.calls.map((item, idx) => coerceToolCallObject(item, baseIndex + idx)),
      };
    }
    return {
      parsed: true,
      entries: [coerceToolCallObject(record, baseIndex)],
    };
  }

  return {
    parsed: false,
    error: 'Tool call payload must be a JSON object or array of tool call objects.',
  };
}

function looksLikeToolCallJsonBlock(content: string): boolean {
  const trimmed = content.trim();
  if (!trimmed.startsWith('{') && !trimmed.startsWith('[')) return false;
  return /"(?:tool|tool_calls|calls|call_id|callId)"\s*:/.test(trimmed);
}

/**
 * Parses custom JSON tool calls from model output (` ```tool_call `, ` ```tool `,
 * or ` ```json ` blocks matching the tool call schema).
 * Never executes malformed JSON; reports invalid blocks cleanly so the model can recover.
 */
export function parseCustomToolCallsFromText(text: string): ParsedCustomToolCalls {
  if (!text || !text.trim()) {
    return {
      validCalls: [],
      invalidCalls: [],
      hasToolCallSyntax: false,
      cleanedText: text || '',
    };
  }

  const validCalls: CustomToolCallRequest[] = [];
  const invalidCalls: ParsedCustomToolCalls['invalidCalls'] = [];
  let hasToolCallSyntax = false;

  const fenceRegex = /```(tool_call|tool|json)\s*\n([\s\S]*?)```/gi;
  const spansToStrip: Array<{ start: number; end: number }> = [];

  let match: RegExpExecArray | null;
  while ((match = fenceRegex.exec(text)) !== null) {
    const lang = match[1].toLowerCase();
    const body = match[2].trim();

    if (lang === 'json' && !looksLikeToolCallJsonBlock(body)) {
      continue;
    }

    hasToolCallSyntax = true;
    spansToStrip.push({ start: match.index, end: match.index + match[0].length });

    const parsed = tryParseToolPayload(body, validCalls.length + invalidCalls.length);
    if (!parsed.parsed) {
      invalidCalls.push({
        callId: generateCallId(validCalls.length + invalidCalls.length),
        name: 'unknown',
        error: `Malformed JSON in \`\`\`${lang} block: ${parsed.error}`,
        rawSnippet: body.slice(0, 240),
      });
      continue;
    }

    for (const entry of parsed.entries) {
      if (entry.ok) {
        validCalls.push(entry.request);
      } else {
        invalidCalls.push({
          callId: entry.callId,
          name: entry.name,
          error: entry.error,
          rawSnippet: body.slice(0, 240),
        });
      }
    }
  }

  // Also detect an unclosed ```tool_call block at end of output so we report a clean error instead of leaking JSON
  if (spansToStrip.length === 0) {
    const unclosedMatch = /```(tool_call|tool)\s*\n([\s\S]*)$/i.exec(text);
    if (unclosedMatch) {
      hasToolCallSyntax = true;
      spansToStrip.push({ start: unclosedMatch.index, end: text.length });
      const body = unclosedMatch[2].trim();
      const parsed = tryParseToolPayload(body, 0);
      if (parsed.parsed) {
        for (const entry of parsed.entries) {
          if (entry.ok) {
            validCalls.push(entry.request);
          } else {
            invalidCalls.push({
              callId: entry.callId,
              name: entry.name,
              error: entry.error,
              rawSnippet: body.slice(0, 240),
            });
          }
        }
      } else {
        invalidCalls.push({
          callId: generateCallId(0),
          name: 'unknown',
          error: `Incomplete or malformed \`\`\`${unclosedMatch[1]} JSON block: ${parsed.error}`,
          rawSnippet: body.slice(0, 240),
        });
      }
    }
  }

  // Fallback: detect raw standalone JSON tool-call payload if model omitted code fence
  if (!hasToolCallSyntax) {
    const trimmed = text.trim();
    if (
      (trimmed.startsWith('{') && trimmed.endsWith('}') && /"(?:tool|tool_calls)"\s*:/.test(trimmed)) ||
      (trimmed.startsWith('[') && trimmed.endsWith(']') && /"(?:tool|name)"\s*:/.test(trimmed))
    ) {
      const parsed = tryParseToolPayload(trimmed, 0);
      if (parsed.parsed && parsed.entries.some(e => e.ok)) {
        hasToolCallSyntax = true;
        spansToStrip.push({ start: 0, end: text.length });
        for (const entry of parsed.entries) {
          if (entry.ok) {
            validCalls.push(entry.request);
          } else {
            invalidCalls.push({
              callId: entry.callId,
              name: entry.name,
              error: entry.error,
              rawSnippet: trimmed.slice(0, 240),
            });
          }
        }
      }
    }
  }

  let cleanedText = text;
  if (spansToStrip.length > 0) {
    let cursor = 0;
    const parts: string[] = [];
    for (const span of spansToStrip.sort((a, b) => a.start - b.start)) {
      if (span.start > cursor) {
        parts.push(text.slice(cursor, span.start));
      }
      cursor = Math.max(cursor, span.end);
    }
    if (cursor < text.length) {
      parts.push(text.slice(cursor));
    }
    cleanedText = parts.join('\n').replace(/\n{3,}/g, '\n\n').trim();
  }

  return {
    validCalls,
    invalidCalls,
    hasToolCallSyntax,
    cleanedText,
  };
}

/**
 * Formats structured tool execution results back for both native and custom-JSON models.
 */
export function formatToolResultForModel(result: UniversalToolCallResult<unknown>): string {
  return JSON.stringify({
    call_id: result.callId,
    tool: result.name,
    ok: result.ok,
    status: result.status,
    duration_ms: result.durationMs,
    ...(result.ok
      ? { result: result.result ?? { summary: result.summary } }
      : { error: result.error || result.summary }),
  });
}

function defaultPermissionEvaluation(
  level: ToolPermissionLevel,
  context?: ToolExecutionContext
): ToolPermissionDecision {
  switch (level) {
    case 'read_only':
      return {
        allowed: true,
        level,
        reason: 'Read-only inspection operation permitted automatically.',
      };
    case 'sandbox_compute':
      return {
        allowed: true,
        level,
        reason: 'Isolated sandbox execution permitted under strict resource and network limits.',
      };
    case 'external_network':
      return {
        allowed: true,
        level,
        reason: 'Public external web lookup permitted.',
      };
    case 'sensitive':
      if (context?.allowSensitiveOperations) {
        return {
          allowed: true,
          level,
          reason: 'Sensitive operation explicitly authorized.',
        };
      }
      return {
        allowed: false,
        level,
        requiresExplicitApproval: true,
        reason: 'Sensitive operations require explicit user confirmation.',
      };
  }
}

/**
 * Extensible central registry & orchestration engine for Brahmāstra tools.
 */
export class UniversalToolRegistry {
  private readonly tools = new Map<string, UniversalToolDefinition<any, any>>();
  private readonly auditLogs: ToolAuditLogEntry[] = [];
  private readonly maxAuditLogs = 200;

  register<TInput, TOutput>(definition: UniversalToolDefinition<TInput, TOutput>): this {
    const cleanName = definition.name.trim();
    if (!cleanName || !/^[a-z][a-z0-9_]*$/.test(cleanName)) {
      throw new Error(`Invalid tool name "${definition.name}". Use lowercase snake_case.`);
    }
    if (this.tools.has(cleanName)) {
      throw new Error(`Tool "${cleanName}" is already registered.`);
    }
    if (!definition.inputSchema || definition.inputSchema.type !== 'object') {
      throw new Error(`Tool "${cleanName}" must define an object JSON inputSchema.`);
    }
    if (typeof definition.timeoutMs !== 'number' || definition.timeoutMs <= 0) {
      throw new Error(`Tool "${cleanName}" must specify a positive timeoutMs.`);
    }

    this.tools.set(cleanName, { ...definition, name: cleanName });
    return this;
  }

  has(name: string): boolean {
    return this.tools.has(name);
  }

  get(name: string): UniversalToolDefinition<any, any> | undefined {
    return this.tools.get(name);
  }

  list(): UniversalToolDefinition<any, any>[] {
    return Array.from(this.tools.values());
  }

  listNames(): string[] {
    return Array.from(this.tools.keys());
  }

  getAuditLogs(limit = 50): ToolAuditLogEntry[] {
    return this.auditLogs.slice(-Math.max(1, limit));
  }

  private recordAudit(entry: ToolAuditLogEntry) {
    this.auditLogs.push(entry);
    if (this.auditLogs.length > this.maxAuditLogs) {
      this.auditLogs.shift();
    }
    const statusLabel = entry.status.toUpperCase();
    console.log(
      `[ToolEngine] ${statusLabel} tool=${entry.toolName} callId=${entry.callId} perm=${entry.permissionLevel} attempts=${entry.attempts} duration=${entry.durationMs}ms${entry.error ? ` error=${entry.error}` : ''}`
    );
  }

  /**
   * Exports registered tool schemas in OpenAI / NVIDIA NIM `tools` format.
   */
  toOpenAiTools(allowedNames?: string[]): Array<{
    type: 'function';
    function: {
      name: string;
      description: string;
      parameters: Record<string, unknown>;
    };
  }> {
    const allowSet = allowedNames ? new Set(allowedNames) : null;
    return this.list()
      .filter(tool => !allowSet || allowSet.has(tool.name))
      .map(tool => ({
        type: 'function' as const,
        function: {
          name: tool.name,
          description: tool.description,
          parameters: tool.inputSchema,
        },
      }));
  }

  /**
   * Builds compact custom JSON tool documentation for models using the unified JSON calling protocol.
   */
  describeCustomJsonTools(allowedNames?: string[]): string {
    const allowSet = allowedNames ? new Set(allowedNames) : null;
    const selected = this.list().filter(tool => !allowSet || allowSet.has(tool.name));
    if (selected.length === 0) return '';

    const toolSpecs = selected.map(tool => {
      return `- \`${tool.name}\` (${tool.permissionLevel}): ${tool.description}\n  Schema: ${JSON.stringify(tool.inputSchema)}`;
    });

    return `AVAILABLE TOOLS (CUSTOM JSON CALLING PROTOCOL):
${toolSpecs.join('\n')}

When you need to execute one or more tools before answering, output ONLY a \`\`\`tool_call JSON block (single object or \`tool_calls\` array) without conversational filler or pre-tool narration, and wait for the tool results:
\`\`\`tool_call
{
  "call_id": "call_1",
  "tool": "tool_name",
  "arguments": { }
}
\`\`\`
For parallel independent tool calls:
\`\`\`tool_call
{
  "tool_calls": [
    { "call_id": "call_1", "tool": "...", "arguments": { } },
    { "call_id": "call_2", "tool": "...", "arguments": { } }
  ]
}
\`\`\`
RULES:
- Use exact tool names and valid JSON matching the schema above.
- Keep planning and tool selection inside internal reasoning; send a user-facing message only after tool results arrive (or when asking a necessary clarifying question).
- Never fabricate tool results. After receiving tool results, continue your final answer cleanly.`;
  }

  async executeCall<TOut = unknown>(
    request: CustomToolCallRequest,
    context: ToolExecutionContext = {}
  ): Promise<UniversalToolCallResult<TOut>> {
    const start = Date.now();
    const tool = this.tools.get(request.name);

    if (!tool) {
      const permission: ToolPermissionDecision = {
        allowed: false,
        level: 'sensitive',
        reason: `Unregistered tool "${request.name}".`,
      };
      const unknownRes: UniversalToolCallResult<TOut> = {
        callId: request.callId,
        name: request.name,
        ok: false,
        status: 'failed',
        summary: `Unknown tool: ${request.name}`,
        error: `Tool "${request.name}" is not registered. Registered tools: ${this.listNames().join(', ')}.`,
        durationMs: 0,
        attempts: 0,
        permission,
      };
      this.recordAudit({
        timestamp: new Date().toISOString(),
        callId: request.callId,
        toolName: request.name,
        status: 'failed',
        permissionLevel: permission.level,
        allowed: false,
        attempts: 0,
        durationMs: 0,
        summary: unknownRes.summary,
        error: unknownRes.error,
      });
      return unknownRes;
    }

    const validation = tool.validateInput(request.arguments, context);
    if (!validation.valid) {
      const permission: ToolPermissionDecision = {
        allowed: false,
        level: tool.permissionLevel,
        reason: 'Argument validation failed before permission approval.',
      };
      const invalidRes: UniversalToolCallResult<TOut> = {
        callId: request.callId,
        name: tool.name,
        ok: false,
        status: 'failed',
        summary: `${tool.name} input validation failed`,
        error: validation.error,
        durationMs: Math.max(1, Date.now() - start),
        attempts: 0,
        permission,
      };
      this.recordAudit({
        timestamp: new Date().toISOString(),
        callId: request.callId,
        toolName: tool.name,
        status: 'failed',
        permissionLevel: tool.permissionLevel,
        allowed: false,
        attempts: 0,
        durationMs: invalidRes.durationMs,
        summary: invalidRes.summary,
        error: invalidRes.error,
      });
      return invalidRes;
    }

    const permission = tool.evaluatePermission
      ? tool.evaluatePermission(validation.data, context)
      : defaultPermissionEvaluation(tool.permissionLevel, context);

    if (!permission.allowed) {
      const deniedRes: UniversalToolCallResult<TOut> = {
        callId: request.callId,
        name: tool.name,
        ok: false,
        status: 'denied',
        summary: `${tool.name} execution blocked by permission policy`,
        error: permission.reason,
        durationMs: Math.max(1, Date.now() - start),
        attempts: 0,
        permission,
      };
      this.recordAudit({
        timestamp: new Date().toISOString(),
        callId: request.callId,
        toolName: tool.name,
        status: 'denied',
        permissionLevel: permission.level,
        allowed: false,
        attempts: 0,
        durationMs: deniedRes.durationMs,
        summary: deniedRes.summary,
        error: deniedRes.error,
      });
      return deniedRes;
    }

    const maxAttempts = tool.retryable ? 1 + Math.max(0, tool.maxRetries ?? 1) : 1;
    let attempts = 0;
    let lastOutcome: UniversalToolExecutionOutcome<TOut> | null = null;
    let timedOut = false;

    while (attempts < maxAttempts) {
      if (context.abortSignal?.aborted) {
        const abortedRes: UniversalToolCallResult<TOut> = {
          callId: request.callId,
          name: tool.name,
          ok: false,
          status: 'failed',
          summary: `${tool.name} aborted`,
          error: 'Execution aborted before completion.',
          durationMs: Math.max(1, Date.now() - start),
          attempts,
          permission,
        };
        this.recordAudit({
          timestamp: new Date().toISOString(),
          callId: request.callId,
          toolName: tool.name,
          status: 'failed',
          permissionLevel: permission.level,
          allowed: true,
          attempts,
          durationMs: abortedRes.durationMs,
          summary: abortedRes.summary,
          error: abortedRes.error,
        });
        return abortedRes;
      }

      attempts++;
      timedOut = false;
      let timer: ReturnType<typeof setTimeout> | null = null;

      try {
        const timeoutPromise = new Promise<never>((_, reject) => {
          timer = setTimeout(() => {
            timedOut = true;
            reject(new Error(`${tool.name} timed out after ${tool.timeoutMs}ms`));
          }, tool.timeoutMs);
          timer.unref?.();
        });

        lastOutcome = await Promise.race([
          tool.execute(validation.data, context) as Promise<UniversalToolExecutionOutcome<TOut>>,
          timeoutPromise,
        ]);

        if (lastOutcome.ok) {
          break;
        }

        const shouldRetry =
          Boolean(tool.retryable) &&
          attempts < maxAttempts &&
          (lastOutcome.retryable === true ||
            lastOutcome.errorCode === 'TIMEOUT' ||
            lastOutcome.errorCode === 'NETWORK_ERROR' ||
            lastOutcome.errorCode === 'SERVER_ERROR');

        if (!shouldRetry) {
          break;
        }
      } catch (err) {
        const errMsg = err instanceof Error ? err.message : String(err);
        lastOutcome = {
          ok: false,
          summary: timedOut ? `${tool.name} timed out` : `${tool.name} execution failed`,
          error: errMsg,
          retryable: timedOut,
        };

        if (!tool.retryable || attempts >= maxAttempts) {
          break;
        }
      } finally {
        if (timer) {
          clearTimeout(timer);
        }
      }
    }

    const durationMs = Math.max(1, Date.now() - start);
    const ok = Boolean(lastOutcome?.ok);
    const status: UniversalToolCallResult['status'] = ok
      ? 'completed'
      : timedOut
      ? 'timed_out'
      : 'failed';

    const finalRes: UniversalToolCallResult<TOut> = {
      callId: request.callId,
      name: tool.name,
      ok,
      status,
      summary: lastOutcome?.summary || (ok ? `${tool.name} completed` : `${tool.name} failed`),
      ...(lastOutcome?.data !== undefined ? { result: lastOutcome.data } : {}),
      ...(!ok ? { error: lastOutcome?.error || 'Tool execution failed.' } : {}),
      durationMs,
      attempts,
      permission,
      ...(lastOutcome?.logs ? { logs: lastOutcome.logs } : {}),
      ...(lastOutcome?.metrics ? { metrics: lastOutcome.metrics } : {}),
    };

    this.recordAudit({
      timestamp: new Date().toISOString(),
      callId: request.callId,
      toolName: tool.name,
      status,
      permissionLevel: permission.level,
      allowed: true,
      attempts,
      durationMs,
      summary: finalRes.summary,
      error: finalRes.error,
    });

    return finalRes;
  }

  /**
   * Executes multiple tool calls either sequentially or in bounded-concurrency parallel workers.
   * Preserves request order and guarantees error isolation between independent calls.
   */
  async executeBatch(
    requests: CustomToolCallRequest[],
    context: ToolExecutionContext = {},
    options: ExecuteBatchOptions = {}
  ): Promise<UniversalToolCallResult<any>[]> {
    if (requests.length === 0) return [];

    const parallel = options.parallel ?? requests.length > 1;
    const maxConcurrency = Math.max(1, Math.min(6, options.maxConcurrency ?? DEFAULT_MAX_CONCURRENCY));

    if (!parallel || requests.length === 1) {
      const results: UniversalToolCallResult<any>[] = [];
      for (const req of requests) {
        options.onToolStart?.(req, this.get(req.name));
        const res = await this.executeCall(req, context);
        options.onToolComplete?.(res, req);
        results.push(res);
      }
      return results;
    }

    const results = new Array<UniversalToolCallResult<any>>(requests.length);
    let nextIdx = 0;

    const worker = async () => {
      while (true) {
        const currentIdx = nextIdx++;
        if (currentIdx >= requests.length) break;
        const req = requests[currentIdx];
        options.onToolStart?.(req, this.get(req.name));
        try {
          const res = await this.executeCall(req, context);
          results[currentIdx] = res;
          options.onToolComplete?.(res, req);
        } catch (err) {
          const fallbackRes: UniversalToolCallResult<any> = {
            callId: req.callId,
            name: req.name,
            ok: false,
            status: 'failed',
            summary: `${req.name} batch item failed`,
            error: err instanceof Error ? err.message : String(err),
            durationMs: 1,
            attempts: 1,
            permission: {
              allowed: false,
              level: 'sensitive',
              reason: 'Unexpected batch error',
            },
          };
          results[currentIdx] = fallbackRes;
          options.onToolComplete?.(fallbackRes, req);
        }
      }
    };

    const workerCount = Math.min(maxConcurrency, requests.length);
    await Promise.allSettled(Array.from({ length: workerCount }, () => worker()));
    return results;
  }
}
