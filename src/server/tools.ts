import { evaluateSafeFormula } from '../lib/safeFormula.ts';
import {
  AttachedFilePayload,
  SearchSource,
} from '../types/chat.ts';
import {
  decodeHtmlEntities,
  normalizeUrlKey,
  SearchResponse,
  searchTavily,
  TavilyRecency,
  validateSafeWebUrl,
  validateWebToolArguments,
} from './search.ts';
import {
  formatAttachmentsForPrompt,
  selectRelevantFileContent,
  summarizeFileStructure,
  validateServerAttachments,
} from '../lib/fileUpload.ts';
import { validateAndNormalizeFileArtifact, ValidatedFileArtifact } from '../lib/fileArtifacts.ts';
import { parseUploadedFilesBatch } from './fileExpert.ts';
import {
  CodeExecutorInput,
  CodeExecutorResult,
  runSandboxedCode,
  validateCodeExecutorInput,
} from './codeExecutor.ts';
import {
  CanonicalToolName,
  CustomToolCallRequest,
  ToolExecutionContext,
  UniversalToolCallResult,
  UniversalToolDefinition,
  UniversalToolRegistry,
} from './toolEngine.ts';

export type { CanonicalToolName, ToolExecutionContext, UniversalToolCallResult };

export interface WebToolInput {
  action: 'search' | 'open_page';
  query?: string;
  url?: string;
  maxResults: number;
  recency?: TavilyRecency;
}

export interface WebToolOutput {
  action: 'search' | 'open_page';
  query?: string;
  url?: string;
  pageTitle?: string;
  extractedText?: string;
  truncated?: boolean;
  cachedDuplicate?: boolean;
  sources: SearchSource[];
  providerWarnings: string[];
  errorCode?: string;
  retryAfterSec?: number;
}

export type FileToolOperation = 'list' | 'read' | 'search' | 'compare' | 'transform' | 'create';

export interface FileToolInput {
  operation: FileToolOperation;
  filename?: string;
  filenames?: string[];
  query?: string;
  section?: string;
  startLine?: number;
  endLine?: number;
  attachments?: unknown[];
  outputFilename?: string;
  outputContent?: string;
  outputTitle?: string;
  outputDescription?: string;
}

