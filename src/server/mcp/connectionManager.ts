import type { FetchLike } from '@modelcontextprotocol/client';
import { DefaultMcpClientFactory } from './clientFactory.ts';
import {
  MCP_DEFAULT_MAX_REDIRECTS,
  MCP_DEFAULT_TIMEOUT_MS,
  MCP_MAX_ALLOWED_REDIRECTS,
  MCP_MAX_TIMEOUT_MS,
  MCP_MIN_TIMEOUT_MS,
  McpSecurityError,
  createSafeMcpFetch,
  redactSensitiveText,
  resolveAndValidateRemoteEndpoint,
  validateCustomConfigHeaders,
  validateRemoteEndpointUrl,
  type DnsLookupFn,
  type PinnedHttpRequester,
  type SafeMcpFetchOptions,
} from './endpointSecurity.ts';
import type {
  McpClientBundle,
  McpClientFactory,
  McpConnectionConfig,
  McpConnectionMetadata,
  McpConnectionStore,
  McpErrorCode,
  McpLogger,
  McpResolvedEndpointValidationResult,
  McpRuntimeAuthCredentials,
  McpServerCapabilities,
  McpServerInfo,
} from './types.ts';

export const DEFAULT_MAX_CONNECTIONS_PER_USER = 10;

export class McpConnectionError extends Error {
  readonly code: McpErrorCode;
  readonly connectionId?: string;
  readonly metadata?: McpConnectionMetadata;

  constructor(
    code: McpErrorCode,
    message: string,
    options: { connectionId?: string; metadata?: McpConnectionMetadata } = {}
  ) {
    super(redactSensitiveText(message));
    this.name = 'McpConnectionError';
    this.code = code;
    this.connectionId = options.connectionId;
    this.metadata = options.metadata;
  }
}

function cloneMetadata(meta: McpConnectionMetadata): McpConnectionMetadata {
  return structuredClone(meta);
}

/**
 * Default server-memory store for non-secret MCP connection metadata, strictly scoped by userId.
 */
export class InMemoryMcpConnectionStore implements McpConnectionStore {
  private readonly byUser = new Map<string, Map<string, McpConnectionMetadata>>();

  async get(userId: string, connectionId: string): Promise<McpConnectionMetadata | undefined> {
    if (!userId || !connectionId) return undefined;
    const userMap = this.byUser.get(userId);
    const entry = userMap?.get(connectionId);
    return entry ? cloneMetadata(entry) : undefined;
  }

  async listByUser(userId: string): Promise<McpConnectionMetadata[]> {
    if (!userId) return [];
    const userMap = this.byUser.get(userId);
    if (!userMap) return [];
    return Array.from(userMap.values()).map(cloneMetadata);
  }

  async save(metadata: McpConnectionMetadata): Promise<void> {
    let userMap = this.byUser.get(metadata.userId);
    if (!userMap) {
      userMap = new Map<string, McpConnectionMetadata>();
      this.byUser.set(metadata.userId, userMap);
    }
    userMap.set(metadata.id, cloneMetadata(metadata));
  }

  async delete(userId: string, connectionId: string): Promise<boolean> {
    const userMap = this.byUser.get(userId);
    if (!userMap) return false;
    const deleted = userMap.delete(connectionId);
    if (userMap.size === 0) {
      this.byUser.delete(userId);
    }
    return deleted;
  }

  async clearUser(userId: string): Promise<number> {
    const userMap = this.byUser.get(userId);
    if (!userMap) return 0;
    const count = userMap.size;
    this.byUser.delete(userId);
    return count;
  }
}

export interface NormalizedMcpConnectionConfig {
  id: string;
  userId: string;
  name: string;
  transport: 'streamable_http';
  endpointUrl: string;
  authMethod: McpConnectionConfig['authMethod'];
  headers: Record<string, string>;
  timeoutMs: number;
  maxRedirects: number;
}

/**
 * Validates and normalizes an MCP connection configuration before any network operation.
 * Rejects invalid IDs, missing user scoping, unsafe endpoints, unsupported transports, and credential headers.
 */
