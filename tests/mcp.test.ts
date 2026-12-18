import { afterEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_MAX_CONNECTIONS_PER_USER,
  DefaultMcpClientFactory,
  InMemoryMcpConnectionStore,
  McpConnectionError,
  McpConnectionManager,
  McpSecurityError,
  createSafeMcpFetch,
  isBlockedIpAddress,
  redactSensitiveText,
  resolveAndValidateRemoteEndpoint,
  sanitizeHeadersForLog,
  validateCustomConfigHeaders,
  validateMcpConnectionConfig,
  validateRemoteEndpointUrl,
  type McpClientBundle,
  type McpClientFactory,
  type McpConnectionConfig,
  type McpTransportInstance,
  type PinnedHttpRequester,
  type ValidatedEndpointAddress,
} from '../src/server/mcp/index.ts';
import { listRegisteredToolNames } from '../src/server/tools.ts';

const PUBLIC_DNS_LOOKUP = async (): Promise<ValidatedEndpointAddress[]> => [
  { address: '93.184.216.34', family: 4 },
];

function createMockJsonRpcRequester(options: {
  serverInfo?: { name: string; version: string; title?: string };
  capabilities?: Record<string, unknown>;
  sessionId?: string;
  instructions?: string;
  failStatus?: number;
  delayMs?: number;
  onRequest?: (info: {
    url: string;
    method: string;
    headers: Record<string, string>;
    pinnedAddress: ValidatedEndpointAddress;
  }) => void;
} = {}): PinnedHttpRequester {
  const serverInfo = options.serverInfo ?? {
    name: 'mock-mcp-server',
    version: '2.5.0',
    title: 'Mock MCP Server',
  };
  const capabilities = options.capabilities ?? {
    tools: { listChanged: true },
    resources: { subscribe: true, listChanged: false },
  };
  const sessionId = options.sessionId ?? 'sess-mock-123';

  return async ({ url, method, headers, body, signal, pinnedAddress }) => {
    options.onRequest?.({
      url: url.toString(),
      method,
      headers,
      pinnedAddress,
    });

    if (options.delayMs) {
      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(resolve, options.delayMs);
        signal?.addEventListener(
          'abort',
          () => {
            clearTimeout(timer);
            reject(signal.reason instanceof Error ? signal.reason : new Error('Aborted'));
          },
          { once: true },
        );
      });
    }

    if (method === 'GET') {
      return new Response('Method Not Allowed', { status: 405 });
    }
    if (method === 'DELETE') {
      return new Response(null, { status: 200 });
    }

    if (options.failStatus) {
      return new Response('Upstream failure', {
        status: options.failStatus,
        statusText: 'Internal Server Error',
      });
    }

    if (method === 'POST' && body) {
      const payload = JSON.parse(new TextDecoder().decode(body)) as {
        id?: string | number;
        method?: string;
        params?: { protocolVersion?: string };
      };

      if (payload.method === 'initialize') {
        return new Response(
          JSON.stringify({
            jsonrpc: '2.0',
            id: payload.id,
            result: {
              protocolVersion: payload.params?.protocolVersion ?? '2025-11-25',
              capabilities,
              serverInfo,
              ...(options.instructions ? { instructions: options.instructions } : {}),
            },
          }),
          {
            status: 200,
            headers: {
              'content-type': 'application/json',
              'mcp-session-id': sessionId,
            },
          },
        );
      }

      if (payload.method === 'notifications/initialized') {
        return new Response(null, {
          status: 202,
          headers: { 'mcp-session-id': sessionId },
        });
      }
    }

    return new Response('Bad Request', { status: 400 });
  };
}

