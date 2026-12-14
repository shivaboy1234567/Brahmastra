export const TAVILY_SEARCH_ENDPOINT = 'https://api.tavily.com/search';
export const TAVILY_DEFAULT_TIMEOUT_MS = 10_000;
export const TAVILY_DEFAULT_MAX_RESULTS = 5;
export const MAX_WEB_SEARCH_CALLS_PER_TURN = 3;

export type TavilyRecency = 'day' | 'week' | 'month' | 'year';

export type TavilyErrorCode =
  | 'MISSING_API_KEY'
  | 'INVALID_API_KEY'
  | 'RATE_LIMITED'
  | 'QUOTA_EXCEEDED'
  | 'INVALID_REQUEST'
  | 'TIMEOUT'
  | 'SERVER_ERROR'
  | 'NETWORK_ERROR';

export interface SearchResult {
  title: string;
  url: string;
  domain: string;
  snippet: string;
  score?: number;
  publishedDate?: string;
}

export interface SearchResponse {
  ok: boolean;
  query: string;
  results: SearchResult[];
  providerWarnings: string[];
  durationMs: number;
  error?: string;
  errorCode?: TavilyErrorCode;
  retryAfterSec?: number;
}

export interface ValidatedWebToolArgs {
  query: string;
  maxResults: number;
  recency?: TavilyRecency;
}

export const NVIDIA_WEB_TOOL = {
  type: 'function' as const,
  function: {
    name: 'web',
    description:
      'Search the internet for current information, relevant websites, recent news and supporting sources.',
    parameters: {
      type: 'object',
      properties: {
        query: {
          type: 'string',
          description: 'Search query string to look up current information or supporting sources.',
        },
        max_results: {
          type: 'integer',
          description: 'Optional maximum number of search results to return (1 to 10, default 5).',
        },
        recency: {
          type: 'string',
          description:
            'Optional timeframe filter for recent information: "day", "week", "month", or "year".',
        },
      },
      required: ['query'],
      additionalProperties: false,
    },
  },
};

const HTML_ENTITY_MAP: Record<string, string> = {
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&#39;': "'",
  '&#x27;': "'",
  '&apos;': "'",
  '&nbsp;': ' ',
  '&ndash;': '–',
  '&mdash;': '—',
  '&hellip;': '...',
};

export function decodeHtmlEntities(text: string): string {
  if (!text) return '';
  return text
    .replace(/&(amp|lt|gt|quot|apos|nbsp|ndash|mdash|hellip|#39|#x27);/gi, match => {
      return HTML_ENTITY_MAP[match.toLowerCase()] || match;
    })
    .replace(/&#(\d+);/g, (_m, dec) => {
      const code = Number(dec);
      return Number.isFinite(code) && code > 0 ? String.fromCodePoint(code) : '';
    })
    .replace(/&#x([0-9a-f]+);/gi, (_m, hex) => {
      const code = parseInt(hex, 16);
      return Number.isFinite(code) && code > 0 ? String.fromCodePoint(code) : '';
    })
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeUrlKey(url: string): string {
  try {
    const parsed = new URL(url);
    return `${parsed.hostname.replace(/^www\./i, '').toLowerCase()}${parsed.pathname.replace(/\/+$/, '')}${parsed.search}`;
  } catch {
    return url.trim().replace(/\/+$/, '').toLowerCase();
  }
}

function isPrivateOrLoopbackHost(hostname: string): boolean {
  const host = hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (!host) return true;
  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host === '0.0.0.0' ||
    host === '::1'
  ) {
    return true;
  }

  const ipv4Match = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4Match) {
    const [a, b] = [Number(ipv4Match[1]), Number(ipv4Match[2])];
    if (a === 127 || a === 10 || a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 192 && b === 168) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
  }

  if (host.startsWith('fe80:') || host.startsWith('fc') || host.startsWith('fd')) {
    return true;
  }

  return false;
}

/**
 * Validates that a search result URL uses http/https and points to a public web host.
 * Preserves the exact original URL returned by Tavily without rewriting paths or query params.
 */
export function validateSafeWebUrl(
  rawUrl: string
): { valid: true; url: string; domain: string } | { valid: false; reason: string } {
  if (typeof rawUrl !== 'string') {
    return { valid: false, reason: 'URL must be a string.' };
  }
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 2048) {
    return { valid: false, reason: 'URL is empty or exceeds maximum length.' };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { valid: false, reason: 'Malformed URL.' };
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { valid: false, reason: `Unsupported URL protocol: ${parsed.protocol}` };
  }

  if (parsed.username || parsed.password) {
    return { valid: false, reason: 'URL credentials are not allowed.' };
  }

  if (!parsed.hostname || isPrivateOrLoopbackHost(parsed.hostname)) {
    return { valid: false, reason: 'Private or loopback hostnames are not allowed.' };
  }

  const domain = parsed.hostname.replace(/^www\./i, '').toLowerCase();
  return { valid: true, url: trimmed, domain };
}