export function validateMcpConnectionConfig(
  rawConfig: McpConnectionConfig
): { valid: true; config: NormalizedMcpConnectionConfig } | { valid: false; code: McpErrorCode; error: string } {
  if (!rawConfig || typeof rawConfig !== 'object' || Array.isArray(rawConfig)) {
    return { valid: false, code: 'INVALID_CONFIG', error: 'MCP connection configuration must be an object.' };
  }

  const id = typeof rawConfig.id === 'string' ? rawConfig.id.trim() : '';
  if (!id || id.length > 128 || !/^[a-zA-Z0-9._:-]+$/.test(id)) {
    return {
      valid: false,
      code: 'INVALID_CONFIG',
      error: 'Connection `id` must be 1–128 characters matching [a-zA-Z0-9._:-].',
    };
  }

  const userId = typeof rawConfig.userId === 'string' ? rawConfig.userId.trim() : '';
  if (!userId || userId.length > 128) {
    return {
      valid: false,
      code: 'INVALID_CONFIG',
      error: 'Authenticated `userId` is required for user-scoped MCP connections.',
    };
  }

  const name = typeof rawConfig.name === 'string' ? rawConfig.name.trim() : '';
  if (!name || name.length > 120) {
    return {
      valid: false,
      code: 'INVALID_CONFIG',
      error: 'Connection `name` must be between 1 and 120 characters.',
    };
  }

  if (rawConfig.transport === 'stdio') {
    return {
      valid: false,
      code: 'UNSUPPORTED_TRANSPORT',
      error: 'Local stdio MCP transport is reserved for a future milestone and is not enabled in 3.4.1.',
    };
  }
  if (rawConfig.transport !== 'streamable_http') {
    return {
      valid: false,
      code: 'UNSUPPORTED_TRANSPORT',
      error: `Unsupported MCP transport "${String(rawConfig.transport)}".`,
    };
  }

  if (rawConfig.authMethod !== 'none' && rawConfig.authMethod !== 'oauth' && rawConfig.authMethod !== 'bearer') {
    return {
      valid: false,
      code: 'INVALID_CONFIG',
      error: `Invalid authMethod "${String(rawConfig.authMethod)}". Expected "none", "oauth", or "bearer".`,
    };
  }

  const urlCheck = validateRemoteEndpointUrl(rawConfig.endpointUrl);
  if (!urlCheck.valid) {
    return { valid: false, code: urlCheck.code, error: urlCheck.reason };
  }

  const headerCheck = validateCustomConfigHeaders(rawConfig.headers);
  if (!headerCheck.valid) {
    return { valid: false, code: 'INVALID_CONFIG', error: headerCheck.reason };
  }

  let timeoutMs = MCP_DEFAULT_TIMEOUT_MS;
  if (rawConfig.timeoutMs !== undefined) {
    if (
      typeof rawConfig.timeoutMs !== 'number' ||
      !Number.isFinite(rawConfig.timeoutMs) ||
      rawConfig.timeoutMs < MCP_MIN_TIMEOUT_MS ||
      rawConfig.timeoutMs > MCP_MAX_TIMEOUT_MS
    ) {
      return {
        valid: false,
        code: 'INVALID_CONFIG',
        error: `timeoutMs must be between ${MCP_MIN_TIMEOUT_MS} and ${MCP_MAX_TIMEOUT_MS} ms.`,
      };
    }
    timeoutMs = Math.trunc(rawConfig.timeoutMs);
  }

  let maxRedirects = MCP_DEFAULT_MAX_REDIRECTS;
  if (rawConfig.maxRedirects !== undefined) {
    if (
      typeof rawConfig.maxRedirects !== 'number' ||
      !Number.isInteger(rawConfig.maxRedirects) ||
      rawConfig.maxRedirects < 0 ||
      rawConfig.maxRedirects > MCP_MAX_ALLOWED_REDIRECTS
    ) {
      return {
        valid: false,
        code: 'INVALID_CONFIG',
        error: `maxRedirects must be an integer between 0 and ${MCP_MAX_ALLOWED_REDIRECTS}.`,
      };
    }
    maxRedirects = rawConfig.maxRedirects;
  }

  return {
    valid: true,
    config: {
      id,
      userId,
      name,
      transport: 'streamable_http',
      endpointUrl: urlCheck.normalizedUrl,
      authMethod: rawConfig.authMethod,
      headers: headerCheck.headers,
      timeoutMs,
      maxRedirects,
    },
  };
}

