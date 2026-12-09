import { evaluateSafeFormula } from '../lib/safeFormula.ts';
import {
  AttachedFilePayload,
  SearchSource,
} from '../types/chat.ts';
import {
  extractSearchQuery,
  performWebSearchDetailed,
} from './search.ts';
import {
  formatAttachmentsForPrompt,
  summarizeFileStructure,
  validateServerAttachments,
} from '../lib/fileUpload.ts';
import type { ToolId } from '../assistant/capabilities.ts';

export interface ToolExecutionResult<T = unknown> {
  ok: boolean;
  toolId: ToolId;
  summary: string;
  data?: T;
  error?: string;
  durationMs: number;
}

export interface ToolDefinition<TInput = unknown, TOutput = unknown> {
  id: ToolId;
  name: string;
  description: string;
  timeoutMs: number;
  validateInput: (input: unknown) => { valid: true; data: TInput } | { valid: false; error: string };
  execute: (input: TInput) => Promise<ToolExecutionResult<TOutput>>;
}

export interface CalculatorToolOutput {
  expression: string;
  result: number;
  formatted: string;
}

export interface FileInspectToolOutput {
  files: AttachedFilePayload[];
  summaries: { name: string; summary: string; truncated: boolean }[];
  promptBlock: string;
  warnings: string[];
}

export interface WebSearchToolOutput {
  query: string;
  sources: SearchSource[];
  providerWarnings: string[];
}

/**
 * Extracts a safe arithmetic expression from natural language when possible.
 */