function normalizeRecency(rawRecency: unknown): TavilyRecency | null | 'empty' {
  if (rawRecency === undefined || rawRecency === null) return 'empty';
  if (typeof rawRecency !== 'string') return null;

  const clean = rawRecency.trim().toLowerCase();
  if (!clean) return 'empty';

  if (clean === 'day' || clean === 'd' || clean === '1d' || clean === '24h' || clean === 'today') {
    return 'day';
  }
  if (clean === 'week' || clean === 'w' || clean === '7d' || clean === 'past_week' || clean === 'past week') {
    return 'week';
  }
  if (clean === 'month' || clean === 'm' || clean === '30d' || clean === 'past_month' || clean === 'past month') {
    return 'month';
  }
  if (clean === 'year' || clean === 'y' || clean === '365d' || clean === 'past_year' || clean === 'past year') {
    return 'year';
  }

  return null;
}

/**
 * Validates and normalizes tool arguments for the NVIDIA native `web` tool.
 */
export function validateWebToolArguments(
  rawArgs: unknown
): { valid: true; data: ValidatedWebToolArgs } | { valid: false; error: string } {
  let obj: unknown = rawArgs;
  if (typeof rawArgs === 'string') {
    const trimmedJson = rawArgs.trim();
    if (!trimmedJson) {
      return { valid: false, error: 'Tool arguments cannot be empty JSON.' };
    }
    try {
      obj = JSON.parse(trimmedJson);
    } catch {
      return { valid: false, error: 'Invalid JSON in `web` tool arguments.' };
    }
  }

  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) {
    return { valid: false, error: '`web` tool arguments must be a JSON object.' };
  }

  const record = obj as Record<string, unknown>;
  if (typeof record.query !== 'string') {
    return { valid: false, error: '`query` must be a non-empty string.' };
  }

  const query = record.query.replace(/\s+/g, ' ').trim();
  if (query.length < 2) {
    return { valid: false, error: '`query` must be at least 2 characters.' };
  }
  if (query.length > 400) {
    return { valid: false, error: '`query` cannot exceed 400 characters.' };
  }

  let maxResults = TAVILY_DEFAULT_MAX_RESULTS;
  if (record.max_results !== undefined && record.max_results !== null) {
    if (
      typeof record.max_results !== 'number' ||
      !Number.isFinite(record.max_results) ||
      !Number.isInteger(record.max_results)
    ) {
      return { valid: false, error: '`max_results` must be an integer between 1 and 10.' };
    }
    maxResults = Math.min(10, Math.max(1, record.max_results));
  }

  const normalizedRecency = normalizeRecency(record.recency);
  if (normalizedRecency === null) {
    return {
      valid: false,
      error: '`recency` must be one of: "day", "week", "month", or "year".',
    };
  }

  return {
    valid: true,
    data: {
      query,
      maxResults,
      ...(normalizedRecency !== 'empty' ? { recency: normalizedRecency } : {}),
    },
  };
}

/**
 * Checks if a user prompt likely warrants real-time web retrieval when toggle isn't explicit.
 */
export function shouldPerformWebSearch(query: string, manualToggle?: boolean): boolean {
  if (manualToggle === true) return true;
  if (manualToggle === false) return false;
  if (!query || query.trim().length < 4) return false;

  const text = query.trim().toLowerCase();

  const greetings = [
    'hi', 'hello', 'hey', 'good morning', 'good afternoon', 'good evening',
    'thanks', 'thank you', 'who are you', 'what can you do', 'test', 'ping',
  ];
  if (greetings.includes(text) || /^(hi|hello|hey)[!.\s]*$/i.test(text)) return false;

  if (/\b(search the web|search online|look up online|web search|find the latest|latest official doc|latest documentation|current version of|latest release of)\b/i.test(text)) {
    return true;
  }

  if (/(^(write|build|create|fix|refactor|update|debug|explain|review|optimize)\s+(a|an|the|my|this|some)?\s*(code|function|class|component|hook|script|regex|sql|query|test|python|javascript|typescript|html|css|program|algorithm))/i.test(text)) {
    return false;
  }
  if (/^(solve\s+|convert\s+|calculate\s+|compute\s+|evaluate\s+|\d+\s*[\+\-\*\/\^])/i.test(text)) {
    return false;
  }
  if (/^(explain|define|what is|how does)\s+(photosynthesis|recursion|closures|http|tcp|dns|big o|gravity|mitosis|polymorphism)\b/i.test(text)) {
    return false;
  }

  const factTriggers = [
    'who is', 'who was', 'where is', 'when did', 'why did',
    'latest news', 'breaking news', 'today', 'yesterday',
    'current price', 'stock price', 'weather in', 'weather today',
    'release date', 'score of', 'who won', 'what happened in',
    'ceo of', 'founder of', 'net worth of', 'current president',
    '2025', '2026', 'http://', 'https://', 'www.',
  ];

  for (const trigger of factTriggers) {
    if (text.includes(trigger)) return true;
  }

  if (text.endsWith('?') && (text.includes('latest') || text.includes('recent') || text.includes('announced') || text.includes('currently'))) {
    return true;
  }

  return false;
}