describe('MCP Endpoint Security & SSRF Defenses', () => {
  it('enforces HTTPS and rejects insecure schemes, embedded credentials, fragments, and malformed URLs', () => {
    const valid = validateRemoteEndpointUrl('https://mcp.example.com/v1/mcp');
    assert.equal(valid.valid, true);
    if (valid.valid) {
      assert.equal(valid.hostname, 'mcp.example.com');
      assert.equal(valid.normalizedUrl, 'https://mcp.example.com/v1/mcp');
    }

    const unsafeUrls = [
      '',
      '   ',
      'not-a-valid-url',
      'http://mcp.example.com/mcp',
      'ws://mcp.example.com/mcp',
      'wss://mcp.example.com/mcp',
      'file:///etc/passwd',
      'https://user:secret@mcp.example.com/mcp',
      'https://tokenonly@mcp.example.com/mcp',
      'https://mcp.example.com/mcp#frag',
      'https://mcp.example.com/mcp\nX-Inject: 1',
    ];

    for (const url of unsafeUrls) {
      const check = validateRemoteEndpointUrl(url);
      assert.equal(check.valid, false, `Expected URL to fail validation: ${JSON.stringify(url)}`);
      if (!check.valid) {
        assert.equal(check.code, 'UNSAFE_ENDPOINT');
      }
    }
  });

  it('blocks localhost, internal domains, private/loopback/CGNAT/link-local/metadata IPv4 and IPv6 addresses', () => {
    const blockedUrls = [
      'https://localhost/mcp',
      'https://api.localhost/mcp',
      'https://service.local/mcp',
      'https://db.internal/mcp',
      'https://metadata.google.internal/computeMetadata/v1/',
      'https://127.0.0.1/mcp',
      'https://127.0.0.55:8443/mcp',
      'https://0.0.0.0/mcp',
      'https://10.0.0.1/mcp',
      'https://100.64.0.1/mcp',
      'https://172.16.0.1/mcp',
      'https://172.31.255.254/mcp',
      'https://192.168.1.10/mcp',
      'https://169.254.169.254/latest/meta-data/',
      'https://224.0.0.1/mcp',
      'https://[::1]/mcp',
      'https://[::]/mcp',
      'https://[fe80::1]/mcp',
      'https://[fc00::1]/mcp',
      'https://[fd12:3456::1]/mcp',
      'https://[::ffff:127.0.0.1]/mcp',
      'https://[::ffff:169.254.169.254]/mcp',
      'https://2130706433/mcp',
      'https://0x7f000001/mcp',
    ];

    for (const url of blockedUrls) {
      const check = validateRemoteEndpointUrl(url);
      assert.equal(check.valid, false, `Expected SSRF URL to be blocked: ${url}`);
    }

    assert.equal(isBlockedIpAddress('93.184.216.34').blocked, false);
    assert.equal(isBlockedIpAddress('2606:2800:220:1:248:1893:25c8:1946').blocked, false);
    assert.equal(isBlockedIpAddress('172.16.0.1').blocked, true);
    assert.equal(isBlockedIpAddress('2001:db8::1').blocked, true);
    assert.equal(isBlockedIpAddress('::ffff:10.0.0.1').blocked, true);
  });

  it('prevents DNS rebinding by failing closed before outbound dispatch when DNS resolves to restricted IPs', async () => {
    const mixedDns = await resolveAndValidateRemoteEndpoint('https://rebind.example.com/mcp', {
      dnsLookup: async () => [
        { address: '93.184.216.34', family: 4 },
        { address: '127.0.0.1', family: 4 },
      ],
    });
    assert.equal(mixedDns.valid, false);
    if (!mixedDns.valid) {
      assert.equal(mixedDns.code, 'UNSAFE_ENDPOINT');
    }

    const emptyDns = await resolveAndValidateRemoteEndpoint('https://empty.example.com/mcp', {
      dnsLookup: async () => [],
    });
    assert.equal(emptyDns.valid, false);
    if (!emptyDns.valid) {
      assert.equal(emptyDns.code, 'DNS_RESOLUTION_FAILED');
    }

    let lookupAttempt = 0;
    let requesterCalls = 0;
    const safeFetch = createSafeMcpFetch({
      dnsLookup: async () => {
        lookupAttempt++;
        return lookupAttempt === 1
          ? [{ address: '93.184.216.34', family: 4 }]
          : [{ address: '169.254.169.254', family: 4 }];
      },
      httpRequester: async () => {
        requesterCalls++;
        return new Response('ok', { status: 200 });
      },
    });

    const first = await safeFetch('https://rebind.example.com/mcp');
    assert.equal(first.status, 200);
    assert.equal(requesterCalls, 1);

    await assert.rejects(
      () => safeFetch('https://rebind.example.com/mcp'),
      (err: unknown) => err instanceof McpSecurityError && err.code === 'UNSAFE_ENDPOINT',
    );
    assert.equal(requesterCalls, 1, 'Requester must not be invoked after DNS rebinds to metadata IP');
  });

  it('blocks unsafe redirects to private/metadata URLs and prevents cross-origin credential leakage', async () => {
    const metadataRedirectFetch = createSafeMcpFetch({
      dnsLookup: PUBLIC_DNS_LOOKUP,
      httpRequester: async () =>
        new Response(null, {
          status: 302,
          headers: { location: 'http://169.254.169.254/latest/meta-data/' },
        }),
    });

    await assert.rejects(
      () => metadataRedirectFetch('https://mcp.example.com/mcp'),
      (err: unknown) => err instanceof McpSecurityError && err.code === 'REDIRECT_BLOCKED',
    );

    // Authenticated cross-origin redirect must be blocked to protect bearer token
    const authCrossOriginRedirectFetch = createSafeMcpFetch({
      dnsLookup: PUBLIC_DNS_LOOKUP,
      httpRequester: async () =>
        new Response(null, {
          status: 302,
          headers: { location: 'https://other.example.org/mcp' },
        }),
    });

    await assert.rejects(
      () =>
        authCrossOriginRedirectFetch('https://mcp.example.com/mcp', {
          headers: { Authorization: 'Bearer secret-token-123' },
        }),
      (err: unknown) => err instanceof McpSecurityError && err.code === 'REDIRECT_BLOCKED',
    );

    // Unauthenticated cross-origin redirect strips any residual sensitive headers if followed
    const seenHeaders: Array<Record<string, string>> = [];
    const redirectFollowFetch = createSafeMcpFetch({
      dnsLookup: PUBLIC_DNS_LOOKUP,
      httpRequester: async ({ url, headers }) => {
        seenHeaders.push({ ...headers });
        if (url.hostname === 'mcp.example.com') {
          return new Response(null, {
            status: 307,
            headers: { location: 'https://cdn.example.org/mcp' },
          });
        }
        return new Response('ok', { status: 200 });
      },
    });

    const okRes = await redirectFollowFetch('https://mcp.example.com/mcp', {
      headers: { 'x-trace-id': 'abc' },
    });
    assert.equal(okRes.status, 200);
    assert.equal(seenHeaders.length, 2);
    assert.equal(seenHeaders[1]['x-trace-id'], 'abc');
  });

  it('rejects sensitive custom headers in config and redacts secrets from logs & errors', () => {
    const badHeaders = validateCustomConfigHeaders({ Authorization: 'Bearer abc' });
    assert.equal(badHeaders.valid, false);

    const cookieHeaders = validateCustomConfigHeaders({ Cookie: 'sid=1' });
    assert.equal(cookieHeaders.valid, false);

    const redacted = redactSensitiveText(
      'Auth failed Bearer secret.token.99 https://bob:pass123@mcp.example.com/mcp?access_token=tok999',
    );
    assert.equal(redacted.includes('secret.token.99'), false);
    assert.equal(redacted.includes('pass123'), false);
    assert.equal(redacted.includes('tok999'), false);
    assert.ok(redacted.includes('Bearer [REDACTED]'));

    const safeLogHeaders = sanitizeHeadersForLog({
      Authorization: 'Bearer secret',
      'X-Custom-Token': 'tok',
      Accept: 'application/json',
    });
    assert.equal(safeLogHeaders.Authorization, '[REDACTED]');
    assert.equal(safeLogHeaders['X-Custom-Token'], '[REDACTED]');
    assert.equal(safeLogHeaders.Accept, 'application/json');
  });
});