export interface FileToolOutput {
  operation: FileToolOperation;
  files: Array<{
    name: string;
    extension: string;
    category: string;
    summary: string;
    lineCount: number;
    truncated: boolean;
    partialNote?: string;
    statsSummary?: string;
    pageCount?: number;
    sheetNames?: string[];
    headings?: string[];
    slideCount?: number;
  }>;
  content?: string;
  matches?: Array<{
    filename: string;
    sourceRef: string;
    excerpt: string;
  }>;
  comparison?: {
    comparedFiles: string[];
    summaryTable: Array<Record<string, unknown>>;
    excerpts: Array<{ filename: string; excerpt: string }>;
  };
  createdArtifact?: ValidatedFileArtifact;
  artifactBlock?: string;
  warnings: string[];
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

const MAX_WEBPAGE_FETCH_BYTES = 512 * 1024;
const MAX_WEBPAGE_EXTRACT_CHARS = 8_000;
const WEBPAGE_FETCH_TIMEOUT_MS = 8_000;
const MAX_REDIRECT_HOPS = 3;

/**
 * Extracts a deterministic arithmetic expression from simple numeric queries.
 */
export function extractCalculatorExpression(prompt: string): string | null {
  const trimmed = prompt.trim();
  if (!trimmed) return null;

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

  if (!/\d/.test(normalized) || !(/[\+\-\*\/\^]/.test(normalized) || /Math\./.test(normalized))) {
    return null;
  }

  const evaluated = evaluateSafeFormula(normalized, {});
  return evaluated !== null ? normalized : null;
}

export function evaluateDeterministicExpression(expression: string): {
  ok: boolean;
  expression: string;
  result?: number;
  formatted?: string;
  error?: string;
} {
  const result = evaluateSafeFormula(expression, {});
  if (result === null) {
    return {
      ok: false,
      expression,
      error: 'Unsupported or invalid arithmetic expression.',
    };
  }
  const formatted = Number.isInteger(result)
    ? result.toString()
    : Number(result.toFixed(8)).toString();
  return {
    ok: true,
    expression,
    result,
    formatted,
  };
}

/**
 * Internal helper used during chat preprocessing to validate & index uploaded files.
 */
export async function inspectAttachedFilesBatch(
  attachments: unknown[],
  userQuery = ''
): Promise<{
  ok: boolean;
  data: FileInspectToolOutput;
  error?: string;
  durationMs: number;
}> {
  const start = Date.now();
  const hasRawBinaryPayloads = attachments.some(
    a => a && typeof a === 'object' && typeof (a as any).base64Data === 'string'
  );

  let valid: AttachedFilePayload[] = [];
  let errors: string[] = [];

  if (hasRawBinaryPayloads) {
    const batch = await parseUploadedFilesBatch(attachments);
    valid = batch.files;
    errors = [...batch.errors, ...batch.warnings];
  } else {
    const validated = validateServerAttachments(attachments);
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

  const promptBlock = formatAttachmentsForPrompt(valid, userQuery);
  const durationMs = Math.max(1, Date.now() - start);

  return {
    ok: valid.length > 0,
    data: {
      files: valid,
      summaries,
      promptBlock,
      warnings: errors,
    },
    ...(valid.length === 0
      ? { error: errors.join(' ') || 'No valid attachments provided.' }
      : {}),
    durationMs,
  };
}

function extractReadableWebText(rawBody: string, contentType: string): { title: string; text: string } {
  const lowerCt = contentType.toLowerCase();
  if (!lowerCt.includes('html') && !lowerCt.includes('xml')) {
    const cleanText = rawBody.replace(/\r\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
    return { title: '', text: cleanText };
  }

  const titleMatch = rawBody.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i);
  const title = titleMatch ? decodeHtmlEntities(titleMatch[1].replace(/<[^>]+>/g, '')) : '';

  const stripped = rawBody
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(script|style|noscript|svg|canvas|iframe|nav|footer)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<\/(p|div|li|h[1-6]|tr|section|article|blockquote|br)\s*>/gi, '\n')
    .replace(/<(br|hr)\b[^>]*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, ' ');

  const lines = stripped
    .split('\n')
    .map(line => decodeHtmlEntities(line).trim())
    .filter(line => line.length > 0);

  return {
    title,
    text: lines.join('\n').replace(/\n{3,}/g, '\n\n').trim(),
  };
}

async function fetchPublicWebpage(
  targetUrl: string,
  abortSignal?: AbortSignal
): Promise<{
  ok: boolean;
  finalUrl: string;
  domain: string;
  title: string;
  text: string;
  truncated: boolean;
  error?: string;
  errorCode?: string;
}> {
  let currentUrl = targetUrl;
  let finalDomain = '';

  const initialCheck = validateSafeWebUrl(currentUrl);
  if (!initialCheck.valid) {
    return {
      ok: false,
      finalUrl: targetUrl,
      domain: '',
      title: '',
      text: '',
      truncated: false,
      error: initialCheck.reason,
      errorCode: 'UNSAFE_URL',
    };
  }
  finalDomain = initialCheck.domain;

  const controller = new AbortController();
  const timeoutTimer = setTimeout(() => {
    controller.abort(new Error(`Webpage fetch timed out after ${WEBPAGE_FETCH_TIMEOUT_MS}ms.`));
  }, WEBPAGE_FETCH_TIMEOUT_MS);
  timeoutTimer.unref?.();

  const onParentAbort = () => controller.abort();
  abortSignal?.addEventListener('abort', onParentAbort);

  try {
    let response: Response | null = null;
    for (let hop = 0; hop <= MAX_REDIRECT_HOPS; hop++) {
      response = await fetch(currentUrl, {
        method: 'GET',
        redirect: 'manual',
        headers: {
          'User-Agent': 'Brahmastra-WebResearch/1.0',
          'Accept': 'text/html,application/xhtml+xml,text/plain,application/json;q=0.9',
        },
        signal: controller.signal,
      });

      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get('location');
        if (!location) {
          return {
            ok: false,
            finalUrl: currentUrl,
            domain: finalDomain,
            title: '',
            text: '',
            truncated: false,
            error: `HTTP ${response.status} redirect missing Location header.`,
            errorCode: 'REDIRECT_ERROR',
          };
        }
        let resolvedNext: string;
        try {
          resolvedNext = new URL(location, currentUrl).toString();
        } catch {
          return {
            ok: false,
            finalUrl: currentUrl,
            domain: finalDomain,
            title: '',
            text: '',
            truncated: false,
            error: 'Malformed redirect target URL.',
            errorCode: 'UNSAFE_URL',
          };
        }
        const hopCheck = validateSafeWebUrl(resolvedNext);
        if (!hopCheck.valid) {
          return {
            ok: false,
            finalUrl: resolvedNext,
            domain: '',
            title: '',
            text: '',
            truncated: false,
            error: `Blocked unsafe redirect target: ${hopCheck.reason}`,
            errorCode: 'UNSAFE_URL',
          };
        }
        currentUrl = hopCheck.url;
        finalDomain = hopCheck.domain;
        continue;
      }

      break;
    }

    if (!response) {
      return {
        ok: false,
        finalUrl: currentUrl,
        domain: finalDomain,
        title: '',
        text: '',
        truncated: false,
        error: 'Failed to receive HTTP response.',
        errorCode: 'NETWORK_ERROR',
      };
    }

    if (response.status >= 300 && response.status < 400) {
      return {
        ok: false,
        finalUrl: currentUrl,
        domain: finalDomain,
        title: '',
        text: '',
        truncated: false,
        error: `Exceeded maximum of ${MAX_REDIRECT_HOPS} HTTP redirects.`,
        errorCode: 'REDIRECT_ERROR',
      };
    }

    if (!response.ok) {
      return {
        ok: false,
        finalUrl: currentUrl,
        domain: finalDomain,
        title: '',
        text: '',
        truncated: false,
        error: `Webpage returned HTTP ${response.status} (${response.statusText || 'Error'}).`,
        errorCode: response.status >= 500 ? 'SERVER_ERROR' : 'HTTP_ERROR',
      };
    }

    const contentType = (response.headers.get('content-type') || 'text/html').toLowerCase();
    const isTextLike =
      contentType.includes('text/') ||
      contentType.includes('html') ||
      contentType.includes('xml') ||
      contentType.includes('json');

    if (!isTextLike) {
      return {
        ok: false,
        finalUrl: currentUrl,
        domain: finalDomain,
        title: '',
        text: '',
        truncated: false,
        error: `Unsupported webpage content-type: ${contentType.split(';')[0]}.`,
        errorCode: 'UNSUPPORTED_CONTENT',
      };
    }

    // Read body safely with byte limit
    let rawBody = '';
    if (response.body) {
      const reader = response.body.getReader();
      const decoder = new TextDecoder('utf-8');
      let bytesRead = 0;
      while (true) {
        const { done, value } = await reader.read();
        if (done) {
          rawBody += decoder.decode();
          break;
        }
        bytesRead += value.byteLength;
        if (bytesRead > MAX_WEBPAGE_FETCH_BYTES) {
          rawBody += decoder.decode(value.subarray(0, Math.max(0, value.byteLength - (bytesRead - MAX_WEBPAGE_FETCH_BYTES))), {
            stream: false,
          });
          await reader.cancel().catch(() => {});
          break;
        }
        rawBody += decoder.decode(value, { stream: true });
      }
    } else {
      rawBody = (await response.text()).slice(0, MAX_WEBPAGE_FETCH_BYTES);
    }

    const extracted = extractReadableWebText(rawBody, contentType);
    const truncated = extracted.text.length > MAX_WEBPAGE_EXTRACT_CHARS;
    const finalText = truncated
      ? `${extracted.text.slice(0, MAX_WEBPAGE_EXTRACT_CHARS)}\n\n[Excerpt truncated at ${MAX_WEBPAGE_EXTRACT_CHARS.toLocaleString()} characters]`
      : extracted.text;

    return {
      ok: true,
      finalUrl: currentUrl,
      domain: finalDomain,
      title: extracted.title || finalDomain,
      text: finalText || '(No readable text extracted from page.)',
      truncated,
    };
  } catch (err) {
    const isTimeout = controller.signal.aborted && !abortSignal?.aborted;
    return {
      ok: false,
      finalUrl: currentUrl,
      domain: finalDomain,
      title: '',
      text: '',
      truncated: false,
      error: err instanceof Error ? err.message : String(err),
      errorCode: isTimeout ? 'TIMEOUT' : 'NETWORK_ERROR',
    };
  } finally {
    clearTimeout(timeoutTimer);
    abortSignal?.removeEventListener('abort', onParentAbort);
  }
}