/**
 * Extracts a concise search query from a user prompt (used for fallback on non-tool models).
 */
export function extractSearchQuery(userMessage: string): string {
  let q = userMessage
    .replace(/^(can you (please )?(tell me|search (the web )?for|look up|find)|please (tell me|search for)|what do you know about|search (the web )?for|look up|find info on)\s+/i, '')
    .trim();

  if (q.length > 200) {
    q = q.slice(0, 200).replace(/\s+\S*$/, '');
  }
  return q;
}

function parseRetryAfterSeconds(headerValue: string | null): number | undefined {
  if (!headerValue) return undefined;
  const trimmed = headerValue.trim();
  if (/^\d+$/.test(trimmed)) {
    const n = parseInt(trimmed, 10);
    return Number.isFinite(n) && n > 0 ? n : undefined;
  }
  const parsedDate = Date.parse(trimmed);
  if (!Number.isNaN(parsedDate)) {
    const diff = Math.ceil((parsedDate - Date.now()) / 1000);
    return diff > 0 ? diff : undefined;
  }
  return undefined;
}

function extractSafeErrorMessage(rawBody: string): string {
  if (!rawBody) return '';
  try {
    const parsed = JSON.parse(rawBody) as { detail?: unknown; error?: unknown; message?: unknown };
    const candidate = parsed?.detail || parsed?.error || parsed?.message;
    if (typeof candidate === 'string') return candidate.trim().slice(0, 240);
  } catch {
    // ignore non-JSON
  }
  return rawBody.trim().slice(0, 240);
}

/**
 * Executes an official Tavily Web Search (`POST https://api.tavily.com/search`).
 * Reads `process.env.TAVILY_API_KEY` strictly on the server and never exposes credentials.
 */
