import dns from 'node:dns/promises';
import https from 'node:https';
import net from 'node:net';
import { Readable } from 'node:stream';
import type { FetchLike } from '@modelcontextprotocol/client';
import type {
  McpEndpointUrlValidationResult,
  McpErrorCode,
  McpResolvedEndpointValidationResult,
  ValidatedEndpointAddress,
} from './types.ts';

export const MCP_DEFAULT_TIMEOUT_MS = 15_000;
export const MCP_MIN_TIMEOUT_MS = 500;
export const MCP_MAX_TIMEOUT_MS = 60_000;
export const MCP_DEFAULT_MAX_REDIRECTS = 2;
export const MCP_MAX_ALLOWED_REDIRECTS = 3;
export const MCP_MAX_URL_LENGTH = 2048;

const SENSITIVE_HEADER_NAMES = new Set([
  'authorization',
  'proxy-authorization',
  'cookie',
  'set-cookie',
  'x-api-key',
  'x-auth-token',
  'x-access-token',
  'api-key',
  'x-api-secret',
]);

const BLOCKED_HOSTNAMES = new Set([
  'localhost',
  'localhost.localdomain',
  'ip6-localhost',
  'ip6-loopback',
  'metadata',
  'metadata.google.internal',
  'metadata.goog',
  'instance-data',
]);

const BLOCKED_HOSTNAME_SUFFIXES = [
  '.localhost',
  '.local',
  '.internal',
  '.localdomain',
  '.home.arpa',
];

export class McpSecurityError extends Error {
  readonly code: McpErrorCode;

  constructor(code: McpErrorCode, message: string) {
    super(redactSensitiveText(message));
    this.name = 'McpSecurityError';
    this.code = code;
  }
}

/**
 * Redacts credentials, Bearer/Basic tokens, and URL userinfo from strings before logging or returning errors.
 */
export function redactSensitiveText(input: string): string {
  if (!input) return '';
  return input
    .replace(/\b(Bearer|Basic|DPoP)\s+[A-Za-z0-9\-._~+/]+=*/gi, '$1 [REDACTED]')
    .replace(/(https?:\/\/)([^/@\s:]+):([^/@\s]+)@/gi, '$1[REDACTED]:[REDACTED]@')
    .replace(/(https?:\/\/)([^/@\s]+)@/gi, '$1[REDACTED]@')
    .replace(/(access_token|refresh_token|api_key|token|secret)=([^&\s]+)/gi, '$1=[REDACTED]');
}

/**
 * Produces a safe copy of HTTP headers with credential headers masked.
 */
export function sanitizeHeadersForLog(
  headers?: HeadersInit | Record<string, string>
): Record<string, string> {
  if (!headers) return {};
  const result: Record<string, string> = {};
  const entries =
    headers instanceof Headers
      ? Array.from(headers.entries())
      : Array.isArray(headers)
      ? headers
      : Object.entries(headers);

  for (const [key, value] of entries) {
    const lower = key.toLowerCase();
    result[key] = SENSITIVE_HEADER_NAMES.has(lower) || lower.includes('token') || lower.includes('secret')
      ? '[REDACTED]'
      : redactSensitiveText(String(value));
  }
  return result;
}

/**
 * Validates non-secret custom headers in McpConnectionConfig.
 * Rejects credential/cookie headers so secrets cannot be stored in ordinary metadata.
 */