export function extractCalculatorExpression(prompt: string): string | null {
  const trimmed = prompt.trim();
  if (!trimmed) return null;

  // Reject variable-dependent or open-ended widget scenarios so widget/model handles them cleanly
  if (/\b(bill|tip|loan|mortgage|compound|principal|people|split)\b/i.test(trimmed)) {
    return null;
  }

  const normalized = trimmed
    .replace(/^(please\s+)?(calculate|compute|evaluate|solve|what is)\s+/i, '')
    .replace(/\?+$/, '')
    .replace(/\s*=\s*$/, '')
    .replace(/\b(sqrt|pow|abs|round|floor|ceil|min|max|log)\(/gi, m => `Math.${m.toLowerCase()}`)
    .replace(/Math\.Math\./g, 'Math.')
    .trim();

  if (!normalized || normalized.length > 200) return null;

  // Must contain at least one digit and one math operator or allowed Math function
  if (!/\d/.test(normalized) || !(/[\+\-\*\/\^]/.test(normalized) || /Math\./.test(normalized))) {
    return null;
  }

  // Test parse safely before returning
  const evaluated = evaluateSafeFormula(normalized, {});
  return evaluated !== null ? normalized : null;
}

export const webSearchTool: ToolDefinition<{ query: string }, WebSearchToolOutput> = {
  id: 'web_search',
  name: 'Web Search Grounding',
  description: 'Queries DuckDuckGo and Wikipedia for current real-world documentation and facts.',
  timeoutMs: 8000,
  validateInput(input: unknown) {
    if (!input || typeof input !== 'object' || typeof (input as any).query !== 'string') {
      return { valid: false, error: 'Search tool requires a string query.' };
    }
    const query = extractSearchQuery((input as any).query);
    if (!query) {
      return { valid: false, error: 'Search query cannot be empty.' };
    }
    return { valid: true, data: { query } };
  },
  async execute(input) {
    const start = Date.now();
    const detailed = await performWebSearchDetailed(input.query);
    const durationMs = Math.max(1, Date.now() - start);
    if (detailed.results.length === 0 && detailed.providerWarnings.length > 0) {
      return {
        ok: false,
        toolId: 'web_search',
        summary: 'Web search returned 0 results with provider warnings.',
        data: {
          query: input.query,
          sources: [],
          providerWarnings: detailed.providerWarnings,
        },
        error: detailed.providerWarnings.join('; '),
        durationMs,
      };
    }

    return {
      ok: true,
      toolId: 'web_search',
      summary: `Retrieved ${detailed.results.length} sources for "${input.query}"`,
      data: {
        query: input.query,
        sources: detailed.results,
        providerWarnings: detailed.providerWarnings,
      },
      durationMs,
    };
  },
};

export const safeCalculatorTool: ToolDefinition<{ expression: string }, CalculatorToolOutput> = {
  id: 'safe_calculator',
  name: 'Safe Math Evaluator',
  description: 'Evaluates arithmetic and safe Math.* expressions deterministically without eval().',
  timeoutMs: 1000,
  validateInput(input: unknown) {
    if (!input || typeof input !== 'object' || typeof (input as any).expression !== 'string') {
      return { valid: false, error: 'Calculator tool requires a string expression.' };
    }
    const expr = (input as any).expression.trim();
    if (!expr || expr.length > 500) {
      return { valid: false, error: 'Expression must be between 1 and 500 characters.' };
    }
    return { valid: true, data: { expression: expr } };
  },
  async execute(input) {
    const start = Date.now();
    const result = evaluateSafeFormula(input.expression, {});
    const durationMs = Math.max(1, Date.now() - start);
    if (result === null) {
      return {
        ok: false,
        toolId: 'safe_calculator',
        summary: `Could not evaluate "${input.expression}"`,
        error: 'Unsupported or invalid arithmetic expression.',
        durationMs,
      };
    }

    const formatted = Number.isInteger(result)
      ? result.toString()
      : Number(result.toFixed(8)).toString();

    return {
      ok: true,
      toolId: 'safe_calculator',
      summary: `${input.expression} = ${formatted}`,
      data: {
        expression: input.expression,
        result,
        formatted,
      },
      durationMs,
    };
  },
};

export const inspectUploadedFilesTool: ToolDefinition<{ attachments: unknown }, FileInspectToolOutput> = {
  id: 'inspect_uploaded_files',
  name: 'Uploaded File Inspector',
  description: 'Validates uploaded UTF-8 files and extracts structural summaries and bounded prompt context.',
  timeoutMs: 2000,
  validateInput(input: unknown) {
    if (!input || typeof input !== 'object' || !Array.isArray((input as any).attachments)) {
      return { valid: false, error: 'File inspector requires an attachments array.' };
    }
    return { valid: true, data: { attachments: (input as any).attachments } };
  },
  async execute(input) {
    const start = Date.now();
    const { valid, errors } = validateServerAttachments(input.attachments);
    const summaries = valid.map(f => ({
      name: f.name,
      summary: summarizeFileStructure(f),
      truncated: Boolean(f.truncated),
    }));
    const promptBlock = formatAttachmentsForPrompt(valid);
    const durationMs = Math.max(1, Date.now() - start);

    if (valid.length === 0) {
      return {
        ok: false,
        toolId: 'inspect_uploaded_files',
        summary: 'No valid readable files found in attachments.',
        data: { files: [], summaries: [], promptBlock: '', warnings: errors },
        error: errors.join(' ') || 'No valid attachments provided.',
        durationMs,
      };
    }

    return {
      ok: true,
      toolId: 'inspect_uploaded_files',
      summary: `Validated ${valid.length} file${valid.length === 1 ? '' : 's'}`,
      data: {
        files: valid,
        summaries,
        promptBlock,
        warnings: errors,
      },
      durationMs,
    };
  },
};

export const TOOL_REGISTRY: Record<ToolId, ToolDefinition<any, any>> = {
  web_search: webSearchTool,
  safe_calculator: safeCalculatorTool,
  inspect_uploaded_files: inspectUploadedFilesTool,
};

/**
 * Executes a registered backend tool with input validation and bounded timeout.
 */
export async function executeRegisteredTool<TOut = unknown>(
  toolId: ToolId,
  rawInput: unknown
): Promise<ToolExecutionResult<TOut>> {
  const tool = TOOL_REGISTRY[toolId];
  if (!tool) {
    return {
      ok: false,
      toolId,
      summary: `Unknown tool: ${toolId}`,
      error: `Tool "${toolId}" is not registered.`,
      durationMs: 0,
    };
  }

  const validation = tool.validateInput(rawInput);
  if (!validation.valid) {
    return {
      ok: false,
      toolId,
      summary: `${tool.name} input validation failed`,
      error: validation.error,
      durationMs: 0,
    };
  }

  const start = Date.now();
  try {
    const timeoutPromise = new Promise<ToolExecutionResult<TOut>>((_, reject) => {
      const timer = setTimeout(() => {
        reject(new Error(`${tool.name} timed out after ${tool.timeoutMs}ms`));
      }, tool.timeoutMs);
      timer.unref?.();
    });

    return await Promise.race([tool.execute(validation.data), timeoutPromise]);
  } catch (err) {
    return {
      ok: false,
      toolId,
      summary: `${tool.name} execution failed`,
      error: err instanceof Error ? err.message : String(err),
      durationMs: Math.max(1, Date.now() - start),
    };
  }
}