export async function searchTavily(params: {
  query: string;
  maxResults?: number;
  recency?: TavilyRecency;
  apiKey?: string;
  timeoutMs?: number;
}): Promise<SearchResponse> {
  const start = Date.now();
  const cleanQuery = (params.query || '').replace(/\s+/g, ' ').trim();
  const maxResults = Math.min(
    10,
    Math.max(1, Math.trunc(params.maxResults ?? TAVILY_DEFAULT_MAX_RESULTS))
  );
  const timeoutMs = Math.max(50, params.timeoutMs ?? TAVILY_DEFAULT_TIMEOUT_MS);
  const apiKey = (params.apiKey !== undefined ? params.apiKey : process.env.TAVILY_API_KEY || '').trim();

  if (!cleanQuery) {
    return {
      ok: false,
      query: '',
      results: [],
      providerWarnings: ['Empty search query.'],
      durationMs: 1,
      error: 'Empty search query.',
      errorCode: 'INVALID_REQUEST',
    };
  }

  if (!apiKey) {
    const msg = 'TAVILY_API_KEY is not configured on the server.';
    return {
      ok: false,
      query: cleanQuery,
      results: [],
      providerWarnings: [msg],
      durationMs: Math.max(1, Date.now() - start),
      error: msg,
      errorCode: 'MISSING_API_KEY',
    };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => {
    controller.abort(new Error(`Tavily web search timed out after ${timeoutMs}ms.`));
  }, timeoutMs);

  try {
    const payload: Record<string, unknown> = {
      query: cleanQuery,
      search_depth: 'basic',
      max_results: maxResults,
      topic: 'general',
      include_answer: false,
      include_raw_content: false,
    };
    if (params.recency) {
      payload.time_range = params.recency;
    }

    const response = await fetch(TAVILY_SEARCH_ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${apiKey}`,
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });

    const durationMs = Math.max(1, Date.now() - start);

    if (!response.ok) {
      const rawErr = await response.text().catch(() => response.statusText);
      const detail = extractSafeErrorMessage(rawErr);
      const lowerDetail = detail.toLowerCase();
      const retryAfterSec = parseRetryAfterSeconds(response.headers.get('retry-after'));

      let errorCode: TavilyErrorCode = 'SERVER_ERROR';
      let friendlyMsg = `Tavily search error (HTTP ${response.status}).`;

      if (response.status === 401 || response.status === 403) {
        errorCode = 'INVALID_API_KEY';
        friendlyMsg = 'Invalid or unauthorized Tavily API key configured on the server.';
      } else if (
        response.status === 432 ||
        response.status === 433 ||
        response.status === 402 ||
        lowerDetail.includes('quota') ||
        lowerDetail.includes('usage limit') ||
        lowerDetail.includes('plan limit') ||
        lowerDetail.includes('credit')
      ) {
        errorCode = 'QUOTA_EXCEEDED';
        friendlyMsg = 'Tavily search quota or plan credits have been exhausted.';
      } else if (response.status === 429) {
        errorCode = 'RATE_LIMITED';
        friendlyMsg = retryAfterSec
          ? `Tavily search rate limit reached. Retry in ${retryAfterSec}s.`
          : 'Tavily search rate limit exceeded. Please wait before searching again.';
      } else if (response.status === 400 || response.status === 422) {
        errorCode = 'INVALID_REQUEST';
        friendlyMsg = detail ? `Invalid Tavily search request: ${detail}` : 'Invalid Tavily search request.';
      } else if (response.status >= 500) {
        errorCode = 'SERVER_ERROR';
        friendlyMsg = `Tavily search service unavailable (HTTP ${response.status}).`;
      }

      return {
        ok: false,
        query: cleanQuery,
        results: [],
        providerWarnings: [friendlyMsg],
        durationMs,
        error: friendlyMsg,
        errorCode,
        ...(retryAfterSec ? { retryAfterSec } : {}),
      };
    }

    const json = (await response.json()) as {
      results?: Array<{
        title?: unknown;
        url?: unknown;
        content?: unknown;
        score?: unknown;
        published_date?: unknown;
      }>;
    };

    const rawResults = Array.isArray(json?.results) ? json.results : [];
    const results: SearchResult[] = [];
    const seenKeys = new Set<string>();
    const providerWarnings: string[] = [];

    for (const item of rawResults) {
      if (!item || typeof item !== 'object') continue;
      const rawUrl = typeof item.url === 'string' ? item.url : '';
      const urlCheck = validateSafeWebUrl(rawUrl);
      if (!urlCheck.valid) {
        continue;
      }

      const dedupeKey = normalizeUrlKey(urlCheck.url);
      if (seenKeys.has(dedupeKey)) {
        continue;
      }
      seenKeys.add(dedupeKey);

      const title =
        typeof item.title === 'string' && item.title.trim()
          ? item.title.trim().slice(0, 240)
          : urlCheck.domain;

      const snippet =
        typeof item.content === 'string'
          ? item.content.replace(/\s+/g, ' ').trim().slice(0, 1800)
          : '';

      const score =
        typeof item.score === 'number' && Number.isFinite(item.score)
          ? Number(item.score.toFixed(4))
          : undefined;

      const publishedDate =
        typeof item.published_date === 'string' && item.published_date.trim().length > 0
          ? item.published_date.trim().slice(0, 64)
          : undefined;

      results.push({
        title,
        url: urlCheck.url,
        domain: urlCheck.domain,
        snippet,
        ...(typeof score === 'number' ? { score } : {}),
        ...(publishedDate ? { publishedDate } : {}),
      });

      if (results.length >= maxResults) break;
    }

    return {
      ok: true,
      query: cleanQuery,
      results,
      providerWarnings,
      durationMs,
    };
  } catch (err: unknown) {
    const durationMs = Math.max(1, Date.now() - start);
    const isTimeout =
      controller.signal.aborted ||
      (err instanceof Error &&
        (err.name === 'AbortError' ||
          err.name === 'TimeoutError' ||
          err.message.toLowerCase().includes('timed out')));

    const errorCode: TavilyErrorCode = isTimeout ? 'TIMEOUT' : 'NETWORK_ERROR';
    const message = isTimeout
      ? `Tavily web search timed out after ${Math.round(timeoutMs / 1000)}s.`
      : 'Network error while reaching Tavily web search.';

    return {
      ok: false,
      query: cleanQuery,
      results: [],
      providerWarnings: [message],
      durationMs,
      error: message,
      errorCode,
    };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Queries Tavily search using structured validation, returning SearchResponse.
 */
export async function performWebSearchDetailed(
  query: string,
  options?: { maxResults?: number; recency?: TavilyRecency }
): Promise<SearchResponse> {
  const cleanQuery = extractSearchQuery(query) || query.trim();
  return searchTavily({
    query: cleanQuery,
    maxResults: options?.maxResults,
    recency: options?.recency,
  });
}

/**
 * Convenience wrapper returning SearchResult[].
 */
export async function performWebSearch(query: string): Promise<SearchResult[]> {
  const response = await performWebSearchDetailed(query);
  return response.results;
}