export function validateCustomConfigHeaders(
  headers?: Record<string, string>
): { valid: true; headers: Record<string, string> } | { valid: false; reason: string } {
  if (headers === undefined) {
    return { valid: true, headers: {} };
  }
  if (!headers || typeof headers !== 'object' || Array.isArray(headers)) {
    return { valid: false, reason: 'Custom headers must be a plain key-value string map.' };
  }

  const normalized: Record<string, string> = {};
  const entries = Object.entries(headers);
  if (entries.length > 20) {
    return { valid: false, reason: 'Too many custom headers (maximum 20 allowed).' };
  }

  for (const [rawKey, rawVal] of entries) {
    if (typeof rawKey !== 'string' || typeof rawVal !== 'string') {
      return { valid: false, reason: 'Custom header keys and values must be strings.' };
    }
    const key = rawKey.trim();
    const val = rawVal.trim();
    if (!key || !/^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/.test(key)) {
      return { valid: false, reason: `Invalid HTTP header name "${rawKey}".` };
    }
    if (/[\r\n\0]/.test(val)) {
      return { valid: false, reason: `Header "${key}" contains forbidden control characters.` };
    }
    const lower = key.toLowerCase();
    if (
      SENSITIVE_HEADER_NAMES.has(lower) ||
      lower.includes('token') ||
      lower.includes('secret') ||
      lower.includes('password')
    ) {
      return {
        valid: false,
        reason: `Sensitive header "${key}" cannot be stored in connection config metadata; supply runtime credentials instead.`,
      };
    }
    normalized[key] = val;
  }

  return { valid: true, headers: normalized };
}

function parseIpv4ToUint32(ip: string): number | null {
  const parts = ip.split('.');
  if (parts.length !== 4) return null;
  let value = 0;
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return null;
    if (part.length > 1 && part.startsWith('0')) return null;
    const octet = Number(part);
    if (!Number.isInteger(octet) || octet < 0 || octet > 255) return null;
    value = ((value << 8) | octet) >>> 0;
  }
  return value;
}

function isIpv4InCidr(ipInt: number, baseInt: number, prefixBits: number): boolean {
  const mask = prefixBits === 0 ? 0 : (~0 << (32 - prefixBits)) >>> 0;
  return (ipInt & mask) === (baseInt & mask);
}

const BLOCKED_IPV4_CIDRS: Array<{ base: number; prefix: number; label: string }> = [
  { base: 0x00000000, prefix: 8, label: 'unspecified (0.0.0.0/8)' },
  { base: 0x0a000000, prefix: 8, label: 'private RFC1918 (10.0.0.0/8)' },
  { base: 0x64400000, prefix: 10, label: 'shared CGNAT/metadata (100.64.0.0/10)' },
  { base: 0x7f000000, prefix: 8, label: 'loopback (127.0.0.0/8)' },
  { base: 0xa9fe0000, prefix: 16, label: 'link-local/cloud metadata (169.254.0.0/16)' },
  { base: 0xac100000, prefix: 12, label: 'private RFC1918 (172.16.0.0/12)' },
  { base: 0xc0000000, prefix: 24, label: 'reserved IETF protocol (192.0.0.0/24)' },
  { base: 0xc0000200, prefix: 24, label: 'TEST-NET-1 (192.0.2.0/24)' },
  { base: 0xc0586300, prefix: 24, label: '6to4 relay anycast (192.88.99.0/24)' },
  { base: 0xc0a80000, prefix: 16, label: 'private RFC1918 (192.168.0.0/16)' },
  { base: 0xc6120000, prefix: 15, label: 'benchmarking (198.18.0.0/15)' },
  { base: 0xc6336400, prefix: 24, label: 'TEST-NET-2 (198.51.100.0/24)' },
  { base: 0xcb007100, prefix: 24, label: 'TEST-NET-3 (203.0.113.0/24)' },
  { base: 0xe0000000, prefix: 4, label: 'multicast (224.0.0.0/4)' },
  { base: 0xf0000000, prefix: 4, label: 'reserved/broadcast (240.0.0.0/4)' },
];

