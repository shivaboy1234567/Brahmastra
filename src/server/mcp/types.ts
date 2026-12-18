import type { FetchLike, OAuthClientProvider } from '@modelcontextprotocol/client';

/**
 * Supported and planned MCP transport protocols.
 * Milestone 3.4.1 supports `'streamable_http'` only; `'stdio'` is reserved for a later milestone.
 */
export type McpTransportType = 'streamable_http' | 'stdio';

/**
 * Supported authentication methods for MCP server connections.
 * Milestone 3.4.1 defines the contract for `'none'`, `'oauth'`, and `'bearer'`.
 */
export type McpAuthMethod = 'none' | 'oauth' | 'bearer';

/**
 * Lifecycle state of a managed MCP client connection.
 */
export type McpConnectionStatus =
  | 'disconnected'
  | 'connecting'
  | 'connected'
  | 'disconnecting'
  | 'error';

/**
 * Structured error codes produced by the MCP foundation layer.
 */
export type McpErrorCode =
  | 'INVALID_CONFIG'
  | 'UNSUPPORTED_TRANSPORT'
  | 'UNSAFE_ENDPOINT'
  | 'DNS_RESOLUTION_FAILED'
  | 'REDIRECT_BLOCKED'
  | 'AUTH_REQUIRED'
  | 'AUTH_NOT_CONFIGURED'
  | 'CONNECTION_TIMEOUT'
  | 'HANDSHAKE_FAILED'
  | 'CONNECTION_FAILED'
  | 'CONNECTION_LIMIT_EXCEEDED'
  | 'CONNECTION_NOT_FOUND'
  | 'ACCESS_DENIED'
  | 'DISCONNECT_FAILED';

/**
 * Non-secret identity reported by an MCP server during initialization.
 */
export interface McpServerInfo {
  name: string;
  version: string;
  title?: string;
  description?: string;
  websiteUrl?: string;
}

/**
 * Capabilities advertised by an MCP server during initialization.
 */
export interface McpServerCapabilities {
  tools?: {
    listChanged?: boolean;
  };
  resources?: {
    subscribe?: boolean;
    listChanged?: boolean;
  };
  prompts?: {
    listChanged?: boolean;
  };
  logging?: Record<string, unknown>;
  completions?: Record<string, unknown>;
  experimental?: Record<string, unknown>;
}

/**
 * Typed MCP tool metadata contract reserved for Milestone 3.4.2+ tool discovery
 * and Universal Tool Engine integration.
 */
export interface McpToolMetadata {
  name: string;
  title?: string;
  description?: string;
  inputSchema: Record<string, unknown>;
  outputSchema?: Record<string, unknown>;
  annotations?: {
    title?: string;
    readOnlyHint?: boolean;
    destructiveHint?: boolean;
    idempotentHint?: boolean;
    openWorldHint?: boolean;
  };
}

/**
 * Non-secret MCP connection configuration.
 * NEVER store raw access tokens, Authorization headers, or secrets in this structure.
 */
export interface McpConnectionConfig {
  id: string;
  userId: string;
  name: string;
  transport: McpTransportType;
  endpointUrl: string;
  authMethod: McpAuthMethod;
  /** Optional non-credential custom HTTP headers (sensitive auth headers are rejected). */
  headers?: Record<string, string>;
  /** Connection and handshake timeout in milliseconds. */
  timeoutMs?: number;
  /** Optional redirect hop limit for endpoint validation (default 2, max 3; 0 blocks all redirects). */
  maxRedirects?: number;
}

/**
 * Transient runtime authentication material supplied only at connect time.
 * Must NEVER be persisted to localStorage, client state, logs, or connection metadata.
 */
export interface McpRuntimeAuthCredentials {
  bearerToken?: string;
  /** Reserved for future OAuth 2.1 provider injection in Milestone 3.4.x. */
  oauthProvider?: OAuthClientProvider;
}

/**
 * Non-secret connection metadata safe for server state, API snapshots, and future Firestore persistence.
 */
export interface McpConnectionMetadata {
  id: string;
  userId: string;
  name: string;
  transport: McpTransportType;
  endpointUrl: string;
  authMethod: McpAuthMethod;
  status: McpConnectionStatus;
  protocolVersion?: string;
  sessionId?: string;
  serverInfo?: McpServerInfo;
  capabilities?: McpServerCapabilities;
  instructions?: string;
  lastError?: string;
  lastErrorCode?: McpErrorCode;
  createdAt: number;
  updatedAt: number;
  connectedAt?: number;
  disconnectedAt?: number;
}

/**
 * Minimal persistence interface for non-secret MCP connection metadata.
 * Defaults to InMemoryMcpConnectionStore in Milestone 3.4.1; extensible to Firestore in 3.4.2.
 */
export interface McpConnectionStore {
  get(userId: string, connectionId: string): Promise<McpConnectionMetadata | undefined>;
  listByUser(userId: string): Promise<McpConnectionMetadata[]>;
  save(metadata: McpConnectionMetadata): Promise<void>;
  delete(userId: string, connectionId: string): Promise<boolean>;
  clearUser(userId: string): Promise<number>;
}

/**
 * Resolved public IP address produced by DNS validation.
 */
export interface ValidatedEndpointAddress {
  address: string;
  family: 4 | 6;
}

/**
 * Result of synchronous URL syntax/host validation for remote MCP endpoints.
 */
export type McpEndpointUrlValidationResult =
  | {
      valid: true;
      url: URL;
      normalizedUrl: string;
      hostname: string;
      origin: string;
    }
  | {
      valid: false;
      reason: string;
      code: McpErrorCode;
    };

/**
 * Result of full endpoint validation including DNS resolution checks.
 */
export type McpResolvedEndpointValidationResult =
  | {
      valid: true;
      url: URL;
      normalizedUrl: string;
      hostname: string;
      origin: string;
      addresses: ValidatedEndpointAddress[];
    }
  | {
      valid: false;
      reason: string;
      code: McpErrorCode;
    };

/**
 * Minimal client interface required by McpConnectionManager for testability via DI.
 */
export interface McpClientInstance {
  connect(transport: McpTransportInstance, options?: { timeout?: number; signal?: AbortSignal }): Promise<void>;
  close(): Promise<void>;
  getServerCapabilities(): McpServerCapabilities | undefined;
  getServerVersion(): McpServerInfo | undefined;
  getNegotiatedProtocolVersion(): string | undefined;
  getInstructions(): string | undefined;
}

/**
 * Minimal transport interface required by McpConnectionManager and clientFactory.
 */
export interface McpTransportInstance {
  close(): Promise<void>;
  sessionId?: string;
  protocolVersion?: string;
  onclose?: () => void;
  onerror?: (error: Error) => void;
}

/**
 * Factory contract for building an MCP client and its underlying transport.
 */
export interface McpClientBundle {
  client: McpClientInstance;
  transport: McpTransportInstance;
}

/**
 * Options passed to the client factory when constructing a remote Streamable HTTP MCP client.
 */
export interface CreateMcpClientParams {
  config: McpConnectionConfig;
  safeFetch: FetchLike;
  runtimeAuth?: McpRuntimeAuthCredentials;
  clientInfo?: McpServerInfo;
}

/**
 * Factory interface injected into McpConnectionManager so transport/client creation can be mocked in tests.
 */
export interface McpClientFactory {
  create(params: CreateMcpClientParams): McpClientBundle;
}

/**
 * Minimal structured logger hook used internally by MCP modules (must only receive sanitized non-secret text).
 */
export interface McpLogger {
  info?(message: string): void;
  warn?(message: string): void;
  error?(message: string): void;
}