describe('MCP Configuration Validation & Client Factory', () => {
  it('validates configs, rejects local stdio placeholder, and requires runtime auth without storing secrets', () => {
    const valid = validateMcpConnectionConfig({
      id: 'srv-1',
      userId: 'user-a',
      name: 'Partner Docs',
      transport: 'streamable_http',
      endpointUrl: 'https://mcp.example.com/mcp',
      authMethod: 'bearer',
      headers: { 'x-region': 'us-east' },
    });
    assert.equal(valid.valid, true);

    const stdioRejected = validateMcpConnectionConfig({
      id: 'srv-stdio',
      userId: 'user-a',
      name: 'Local Stdio',
      transport: 'stdio',
      endpointUrl: 'https://mcp.example.com/mcp',
      authMethod: 'none',
    });
    assert.equal(stdioRejected.valid, false);
    if (!stdioRejected.valid) {
      assert.equal(stdioRejected.code, 'UNSUPPORTED_TRANSPORT');
    }

    const factory = new DefaultMcpClientFactory();
    const safeFetch = createSafeMcpFetch({ dnsLookup: PUBLIC_DNS_LOOKUP });

    assert.throws(
      () =>
        factory.create({
          config: {
            id: 'srv-stdio',
            userId: 'user-a',
            name: 'Local Stdio',
            transport: 'stdio',
            endpointUrl: 'https://mcp.example.com/mcp',
            authMethod: 'none',
          },
          safeFetch,
        }),
      (err: unknown) => err instanceof McpSecurityError && err.code === 'UNSUPPORTED_TRANSPORT',
    );

    assert.throws(
      () =>
        factory.create({
          config: {
            id: 'srv-bearer',
            userId: 'user-a',
            name: 'Bearer MCP',
            transport: 'streamable_http',
            endpointUrl: 'https://mcp.example.com/mcp',
            authMethod: 'bearer',
          },
          safeFetch,
        }),
      (err: unknown) => err instanceof McpSecurityError && err.code === 'AUTH_REQUIRED',
    );
  });

  it('routes official StreamableHTTPClientTransport requests through safeFetch with IP pinning', async () => {
    const observed: Array<{
      method: string;
      authHeader?: string;
      pinnedIp: string;
    }> = [];

    const safeFetch = createSafeMcpFetch({
      dnsLookup: PUBLIC_DNS_LOOKUP,
      httpRequester: createMockJsonRpcRequester({
        onRequest: ({ method, headers, pinnedAddress }) => {
          observed.push({
            method,
            authHeader: headers.authorization ?? headers.Authorization,
            pinnedIp: pinnedAddress.address,
          });
        },
      }),
    });

    const factory = new DefaultMcpClientFactory();
    const bundle = factory.create({
      config: {
        id: 'conn-1',
        userId: 'user-1',
        name: 'SDK Integration Test',
        transport: 'streamable_http',
        endpointUrl: 'https://mcp.example.com/mcp',
        authMethod: 'bearer',
      },
      safeFetch,
      runtimeAuth: { bearerToken: 'transient-runtime-secret' },
    });

    await bundle.client.connect(bundle.transport);
    assert.ok(observed.length >= 2);
    assert.equal(observed[0].method, 'POST');
    assert.equal(observed[0].authHeader, 'Bearer transient-runtime-secret');
    assert.equal(observed[0].pinnedIp, '93.184.216.34');

    await bundle.client.close();
    await bundle.transport.close();
  });
});

