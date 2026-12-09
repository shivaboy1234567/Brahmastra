export interface SearchResult {
  title: string;
  url: string;
  snippet: string;
}

/**
 * Checks if a user prompt likely warrants real-time web retrieval.
 */
export function shouldPerformWebSearch(query: string, manualToggle?: boolean): boolean {
  if (manualToggle === true) return true;
  if (!query || query.trim().length < 4) return false;

  const text = query.trim().toLowerCase();

  // Pure conversational greetings or short commands don't need search
  const greetings = ['hi', 'hello', 'hey', 'good morning', 'good evening', 'who are you', 'what can you do', 'test', 'ping'];
  if (greetings.includes(text)) return false;

  // Code, programming, and math queries shouldn't trigger automatic web search
  if (/(^(write|build|create|fix|refactor|update|debug|explain)\s+(a|the|my|this)?\s*(code|function|class|component|hook|script|regex|sql|query|test))/i.test(text)) {
    return false;
  }
  if (/^(solve \d+|convert \d+|calculate \d+|compute \d+)/i.test(text)) {
    return false;
  }

  // Explicit time-bound, factual, or current real-world indicators
  const factTriggers = [
    'who is', 'who was', 'where is', 'when did', 'why did',
    'latest news', 'breaking news', 'today', 'yesterday',
    'current price', 'stock price', 'weather in', 'weather today',
    'release date', 'score of', 'who won', 'what happened in',
    'ceo of', 'founder of', 'net worth of', 'current president',
    '2025', '2026', 'http://', 'https://', 'www.'
  ];

  for (const trigger of factTriggers) {
    if (text.includes(trigger)) return true;
  }

  // Question inquiries that are explicitly news or external fact-seeking
  if (text.endsWith('?') && (text.includes('latest') || text.includes('recent') || text.includes('announced'))) {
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
    .replace(/^(can you (please )?tell me|please tell me|what do you know about|search for|look up|find info on)\s+/i, '')
    .trim();

  // Keep first ~120 chars
  if (q.length > 120) {
    q = q.slice(0, 120).replace(/\s+\S*$/, '');
  }
  return q;
}

/**
 * Queries web sources using DuckDuckGo HTML and Wikipedia API for resilient multi-source grounding.
 */
export async function performWebSearch(query: string): Promise<SearchResult[]> {
  const results: SearchResult[] = [];
  const cleanQuery = extractSearchQuery(query);

  try {
    // 1. Fetch DuckDuckGo HTML search results
    const ddgUrl = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(cleanQuery)}`;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 4000);

    const ddgRes = await fetch(ddgUrl, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        'Accept': 'text/html,application/xhtml+xml',
        'Accept-Language': 'en-US,en;q=0.9',
      },
    });
    clearTimeout(timeout);

    if (ddgRes.ok) {
      const html = await ddgRes.text();
      // Regex parse standard DuckDuckGo HTML structure
      const resultBlocks = html.split(/class="result__body"/g).slice(1, 6);

      for (const block of resultBlocks) {
        // Extract real result heading (class="result__a")
        const headingMatch = block.match(/<a[^>]*class="result__a"[^>]*>([\s\S]*?)<\/a>/i) ||
                             block.match(/<h2[^>]*class="result__title"[^>]*>[\s\S]*?<a[^>]*>([\s\S]*?)<\/a>/i);

        // Extract snippet
        const snippetMatch = block.match(/<a[^>]*class="result__snippet"[^>]*>([\s\S]*?)<\/a>/i) ||
                             block.match(/class="result__snippet[^"]*"[^>]*>([\s\S]*?)<\/(?:a|div)>/i);

        // Extract target URL
        const urlMatch = block.match(/href="([^"]+)"/i);

        let url = urlMatch ? urlMatch[1] : '';
        // Decode DDG redirect URL if needed: //duckduckgo.com/l/?uddg=...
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

        const title = headingMatch ? headingMatch[1].replace(/<[^>]+>/g, '').trim() : '';
        const snippet = snippetMatch ? snippetMatch[1].replace(/<[^>]+>/g, '').trim() : '';

        if (url && (title || snippet)) {
          results.push({
            title: title || snippet.slice(0, 50) || 'Web Source',
            url: url.startsWith('http') ? url : `https://${url}`,
            snippet: snippet || title,
          });
        }
      }
    }
  } catch (err) {
    console.warn('Primary web search encountered error, trying fallback:', err);
  }

  // 2. Fallback or augment with Wikipedia OpenSearch for high-authority factual queries
  if (results.length < 2) {
    try {
      const wikiUrl = `https://en.wikipedia.org/w/api.php?action=opensearch&search=${encodeURIComponent(cleanQuery)}&limit=3&namespace=0&format=json`;
      const wikiRes = await fetch(wikiUrl, {
        headers: { 'User-Agent': 'BrahmastraBot/1.0' },
        signal: AbortSignal.timeout(3000),
      });

      if (wikiRes.ok) {
        const [, titles, snippets, urls] = await wikiRes.json();
        if (Array.isArray(titles)) {
          for (let i = 0; i < titles.length; i++) {
            if (urls[i] && snippets[i] && !results.some(r => r.url === urls[i])) {
              results.push({
                title: titles[i],
                url: urls[i],
                snippet: snippets[i],
              });
            }
          }
        }
      }
    } catch {
      // ignore wiki fallback errors
    }
  }

  return results.slice(0, 4);
}
