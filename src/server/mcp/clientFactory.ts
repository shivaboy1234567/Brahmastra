import {
  Client,
  StreamableHTTPClientTransport,
  type AuthProvider,
  type StreamableHTTPClientTransportOptions,
} from '@modelcontextprotocol/client';
import {
  McpSecurityError,
  redactSensitiveText,
  validateCustomConfigHeaders,
  validateRemoteEndpointUrl,
} from './endpointSecurity.ts';
import type {
  CreateMcpClientParams,
  McpClientBundle,
  McpClientFactory,
  McpClientInstance,
  McpLogger,
  McpServerInfo,
  McpTransportInstance,
} from './types.ts';

export const DEFAULT_MCP_CLIENT_INFO: McpServerInfo = {
  name: 'brahmastra-mcp-client',
  version: '1.0.0',
};

/**
 * Default factory creating official `@modelcontextprotocol/client` v2 `Client` instances
 * and `StreamableHTTPClientTransport` transports for remote HTTPS MCP endpoints.
 */
export class DefaultMcpClientFactory implements McpClientFactory {
  private readonly logger?: McpLogger;

  constructor(options: { logger?: McpLogger } = {}) {
    this.logger = options.logger;
  }

  create(params: CreateMcpClientParams): McpClientBundle {
    const { config, safeFetch, runtimeAuth, clientInfo } = params;

    if (config.transport === 'stdio') {
      throw new McpSecurityError(
        'UNSUPPORTED_TRANSPORT',
        'Local stdio MCP transport is not enabled in Milestone 3.4.1.'
      );
    }

    if (config.transport !== 'streamable_http') {
      throw new McpSecurityError(
        'UNSUPPORTED_TRANSPORT',
        `Unsupported MCP transport "${String(config.transport)}".`
      );
    }

    if (typeof safeFetch !== 'function') {
      throw new McpSecurityError(
        'UNSAFE_ENDPOINT',
        'Fail-closed: a validated safeFetch implementation is required for remote MCP transports.'
      );
    }

    const urlCheck = validateRemoteEndpointUrl(config.endpointUrl);
    if (!urlCheck.valid) {
      throw new McpSecurityError(urlCheck.code, urlCheck.reason);
    }

    const headerCheck = validateCustomConfigHeaders(config.headers);
    if (!headerCheck.valid) {
      throw new McpSecurityError('INVALID_CONFIG', headerCheck.reason);
    }

    let authProvider: AuthProvider | StreamableHTTPClientTransportOptions['authProvider'];

    if (config.authMethod === 'bearer') {
      const token = typeof runtimeAuth?.bearerToken === 'string' ? runtimeAuth.bearerToken.trim() : '';
      if (!token) {
        throw new McpSecurityError(
          'AUTH_REQUIRED',
          'Bearer authentication requires a transient runtime token at connect time.'
        );
      }
      if (/[\r\n\0]/.test(token)) {
        throw new McpSecurityError('INVALID_CONFIG', 'Runtime bearer token contains invalid characters.');
      }
      authProvider = {
        token: async () => token,
      };
    } else if (config.authMethod === 'oauth') {
      if (!runtimeAuth?.oauthProvider) {
        throw new McpSecurityError(
          'AUTH_NOT_CONFIGURED',
          'OAuth 2.1 authentication flow is reserved for a later milestone and requires an OAuth provider.'
        );
      }
      authProvider = runtimeAuth.oauthProvider;
    } else if (config.authMethod !== 'none') {
      throw new McpSecurityError(
        'INVALID_CONFIG',
        `Unsupported MCP authentication method "${String(config.authMethod)}".`
      );
    }

    const sdkLogger = {
      debug: (_msg: string) => {},
      info: (msg: string) => this.logger?.info?.(redactSensitiveText(msg)),
      warn: (msg: string) => this.logger?.warn?.(redactSensitiveText(msg)),
      error: (msg: string) => this.logger?.error?.(redactSensitiveText(msg)),
    };

    const identity = clientInfo ?? DEFAULT_MCP_CLIENT_INFO;
    const client = new Client(
      {
        name: identity.name,
        version: identity.version,
        ...(identity.title ? { title: identity.title } : {}),
        ...(identity.description ? { description: identity.description } : {}),
        ...(identity.websiteUrl ? { websiteUrl: identity.websiteUrl } : {}),
      },
      {
        capabilities: {},
        logger: sdkLogger,
      }
    );

    const transportOptions: StreamableHTTPClientTransportOptions = {
      fetch: safeFetch,
      redirectPolicy: 'same-origin',
      requestInit: {
        redirect: 'manual',
        ...(Object.keys(headerCheck.headers).length > 0 ? { headers: headerCheck.headers } : {}),
      },
      reconnectionOptions: {
        initialReconnectionDelay: 1_000,
        maxReconnectionDelay: 5_000,
        reconnectionDelayGrowFactor: 1.5,
        maxRetries: 1,
      },
      ...(authProvider ? { authProvider } : {}),
    };

    const transport = new StreamableHTTPClientTransport(urlCheck.url, transportOptions);

    return {
      client: client as unknown as McpClientInstance,
      transport: transport as unknown as McpTransportInstance,
    };
  }
}