interface ActiveConnectionHandle {
  key: string;
  userId: string;
  connectionId: string;
  generation: number;
  bundle: McpClientBundle;
  abortController: AbortController;
}

export interface McpConnectionManagerDependencies {
  clientFactory?: McpClientFactory;
  store?: McpConnectionStore;
  dnsLookup?: DnsLookupFn;
  httpRequester?: PinnedHttpRequester;
  safeFetchFactory?: (options: SafeMcpFetchOptions) => FetchLike;
  endpointValidator?: (
    rawUrl: string,
    options?: { dnsLookup?: DnsLookupFn; timeoutMs?: number }
  ) => Promise<McpResolvedEndpointValidationResult>;
  maxConnectionsPerUser?: number;
  defaultTimeoutMs?: number;
  clientInfo?: McpServerInfo;
  logger?: McpLogger;
  now?: () => number;
}

function makeScopeKey(userId: string, connectionId: string): string {
  return `${encodeURIComponent(userId)}::${encodeURIComponent(connectionId)}`;
}

function sanitizeCapabilities(raw?: McpServerCapabilities): McpServerCapabilities | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const out: McpServerCapabilities = {};
  if (raw.tools) out.tools = { ...(typeof raw.tools.listChanged === 'boolean' ? { listChanged: raw.tools.listChanged } : {}) };
  if (raw.resources) {
    out.resources = {
      ...(typeof raw.resources.subscribe === 'boolean' ? { subscribe: raw.resources.subscribe } : {}),
      ...(typeof raw.resources.listChanged === 'boolean' ? { listChanged: raw.resources.listChanged } : {}),
    };
  }
  if (raw.prompts) {
    out.prompts = {
      ...(typeof raw.prompts.listChanged === 'boolean' ? { listChanged: raw.prompts.listChanged } : {}),
    };
  }
  if (raw.logging) out.logging = { ...raw.logging };
  if (raw.completions) out.completions = { ...raw.completions };
  if (raw.experimental) out.experimental = { ...raw.experimental };
  return out;
}

function sanitizeServerInfo(raw?: McpServerInfo): McpServerInfo | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  if (typeof raw.name !== 'string' || typeof raw.version !== 'string') return undefined;
  return {
    name: raw.name,
    version: raw.version,
    ...(typeof raw.title === 'string' ? { title: raw.title } : {}),
    ...(typeof raw.description === 'string' ? { description: raw.description } : {}),
    ...(typeof raw.websiteUrl === 'string' ? { websiteUrl: raw.websiteUrl } : {}),
  };
}

/**
 * Manages user-scoped MCP client instances, initialization handshakes, status tracking,
 * timeout enforcement, failure cleanup, and clean disconnection.
 */
export class McpConnectionManager {
  private readonly clientFactory: McpClientFactory;
  private readonly store: McpConnectionStore;
  private readonly dnsLookup?: DnsLookupFn;
  private readonly httpRequester?: PinnedHttpRequester;
  private readonly safeFetchFactory: (options: SafeMcpFetchOptions) => FetchLike;
  private readonly endpointValidator: (
    rawUrl: string,
    options?: { dnsLookup?: DnsLookupFn; timeoutMs?: number }
  ) => Promise<McpResolvedEndpointValidationResult>;
  private readonly maxConnectionsPerUser: number;
  private readonly defaultTimeoutMs: number;
  private readonly clientInfo?: McpServerInfo;
  private readonly logger?: McpLogger;
  private readonly now: () => number;

  private readonly activeHandles = new Map<string, ActiveConnectionHandle>();
  private readonly inFlightConnects = new Set<string>();
  private generationCounter = 0;