function parseIpv6ToHextets(rawIp: string): number[] | null {
  const ip = rawIp.toLowerCase();
  if (ip.includes('%')) return null;

  // Handle trailing dotted IPv4 inside IPv6 (e.g. ::ffff:127.0.0.1)
  let working = ip;
  const lastColon = working.lastIndexOf(':');
  if (lastColon !== -1 && working.slice(lastColon + 1).includes('.')) {
    const ipv4Part = working.slice(lastColon + 1);
    const ipv4Int = parseIpv4ToUint32(ipv4Part);
    if (ipv4Int === null) return null;
    const hi = ((ipv4Int >>> 16) & 0xffff).toString(16);
    const lo = (ipv4Int & 0xffff).toString(16);
    working = `${working.slice(0, lastColon)}:${hi}:${lo}`;
  }

  const doubleColonParts = working.split('::');
  if (doubleColonParts.length > 2) return null;

  const parseSegment = (seg: string): number[] | null => {
    if (!seg) return [];
    const parts = seg.split(':');
    const out: number[] = [];
    for (const p of parts) {
      if (!/^[0-9a-f]{1,4}$/.test(p)) return null;
      out.push(parseInt(p, 16));
    }
    return out;
  };

  if (doubleColonParts.length === 1) {
    const hextets = parseSegment(doubleColonParts[0]);
    return hextets && hextets.length === 8 ? hextets : null;
  }

  const left = parseSegment(doubleColonParts[0]);
  const right = parseSegment(doubleColonParts[1]);
  if (!left || !right) return null;
  const missing = 8 - (left.length + right.length);
  if (missing < 1) return null;

  return [...left, ...new Array<number>(missing).fill(0), ...right];
}

function isBlockedIpv4Int(ipInt: number): { blocked: boolean; reason?: string } {
  for (const cidr of BLOCKED_IPV4_CIDRS) {
    if (isIpv4InCidr(ipInt, cidr.base, cidr.prefix)) {
      return { blocked: true, reason: `IPv4 address falls inside blocked ${cidr.label} range.` };
    }
  }
  return { blocked: false };
}

/**
 * Determines whether an IPv4 or IPv6 address is non-public (loopback, private, link-local,
 * cloud metadata, CGNAT, multicast, tunneling, or unspecified). Fails closed on unparseable input.
 */
