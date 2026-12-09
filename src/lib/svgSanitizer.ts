/**
 * Allowlist-based XML/SVG tokenizer and serializer.
 * Avoids regex-only stripping by parsing elements and attributes token-by-token,
 * dropping disallowed/executable tags and attributes, and validating fragment-only URIs.
 */

const ALLOWED_SVG_ELEMENTS = new Set<string>([
  'svg',
  'g',
  'defs',
  'lineargradient',
  'radialgradient',
  'stop',
  'pattern',
  'clippath',
  'mask',
  'marker',
  'symbol',
  'use',
  'title',
  'desc',
  'rect',
  'circle',
  'ellipse',
  'line',
  'polyline',
  'polygon',
  'path',
  'text',
  'tspan',
  'textpath',
]);

const CANONICAL_TAG_CASE: Record<string, string> = {
  lineargradient: 'linearGradient',
  radialgradient: 'radialGradient',
  clippath: 'clipPath',
  textpath: 'textPath',
};

const DROP_SUBTREE_ELEMENTS = new Set<string>([
  'script',
  'foreignobject',
  'iframe',
  'object',
  'embed',
  'style',
  'link',
  'meta',
  'base',
  'audio',
  'video',
  'canvas',
]);

const ALLOWED_SVG_ATTRIBUTES = new Set<string>([
  'id',
  'class',
  'xmlns',
  'xmlns:xlink',
  'viewbox',
  'preserveaspectratio',
  'width',
  'height',
  'x',
  'y',
  'x1',
  'y1',
  'x2',
  'y2',
  'dx',
  'dy',
  'cx',
  'cy',
  'r',
  'rx',
  'ry',
  'd',
  'points',
  'fill',
  'fill-opacity',
  'fill-rule',
  'stroke',
  'stroke-width',
  'stroke-dasharray',
  'stroke-dashoffset',
  'stroke-linecap',
  'stroke-linejoin',
  'stroke-opacity',
  'opacity',
  'transform',
  'font-size',
  'font-family',
  'font-weight',
  'font-style',
  'letter-spacing',
  'text-anchor',
  'dominant-baseline',
  'alignment-baseline',
  'offset',
  'stop-color',
  'stop-opacity',
  'gradientunits',
  'gradienttransform',
  'patternunits',
  'patterntransform',
  'clip-path',
  'clip-rule',
  'mask',
  'marker-start',
  'marker-mid',
  'marker-end',
  'markerwidth',
  'markerheight',
  'refx',
  'refy',
  'orient',
  'spreadmethod',
  'href',
  'xlink:href',
  'role',
  'aria-label',
]);

const CANONICAL_ATTR_CASE: Record<string, string> = {
  viewbox: 'viewBox',
  preserveaspectratio: 'preserveAspectRatio',
  gradientunits: 'gradientUnits',
  gradienttransform: 'gradientTransform',
  patternunits: 'patternUnits',
  patterntransform: 'patternTransform',
  markerwidth: 'markerWidth',
  markerheight: 'markerHeight',
  refx: 'refX',
  refy: 'refY',
  spreadmethod: 'spreadMethod',
};

const MAX_SVG_BYTES = 120 * 1024;

export interface SvgSanitizeResult {
  ok: boolean;
  svg: string;
  error?: string;
  blockedElements: string[];
}