  constructor(deps: McpConnectionManagerDependencies = {}) {
    this.logger = deps.logger;
    this.clientFactory = deps.clientFactory ?? new DefaultMcpClientFactory({ logger: deps.logger });
    this.store = deps.store ?? new InMemoryMcpConnectionStore();
    this.dnsLookup = deps.dnsLookup;
    this.httpRequester = deps.httpRequester;
    this.safeFetchFactory = deps.safeFetchFactory ?? createSafeMcpFetch;
    this.endpointValidator = deps.endpointValidator ?? resolveAndValidateRemoteEndpoint;
    this.maxConnectionsPerUser = Math.max(1, deps.maxConnectionsPerUser ?? DEFAULT_MAX_CONNECTIONS_PER_USER);
    this.defaultTimeoutMs = Math.max(
      MCP_MIN_TIMEOUT_MS,
      Math.min(MCP_MAX_TIMEOUT_MS, deps.defaultTimeoutMs ?? MCP_DEFAULT_TIMEOUT_MS)
    );
    this.clientInfo = deps.clientInfo;
    this.now = deps.now ?? (() => Date.now());
  }

  /**
   * Returns the count of currently active live client handles (optionally filtered by userId).
   */
  getActiveClientCount(userId?: string): number {
    if (!userId) return this.activeHandles.size;
    let count = 0;
    for (const handle of this.activeHandles.values()) {
      if (handle.userId === userId) count++;
    }
    return count;
  }

  /**
   * Lists non-secret metadata for all connections owned by the given user.
   */
  async listConnections(userId: string): Promise<McpConnectionMetadata[]> {
    if (!userId || typeof userId !== 'string') return [];
    return this.store.listByUser(userId.trim());
  }

  /**
   * Retrieves non-secret connection metadata ONLY if owned by `userId`.
   */
  async getConnection(userId: string, connectionId: string): Promise<McpConnectionMetadata | undefined> {
    if (!userId || !connectionId) return undefined;
    const meta = await this.store.get(userId.trim(), connectionId.trim());
    if (!meta || meta.userId !== userId.trim()) return undefined;
    return meta;
  }