export function isBlockedIpAddress(rawIp: string): { blocked: boolean; reason?: string } {
  const cleaned = rawIp.trim().replace(/^\[|\]$/g, '');
  if (!cleaned) {
    return { blocked: true, reason: 'Empty IP address.' };
  }
  if (cleaned.includes('%')) {
    return { blocked: true, reason: 'IPv6 zone identifiers are not permitted.' };
  }

  const ipType = net.isIP(cleaned);
  if (ipType === 4) {
    const ipv4Int = parseIpv4ToUint32(cleaned);
    if (ipv4Int === null) {
      return { blocked: true, reason: 'Unparseable IPv4 address.' };
    }
    return isBlockedIpv4Int(ipv4Int);
  }

  if (ipType === 6) {
    const hextets = parseIpv6ToHextets(cleaned);
    if (!hextets) {
      return { blocked: true, reason: 'Unparseable IPv6 address.' };
    }

    const allZero = hextets.every(h => h === 0);
    if (allZero) {
      return { blocked: true, reason: 'Unspecified IPv6 address (::) is blocked.' };
    }
    if (hextets.slice(0, 7).every(h => h === 0) && hextets[7] === 1) {
      return { blocked: true, reason: 'Loopback IPv6 address (::1) is blocked.' };
    }

    // IPv4-mapped (::ffff:0:0/96) or IPv4-compatible (::/96)
    const isV4Mapped =
      hextets.slice(0, 5).every(h => h === 0) && hextets[5] === 0xffff;
    const isV4Compatible = hextets.slice(0, 6).every(h => h === 0);
    if (isV4Mapped || isV4Compatible) {
      const embeddedIpv4 = ((hextets[6] << 16) | hextets[7]) >>> 0;
      const v4Check = isBlockedIpv4Int(embeddedIpv4);
      if (v4Check.blocked) {
        return { blocked: true, reason: `Embedded IPv4 in IPv6 is blocked: ${v4Check.reason}` };
      }
    }

    // NAT64 (64:ff9b::/96 and 64:ff9b:1::/48)
    if (hextets[0] === 0x0064 && hextets[1] === 0xff9b) {
      return { blocked: true, reason: 'NAT64 IPv6 transition addresses are blocked.' };
    }

    // 6to4 (2002::/16) and Teredo (2001:0000::/32)
    if (hextets[0] === 0x2002 || (hextets[0] === 0x2001 && hextets[1] === 0x0000)) {
      return { blocked: true, reason: 'IPv6 tunneling transition addresses are blocked.' };
    }

    // Discard-only (100::/64)
    if (hextets[0] === 0x0100 && hextets[1] === 0 && hextets[2] === 0 && hextets[3] === 0) {
      return { blocked: true, reason: 'Discard-only IPv6 prefix (100::/64) is blocked.' };
    }

    // Documentation (2001:db8::/32) and Benchmarking (2001:2::/48)
    if (
      (hextets[0] === 0x2001 && hextets[1] === 0x0db8) ||
      (hextets[0] === 0x2001 && hextets[1] === 0x0002 && hextets[2] === 0x0000)
    ) {
      return { blocked: true, reason: 'Reserved documentation/benchmarking IPv6 range is blocked.' };
    }

    // Unique local addresses (fc00::/7)
    if ((hextets[0] & 0xfe00) === 0xfc00) {
      return { blocked: true, reason: 'Unique local IPv6 range (fc00::/7) is blocked.' };
    }

    // Link-local (fe80::/10) and deprecated site-local (fec0::/10)
    if ((hextets[0] & 0xffc0) === 0xfe80 || (hextets[0] & 0xffc0) === 0xfec0) {
      return { blocked: true, reason: 'Link-local/site-local IPv6 range is blocked.' };
    }

    // Multicast (ff00::/8)
    if ((hextets[0] & 0xff00) === 0xff00) {
      return { blocked: true, reason: 'Multicast IPv6 range (ff00::/8) is blocked.' };
    }

    return { blocked: false };
  }

  return { blocked: true, reason: 'Address is neither valid IPv4 nor valid IPv6.' };
}

function isBlockedHostname(hostname: string): { blocked: boolean; reason?: string } {
  const clean = hostname.replace(/^\[|\]$/g, '').replace(/\.+$/, '').toLowerCase();
  if (!clean) {
    return { blocked: true, reason: 'Endpoint hostname cannot be empty.' };
  }
  if (BLOCKED_HOSTNAMES.has(clean)) {
    return { blocked: true, reason: `Hostname "${clean}" is not allowed.` };
  }
  for (const suffix of BLOCKED_HOSTNAME_SUFFIXES) {
    if (clean.endsWith(suffix)) {
      return { blocked: true, reason: `Hostname suffix "${suffix}" is not allowed.` };
    }
  }
  if (net.isIP(clean) !== 0) {
    const ipCheck = isBlockedIpAddress(clean);
    if (ipCheck.blocked) {
      return { blocked: true, reason: ipCheck.reason };
    }
  }
  // Reject non-canonical integer/hex/octal single-label hostnames that resolve to loopback/private IPs
  if (/^(0x[0-9a-f]+|0[0-7]+|\d+)$/i.test(clean)) {
    return { blocked: true, reason: 'Numeric or non-canonical IP hostnames are not allowed.' };
  }
  return { blocked: false };
}

/**
 * Synchronously validates a remote MCP endpoint URL (HTTPS required, no embedded credentials,
 * no localhost/private/link-local/metadata hostnames or IP literals).
 */