describe('McpConnectionManager Lifecycle, Isolation & Cleanup', () => {
  const managers: McpConnectionManager[] = [];

  afterEach(async () => {
    while (managers.length > 0) {
      const m = managers.pop();
      await m?.disconnectAll();
    }
  });

  it('completes handshake, records non-secret server capabilities/info, and disconnects cleanly', async () => {
    const store = new InMemoryMcpConnectionStore();
    const manager = new McpConnectionManager({
      store,
      dnsLookup: PUBLIC_DNS_LOOKUP,
      httpRequester: createMockJsonRpcRequester({
        serverInfo: {
          name: 'brahmastra-partner-mcp',
          version: '3.2.0',
          title: 'Partner MCP Server',
        },
        capabilities: {
          tools: { listChanged: true },
          prompts: { listChanged: false },
        },
        instructions: 'Read-only partner search tools.',
        sessionId: 'mcp-sess-888',
      }),
    });
    managers.push(manager);

    const config: McpConnectionConfig = {
      id: 'partner-srv',
      userId: 'user-alpha',
      name: 'Partner Server',
      transport: 'streamable_http',
      endpointUrl: 'https://partner.example.com/mcp',
      authMethod: 'bearer',
    };

    const connected = await manager.connect(config, {
      bearerToken: 'very-secret-token-never-persisted',
    });

    assert.equal(connected.status, 'connected');
    assert.equal(connected.serverInfo?.name, 'brahmastra-partner-mcp');
    assert.equal(connected.serverInfo?.version, '3.2.0');
    assert.equal(connected.serverInfo?.title, 'Partner MCP Server');
    assert.deepEqual(connected.capabilities, {
      tools: { listChanged: true },
      prompts: { listChanged: false },
    });
    assert.equal(connected.instructions, 'Read-only partner search tools.');
    assert.equal(connected.sessionId, 'mcp-sess-888');
    assert.equal(manager.getActiveClientCount('user-alpha'), 1);

    // Ensure token never reaches metadata or store
    const stored = await manager.getConnection('user-alpha', 'partner-srv');
    assert.ok(stored);
    assert.equal(JSON.stringify(stored).includes('very-secret-token-never-persisted'), false);

    const disconnected = await manager.disconnect('user-alpha', 'partner-srv');
    assert.equal(disconnected.status, 'disconnected');
    assert.ok(disconnected.disconnectedAt);
    assert.equal(manager.getActiveClientCount('user-alpha'), 0);

    const removed = await manager.cleanupDisconnected('user-alpha');
    assert.equal(removed, 1);
    assert.equal(await manager.getConnection('user-alpha', 'partner-srv'), undefined);
  });

  it('enforces strict user-scoped connection isolation and per-user limits', async () => {
    const manager = new McpConnectionManager({
      dnsLookup: PUBLIC_DNS_LOOKUP,
      httpRequester: createMockJsonRpcRequester(),
      maxConnectionsPerUser: 2,
    });
    managers.push(manager);
    assert.equal(DEFAULT_MAX_CONNECTIONS_PER_USER, 10);

    await manager.connect({
      id: 'conn-a1',
      userId: 'user-a',
      name: 'User A #1',
      transport: 'streamable_http',
      endpointUrl: 'https://mcp-a.example.com/mcp',
      authMethod: 'none',
    });
    await manager.connect({
      id: 'conn-a2',
      userId: 'user-a',
      name: 'User A #2',
      transport: 'streamable_http',
      endpointUrl: 'https://mcp-a2.example.com/mcp',
      authMethod: 'none',
    });

    // User B cannot see or disconnect User A's connection
    assert.equal(await manager.getConnection('user-b', 'conn-a1'), undefined);
    assert.deepEqual(await manager.listConnections('user-b'), []);
    await assert.rejects(
      () => manager.disconnect('user-b', 'conn-a1'),
      (err: unknown) => err instanceof McpConnectionError && err.code === 'CONNECTION_NOT_FOUND',
    );

    // User A exceeds per-user limit on 3rd connection, while User B still has full quota
    await assert.rejects(
      () =>
        manager.connect({
          id: 'conn-a3',
          userId: 'user-a',
          name: 'User A #3',
          transport: 'streamable_http',
          endpointUrl: 'https://mcp-a3.example.com/mcp',
          authMethod: 'none',
        }),
      (err: unknown) =>
        err instanceof McpConnectionError && err.code === 'CONNECTION_LIMIT_EXCEEDED',
    );

    const userBConn = await manager.connect({
      id: 'conn-a1',
      userId: 'user-b',
      name: 'User B Own Connection',
      transport: 'streamable_http',
      endpointUrl: 'https://mcp-b.example.com/mcp',
      authMethod: 'none',
    });
    assert.equal(userBConn.userId, 'user-b');
    assert.equal(manager.getActiveClientCount('user-a'), 2);
    assert.equal(manager.getActiveClientCount('user-b'), 1);
  });

  it('cleans up partial client/transport resources on handshake failure and timeout', async () => {
    let cleanupCloseCount = 0;

    const spyFactory: McpClientFactory = {
      create: () => {
        const transport: McpTransportInstance = {
          close: async () => {
            cleanupCloseCount++;
          },
        };
        return {
          client: {
            connect: async () => {
              throw new Error('Handshake failed with Bearer raw_secret_leak_check');
            },
            close: async () => {
              cleanupCloseCount++;
            },
            getServerCapabilities: () => undefined,
            getServerVersion: () => undefined,
            getNegotiatedProtocolVersion: () => undefined,
            getInstructions: () => undefined,
          },
          transport,
        } satisfies McpClientBundle;
      },
    };

    const failManager = new McpConnectionManager({
      clientFactory: spyFactory,
      dnsLookup: PUBLIC_DNS_LOOKUP,
    });
    managers.push(failManager);

    await assert.rejects(
      () =>
        failManager.connect({
          id: 'fail-conn',
          userId: 'user-1',
          name: 'Failing MCP',
          transport: 'streamable_http',
          endpointUrl: 'https://fail.example.com/mcp',
          authMethod: 'none',
        }),
      (err: unknown) => err instanceof McpConnectionError,
    );

    assert.equal(failManager.getActiveClientCount('user-1'), 0);
    assert.equal(cleanupCloseCount, 2, 'Expected both client.close() and transport.close() on failure');

    const errorMeta = await failManager.getConnection('user-1', 'fail-conn');
    assert.equal(errorMeta?.status, 'error');
    assert.equal(errorMeta?.lastErrorCode, 'HANDSHAKE_FAILED');
    assert.equal(errorMeta?.lastError?.includes('raw_secret_leak_check'), false);

    // Timeout cleanup test with real DefaultMcpClientFactory + delayed requester
    const timeoutManager = new McpConnectionManager({
      dnsLookup: PUBLIC_DNS_LOOKUP,
      httpRequester: createMockJsonRpcRequester({ delayMs: 2_000 }),
    });
    managers.push(timeoutManager);

    await assert.rejects(
      () =>
        timeoutManager.connect({
          id: 'timeout-conn',
          userId: 'user-1',
          name: 'Slow MCP',
          transport: 'streamable_http',
          endpointUrl: 'https://slow.example.com/mcp',
          authMethod: 'none',
          timeoutMs: 500,
        }),
      (err: unknown) =>
        err instanceof McpConnectionError && err.code === 'CONNECTION_TIMEOUT',
    );

    assert.equal(timeoutManager.getActiveClientCount('user-1'), 0);
    const timedOutMeta = await timeoutManager.getConnection('user-1', 'timeout-conn');
    assert.equal(timedOutMeta?.status, 'error');
    assert.equal(timedOutMeta?.lastErrorCode, 'CONNECTION_TIMEOUT');
  });

  it('fails closed for unconfigured oauth and leaves canonical Universal Tool Engine unchanged', async () => {
    const manager = new McpConnectionManager({
      dnsLookup: PUBLIC_DNS_LOOKUP,
    });
    managers.push(manager);

    await assert.rejects(
      () =>
        manager.connect({
          id: 'oauth-conn',
          userId: 'user-1',
          name: 'OAuth MCP',
          transport: 'streamable_http',
          endpointUrl: 'https://oauth.example.com/mcp',
          authMethod: 'oauth',
        }),
      (err: unknown) => err instanceof McpConnectionError && err.code === 'AUTH_NOT_CONFIGURED',
    );
    assert.equal(manager.getActiveClientCount('user-1'), 0);
    assert.deepEqual(listRegisteredToolNames(), ['web', 'file', 'code_executor']);
  });
});