  /**
   * Validates config and endpoint security, creates an MCP client & Streamable HTTP transport,
   * runs the initialization handshake, and records server info & capabilities.
   */
  async connect(
    rawConfig: McpConnectionConfig,
    runtimeAuth?: McpRuntimeAuthCredentials
  ): Promise<McpConnectionMetadata> {
    const configWithDefaultTimeout: McpConnectionConfig =
      rawConfig && typeof rawConfig === 'object' && rawConfig.timeoutMs === undefined
        ? { ...rawConfig, timeoutMs: this.defaultTimeoutMs }
        : rawConfig;

    const validated = validateMcpConnectionConfig(configWithDefaultTimeout);
    if (!validated.valid) {
      throw new McpConnectionError(validated.code, validated.error, {
        connectionId: typeof rawConfig?.id === 'string' ? rawConfig.id : undefined,
      });
    }

    const config = validated.config;
    const scopeKey = makeScopeKey(config.userId, config.id);

    if (this.inFlightConnects.has(scopeKey)) {
      throw new McpConnectionError(
        'CONNECTION_FAILED',
        `Connection "${config.id}" is already in progress.`,
        { connectionId: config.id }
      );
    }

    // Enforce per-user connection limit before opening new connections
    const existingForUser = await this.store.listByUser(config.userId);
    const activeOtherCount = existingForUser.filter(
      item => item.id !== config.id && (item.status === 'connected' || item.status === 'connecting')
    ).length;
    if (activeOtherCount >= this.maxConnectionsPerUser) {
      throw new McpConnectionError(
        'CONNECTION_LIMIT_EXCEEDED',
        `User has reached the maximum of ${this.maxConnectionsPerUser} active MCP connections.`,
        { connectionId: config.id }
      );
    }

    // Cleanly close any previously active handle for the exact same (userId, connectionId)
    if (this.activeHandles.has(scopeKey)) {
      await this.closeHandleSafely(scopeKey);
    }

    const existingMeta = await this.store.get(config.userId, config.id);
    const createdAt = existingMeta?.createdAt ?? this.now();

    const baseMetadata: McpConnectionMetadata = {
      id: config.id,
      userId: config.userId,
      name: config.name,
      transport: config.transport,
      endpointUrl: config.endpointUrl,
      authMethod: config.authMethod,
      status: 'connecting',
      createdAt,
      updatedAt: this.now(),
    };

    this.inFlightConnects.add(scopeKey);
    await this.store.save(baseMetadata);

    let bundle: McpClientBundle | null = null;
    const abortController = new AbortController();
    let timeoutTimer: ReturnType<typeof setTimeout> | null = null;
    let timedOut = false;

    try {
      // Fail-closed auth preflight (never creates a fake auth flow)
      if (config.authMethod === 'bearer') {
        const token = typeof runtimeAuth?.bearerToken === 'string' ? runtimeAuth.bearerToken.trim() : '';
        if (!token) {
          throw new McpConnectionError(
            'AUTH_REQUIRED',
            'Bearer authentication requires a transient runtime token at connect time.',
            { connectionId: config.id }
          );
        }
      } else if (config.authMethod === 'oauth' && !runtimeAuth?.oauthProvider) {
        throw new McpConnectionError(
          'AUTH_NOT_CONFIGURED',
          'OAuth 2.1 authentication is not yet configured for this connection.',
          { connectionId: config.id }
        );
      }

      // Full remote endpoint + DNS validation before opening any transport
      const resolvedEndpoint = await this.endpointValidator(config.endpointUrl, {
        dnsLookup: this.dnsLookup,
        timeoutMs: Math.min(config.timeoutMs, 5_000),
      });
      if (!resolvedEndpoint.valid) {
        throw new McpConnectionError(resolvedEndpoint.code, resolvedEndpoint.reason, {
          connectionId: config.id,
        });
      }

      const safeFetch = this.safeFetchFactory({
        timeoutMs: config.timeoutMs,
        maxRedirects: config.maxRedirects,
        dnsLookup: this.dnsLookup,
        httpRequester: this.httpRequester,
      });

      bundle = this.clientFactory.create({
        config,
        safeFetch,
        runtimeAuth,
        clientInfo: this.clientInfo,
      });

      const generation = ++this.generationCounter;
      const handle: ActiveConnectionHandle = {
        key: scopeKey,
        userId: config.userId,
        connectionId: config.id,
        generation,
        bundle,
        abortController,
      };
      this.activeHandles.set(scopeKey, handle);

      // Attach defensive transport lifecycle listeners bound to this handle's generation
      bundle.transport.onclose = () => {
        const current = this.activeHandles.get(scopeKey);
        if (!current || current.generation !== generation) return;
        this.activeHandles.delete(scopeKey);
        void this.markUnexpectedDisconnect(config.userId, config.id);
      };
      bundle.transport.onerror = (err: Error) => {
        const current = this.activeHandles.get(scopeKey);
        if (!current || current.generation !== generation) return;
        const safeErr = redactSensitiveText(err?.message || 'MCP transport error');
        this.logger?.warn?.(`[MCP] Transport error for ${config.id}: ${safeErr}`);
      };

      const timeoutPromise = new Promise<never>((_, reject) => {
        timeoutTimer = setTimeout(() => {
          timedOut = true;
          const timeoutErr = new McpConnectionError(
            'CONNECTION_TIMEOUT',
            `MCP connection "${config.name}" timed out after ${config.timeoutMs}ms.`,
            { connectionId: config.id }
          );
          abortController.abort(timeoutErr);
          reject(timeoutErr);
        }, config.timeoutMs);
      });

      await Promise.race([
        bundle.client.connect(bundle.transport, {
          timeout: config.timeoutMs,
          signal: abortController.signal,
        }),
        timeoutPromise,
      ]);

      // Verify handle wasn't disconnected concurrently during await
      const currentHandle = this.activeHandles.get(scopeKey);
      if (!currentHandle || currentHandle.generation !== generation) {
        await this.cleanupBundle(bundle);
        throw new McpConnectionError(
          'CONNECTION_FAILED',
          `Connection "${config.id}" was cancelled before handshake completed.`,
          { connectionId: config.id }
        );
      }

      const connectedAt = this.now();
      const connectedMetadata: McpConnectionMetadata = {
        id: config.id,
        userId: config.userId,
        name: config.name,
        transport: config.transport,
        endpointUrl: config.endpointUrl,
        authMethod: config.authMethod,
        status: 'connected',
        protocolVersion: bundle.client.getNegotiatedProtocolVersion() ?? bundle.transport.protocolVersion,
        ...(bundle.transport.sessionId ? { sessionId: bundle.transport.sessionId } : {}),
        serverInfo: sanitizeServerInfo(bundle.client.getServerVersion()),
        capabilities: sanitizeCapabilities(bundle.client.getServerCapabilities()),
        ...(bundle.client.getInstructions() ? { instructions: bundle.client.getInstructions() } : {}),
        createdAt,
        updatedAt: connectedAt,
        connectedAt,
      };

      await this.store.save(connectedMetadata);
      this.logger?.info?.(
        `[MCP] Connected "${config.name}" (${config.id}) for user=${config.userId} protocol=${connectedMetadata.protocolVersion || 'unknown'}`
      );
      return cloneMetadata(connectedMetadata);
    } catch (err) {
      // Guarantee cleanup of any partially initialized client/transport on failure or timeout
      this.activeHandles.delete(scopeKey);
      abortController.abort();
      if (bundle) {
        await this.cleanupBundle(bundle);
      }

      const code: McpErrorCode = timedOut
        ? 'CONNECTION_TIMEOUT'
        : err instanceof McpConnectionError || err instanceof McpSecurityError
        ? err.code
        : 'HANDSHAKE_FAILED';

      const safeMessage = redactSensitiveText(
        err instanceof Error ? err.message : String(err || 'MCP connection failed.')
      );

      const errorMetadata: McpConnectionMetadata = {
        ...baseMetadata,
        status: 'error',
        lastError: safeMessage,
        lastErrorCode: code,
        updatedAt: this.now(),
      };
      await this.store.save(errorMetadata);

      if (err instanceof McpConnectionError) {
        throw new McpConnectionError(err.code, safeMessage, {
          connectionId: config.id,
          metadata: cloneMetadata(errorMetadata),
        });
      }

      throw new McpConnectionError(code, safeMessage, {
        connectionId: config.id,
        metadata: cloneMetadata(errorMetadata),
      });
    } finally {
      if (timeoutTimer) clearTimeout(timeoutTimer);
      this.inFlightConnects.delete(scopeKey);
    }
  }