export function validateRemoteEndpointUrl(rawUrl: string): McpEndpointUrlValidationResult {
  if (typeof rawUrl !== 'string') {
    return { valid: false, reason: 'Endpoint URL must be a string.', code: 'UNSAFE_ENDPOINT' };
  }
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > MCP_MAX_URL_LENGTH) {
    return {
      valid: false,
      reason: `Endpoint URL must be between 1 and ${MCP_MAX_URL_LENGTH} characters.`,
      code: 'UNSAFE_ENDPOINT',
    };
  }
  if (/[\s\0\r\n]/.test(trimmed)) {
    return {
      valid: false,
      reason: 'Endpoint URL cannot contain whitespace or control characters.',
      code: 'UNSAFE_ENDPOINT',
    };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { valid: false, reason: 'Malformed remote endpoint URL.', code: 'UNSAFE_ENDPOINT' };
  }

  if (parsed.protocol !== 'https:') {
    return {
      valid: false,
      reason: `Remote MCP endpoints must use HTTPS (received "${parsed.protocol}").`,
      code: 'UNSAFE_ENDPOINT',
    };
  }

  if (parsed.username !== '' || parsed.password !== '' || /^https:\/\/[^/?#]*@/i.test(trimmed)) {
    return {
      valid: false,
      reason: 'Embedded credentials in remote MCP endpoint URLs are forbidden.',
      code: 'UNSAFE_ENDPOINT',
    };
  }

  if (parsed.hash) {
    return {
      valid: false,
      reason: 'Endpoint URL fragments (#...) are not allowed.',
      code: 'UNSAFE_ENDPOINT',
    };
  }

  const hostCheck = isBlockedHostname(parsed.hostname);
  if (hostCheck.blocked) {
    return {
      valid: false,
      reason: hostCheck.reason || 'Remote endpoint host is blocked.',
      code: 'UNSAFE_ENDPOINT',
    };
  }

  const hostname = parsed.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  return {
    valid: true,
    url: parsed,
    normalizedUrl: parsed.toString(),
    hostname,
    origin: parsed.origin,
  };
}

export type DnsLookupFn = (hostname: string) => Promise<ValidatedEndpointAddress[]>;

export const defaultDnsLookup: DnsLookupFn = async (hostname: string) => {
  const records = await dns.lookup(hostname, { all: true, verbatim: true });
  return records
    .filter((rec): rec is { address: string; family: 4 | 6 } => rec.family === 4 || rec.family === 6)
    .map(rec => ({ address: rec.address, family: rec.family }));
};

/**
 * Validates URL syntax AND resolves DNS records to confirm every returned IP is public.
 * Fails closed if DNS fails, times out, returns zero addresses, or returns any blocked IP.
 */