export const webTool: UniversalToolDefinition<WebToolInput, WebToolOutput> = {
  name: 'web',
  description:
    'Internet research tool. Search the web via Tavily (action="search", query) or open and extract readable text from a public URL (action="open_page", url).',
  permissionLevel: 'external_network',
  timeoutMs: 12_000,
  retryable: true,
  maxRetries: 1,
  inputSchema: {
    type: 'object',
    properties: {
      action: {
        type: 'string',
        enum: ['search', 'open_page'],
        description: 'Research action: "search" (default) for Tavily web search, or "open_page" to open and extract text from a public HTTP/HTTPS URL.',
      },
      query: {
        type: 'string',
        description: 'Search query string (required when action="search").',
      },
      url: {
        type: 'string',
        description: 'Public HTTP/HTTPS URL to open and extract content from (required when action="open_page").',
      },
      max_results: {
        type: 'integer',
        description: 'Optional maximum number of search results to return (1 to 10, default 5).',
      },
      recency: {
        type: 'string',
        enum: ['day', 'week', 'month', 'year'],
        description: 'Optional recency filter for web search results.',
      },
    },
    additionalProperties: false,
  },
  validateInput(rawInput: unknown) {
    let obj: unknown = rawInput;
    if (typeof rawInput === 'string') {
      try {
        obj = JSON.parse(rawInput);
      } catch {
        return { valid: false, error: 'Invalid JSON in `web` tool arguments.' };
      }
    }
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) {
      return { valid: false, error: '`web` tool arguments must be a JSON object.' };
    }

    const rec = obj as Record<string, unknown>;
    const rawAction = typeof rec.action === 'string' ? rec.action.trim().toLowerCase() : '';
    const inferredAction: 'search' | 'open_page' =
      rawAction === 'open_page' || (!rawAction && typeof rec.url === 'string' && !rec.query)
        ? 'open_page'
        : 'search';

    if (rawAction && rawAction !== 'search' && rawAction !== 'open_page') {
      return { valid: false, error: '`action` must be "search" or "open_page".' };
    }

    if (inferredAction === 'open_page') {
      if (typeof rec.url !== 'string' || !rec.url.trim()) {
        return { valid: false, error: '`url` is required when opening a webpage.' };
      }
      const urlCheck = validateSafeWebUrl(rec.url);
      if (!urlCheck.valid) {
        return { valid: false, error: urlCheck.reason };
      }
      return {
        valid: true,
        data: {
          action: 'open_page',
          url: urlCheck.url,
          maxResults: 1,
        },
      };
    }

    const searchCheck = validateWebToolArguments(rec);
    if (!searchCheck.valid) {
      return searchCheck;
    }

    return {
      valid: true,
      data: {
        action: 'search',
        query: searchCheck.data.query,
        maxResults: searchCheck.data.maxResults,
        recency: searchCheck.data.recency,
      },
    };
  },
  evaluatePermission(_input, context) {
    if (context?.webSearchEnabled === false) {
      return {
        allowed: false,
        level: 'external_network',
        reason: 'Web access is disabled because the user turned Web Search OFF.',
      };
    }
    return {
      allowed: true,
      level: 'external_network',
      reason: 'Public web search and public webpage retrieval permitted.',
    };
  },
  async execute(input, context) {
    if (input.action === 'open_page' && input.url) {
      const cacheKey = `open_page:${normalizeUrlKey(input.url)}`;
      const cached = context.turnCache?.get(cacheKey) as WebToolOutput | undefined;
      if (cached) {
        return {
          ok: true,
          summary: `Opened ${cached.url} (from turn cache)`,
          data: { ...cached, cachedDuplicate: true },
          logs: [`[cached] ${cached.pageTitle || cached.url}`],
        };
      }

      const pageRes = await fetchPublicWebpage(input.url, context.abortSignal);
      if (!pageRes.ok) {
        return {
          ok: false,
          summary: `Failed to open ${input.url}`,
          error: pageRes.error || 'Could not retrieve webpage content.',
          errorCode: pageRes.errorCode,
          retryable: pageRes.errorCode === 'TIMEOUT' || pageRes.errorCode === 'NETWORK_ERROR',
        };
      }

      const source: SearchSource = {
        title: pageRes.title || pageRes.domain,
        url: pageRes.finalUrl,
        domain: pageRes.domain,
        snippet: pageRes.text.slice(0, 320).replace(/\s+/g, ' ').trim(),
      };

      const data: WebToolOutput = {
        action: 'open_page',
        url: pageRes.finalUrl,
        pageTitle: pageRes.title,
        extractedText: pageRes.text,
        truncated: pageRes.truncated,
        sources: [source],
        providerWarnings: [],
      };
      context.turnCache?.set(cacheKey, data);

      return {
        ok: true,
        summary: `Extracted ${pageRes.text.length.toLocaleString()} chars from ${pageRes.domain}`,
        data,
        logs: [`${pageRes.title} (${pageRes.domain}) — ${pageRes.finalUrl}`],
        metrics: [`extracted=${pageRes.text.length} chars`, `truncated=${pageRes.truncated}`],
      };
    }

    const query = input.query || '';
    const cacheKey = `search:${query.toLowerCase()}|${input.recency || ''}|${input.maxResults}`;
    const cached = context.turnCache?.get(cacheKey) as SearchResponse | undefined;
    if (cached) {
      return {
        ok: true,
        summary: `Retrieved ${cached.results.length} sources for "${query}" (cached)`,
        data: {
          action: 'search',
          query: cached.query,
          cachedDuplicate: true,
          sources: cached.results,
          providerWarnings: cached.providerWarnings,
        },
        logs: cached.results.map(s => `${s.title} (${s.domain}) — ${s.url}`),
      };
    }

    const res = await searchTavily({
      query,
      maxResults: input.maxResults,
      recency: input.recency,
      apiKey: context.tavilyApiKey,
      timeoutMs: context.tavilyTimeoutMs,
    });

    if (!res.ok) {
      return {
        ok: false,
        summary: res.error || 'Tavily web search failed.',
        error: res.error || res.providerWarnings.join('; '),
        errorCode: res.errorCode,
        retryAfterSec: res.retryAfterSec,
        retryable:
          res.errorCode === 'TIMEOUT' ||
          res.errorCode === 'NETWORK_ERROR' ||
          res.errorCode === 'SERVER_ERROR',
      };
    }

    context.turnCache?.set(cacheKey, res);

    return {
      ok: true,
      summary:
        res.results.length > 0
          ? `Retrieved ${res.results.length} sources for "${res.query}"`
          : `Web search returned 0 results for "${res.query}"`,
      data: {
        action: 'search',
        query: res.query,
        sources: res.results,
        providerWarnings: res.providerWarnings,
      },
      logs: res.results.map(
        s => `${s.title} (${s.domain})${s.publishedDate ? ` · ${s.publishedDate}` : ''} — ${s.url}`
      ),
      metrics: [`results=${res.results.length}`, `tavilyMs=${res.durationMs}`],
    };
  },
};

