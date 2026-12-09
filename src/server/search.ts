export interface SearchResult {
  title: string;
  url: string;
  snippet: string;
  publishedDate?: string;
}

export interface SearchResponse {
  results: SearchResult[];
  providerWarnings: string[];
  durationMs: number;
}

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

function extractDateFromSnippet(text: string): string | undefined {
  const isoMatch = text.match(/\b(202[0-9]-\d{2}-\d{2})\b/);
  if (isoMatch) return isoMatch[1];

  const monthMatch = text.match(
    /\b((?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+\d{1,2},?\s+202[0-9])\b/i
  );
  if (monthMatch) return monthMatch[1];

  return undefined;
}

function normalizeUrlKey(url: string): string {
  try {
    const parsed = new URL(url);
    return `${parsed.hostname.replace(/^www\./, '').toLowerCase()}${parsed.pathname.replace(/\/+$/, '')}${parsed.search}`;
  } catch {
    return url.trim().replace(/\/+$/, '').toLowerCase();
  }
}

/**
 * Checks if a user prompt likely warrants real-time web retrieval.
 */
export function shouldPerformWebSearch(query: string, manualToggle?: boolean): boolean {
  if (manualToggle === true) return true;
  if (!query || query.trim().length < 4) return false;

  const text = query.trim().toLowerCase();

  // Pure conversational greetings or short commands don't need search
  const greetings = [
    'hi', 'hello', 'hey', 'good morning', 'good afternoon', 'good evening',
    'thanks', 'thank you', 'who are you', 'what can you do', 'test', 'ping',
  ];
  if (greetings.includes(text) || /^(hi|hello|hey)[!.\s]*$/i.test(text)) return false;

  // Explicit user web search intent always triggers search
  if (/\b(search the web|search online|look up online|web search|find the latest|latest official doc|latest documentation|current version of|latest release of)\b/i.test(text)) {
    return true;
  }

  // Code, programming, writing, note organization, and math queries shouldn't trigger automatic web search
  if (/(^(write|build|create|fix|refactor|update|debug|explain|review|optimize)\s+(a|an|the|my|this|some)?\s*(code|function|class|component|hook|script|regex|sql|query|test|python|javascript|typescript|html|css|program|algorithm))/i.test(text)) {
    return false;
  }
  if (/^(solve\s+|convert\s+|calculate\s+|compute\s+|evaluate\s+|\d+\s*[\+\-\*\/\^])/i.test(text)) {
    return false;
  }
  if (/^(explain|define|what is|how does)\s+(photosynthesis|recursion|closures|http|tcp|dns|big o|gravity|mitosis|polymorphism)\b/i.test(text)) {
    return false;
  }

  // Explicit time-bound, factual, or current real-world indicators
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

  // Question inquiries that are explicitly news or external fact-seeking
  if (text.endsWith('?') && (text.includes('latest') || text.includes('recent') || text.includes('announced') || text.includes('currently'))) {
    return true;
  }

  return false;
}

/**
 * Extracts a concise search query from the user message.
 */
export function extractSearchQuery(userMessage: string): string {
  // Strip conversational preambles
  let q = userMessage
    .replace(/^(can you (please )?(tell me|search (the web )?for|look up|find)|please (tell me|search for)|what do you know about|search (the web )?for|look up|find info on)\s+/i, '')
    .trim();

  // Keep first ~120 chars
  if (q.length > 120) {
    q = q.slice(0, 120).replace(/\s+\S*$/, '');
  }
  return q;
}

/**
 * Queries web sources using DuckDuckGo HTML and Wikipedia OpenSearch with clean entity decoding & error reporting.
 */
export async function performWebSearchDetailed(query: string): Promise<SearchResponse> {
  const start = Date.now();
  const results: SearchResult[] = [];
  const seenKeys = new Set<string>();
  const providerWarnings: string[] = [];
  const cleanQuery = extractSearchQuery(query);

  if (!cleanQuery) {
    return { results: [], providerWarnings: ['Empty search query'], durationMs: 0 };
  }

  const pushUniqueResult = (candidate: SearchResult) => {
    if (!candidate.url || !candidate.url.startsWith('http')) return;
    const key = normalizeUrlKey(candidate.url);
    if (seenKeys.has(key)) return;
    seenKeys.add(key);
    results.push(candidate);
  };

  try {
    // 1. Fetch DuckDuckGo HTML search results
    const ddgUrl = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(cleanQuery)}`;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);

    const ddgRes = await fetch(ddgUrl, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
        'Accept': 'text/html,application/xhtml+xml',
        'Accept-Language': 'en-US,en;q=0.9',
      },
    });
    clearTimeout(timeout);

    if (ddgRes.ok) {
      const html = await ddgRes.text();
      const resultBlocks = html.split(/class="result__body"/g).slice(1, 8);

      for (const block of resultBlocks) {
        const headingMatch =
          block.match(/<a[^>]*class="result__a"[^>]*>([\s\S]*?)<\/a>/i) ||
          block.match(/<h2[^>]*class="result__title"[^>]*>[\s\S]*?<a[^>]*>([\s\S]*?)<\/a>/i);

        const snippetMatch =
          block.match(/<a[^>]*class="result__snippet"[^>]*>([\s\S]*?)<\/a>/i) ||
          block.match(/class="result__snippet[^"]*"[^>]*>([\s\S]*?)<\/(?:a|div)>/i);

        const urlMatch = block.match(/href="([^"]+)"/i);

        let url = urlMatch ? decodeHtmlEntities(urlMatch[1]) : '';
        if (url.includes('uddg=')) {
          const encoded = url.split('uddg=')[1]?.split('&')[0];
          if (encoded) {
            try {
              url = decodeURIComponent(encoded);
            } catch {
              // ignore
            }
          }
        }
        if (url.startsWith('//')) {
          url = 'https:' + url;
        }

        const title = headingMatch ? decodeHtmlEntities(headingMatch[1].replace(/<[^>]+>/g, '')) : '';
        const snippet = snippetMatch ? decodeHtmlEntities(snippetMatch[1].replace(/<[^>]+>/g, '')) : '';
        const publishedDate = extractDateFromSnippet(snippet);

        if (url && (title || snippet)) {
          const normalizedUrl = url.startsWith('http') ? url : `https://${url}`;
          pushUniqueResult({
            title: title || snippet.slice(0, 60) || 'Web Source',
            url: normalizedUrl,
            snippet: snippet || title,
            ...(publishedDate ? { publishedDate } : {}),
          });
        }
      }
    } else {
      providerWarnings.push(`DuckDuckGo returned HTTP ${ddgRes.status}`);
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    providerWarnings.push(`DuckDuckGo search failed: ${msg}`);
    console.warn('Primary web search encountered error, trying fallback:', err);
  }

  // 2. Fallback or augment with Wikipedia OpenSearch for high-authority factual queries
  if (results.length < 3) {
    try {
      const wikiUrl = `https://en.wikipedia.org/w/api.php?action=opensearch&search=${encodeURIComponent(cleanQuery)}&limit=3&namespace=0&format=json`;
      const wikiRes = await fetch(wikiUrl, {
        headers: { 'User-Agent': 'BrahmastraBot/2.0' },
        signal: AbortSignal.timeout(4000),
      });

      if (wikiRes.ok) {
        const [, titles, snippets, urls] = await wikiRes.json();
        if (Array.isArray(titles)) {
          for (let i = 0; i < titles.length; i++) {
            const wUrl = typeof urls?.[i] === 'string' ? urls[i] : '';
            const wTitle = typeof titles?.[i] === 'string' ? decodeHtmlEntities(titles[i]) : '';
            const wSnippet = typeof snippets?.[i] === 'string' ? decodeHtmlEntities(snippets[i]) : '';
            if (wUrl && (wSnippet || wTitle)) {
              pushUniqueResult({
                title: wTitle || 'Wikipedia Reference',
                url: wUrl,
                snippet: wSnippet || wTitle,
              });
            }
          }
        }
      } else {
        providerWarnings.push(`Wikipedia returned HTTP ${wikiRes.status}`);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      providerWarnings.push(`Wikipedia fallback failed: ${msg}`);
    }
  }

  return {
    results: results.slice(0, 5),
    providerWarnings,
    durationMs: Math.max(1, Date.now() - start),
  };
}

/**
 * Queries web sources using DuckDuckGo HTML and Wikipedia API for resilient multi-source grounding.
 */
export async function performWebSearch(query: string): Promise<SearchResult[]> {
  const response = await performWebSearchDetailed(query);
  return response.results;
}