export async function resolveAndValidateRemoteEndpoint(
  rawUrl: string,
  options: {
    dnsLookup?: DnsLookupFn;
    timeoutMs?: number;
  } = {}
): Promise<McpResolvedEndpointValidationResult> {
  const urlCheck = validateRemoteEndpointUrl(rawUrl);
  if (!urlCheck.valid) {
    return urlCheck;
  }

  const cleanHost = urlCheck.hostname;
  const ipKind = net.isIP(cleanHost);
  if (ipKind === 4 || ipKind === 6) {
    const ipCheck = isBlockedIpAddress(cleanHost);
    if (ipCheck.blocked) {
      return {
        valid: false,
        reason: ipCheck.reason || 'Blocked IP literal.',
        code: 'UNSAFE_ENDPOINT',
      };
    }
    return {
      ...urlCheck,
      addresses: [{ address: cleanHost, family: ipKind }],
    };
  }

  const lookupFn = options.dnsLookup ?? defaultDnsLookup;
  const dnsTimeoutMs = Math.max(250, Math.min(10_000, options.timeoutMs ?? 5_000));

  let timer: ReturnType<typeof setTimeout> | null = null;
  try {
    const timeoutPromise = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        reject(new McpSecurityError('DNS_RESOLUTION_FAILED', `DNS resolution timed out for "${cleanHost}".`));
      }, dnsTimeoutMs);
    });

    const records = await Promise.race([lookupFn(cleanHost), timeoutPromise]);
    if (!Array.isArray(records) || records.length === 0) {
      return {
        valid: false,
        reason: `DNS lookup returned no addresses for "${cleanHost}".`,
        code: 'DNS_RESOLUTION_FAILED',
      };
    }

    const validatedAddresses: ValidatedEndpointAddress[] = [];
    for (const rec of records) {
      if (!rec || typeof rec.address !== 'string' || (rec.family !== 4 && rec.family !== 6)) {
        return {
          valid: false,
          reason: `DNS lookup returned invalid record for "${cleanHost}".`,
          code: 'DNS_RESOLUTION_FAILED',
        };
      }
      const check = isBlockedIpAddress(rec.address);
      if (check.blocked) {
        return {
          valid: false,
          reason: `DNS resolved "${cleanHost}" to a blocked address (${rec.address}): ${check.reason}`,
          code: 'UNSAFE_ENDPOINT',
        };
      }
      validatedAddresses.push({ address: rec.address, family: rec.family });
    }

    return {
      ...urlCheck,
      addresses: validatedAddresses,
    };
  } catch (err) {
    if (err instanceof McpSecurityError) {
      return { valid: false, reason: err.message, code: err.code };
    }
    return {
      valid: false,
      reason: `DNS resolution failed for "${cleanHost}": ${redactSensitiveText(err instanceof Error ? err.message : String(err))}`,
      code: 'DNS_RESOLUTION_FAILED',
    };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export interface PinnedHttpRequestArgs {
  url: URL;
  pinnedAddress: ValidatedEndpointAddress;
  method: string;
  headers: Record<string, string>;
  body?: Uint8Array;
  timeoutMs: number;
  signal?: AbortSignal;
}

export type PinnedHttpRequester = (args: PinnedHttpRequestArgs) => Promise<Response>;

function toRecordHeaders(initHeaders?: HeadersInit): Record<string, string> {
  const out: Record<string, string> = {};
  if (!initHeaders) return out;
  const headers = new Headers(initHeaders);
  headers.forEach((value, key) => {
    out[key] = value;
  });
  return out;
}

async function readBodyBytes(body: BodyInit | null | undefined): Promise<Uint8Array | undefined> {
  if (body === undefined || body === null) return undefined;
  if (typeof body === 'string') return new TextEncoder().encode(body);
  if (body instanceof Uint8Array) return body;
  if (body instanceof ArrayBuffer) return new Uint8Array(body);
  if (ArrayBuffer.isView(body)) {
    return new Uint8Array(body.buffer, body.byteOffset, body.byteLength);
  }
  const res = new Response(body);
  return new Uint8Array(await res.arrayBuffer());
}

/**
 * Default production requester using node:https with socket-level DNS IP pinning and TLS SNI verification.
 * Never follows redirects automatically so every 3xx hop is intercepted and re-validated.
 */
export const defaultPinnedHttpsRequester: PinnedHttpRequester = (
  args: PinnedHttpRequestArgs
): Promise<Response> => {
  return new Promise<Response>((resolve, reject) => {
    if (args.signal?.aborted) {
      reject(args.signal.reason instanceof Error ? args.signal.reason : new Error('Request aborted.'));
      return;
    }

    let settled = false;
    const port = args.url.port ? Number(args.url.port) : 443;
    const reqPath = `${args.url.pathname}${args.url.search}`;

    const req = https.request(
      {
        protocol: 'https:',
        hostname: args.url.hostname,
        port,
        path: reqPath,
        method: args.method,
        headers: args.headers,
        servername: args.url.hostname,
        rejectUnauthorized: true,
        // Pin socket connection strictly to the DNS-verified public IP address to prevent DNS rebinding
        lookup: (_hostname, options, callback) => {
          if (options && typeof options === 'object' && options.all) {
            callback(null, [
              { address: args.pinnedAddress.address, family: args.pinnedAddress.family },
            ]);
            return;
          }
          callback(null, args.pinnedAddress.address, args.pinnedAddress.family);
        },
      },
      incoming => {
        if (settled) {
          incoming.destroy();
          return;
        }
        settled = true;
        cleanupListeners();

        const webHeaders = new Headers();
        for (const [key, val] of Object.entries(incoming.headers)) {
          if (val === undefined) continue;
          if (Array.isArray(val)) {
            for (const item of val) webHeaders.append(key, item);
          } else {
            webHeaders.set(key, val);
          }
        }

        const status = incoming.statusCode ?? 500;
        // 204/205/304 responses must not carry a body per Fetch/HTTP spec
        const bodyAllowed = status !== 204 && status !== 205 && status !== 304 && args.method !== 'HEAD';
        const webBody = bodyAllowed
          ? (Readable.toWeb(incoming) as unknown as ReadableStream<Uint8Array>)
          : null;

        resolve(
          new Response(webBody, {
            status,
            statusText: incoming.statusMessage || '',
            headers: webHeaders,
          })
        );
      }
    );

    const onAbort = () => {
      if (settled) return;
      settled = true;
      cleanupListeners();
      const reason = args.signal?.reason instanceof Error
        ? args.signal.reason
        : new McpSecurityError('CONNECTION_FAILED', 'MCP HTTP request aborted.');
      req.destroy(reason);
      reject(reason);
    };

    const timeoutTimer = setTimeout(() => {
      if (settled) return;
      settled = true;
      cleanupListeners();
      const err = new McpSecurityError(
        'CONNECTION_TIMEOUT',
        `MCP HTTP request timed out after ${args.timeoutMs}ms.`
      );
      req.destroy(err);
      reject(err);
    }, args.timeoutMs);

    const cleanupListeners = () => {
      clearTimeout(timeoutTimer);
      args.signal?.removeEventListener('abort', onAbort);
    };

    args.signal?.addEventListener('abort', onAbort, { once: true });

    req.on('error', err => {
      if (settled) return;
      settled = true;
      cleanupListeners();
      reject(new McpSecurityError('CONNECTION_FAILED', redactSensitiveText(err.message)));
    });

    if (args.body && args.body.byteLength > 0) {
      req.write(args.body);
    }
    req.end();
  });
};

export interface SafeMcpFetchOptions {
  /** Allowed initial origin or base URL validation policy */
  timeoutMs?: number;
  maxRedirects?: number;
  dnsLookup?: DnsLookupFn;
  httpRequester?: PinnedHttpRequester;
  defaultHeaders?: Record<string, string>;
}

/**
 * Builds an SSRF-hardened, DNS-pinned, redirect-validated FetchLike implementation for
 * `@modelcontextprotocol/client` `StreamableHTTPClientTransport`.
 *
 * Fails closed if URL validation, DNS validation, IP pinning, or redirect checks fail.
 */
export function createSafeMcpFetch(options: SafeMcpFetchOptions = {}): FetchLike {
  const timeoutMs = Math.max(
    MCP_MIN_TIMEOUT_MS,
    Math.min(MCP_MAX_TIMEOUT_MS, options.timeoutMs ?? MCP_DEFAULT_TIMEOUT_MS)
  );
  const maxRedirects = Math.max(
    0,
    Math.min(MCP_MAX_ALLOWED_REDIRECTS, options.maxRedirects ?? MCP_DEFAULT_MAX_REDIRECTS)
  );
  const dnsLookup = options.dnsLookup ?? defaultDnsLookup;
  const requester = options.httpRequester ?? defaultPinnedHttpsRequester;

  if (typeof requester !== 'function' || typeof dnsLookup !== 'function') {
    throw new McpSecurityError(
      'UNSAFE_ENDPOINT',
      'Fail-closed: secure outbound HTTP requester and DNS resolver are required.'
    );
  }

  return async (input: string | URL, init?: RequestInit): Promise<Response> => {
    const initialRawUrl = typeof input === 'string' ? input : input.toString();
    let currentUrl = initialRawUrl;
    let currentMethod = (init?.method || 'GET').toUpperCase();
    let currentBody = await readBodyBytes(init?.body);

    const mergedHeaders: Record<string, string> = {
      ...(options.defaultHeaders ?? {}),
      ...toRecordHeaders(init?.headers),
    };

    const initialUrlCheck = validateRemoteEndpointUrl(currentUrl);
    if (!initialUrlCheck.valid) {
      throw new McpSecurityError(initialUrlCheck.code, initialUrlCheck.reason);
    }
    const initialOrigin = initialUrlCheck.origin;

    for (let hop = 0; hop <= maxRedirects; hop++) {
      const resolved = await resolveAndValidateRemoteEndpoint(currentUrl, {
        dnsLookup,
        timeoutMs: Math.min(timeoutMs, 5_000),
      });
      if (!resolved.valid) {
        throw new McpSecurityError(resolved.code, resolved.reason);
      }

      const pinnedAddress = resolved.addresses[0];
      if (!pinnedAddress) {
        throw new McpSecurityError('DNS_RESOLUTION_FAILED', 'Fail-closed: no validated public IP address.');
      }

      // Strip sensitive authorization headers if redirected to another origin
      const requestHeaders: Record<string, string> = { ...mergedHeaders };
      if (resolved.origin !== initialOrigin) {
        for (const key of Object.keys(requestHeaders)) {
          if (SENSITIVE_HEADER_NAMES.has(key.toLowerCase())) {
            delete requestHeaders[key];
          }
        }
      }

      const response = await requester({
        url: resolved.url,
        pinnedAddress,
        method: currentMethod,
        headers: requestHeaders,
        body: currentBody,
        timeoutMs,
        signal: init?.signal ?? undefined,
      });

      if (response.status >= 300 && response.status < 400) {
        // Drain/cancel redirect body before handling hop
        await response.body?.cancel().catch(() => {});

        const location = response.headers.get('location');
        if (!location) {
          throw new McpSecurityError(
            'REDIRECT_BLOCKED',
            `Blocked HTTP ${response.status} redirect without Location header.`
          );
        }
        if (hop >= maxRedirects) {
          throw new McpSecurityError(
            'REDIRECT_BLOCKED',
            `Blocked redirect: exceeded maximum of ${maxRedirects} allowed hops.`
          );
        }

        let nextUrl: string;
        try {
          nextUrl = new URL(location, resolved.url).toString();
        } catch {
          throw new McpSecurityError('REDIRECT_BLOCKED', 'Blocked malformed redirect Location URL.');
        }

        const nextCheck = validateRemoteEndpointUrl(nextUrl);
        if (!nextCheck.valid) {
          throw new McpSecurityError(
            'REDIRECT_BLOCKED',
            `Blocked unsafe redirect target: ${nextCheck.reason}`
          );
        }

        const hasAuthHeader = Object.keys(mergedHeaders).some(k =>
          SENSITIVE_HEADER_NAMES.has(k.toLowerCase())
        );
        if (hasAuthHeader && nextCheck.origin !== initialOrigin) {
          throw new McpSecurityError(
            'REDIRECT_BLOCKED',
            'Blocked cross-origin redirect on authenticated MCP request to prevent credential leakage.'
          );
        }

        if (response.status === 303 && currentMethod !== 'GET' && currentMethod !== 'HEAD') {
          currentMethod = 'GET';
          currentBody = undefined;
        }

        currentUrl = nextCheck.normalizedUrl;
        continue;
      }

      return response;
    }

    throw new McpSecurityError('REDIRECT_BLOCKED', 'Blocked redirect loop.');
  };
}