function normalizeFileOperation(raw: unknown): FileToolOperation | null {
  if (typeof raw !== 'string') return null;
  const clean = raw.trim().toLowerCase();
  if (
    clean === 'list' ||
    clean === 'read' ||
    clean === 'search' ||
    clean === 'compare' ||
    clean === 'transform' ||
    clean === 'create'
  ) {
    return clean;
  }
  if (clean === 'inspect' || clean === 'analyze' || clean === 'analyse') return 'read';
  if (clean === 'extract' || clean === 'convert' || clean === 'export') return 'transform';
  return null;
}

export const fileTool: UniversalToolDefinition<FileToolInput, FileToolOutput> = {
  name: 'file',
  description:
    'Complete File Expert tool. List, read sections/pages/sheets/lines, search across uploaded files, compare multiple files, or create validated downloadable files without overwriting uploads.',
  permissionLevel: 'read_only',
  timeoutMs: 15_000,
  retryable: false,
  inputSchema: {
    type: 'object',
    properties: {
      operation: {
        type: 'string',
        enum: ['list', 'read', 'search', 'compare', 'transform', 'create'],
        description: 'File operation to perform.',
      },
      filename: {
        type: 'string',
        description: 'Target uploaded filename (for read/search).',
      },
      filenames: {
        type: 'array',
        items: { type: 'string' },
        description: 'List of filenames to compare (for compare operation).',
      },
      query: {
        type: 'string',
        description: 'Keyword or natural-language search query across uploaded files.',
      },
      section: {
        type: 'string',
        description: 'Specific section reference to focus on (e.g. "Page 4", "Expenses", "Slide 2").',
      },
      start_line: {
        type: 'integer',
        description: '1-based start line number when reading a slice of a file.',
      },
      end_line: {
        type: 'integer',
        description: '1-based inclusive end line number when reading a slice of a file.',
      },
      output_filename: {
        type: 'string',
        description: 'Safe output filename when creating/transforming a downloadable file (e.g. "summary.md", "cleaned.csv").',
      },
      output_content: {
        type: 'string',
        description: 'Full content of the new generated/transformed file.',
      },
      output_title: {
        type: 'string',
        description: 'Optional display title for the downloadable file card.',
      },
      output_description: {
        type: 'string',
        description: 'Optional concise description of the generated/transformed file.',
      },
    },
    required: ['operation'],
    additionalProperties: true,
  },
  validateInput(rawInput: unknown) {
    let obj: unknown = rawInput;
    if (typeof rawInput === 'string') {
      try {
        obj = JSON.parse(rawInput);
      } catch {
        return { valid: false, error: 'Invalid JSON in `file` tool arguments.' };
      }
    }
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) {
      return { valid: false, error: '`file` tool arguments must be a JSON object.' };
    }

    const rec = obj as Record<string, unknown>;
    const operation = normalizeFileOperation(rec.operation ?? (Array.isArray(rec.attachments) ? 'list' : ''));
    if (!operation) {
      return {
        valid: false,
        error: '`operation` must be one of: "list", "read", "search", "compare", "transform", or "create".',
      };
    }

    const filename = typeof rec.filename === 'string' ? rec.filename.trim() : undefined;
    const filenames = Array.isArray(rec.filenames)
      ? rec.filenames.filter((x): x is string => typeof x === 'string' && x.trim().length > 0).map(x => x.trim())
      : undefined;
    const query =
      typeof rec.query === 'string'
        ? rec.query.trim()
        : typeof rec.userQuery === 'string'
        ? rec.userQuery.trim()
        : undefined;
    const section = typeof rec.section === 'string' ? rec.section.trim() : undefined;
    const startLine =
      typeof rec.start_line === 'number' && Number.isInteger(rec.start_line) && rec.start_line > 0
        ? rec.start_line
        : undefined;
    const endLine =
      typeof rec.end_line === 'number' && Number.isInteger(rec.end_line) && rec.end_line > 0
        ? rec.end_line
        : undefined;
    const attachments = Array.isArray(rec.attachments) ? rec.attachments : undefined;

    const outputFilename =
      typeof rec.output_filename === 'string'
        ? rec.output_filename.trim()
        : typeof rec.outputFilename === 'string'
        ? rec.outputFilename.trim()
        : undefined;
    const outputContent =
      typeof rec.output_content === 'string'
        ? rec.output_content
        : typeof rec.outputContent === 'string'
        ? rec.outputContent
        : undefined;
    const outputTitle =
      typeof rec.output_title === 'string'
        ? rec.output_title.trim()
        : typeof rec.outputTitle === 'string'
        ? rec.outputTitle.trim()
        : undefined;
    const outputDescription =
      typeof rec.output_description === 'string'
        ? rec.output_description.trim()
        : typeof rec.outputDescription === 'string'
        ? rec.outputDescription.trim()
        : undefined;

    if (operation === 'search' && !query) {
      return { valid: false, error: '`query` is required for file search.' };
    }
    if ((operation === 'create' || operation === 'transform') && (!outputFilename || !outputContent)) {
      return {
        valid: false,
        error: '`output_filename` and non-empty `output_content` are required for file creation/transformation.',
      };
    }

    return {
      valid: true,
      data: {
        operation,
        ...(filename ? { filename } : {}),
        ...(filenames ? { filenames } : {}),
        ...(query ? { query } : {}),
        ...(section ? { section } : {}),
        ...(startLine ? { startLine } : {}),
        ...(endLine ? { endLine } : {}),
        ...(attachments ? { attachments } : {}),
        ...(outputFilename ? { outputFilename } : {}),
        ...(outputContent !== undefined ? { outputContent } : {}),
        ...(outputTitle ? { outputTitle } : {}),
        ...(outputDescription ? { outputDescription } : {}),
      },
    };
  },
  async execute(input, context) {
    let workingFiles: AttachedFilePayload[] = [...(context.activeFiles || [])];
    const warnings: string[] = [];

    if (input.attachments && input.attachments.length > 0) {
      const inspected = await inspectAttachedFilesBatch(input.attachments, input.query || context.userQuery || '');
      warnings.push(...inspected.data.warnings);
      for (const f of inspected.data.files) {
        if (!workingFiles.some(existing => existing.name === f.name)) {
          workingFiles.push(f);
        }
      }
    }

    const fileSummaries = workingFiles.map(f => ({
      name: f.name,
      extension: f.extension,
      category: f.category || 'text',
      summary: f.structureSummary || summarizeFileStructure(f),
      lineCount: f.lineCount,
      truncated: Boolean(f.truncated),
      partialNote: f.partialNote,
      statsSummary: f.metadata?.statsSummary,
      pageCount: f.metadata?.pageCount,
      sheetNames: f.metadata?.sheetNames,
      headings: f.metadata?.headings,
      slideCount: f.metadata?.slideCount,
    }));

    if (input.operation === 'create' || input.operation === 'transform') {
      const artifactRes = validateAndNormalizeFileArtifact(
        {
          filename: input.outputFilename,
          content: input.outputContent,
          title: input.outputTitle,
          description: input.outputDescription,
        },
        { uploadedFilenames: workingFiles.map(f => f.name) }
      );

      if (!artifactRes.ok) {
        return {
          ok: false,
          summary: `File ${input.operation} validation failed`,
          error: artifactRes.error,
        };
      }

      const artifact = artifactRes.artifact;
      const artifactBlock = `\`\`\`file\n${JSON.stringify(
        {
          filename: artifact.filename,
          ...(artifact.title ? { title: artifact.title } : {}),
          ...(artifact.description ? { description: artifact.description } : {}),
          content: artifact.content,
        },
        null,
        2
      )}\n\`\`\``;

      return {
        ok: true,
        summary: `Validated downloadable file "${artifact.filename}" (${artifact.sizeLabel})`,
        data: {
          operation: input.operation,
          files: fileSummaries,
          createdArtifact: artifact,
          artifactBlock,
          warnings: [...warnings, ...artifact.warnings],
        },
        logs: [`Created artifact: ${artifact.filename} (${artifact.lineCount} lines, ${artifact.sizeLabel})`],
      };
    }

    if (workingFiles.length === 0) {
      return {
        ok: false,
        summary: 'No uploaded files available in conversation',
        error: 'No uploaded files found in the active conversation context.',
      };
    }

    if (input.operation === 'list') {
      return {
        ok: true,
        summary: `Listed ${workingFiles.length} active file${workingFiles.length === 1 ? '' : 's'}`,
        data: {
          operation: 'list',
          files: fileSummaries,
          warnings,
        },
        logs: fileSummaries.map(s => `${s.name}: ${s.summary}`),
      };
    }

    if (input.operation === 'read') {
      const target = input.filename
        ? workingFiles.find(f => f.name.toLowerCase() === input.filename!.toLowerCase()) ||
          workingFiles.find(f => f.name.toLowerCase().includes(input.filename!.toLowerCase()))
        : workingFiles[0];

      if (!target) {
        return {
          ok: false,
          summary: `File "${input.filename}" not found`,
          error: `Could not find uploaded file "${input.filename}". Available files: ${workingFiles.map(f => f.name).join(', ')}.`,
        };
      }

      let rendered = '';
      if (input.startLine || input.endLine) {
        const lines = target.content.split(/\r?\n/);
        const startIdx = Math.max(1, input.startLine ?? 1);
        const endIdx = Math.min(lines.length, input.endLine ?? Math.min(lines.length, startIdx + 120));
        const sliced = lines.slice(startIdx - 1, endIdx);
        rendered = `[${target.name} — Lines ${startIdx}–${endIdx}]\n${sliced
          .map((line, i) => `${startIdx + i}: ${line}`)
          .join('\n')}`;
      } else if (input.section && target.chunks && target.chunks.length > 0) {
        const secLower = input.section.toLowerCase();
        const matchingChunks = target.chunks.filter(
          c =>
            c.sourceRef.toLowerCase().includes(secLower) ||
            (c.title && c.title.toLowerCase().includes(secLower))
        );
        if (matchingChunks.length > 0) {
          rendered = matchingChunks
            .map(c => `[${c.sourceRef}]\n${c.text}`)
            .join('\n\n')
            .slice(0, 14_000);
        }
      }

      if (!rendered) {
        const selected = selectRelevantFileContent(
          target,
          input.query || input.section || context.userQuery || '',
          14_000
        );
        rendered = selected.renderedContent;
        if (selected.isPartial && selected.partialNote) {
          warnings.push(selected.partialNote);
        }
      }

      return {
        ok: true,
        summary: `Read ${target.name} (${rendered.length.toLocaleString()} chars)`,
        data: {
          operation: 'read',
          files: fileSummaries.filter(s => s.name === target.name),
          content: rendered,
          warnings,
        },
        logs: [`Read ${target.name} (${target.structureSummary || summarizeFileStructure(target)})`],
      };
    }

    if (input.operation === 'search') {
      const searchTerms = (input.query || '')
        .toLowerCase()
        .split(/\s+/)
        .map(t => t.replace(/[^\w.-]/g, ''))
        .filter(t => t.length >= 2);

      const candidates = input.filename
        ? workingFiles.filter(f => f.name.toLowerCase().includes(input.filename!.toLowerCase()))
        : workingFiles;

      if (candidates.length === 0) {
        return {
          ok: false,
          summary: `No matching file for "${input.filename}"`,
          error: `File "${input.filename}" not found among active files.`,
        };
      }

      const matches: Array<{ filename: string; sourceRef: string; excerpt: string }> = [];
      for (const file of candidates) {
        if (file.chunks && file.chunks.length > 0) {
          for (const chunk of file.chunks) {
            const haystack = `${chunk.sourceRef}\n${chunk.title || ''}\n${chunk.text}`.toLowerCase();
            if (searchTerms.some(term => haystack.includes(term))) {
              matches.push({
                filename: file.name,
                sourceRef: chunk.sourceRef,
                excerpt: chunk.text.slice(0, 1000),
              });
            }
          }
        } else {
          const lines = file.content.split(/\r?\n/);
          lines.forEach((line, idx) => {
            const lower = line.toLowerCase();
            if (searchTerms.some(term => lower.includes(term))) {
              const start = Math.max(0, idx - 1);
              const end = Math.min(lines.length, idx + 3);
              matches.push({
                filename: file.name,
                sourceRef: `${file.name} — Lines ${start + 1}–${end}`,
                excerpt: lines.slice(start, end).join('\n'),
              });
            }
          });
        }
      }

      const boundedMatches = matches.slice(0, 12);
      return {
        ok: true,
        summary: `Found ${matches.length} matching section${matches.length === 1 ? '' : 's'} for "${input.query}"`,
        data: {
          operation: 'search',
          files: fileSummaries,
          matches: boundedMatches,
          warnings,
        },
        logs: boundedMatches.map(m => `${m.sourceRef}`),
      };
    }

    // operation === 'compare'
    const targets =
      input.filenames && input.filenames.length > 0
        ? workingFiles.filter(f =>
            input.filenames!.some(targetName =>
              f.name.toLowerCase().includes(targetName.toLowerCase())
            )
          )
        : workingFiles;

    if (targets.length < 2) {
      return {
        ok: false,
        summary: 'Comparison requires at least 2 active files',
        error: `Need at least 2 files to compare; currently available: ${workingFiles.map(f => f.name).join(', ')}.`,
      };
    }

    const summaryTable = targets.map(f => ({
      filename: f.name,
      category: f.category || 'text',
      lines: f.lineCount,
      size: f.sizeLabel,
      pages: f.metadata?.pageCount ?? null,
      sheets: f.metadata?.sheetNames ?? null,
      headingsCount: f.metadata?.headings?.length ?? 0,
      slides: f.metadata?.slideCount ?? null,
      stats: f.metadata?.statsSummary ?? null,
    }));

    const perBudget = Math.max(2500, Math.floor(12_000 / targets.length));
    const excerpts = targets.map(f => {
      const selected = selectRelevantFileContent(f, input.query || context.userQuery || '', perBudget);
      return {
        filename: f.name,
        excerpt: selected.renderedContent,
      };
    });

    return {
      ok: true,
      summary: `Prepared structured comparison across ${targets.length} files`,
      data: {
        operation: 'compare',
        files: fileSummaries.filter(s => targets.some(t => t.name === s.name)),
        comparison: {
          comparedFiles: targets.map(t => t.name),
          summaryTable,
          excerpts,
        },
        warnings,
      },
      logs: targets.map(t => `${t.name} (${t.structureSummary || summarizeFileStructure(t)})`),
    };
  },
};

