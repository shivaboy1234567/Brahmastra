import { evaluateSafeFormula } from '../lib/safeFormula.ts';
import {
  AttachedFilePayload,
  SearchSource,
} from '../types/chat.ts';
import {
  searchTavily,
  TavilyRecency,
  validateWebToolArguments,
} from './search.ts';
import {
  formatAttachmentsForPrompt,
  summarizeFileStructure,
  validateServerAttachments,
} from '../lib/fileUpload.ts';
import { parseUploadedFilesBatch } from './fileExpert.ts';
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
  summaries: {
    name: string;
    extension: string;
    category: string;
    summary: string;
    truncated: boolean;
    partialNote?: string;
    statsSummary?: string;
    pageCount?: number;
    sheetNames?: string[];
    headings?: string[];
    slideCount?: number;
  }[];
  promptBlock: string;
  warnings: string[];
}

export interface WebSearchToolOutput {
  query: string;
  sources: SearchSource[];
  providerWarnings: string[];
  errorCode?: string;
  retryAfterSec?: number;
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

export const webSearchTool: ToolDefinition<
  { query: string; maxResults: number; recency?: TavilyRecency },
  WebSearchToolOutput
> = {
  id: 'web_search',
  name: 'Tavily Web Search',
  description: 'Search the internet via Tavily for current information, relevant websites, recent news and supporting sources.',
  timeoutMs: 12000,
  validateInput(input: unknown) {
    return validateWebToolArguments(input);
  },
  async execute(input) {
    const res = await searchTavily({
      query: input.query,
      maxResults: input.maxResults,
      recency: input.recency,
    });

    if (!res.ok) {
      return {
        ok: false,
        toolId: 'web_search',
        summary: res.error || 'Tavily web search failed.',
        data: {
          query: input.query,
          sources: [],
          providerWarnings: res.providerWarnings,
          errorCode: res.errorCode,
          retryAfterSec: res.retryAfterSec,
        },
        error: res.error || res.providerWarnings.join('; '),
        durationMs: res.durationMs,
      };
    }

    return {
      ok: true,
      toolId: 'web_search',
      summary: `Retrieved ${res.results.length} sources for "${input.query}"`,
      data: {
        query: input.query,
        sources: res.results,
        providerWarnings: res.providerWarnings,
      },
      durationMs: res.durationMs,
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

export const inspectUploadedFilesTool: ToolDefinition<
  { attachments: unknown[]; userQuery?: string },
  FileInspectToolOutput
> = {
  id: 'inspect_uploaded_files',
  name: 'File Expert Inspector',
  description: 'Validates uploaded PDF, DOCX, XLSX, PPTX, CSV, JSON, and code files, extracts structural sections, computes statistics, and prepares targeted prompt context.',
  timeoutMs: 15000,
  validateInput(input: unknown) {
    if (!input || typeof input !== 'object' || !Array.isArray((input as any).attachments)) {
      return { valid: false, error: 'File inspector requires an attachments array.' };
    }
    return {
      valid: true,
      data: {
        attachments: (input as any).attachments,
        userQuery: typeof (input as any).userQuery === 'string' ? (input as any).userQuery : '',
      },
    };
  },
  async execute(input) {
    const start = Date.now();

    const hasRawBinaryPayloads = input.attachments.some(
      a => a && typeof a === 'object' && typeof (a as any).base64Data === 'string'
    );

    let valid: AttachedFilePayload[] = [];
    let errors: string[] = [];

    if (hasRawBinaryPayloads) {
      const batch = await parseUploadedFilesBatch(input.attachments);
      valid = batch.files;
      errors = [...batch.errors, ...batch.warnings];
    } else {
      const validated = validateServerAttachments(input.attachments);
      valid = validated.valid;
      errors = validated.errors;
    }

    const summaries = valid.map(f => ({
      name: f.name,
      extension: f.extension,
      category: f.category || 'text',
      summary: f.structureSummary || summarizeFileStructure(f),
      truncated: Boolean(f.truncated),
      partialNote: f.partialNote,
      statsSummary: f.metadata?.statsSummary,
      pageCount: f.metadata?.pageCount,
      sheetNames: f.metadata?.sheetNames,
      headings: f.metadata?.headings,
      slideCount: f.metadata?.slideCount,
    }));

    const promptBlock = formatAttachmentsForPrompt(valid, input.userQuery || '');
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
      summary: `Extracted ${valid.length} file${valid.length === 1 ? '' : 's'}`,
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