  /**
   * Cleanly disconnects an active MCP client belonging to `userId`.
   * Rejects cross-user access and cleans up client/transport resources idempotently.
   */
  async disconnect(userId: string, connectionId: string): Promise<McpConnectionMetadata> {
    const cleanUserId = typeof userId === 'string' ? userId.trim() : '';
    const cleanConnectionId = typeof connectionId === 'string' ? connectionId.trim() : '';

    if (!cleanUserId || !cleanConnectionId) {
      throw new McpConnectionError('INVALID_CONFIG', 'Both userId and connectionId are required.');
    }

    const existing = await this.store.get(cleanUserId, cleanConnectionId);
    if (!existing || existing.userId !== cleanUserId) {
      throw new McpConnectionError(
        'CONNECTION_NOT_FOUND',
        `MCP connection "${cleanConnectionId}" not found for current user.`,
        { connectionId: cleanConnectionId }
      );
    }

    const scopeKey = makeScopeKey(cleanUserId, cleanConnectionId);
    const handle = this.activeHandles.get(scopeKey);

    if (!handle) {
      if (existing.status === 'disconnected') {
        return cloneMetadata(existing);
      }
      const disconnectedMeta: McpConnectionMetadata = {
        ...existing,
        status: 'disconnected',
        disconnectedAt: existing.disconnectedAt ?? this.now(),
        updatedAt: this.now(),
      };
      await this.store.save(disconnectedMeta);
      return cloneMetadata(disconnectedMeta);
    }

    const disconnectingMeta: McpConnectionMetadata = {
      ...existing,
      status: 'disconnecting',
      updatedAt: this.now(),
    };
    await this.store.save(disconnectingMeta);

    // Detach handle immediately so onclose callbacks do not double-transition
    this.activeHandles.delete(scopeKey);
    handle.abortController.abort();

    const closeErrors = await this.cleanupBundle(handle.bundle);
    const nowTs = this.now();

    const finalMeta: McpConnectionMetadata = {
      ...disconnectingMeta,
      status: 'disconnected',
      disconnectedAt: nowTs,
      updatedAt: nowTs,
      ...(closeErrors.length > 0
        ? {
            lastError: redactSensitiveText(closeErrors.join('; ')),
            lastErrorCode: 'DISCONNECT_FAILED' as const,
          }
        : {}),
    };
    await this.store.save(finalMeta);
    this.logger?.info?.(`[MCP] Disconnected "${existing.name}" (${cleanConnectionId}) for user=${cleanUserId}`);
    return cloneMetadata(finalMeta);
  }