export const codeExecutorTool: UniversalToolDefinition<CodeExecutorInput, CodeExecutorResult> = {
  name: 'code_executor',
  description:
    'Isolated code execution sandbox supporting Python, JavaScript, and HTML/CSS preview validation. Runs with strict memory/time limits and zero access to host secrets, filesystem, or network.',
  permissionLevel: 'sandbox_compute',
  timeoutMs: 8_000,
  retryable: false,
  inputSchema: {
    type: 'object',
    properties: {
      language: {
        type: 'string',
        enum: ['python', 'javascript', 'html_css'],
        description: 'Target language or preview mode: "python", "javascript", or "html_css".',
      },
      code: {
        type: 'string',
        description: 'Source code (or HTML markup for html_css) to execute or validate.',
      },
      css: {
        type: 'string',
        description: 'Optional CSS styles when language is "html_css".',
      },
      tests: {
        type: 'string',
        description: 'Optional unit test assertions appended cleanly in the same isolated run.',
      },
      timeout_ms: {
        type: 'integer',
        description: 'Optional execution timeout in milliseconds (500 to 6000, default 3500).',
      },
    },
    required: ['language', 'code'],
    additionalProperties: false,
  },
  validateInput(rawInput: unknown) {
    return validateCodeExecutorInput(rawInput);
  },
  async execute(input, context) {
    const res = await runSandboxedCode(input, context.abortSignal);
    const ok = !res.timedOut && res.exitCode === 0;
    const summary = res.timedOut
      ? `${res.language} execution timed out after ${input.timeoutMs}ms`
      : ok
      ? res.language === 'html_css'
        ? `Validated HTML/CSS preview (${res.preview?.elementCount ?? 0} elements)`
        : `Executed ${res.language} code (${res.durationMs}ms, exit 0)`
      : `${res.language} exited with code ${res.exitCode ?? 'unknown'}`;

    return {
      ok,
      summary,
      data: res,
      ...(!ok ? { error: res.stderr || summary } : {}),
      logs: [
        ...(res.stdout ? [`stdout:\n${res.stdout.slice(0, 600)}`] : []),
        ...(res.stderr ? [`stderr:\n${res.stderr.slice(0, 600)}`] : []),
      ],
      metrics: [
        `lang=${res.language}`,
        `duration=${res.durationMs}ms`,
        `exitCode=${res.exitCode ?? 'null'}`,
        ...(res.testsPassed !== undefined ? [`testsPassed=${res.testsPassed}`] : []),
      ],
    };
  },
};

/**
 * Canonical Universal Tool Registry for Brahmāstra.
 * Milestone 3.2 registers ONLY: `web`, `file`, and `code_executor`.
 */
export const UNIVERSAL_TOOL_REGISTRY = new UniversalToolRegistry()
  .register(webTool)
  .register(fileTool)
  .register(codeExecutorTool);

export function listRegisteredTools(): UniversalToolDefinition<any, any>[] {
  return UNIVERSAL_TOOL_REGISTRY.list();
}

export function listRegisteredToolNames(): CanonicalToolName[] {
  return UNIVERSAL_TOOL_REGISTRY.listNames() as CanonicalToolName[];
}

export async function executeRegisteredTool<TOut = unknown>(
  toolName: CanonicalToolName | string,
  rawInput: unknown,
  context: ToolExecutionContext = {}
): Promise<UniversalToolCallResult<TOut>> {
  const req: CustomToolCallRequest = {
    callId: `call_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    name: toolName,
    arguments: rawInput,
  };
  return UNIVERSAL_TOOL_REGISTRY.executeCall<TOut>(req, context);
}