function escapeXmlText(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function escapeXmlAttr(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function decodeBasicEntities(value: string): string {
  return value
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&amp;/gi, '&');
}

function isSafeAttributeValue(attrLower: string, rawVal: string): boolean {
  const trimmed = decodeBasicEntities(rawVal).trim();
  const normalized = trimmed.replace(/[\u0000-\u001f\s]+/g, '').toLowerCase();

  // Reject any inline script/url schemes inside CSS-like attributes or references
  if (
    normalized.includes('javascript:') ||
    normalized.includes('vbscript:') ||
    normalized.includes('data:text/html') ||
    normalized.includes('expression(')
  ) {
    return false;
  }

  if (attrLower === 'href' || attrLower === 'xlink:href') {
    // Allow internal fragment references (#gradientId) only
    return /^#[a-zA-Z_][a-zA-Z0-9_.:-]*$/.test(trimmed);
  }

  if (attrLower === 'clip-path' || attrLower === 'mask' || attrLower === 'fill' || attrLower === 'stroke' || attrLower.startsWith('marker-')) {
    if (normalized.includes('url(')) {
      return /^url\(\s*#[a-zA-Z_][a-zA-Z0-9_.:-]*\s*\)$/i.test(trimmed);
    }
  }

  return true;
}

function parseAttributes(rawAttrs: string): Array<[string, string]> {
  const result: Array<[string, string]> = [];
  let i = 0;
  const len = rawAttrs.length;

  while (i < len) {
    while (i < len && /\s/.test(rawAttrs[i])) i++;
    if (i >= len) break;

    let name = '';
    while (i < len && /[a-zA-Z0-9_:\-]/.test(rawAttrs[i])) {
      name += rawAttrs[i++];
    }
    if (!name) {
      i++;
      continue;
    }

    while (i < len && /\s/.test(rawAttrs[i])) i++;
    let value = '';
    if (i < len && rawAttrs[i] === '=') {
      i++;
      while (i < len && /\s/.test(rawAttrs[i])) i++;
      if (i < len && (rawAttrs[i] === '"' || rawAttrs[i] === "'")) {
        const quote = rawAttrs[i++];
        const start = i;
        while (i < len && rawAttrs[i] !== quote) i++;
        value = rawAttrs.slice(start, i);
        if (i < len && rawAttrs[i] === quote) i++;
      } else {
        const start = i;
        while (i < len && !/\s/.test(rawAttrs[i])) i++;
        value = rawAttrs.slice(start, i);
      }
    }

    const attrLower = name.toLowerCase();
    if (attrLower.startsWith('on')) continue;
    if (!ALLOWED_SVG_ATTRIBUTES.has(attrLower)) continue;
    if (!isSafeAttributeValue(attrLower, value)) continue;

    const canonicalName = CANONICAL_ATTR_CASE[attrLower] || attrLower;
    result.push([canonicalName, value]);
  }

  return result;
}

/**
 * Parses raw SVG markup with an allowlist XML tokenizer and rebuilds safe SVG markup.
 */
export function sanitizeSvgSafe(rawSvg: string): SvgSanitizeResult {
  if (!rawSvg || typeof rawSvg !== 'string') {
    return { ok: false, svg: '', error: 'No SVG markup was provided.', blockedElements: [] };
  }

  const trimmed = rawSvg.trim();
  if (!trimmed) {
    return { ok: false, svg: '', error: 'SVG markup is empty.', blockedElements: [] };
  }

  if (trimmed.length > MAX_SVG_BYTES) {
    return {
      ok: false,
      svg: '',
      error: `SVG exceeds maximum supported size (${Math.round(MAX_SVG_BYTES / 1024)} KB).`,
      blockedElements: [],
    };
  }

  const startIdx = trimmed.toLowerCase().indexOf('<svg');
  if (startIdx === -1) {
    return { ok: false, svg: '', error: 'Missing <svg> root element.', blockedElements: [] };
  }

  const input = trimmed.slice(startIdx);
  const out: string[] = [];
  const openStack: string[] = [];
  const blockedElements = new Set<string>();
  let dropDepth = 0;
  let dropTagName = '';
  let sawRootSvg = false;

  let i = 0;
  const len = input.length;

  while (i < len) {
    const lt = input.indexOf('<', i);
    if (lt === -1) {
      if (dropDepth === 0 && openStack.length > 0) {
        const tail = input.slice(i);
        if (tail) out.push(escapeXmlText(tail));
      }
      break;
    }

    if (lt > i && dropDepth === 0 && openStack.length > 0) {
      out.push(escapeXmlText(input.slice(i, lt)));
    }

    // Comments
    if (input.startsWith('<!--', lt)) {
      const endComment = input.indexOf('-->', lt + 4);
      i = endComment === -1 ? len : endComment + 3;
      continue;
    }

    // CDATA or processing instructions / DOCTYPE
    if (input.startsWith('<?', lt) || input.startsWith('<!', lt)) {
      const endDecl = input.indexOf('>', lt + 2);
      i = endDecl === -1 ? len : endDecl + 1;
      continue;
    }

    // Find closing '>' respecting quoted attributes
    let cursor = lt + 1;
    let inQuote: string | null = null;
    while (cursor < len) {
      const ch = input[cursor];
      if (inQuote) {
        if (ch === inQuote) inQuote = null;
      } else {
        if (ch === '"' || ch === "'") {
          inQuote = ch;
        } else if (ch === '>') {
          break;
        }
      }
      cursor++;
    }

    if (cursor >= len) {
      break;
    }

    const rawTagBody = input.slice(lt + 1, cursor).trim();
    i = cursor + 1;

    if (!rawTagBody) continue;

    // Closing tag
    if (rawTagBody.startsWith('/')) {
      const closeName = rawTagBody.slice(1).trim().split(/\s+/)[0].toLowerCase();
      if (dropDepth > 0) {
        if (closeName === dropTagName) {
          dropDepth--;
          if (dropDepth === 0) dropTagName = '';
        }
        continue;
      }

      if (!ALLOWED_SVG_ELEMENTS.has(closeName)) continue;

      const idxInStack = openStack.lastIndexOf(closeName);
      if (idxInStack === -1) continue;

      while (openStack.length > idxInStack) {
        const popped = openStack.pop()!;
        const canonical = CANONICAL_TAG_CASE[popped] || popped;
        out.push(`</${canonical}>`);
        if (popped === 'svg' && openStack.length === 0) {
          i = len;
          break;
        }
      }
      continue;
    }

    const selfClosing = rawTagBody.endsWith('/');
    const cleanBody = selfClosing ? rawTagBody.slice(0, -1).trim() : rawTagBody;
    const spaceMatch = cleanBody.match(/^([a-zA-Z0-9_:\-]+)([\s\S]*)$/);
    if (!spaceMatch) continue;

    const tagLower = spaceMatch[1].toLowerCase();
    const attrsRaw = spaceMatch[2] || '';

    if (dropDepth > 0) {
      if (!selfClosing && tagLower === dropTagName) {
        dropDepth++;
      }
      continue;
    }

    if (DROP_SUBTREE_ELEMENTS.has(tagLower)) {
      blockedElements.add(tagLower);
      if (!selfClosing) {
        dropDepth = 1;
        dropTagName = tagLower;
      }
      continue;
    }

    if (!ALLOWED_SVG_ELEMENTS.has(tagLower)) {
      blockedElements.add(tagLower);
      continue;
    }

    if (!sawRootSvg) {
      if (tagLower !== 'svg') continue;
      sawRootSvg = true;
    }

    const attrs = parseAttributes(attrsRaw);
    if (tagLower === 'svg' && !attrs.some(([k]) => k === 'xmlns')) {
      attrs.unshift(['xmlns', 'http://www.w3.org/2000/svg']);
    }

    const canonicalTag = CANONICAL_TAG_CASE[tagLower] || tagLower;
    const attrStr = attrs.map(([k, v]) => ` ${k}="${escapeXmlAttr(v)}"`).join('');

    if (selfClosing) {
      out.push(`<${canonicalTag}${attrStr} />`);
    } else {
      openStack.push(tagLower);
      out.push(`<${canonicalTag}${attrStr}>`);
    }
  }

  while (openStack.length > 0) {
    const popped = openStack.pop()!;
    const canonical = CANONICAL_TAG_CASE[popped] || popped;
    out.push(`</${canonical}>`);
  }

  const cleaned = out.join('').trim();
  if (!cleaned || !cleaned.includes('<svg')) {
    return {
      ok: false,
      svg: '',
      error: 'SVG did not contain valid allowlisted vector elements.',
      blockedElements: Array.from(blockedElements),
    };
  }

  return {
    ok: true,
    svg: cleaned,
    blockedElements: Array.from(blockedElements),
  };
}

/**
 * Backward-compatible string helper used by existing callers and tests.
 */
export function sanitizeSvgMarkup(rawSvg: string): string {
  return sanitizeSvgSafe(rawSvg).svg;
}