  /**
   * Disconnects and removes all active MCP handles owned by a specific user.
   */
  async disconnectUserConnections(userId: string): Promise<number> {
    const cleanUserId = typeof userId === 'string' ? userId.trim() : '';
    if (!cleanUserId) return 0;

    const connections = await this.store.listByUser(cleanUserId);
    let disconnectedCount = 0;
    for (const conn of connections) {
      const scopeKey = makeScopeKey(cleanUserId, conn.id);
      if (this.activeHandles.has(scopeKey) || conn.status === 'connected' || conn.status === 'connecting') {
        await this.disconnect(cleanUserId, conn.id).catch(() => {});
        disconnectedCount++;
      }
    }
    return disconnectedCount;
  }

  /**
   * Removes disconnected or errored connection metadata records (scoped to `userId`),
   * ensuring no active client handles remain orphaned.
   */
  async cleanupDisconnected(userId: string): Promise<number> {
    const cleanUserId = typeof userId === 'string' ? userId.trim() : '';
    if (!cleanUserId) return 0;

    const list = await this.store.listByUser(cleanUserId);
    let removed = 0;
    for (const item of list) {
      const scopeKey = makeScopeKey(cleanUserId, item.id);
      if (!this.activeHandles.has(scopeKey) && (item.status === 'disconnected' || item.status === 'error')) {
        const deleted = await this.store.delete(cleanUserId, item.id);
        if (deleted) removed++;
      }
    }
    return removed;
  }

  /**
   * Cleanly shuts down all active MCP connections across all users (for graceful server shutdown).
   */
  async disconnectAll(): Promise<number> {
    const entries = Array.from(this.activeHandles.values());
    let count = 0;
    for (const handle of entries) {
      await this.disconnect(handle.userId, handle.connectionId).catch(async () => {
        this.activeHandles.delete(handle.key);
        await this.cleanupBundle(handle.bundle);
      });
      count++;
    }
    return count;
  }

  private async markUnexpectedDisconnect(userId: string, connectionId: string): Promise<void> {
    const existing = await this.store.get(userId, connectionId);
    if (!existing) return;
    if (existing.status === 'disconnected' || existing.status === 'error') return;

    const nowTs = this.now();
    await this.store.save({
      ...existing,
      status: 'disconnected',
      disconnectedAt: nowTs,
      updatedAt: nowTs,
    });
  }

  private async closeHandleSafely(scopeKey: string): Promise<void> {
    const existingHandle = this.activeHandles.get(scopeKey);
    if (!existingHandle) return;
    this.activeHandles.delete(scopeKey);
    existingHandle.abortController.abort();
    await this.cleanupBundle(existingHandle.bundle);
  }

  private async cleanupBundle(bundle: McpClientBundle): Promise<string[]> {
    const errors: string[] = [];
    // Clear listeners to avoid re-entrant disconnect notifications during cleanup
    bundle.transport.onclose = undefined;
    bundle.transport.onerror = undefined;

    try {
      await bundle.client.close();
    } catch (err) {
      errors.push(err instanceof Error ? err.message : String(err));
    }

    try {
      await bundle.transport.close();
    } catch (err) {
      errors.push(err instanceof Error ? err.message : String(err));
    }

    return errors;
  }
}
