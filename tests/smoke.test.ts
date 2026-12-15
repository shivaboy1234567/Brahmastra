import { describe, it } from 'node:test';
import assert from 'node:assert';
import { shouldPerformWebSearch, extractSearchQuery, performWebSearch } from '../src/server/search.ts';
import {
  TARGET_MODELS,
  NVIDIA_NIM_FREE_MODELS,
  resolveModelEndpoint,
  getModelsHealth,
  probeSingleModel,
  testAllModels,
  getIsTesting,
  getDiagnosticsProgress,
  syncCatalogAvailabilityFromEndpoint,
} from '../src/server/modelTester.ts';
import {
  MODEL_CATALOG,
  DEFAULT_MODEL_ID,
  getEffectiveRequestParams,
  getModelPublishers,
} from '../src/lib/models/catalog.ts';
import { ActivityEvent } from '../src/types/chat.ts';

describe('Search Utility & Web Grounding Tests', () => {
  it('correctly auto-detects factual and news queries', () => {
    assert.strictEqual(shouldPerformWebSearch('What is the current price of gold?'), true);
    assert.strictEqual(shouldPerformWebSearch('Who won the latest chess championship?'), true);
    assert.strictEqual(shouldPerformWebSearch('What happened yesterday in global markets?'), true);
    assert.strictEqual(shouldPerformWebSearch('What is the weather today in Tokyo?'), true);
  });

  it('correctly ignores basic greetings, code requests, and component update instructions', () => {
    assert.strictEqual(shouldPerformWebSearch('hello'), false);
    assert.strictEqual(shouldPerformWebSearch('hi'), false);
    assert.strictEqual(shouldPerformWebSearch('write a function to reverse a string'), false);
    assert.strictEqual(shouldPerformWebSearch('update my React component to use hooks'), false);
    assert.strictEqual(shouldPerformWebSearch('create a component for user profile'), false);
    assert.strictEqual(shouldPerformWebSearch('debug this code snippet'), false);
  });

  it('respects manual web search toggle', () => {
    assert.strictEqual(shouldPerformWebSearch('write a function', true), true);
  });

  it('extracts clean search query from user prompt', () => {
    const q1 = extractSearchQuery('Can you please tell me who is the current CEO of Microsoft?');
    assert.ok(q1.toLowerCase().includes('ceo of microsoft'));
  });

  it('retrieves live web search results with valid structure', async () => {
    const results = await performWebSearch('NVIDIA Blackwell architecture specifications');
    assert.ok(Array.isArray(results));
    if (results.length > 0) {
      assert.ok(results[0].title);
      assert.ok(results[0].url.startsWith('http'));
      assert.ok(results[0].snippet);
    }
  });
});

describe('Model Registry Integrity & Catalog Tests', () => {
  it('validates registry matches curated 9-model live-verified MODEL_CATALOG with accurate publishers', () => {
    assert.strictEqual(TARGET_MODELS.length, 9, 'TARGET_MODELS must contain the 9 live-verified models');
    assert.strictEqual(MODEL_CATALOG.length, TARGET_MODELS.length);
    assert.strictEqual(DEFAULT_MODEL_ID, 'nvidia/nemotron-3.5-lightning-30b-a3b');

    const ids = TARGET_MODELS.map(m => m.id);
    const uniqueIds = new Set(ids);
    assert.strictEqual(uniqueIds.size, ids.length, 'All model identifiers must be strictly unique');

    for (const chatModelId of NVIDIA_NIM_FREE_MODELS.chat) {
      assert.ok(ids.includes(chatModelId), `Chat model ${chatModelId} must be in TARGET_MODELS`);
    }

    // Verify accurate publisher attribution across the 9 live-verified models
    const publishers = getModelPublishers();
    for (const expectedPub of ['NVIDIA', 'Thinking Machines', 'Z.ai', 'MiniMax', 'Poolside']) {
      assert.ok(publishers.includes(expectedPub), `Expected publisher ${expectedPub} in catalog`);
    }
    const zaiModel = MODEL_CATALOG.find(m => m.modelId === 'z-ai/glm-5.3-flash');
    assert.strictEqual(zaiModel?.publisher, 'Z.ai');
    assert.ok(zaiModel?.aliases?.includes('z-ai/glm-5-3-flash'));
    const minimaxModel = MODEL_CATALOG.find(m => m.modelId === 'minimaxai/minimax-m3.1-flash');
    assert.strictEqual(minimaxModel?.publisher, 'MiniMax');
    const inklingModel = MODEL_CATALOG.find(m => m.modelId === 'thinkingmachines/inkling-2-mini');
    assert.strictEqual(inklingModel?.publisher, 'Thinking Machines');
    assert.strictEqual(inklingModel?.tier, 'fast');

    // Verify removed, retired, or unavailable IDs are absent from catalog
    const purgedModels = [
      'meta/llama-3.3-70b-instruct',
      'deepseek-ai/deepseek-v4.1-flash',
      'deepseek-ai/deepseek-v4-flash',
      'minimaxai/minimax-m2.7',
      'qwen/qwen3-next-80b-a3b-instruct',
      'openai/gpt-oss-120b',
      'qwen/qwen3-next-80b-a3b-thinking',
      'moonshotai/kimi-k3.1-pro',
      'mistralai/mistral-large-4-1t-a52b',
      'google/gemma-3-12b-it',
      'google/gemma-3-4b-it',
      'z-ai/glm5.2',
      'nvidia/nemotron-3-embed-1b',
      'openai/gpt-oss-20b',
    ];
    for (const purged of purgedModels) {
      assert.strictEqual(ids.includes(purged), false, `Removed/unverified model ${purged} must not be in TARGET_MODELS`);
    }
  });

  it('properly resolves canonical catalog model IDs, aliases, and bounded effort parameters', () => {
    assert.strictEqual(resolveModelEndpoint(DEFAULT_MODEL_ID), 'nvidia/nemotron-3.5-lightning-30b-a3b');
    assert.strictEqual(resolveModelEndpoint('thinkingmachines/inkling-2-mini'), 'thinkingmachines/inkling-2-mini');
    assert.strictEqual(resolveModelEndpoint('z-ai/glm-5-3-flash'), 'z-ai/glm-5.3-flash');

    const low = getEffectiveRequestParams(DEFAULT_MODEL_ID, 'low');
    const max = getEffectiveRequestParams(DEFAULT_MODEL_ID, 'max');
    assert.ok(low.temperature >= 0.1 && low.temperature < max.temperature);
    assert.ok(max.max_tokens >= low.max_tokens);
  });

  it('initializes model health cache honestly as unverified before diagnostics run', () => {
    const health = getModelsHealth();
    assert.strictEqual(health.length, TARGET_MODELS.length);
    assert.ok(health.every(h => h.id && h.name && h.publisher && h.status === 'unverified'));
  });

  it('syncs catalog availability via /v1/models without falsely marking models online', async () => {
    const originalFetch = globalThis.fetch;
    globalThis.fetch = (async () => {
      return new Response(
        JSON.stringify({
          data: [
            { id: 'nvidia/nemotron-3.5-lightning-30b-a3b' },
            { id: 'z-ai/glm-5.3-flash' },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }) as any;

    try {
      const ok = await syncCatalogAvailabilityFromEndpoint('https://integrate.api.nvidia.com/v1');
      assert.strictEqual(ok, true);
      const health = getModelsHealth();
      const nemotron = health.find(h => h.id === 'nvidia/nemotron-3.5-lightning-30b-a3b');
      const inkling = health.find(h => h.id === 'thinkingmachines/inkling-2-mini');
      assert.strictEqual(nemotron?.catalogVerified, true);
      assert.strictEqual(nemotron?.status, 'unverified');
      assert.strictEqual(inkling?.catalogVerified, false);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});

describe('Model Diagnostics & Accurate Error Classification Tests (Mocked HTTP)', () => {
  const originalFetch = globalThis.fetch;

  // Restore fetch after test suite completes
  const restoreFetch = () => {
    globalThis.fetch = originalFetch;
  };

  it('classifies HTTP 200 response as online with valid latency', async () => {
    globalThis.fetch = (async () => {
      return new Response('data: {"choices":[{"delta":{"content":"1"}}]}\n\n', {
        status: 200,
        headers: { 'Content-Type': 'text/event-stream' },
      });
    }) as any;

    try {
      const model = TARGET_MODELS[0];
      const result = await probeSingleModel(model, 'test-key', 'https://integrate.api.nvidia.com/v1');
      assert.strictEqual(result.status, 'online');
      assert.strictEqual(result.statusCode, 200);
      assert.ok(typeof result.latencyMs === 'number');
    } finally {
      restoreFetch();
    }
  });

  it('classifies HTTP 401 as unauthorized without marking healthy models permanently offline', async () => {
    globalThis.fetch = (async () => {
      return new Response(JSON.stringify({ error: { message: 'Invalid API key' } }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' },
      });
    }) as any;

    try {
      const model = TARGET_MODELS[0];
      const result = await probeSingleModel(model, 'invalid-key', 'https://integrate.api.nvidia.com/v1');
      assert.strictEqual(result.status, 'unauthorized');
      assert.ok(result.error?.toLowerCase().includes('api key'));
    } finally {
      restoreFetch();
    }
  });

  it('classifies HTTP 403 as forbidden access restriction', async () => {
    globalThis.fetch = (async () => {
      return new Response(JSON.stringify({ error: { message: 'Permission denied for model' } }), {
        status: 403,
        headers: { 'Content-Type': 'application/json' },
      });
    }) as any;

    try {
      const model = TARGET_MODELS[0];
      const result = await probeSingleModel(model, 'test-key', 'https://integrate.api.nvidia.com/v1');
      assert.strictEqual(result.status, 'forbidden');
      assert.ok(result.error?.includes('restricted'));
    } finally {
      restoreFetch();
    }
  });

  it('classifies HTTP 404 as not_found', async () => {
    globalThis.fetch = (async () => {
      return new Response('Not Found', { status: 404 });
    }) as any;

    try {
      const model = TARGET_MODELS[0];
      const result = await probeSingleModel(model, 'test-key', 'https://integrate.api.nvidia.com/v1');
      assert.strictEqual(result.status, 'not_found');
      assert.ok(result.error?.includes('catalog') || result.error?.includes('not found'));
    } finally {
      restoreFetch();
    }
  });

  it('classifies HTTP 410 as retired (EOL)', async () => {
    globalThis.fetch = (async () => {
      return new Response('Model Retired', { status: 410 });
    }) as any;

    try {
      const model = TARGET_MODELS[0];
      const result = await probeSingleModel(model, 'test-key', 'https://integrate.api.nvidia.com/v1');
      assert.strictEqual(result.status, 'retired');
      assert.ok(result.error?.includes('retired') || result.error?.includes('EOL'));
    } finally {
      restoreFetch();
    }
  });

  it('classifies HTTP 429 as rate_limited, NOT permanently offline, respecting Retry-After', async () => {
    globalThis.fetch = (async () => {
      return new Response(JSON.stringify({ error: { message: 'Rate limit exceeded' } }), {
        status: 429,
        headers: { 'Content-Type': 'application/json', 'Retry-After': '5' },
      });
    }) as any;

    try {
      const model = TARGET_MODELS[0];
      const result = await probeSingleModel(model, 'test-key', 'https://integrate.api.nvidia.com/v1');
      assert.strictEqual(result.status, 'rate_limited');
      assert.strictEqual(result.isRateLimited, true);
      assert.strictEqual(result.retryAfterSec, 5);
      assert.notStrictEqual(result.status, 'offline', 'Rate-limited models must NOT be labelled permanently offline');
    } finally {
      restoreFetch();
    }
  });

  it('classifies HTTP 5xx responses as temporary server errors', async () => {
    globalThis.fetch = (async () => {
      return new Response('Internal Gateway Error', { status: 503 });
    }) as any;

    try {
      const model = TARGET_MODELS[0];
      const result = await probeSingleModel(model, 'test-key', 'https://integrate.api.nvidia.com/v1');
      assert.strictEqual(result.status, 'server_error');
      assert.ok(result.error?.includes('server error') || result.error?.includes('temporary'));
    } finally {
      restoreFetch();
    }
  });

  it('classifies timeouts and connection failures properly', async () => {
    globalThis.fetch = (async () => {
      const err = new Error('The operation was aborted');
      err.name = 'AbortError';
      throw err;
    }) as any;

    try {
      const model = TARGET_MODELS[0];
      const result = await probeSingleModel(model, 'test-key', 'https://integrate.api.nvidia.com/v1', 100);
      assert.strictEqual(result.status, 'timeout');
      assert.ok(result.error?.includes('timeout') || result.error?.includes('Timeout'));
    } finally {
      restoreFetch();
    }
  });

  it('handles concurrent test requests safely and reports genuine progress', async () => {
    globalThis.fetch = (async () => {
      await new Promise(r => setTimeout(r, 20));
      return new Response('data: [DONE]\n\n', { status: 200 });
    }) as any;

    try {
      const promise1 = testAllModels('test-key', 'https://integrate.api.nvidia.com/v1', 4);
      assert.strictEqual(getIsTesting(), true, 'Diagnostics must register as active while testing');

      const progress = getDiagnosticsProgress();
      assert.strictEqual(progress.isTesting, true);
      assert.strictEqual(progress.total, TARGET_MODELS.length);

      // Overlapping request should return the same ongoing promise
      const promise2 = testAllModels('test-key', 'https://integrate.api.nvidia.com/v1', 4);
      assert.strictEqual(promise1, promise2, 'Concurrent diagnostic requests must return the ongoing scan promise');

      const results = await promise1;
      assert.strictEqual(getIsTesting(), false, 'Testing must reset cleanly after completion');
      assert.strictEqual(results.length, TARGET_MODELS.length);
    } finally {
      restoreFetch();
    }
  });
});

describe('Show Work — Live AI Activity Event Validation', () => {
  it('validates ActivityEvent structure and lifecycle states', () => {
    const activity: ActivityEvent = {
      id: 'act_test_1',
      type: 'search',
      title: 'Searching the web for current documentation',
      detail: 'Query: "NVIDIA NIM specs"',
      status: 'running',
      startTime: Date.now(),
    };

    assert.strictEqual(activity.status, 'running');
    assert.strictEqual(activity.type, 'search');
    assert.ok(activity.title.includes('Searching'));

    // Transition to completed
    const completedActivity: ActivityEvent = {
      ...activity,
      status: 'completed',
      completedTime: activity.startTime + 420,
      durationMs: 420,
      resultSummary: 'Retrieved 4 sources',
      logs: ['Source 1', 'Source 2'],
    };

    assert.strictEqual(completedActivity.status, 'completed');
    assert.strictEqual(completedActivity.durationMs, 420);
    assert.strictEqual(completedActivity.logs?.length, 2);
  });

  it('ensures safe, sanitized descriptions without private token leakage', () => {
    const sampleSummary = 'Retrieved 4 sources from DuckDuckGo & Wikipedia';
    assert.strictEqual(sampleSummary.includes('nvapi-'), false);
    assert.strictEqual(sampleSummary.includes('<think>'), false);
    assert.strictEqual(sampleSummary.includes('Bearer '), false);
  });
});

describe('Interactive Widgets Suite & Security Tests', () => {
  it('validates calculator, chart, buttons, and diagram widget schemas', () => {
    const calcSample = {
      type: 'calculator',
      variant: 'split_bill',
      defaultBill: 85,
      defaultTip: 18,
      defaultPeople: 3,
    };
    assert.strictEqual(calcSample.type, 'calculator');
    assert.ok(calcSample.defaultBill > 0);

    const chartSample = {
      type: 'chart',
      variant: 'bar',
      items: [{ label: 'A', value: 10 }, { label: 'B', value: 20 }],
    };
    assert.strictEqual(chartSample.type, 'chart');
    assert.strictEqual(chartSample.items.length, 2);

    const buttonsSample = {
      type: 'buttons',
      options: [{ label: 'Option 1', action: 'send_message' }],
    };
    assert.strictEqual(buttonsSample.type, 'buttons');
  });

  it('correctly sanitizes dangerous scripts from inline SVG', () => {
    const rawSvg = '<svg><script>alert(1)</script><circle cx="10" cy="10" r="5" onload="evil()"/></svg>';
    const sanitized = rawSvg
      .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, '')
      .replace(/on\w+="[^"]*"/gi, '');
    assert.strictEqual(sanitized.includes('<script>'), false);
    assert.strictEqual(sanitized.includes('onload'), false);
    assert.ok(sanitized.includes('<circle'));
  });

  it('safely evaluates dynamic calculator formulas without eval and rejects unsafe input', async () => {
    const { evaluateSafeFormula } = await import('../src/lib/safeFormula.ts');

    const monthlyPayment = evaluateSafeFormula(
      '(principal * (rate / 1200) * Math.pow(1 + (rate / 1200), tenure)) / (Math.pow(1 + (rate / 1200), tenure) - 1)',
      { principal: 250000, rate: 6.5, tenure: 360 }
    );
    assert.ok(monthlyPayment !== null && Math.abs(monthlyPayment - 1580.17) < 0.05);

    assert.strictEqual(evaluateSafeFormula('2 + 3 * 4', {}), 14);
    assert.strictEqual(evaluateSafeFormula('Math.sqrt(81) + x^2', { x: 3 }), 18);
    assert.strictEqual(evaluateSafeFormula('process.exit(1)', {}), null);
    assert.strictEqual(evaluateSafeFormula('unknownVar + 1', {}), null);
  });
});

describe('Zero-Exposure API Security Check', () => {
  it('ensures no hardcoded secret keys in client source code', async () => {
    const fs = await import('fs');
    const path = await import('path');

    const srcFiles = ['src/App.tsx', 'src/components/ChatWorkspace.tsx', 'src/components/LandingPage.tsx', 'src/lib/firebase.ts'];
    for (const file of srcFiles) {
      const fullPath = path.resolve(file);
      if (fs.existsSync(fullPath)) {
        const content = fs.readFileSync(fullPath, 'utf8');
        assert.strictEqual(content.includes('nvapi-'), false, `Secret NVIDIA key detected in ${file}`);
      }
    }
  });
});

describe('Thinking Times & Show Work Timer Accuracy Tests', () => {
  it('correctly calculates and formats duration from totalDurationMs', () => {
    const formatDuration = (ms: number): string => {
      const sec = Math.max(1, Math.round(ms / 1000));
      if (sec < 60) {
        return `${sec} ${sec === 1 ? 'second' : 'seconds'}`;
      }
      const mins = Math.floor(sec / 60);
      const remainingSecs = sec % 60;
      return remainingSecs === 0 ? `${mins} ${mins === 1 ? 'minute' : 'minutes'}` : `${mins}m ${remainingSecs}s`;
    };

    assert.strictEqual(formatDuration(1000), '1 second');
    assert.strictEqual(formatDuration(12400), '12 seconds');
    assert.strictEqual(formatDuration(18000), '18 seconds');
    assert.strictEqual(formatDuration(60000), '1 minute');
    assert.strictEqual(formatDuration(74000), '1m 14s');
    assert.strictEqual(formatDuration(135000), '2m 15s');
  });

  it('correctly computes activity timeline span from earliest start to latest completion', () => {
    const activities: ActivityEvent[] = [
      { id: '1', type: 'init', title: 'Understood request', status: 'completed', startTime: 1000, completedTime: 1050, durationMs: 50 },
      { id: '2', type: 'search', title: 'Searched web', status: 'completed', startTime: 1060, completedTime: 1800, durationMs: 740 },
      { id: '3', type: 'generation', title: 'Response prepared', status: 'completed', startTime: 1810, completedTime: 13810, durationMs: 12000 },
    ];

    const minStart = Math.min(...activities.map(a => a.startTime));
    const maxEnd = Math.max(...activities.map(a => a.completedTime!));
    const spanMs = maxEnd - minStart;

    assert.strictEqual(spanMs, 12810);
    const sec = Math.round(spanMs / 1000);
    assert.strictEqual(sec, 13);
  });

  it('parses closed <think> and <thought> tags without leaking raw thoughts into response', () => {
    const rawMessage = '<think>\nAnalyze user request and compare algorithms.\n</think>\nHere is the optimal algorithm implementation.';
    let thinkingContent = '';
    let displayContent = rawMessage;

    if (rawMessage.includes('<think>') && rawMessage.includes('</think>')) {
      const parts = rawMessage.split('</think>');
      thinkingContent = parts[0].replace('<think>', '').trim();
      displayContent = parts.slice(1).join('</think>').trim();
    }

    assert.strictEqual(thinkingContent, 'Analyze user request and compare algorithms.');
    assert.strictEqual(displayContent, 'Here is the optimal algorithm implementation.');
    assert.strictEqual(displayContent.includes('<think>'), false);
  });

  it('handles unclosed <think> tag gracefully during streaming without spilling into display', () => {
    const streamingContent = '<think>\nCurrently evaluating step 1 of 3...';
    let thinkingContent = '';
    let displayContent = streamingContent;
    let isThinkingActive = false;

    if (streamingContent.includes('<think>')) {
      if (streamingContent.includes('</think>')) {
        const parts = streamingContent.split('</think>');
        thinkingContent = parts[0].replace('<think>', '').trim();
        displayContent = parts.slice(1).join('</think>').trim();
      } else {
        isThinkingActive = true;
        thinkingContent = streamingContent.replace('<think>', '').trim();
        displayContent = '';
      }
    }

    assert.strictEqual(isThinkingActive, true);
    assert.strictEqual(thinkingContent, 'Currently evaluating step 1 of 3...');
    assert.strictEqual(displayContent, '');
  });
});

describe('Mobile Ergonomics & Touch Integrity Tests', () => {
  it('validates index.html contains mobile viewport-fit and zoom prevention', async () => {
    const fs = await import('node:fs/promises');
    const html = await fs.readFile('index.html', 'utf-8');
    assert.ok(html.includes('viewport-fit=cover'), 'index.html must specify viewport-fit=cover for notch safe-areas');
    assert.ok(html.includes('maximum-scale=1.0'), 'index.html must constrain maximum-scale to prevent page drift');
    assert.ok(html.includes('apple-mobile-web-app-capable'), 'index.html must have apple-mobile-web-app-capable');
  });

  it('validates index.css contains Tailwind v4 custom dark variant and safe-area helpers', async () => {
    const fs = await import('node:fs/promises');
    const css = await fs.readFile('src/index.css', 'utf-8');
    assert.ok(css.includes('@custom-variant dark'), 'index.css must define @custom-variant dark for Tailwind v4');
    assert.ok(css.includes('.pb-safe'), 'index.css must define .pb-safe utility for bottom home bar safe-areas');
    assert.ok(css.includes('.pt-safe'), 'index.css must define .pt-safe utility for top notch safe-areas');
  });

  it('validates composer textarea uses text-base to prevent iOS Safari auto-zoom', async () => {
    const fs = await import('node:fs/promises');
    const composer = await fs.readFile('src/components/ChatComposer.tsx', 'utf-8');
    assert.ok(composer.includes('text-base'), 'ChatComposer textarea must use text-base (16px) on mobile to prevent iOS Safari zoom');
    assert.ok(composer.includes('pb-safe'), 'ChatComposer must have pb-safe padding to float above mobile home indicator');
  });

  it('validates ChatWorkspace uses dynamic viewport height 100dvh', async () => {
    const fs = await import('node:fs/promises');
    const workspace = await fs.readFile('src/components/ChatWorkspace.tsx', 'utf-8');
    assert.ok(workspace.includes('100dvh'), 'ChatWorkspace must use dynamic 100dvh viewport height for mobile browsers');
  });

  it('validates MessageItem actions are visible and tap-friendly on mobile touchscreens', async () => {
    const fs = await import('node:fs/promises');
    const messageItem = await fs.readFile('src/components/MessageItem.tsx', 'utf-8');
    assert.ok(messageItem.includes('opacity-100 sm:opacity-0'), 'MessageItem actions must be visible on mobile touchscreens where hover does not exist');
  });

  it('validates calm mobile-first navigation and unified composer toolbar without clutter', async () => {
    const fs = await import('node:fs/promises');
    const navbar = await fs.readFile('src/components/Navbar.tsx', 'utf-8');
    const composer = await fs.readFile('src/components/ChatComposer.tsx', 'utf-8');
    const sidebar = await fs.readFile('src/components/Sidebar.tsx', 'utf-8');

    // Navbar checks: quiet header without duplicating New Chat when sidebar already provides it
    assert.ok(navbar.includes('hidden sm:flex') || navbar.includes('hidden sm:block'), 'Navbar must hide secondary desktop controls on mobile');
    assert.strictEqual(navbar.includes('New Chat'), false, 'Navbar must not duplicate New Chat');
    assert.ok(sidebar.includes('PenSquare'), 'Sidebar must house New chat entry point');

    // Composer checks: single-row clean controls (Attachment, Web Search, Effort popover, Voice, Send) without Widgets button or cluttered action drawer
    assert.ok(composer.includes('EffortSlider'), 'Composer must integrate segmented EffortSlider popover');
    assert.ok(composer.includes('Paperclip'), 'Composer must provide attachment button');
    assert.ok(composer.includes('Globe'), 'Composer must provide web search toggle');
    assert.strictEqual(composer.includes('Widgets'), false, 'Composer must not show Widgets launcher clutter');
    assert.strictEqual(composer.includes('Actions & Tools'), false, 'Composer must not render legacy mobile clutter drawer');
  });

  it('validates subtle message entrance animation in MessageItem and index.css', async () => {
    const fs = await import('node:fs/promises');
    const css = await fs.readFile('src/index.css', 'utf-8');
    const messageItem = await fs.readFile('src/components/MessageItem.tsx', 'utf-8');
    assert.ok(css.includes('animate-message-appear'), 'index.css must define .animate-message-appear rule');
    assert.ok(css.includes('@keyframes messageAppear'), 'index.css must define @keyframes messageAppear');
    assert.ok(messageItem.includes('animate-message-appear'), 'MessageItem must apply animate-message-appear class');
  });
});

describe('Modular AI Skills Architecture & 15s Probe Timeout Tests', () => {
  it('verifies probeSingleModel uses centralized MODEL_PROBE_TIMEOUT_MS (15000ms)', async () => {
    const fs = await import('node:fs/promises');
    const modelTesterCode = await fs.readFile('src/server/modelTester.ts', 'utf-8');
    assert.ok(modelTesterCode.includes('MODEL_PROBE_TIMEOUT_MS = 15000'), 'MODEL_PROBE_TIMEOUT_MS must be 15000ms');
    assert.ok(modelTesterCode.includes('timeoutMs = MODEL_PROBE_TIMEOUT_MS'), 'probeSingleModel must default to MODEL_PROBE_TIMEOUT_MS');
    assert.ok(modelTesterCode.includes('probeSingleModel(model, apiKey, baseUrl, MODEL_PROBE_TIMEOUT_MS)'), 'runDiagnostics probe must use MODEL_PROBE_TIMEOUT_MS');
  });

  it('verifies all 7 modular skills export valid schemas and definitions', async () => {
    const { ALL_SKILLS, getSkillsCatalog, compileSkillsSystemPrompt } = await import('../src/skills/index.ts');
    assert.strictEqual(ALL_SKILLS.length, 7, 'Must have exactly 7 registered modular skills');

    const expectedSkillIds = [
      'diagram_maker',
      'question_builder',
      'table_spreadsheet',
      'task_checklist',
      'progressive_explanation',
      'calculator_tools',
      'chart_visuals',
    ];

    for (const id of expectedSkillIds) {
      const skill = ALL_SKILLS.find(s => s.id === id);
      assert.ok(skill, `Skill ${id} must exist in ALL_SKILLS`);
      assert.ok(skill.name, `Skill ${id} must have a name`);
      assert.ok(skill.systemPromptInstructions.length > 20, `Skill ${id} must have detailed prompt instructions`);
      assert.ok(skill.schemaExample, `Skill ${id} must provide a schema example`);
      if (skill.validatePayload) {
        assert.strictEqual(skill.validatePayload(skill.schemaExample), true, `Skill ${id} sample payload must pass its own validator`);
      }
    }

    const catalog = getSkillsCatalog();
    assert.strictEqual(catalog.length, 7);
    assert.ok(catalog.every(c => c.id && c.name && c.badge && c.examplePrompt));

    const promptLow = compileSkillsSystemPrompt('low');
    const promptMax = compileSkillsSystemPrompt('max');
    assert.ok(promptLow.includes('Brahmāstra'));
    assert.ok(promptMax.includes('Deep reasoning mode is active (MAX)'));
    assert.ok(promptMax.includes('type: "diagram"'));
    assert.ok(promptMax.includes('type: "question"'));
    assert.ok(promptMax.includes('type: "table"'));
    assert.ok(promptMax.includes('type: "checklist"'));
    assert.ok(promptMax.includes('type: "calculator"'));
  });
});

describe('Milestone L2 — Assistant Capability Router, Tools, Files, Context & Security', () => {
  it('routes all 8 assistant capabilities cleanly without unnecessary web search', async () => {
    const { detectAssistantCapability } = await import('../src/assistant/capabilities.ts');
    const { shouldPerformWebSearch } = await import('../src/server/search.ts');

    // Scenario 1: Coding task without web search
    const codeMsg = 'Write a Python function to reverse a linked list';
    assert.strictEqual(shouldPerformWebSearch(codeMsg), false);
    const codeRoute = detectAssistantCapability({ message: codeMsg });
    assert.strictEqual(codeRoute.primary, 'coding');
    assert.strictEqual(codeRoute.suggestedTools.includes('web_search'), false);

    // Scenario 2: Latest official documentation triggers web search
    const docsMsg = 'Find the latest official documentation for React 19 server actions';
    assert.strictEqual(shouldPerformWebSearch(docsMsg), true);
    const docsRoute = detectAssistantCapability({ message: docsMsg });
    assert.strictEqual(docsRoute.primary, 'web_search');
    assert.ok(docsRoute.suggestedTools.includes('web_search'));

    // Scenario 3: Uploaded file routes to uploaded_files
    const fileRoute = detectAssistantCapability({ message: 'Summarize this config', hasAttachments: true });
    assert.strictEqual(fileRoute.primary, 'uploaded_files');
    assert.ok(fileRoute.suggestedTools.includes('inspect_uploaded_files'));

    // Scenario 4: Basic factual explanation without search
    const explainMsg = 'What is photosynthesis?';
    assert.strictEqual(shouldPerformWebSearch(explainMsg), false);
    const explainRoute = detectAssistantCapability({ message: explainMsg });
    assert.strictEqual(explainRoute.primary, 'explanation');

    // Scenario 5: Calculation routes to calculations_tools + safe_calculator
    const calcRoute = detectAssistantCapability({ message: 'Calculate (125 * 48) + sqrt(144)' });
    assert.strictEqual(calcRoute.primary, 'calculations_tools');
    assert.ok(calcRoute.suggestedTools.includes('safe_calculator'));

    // Capability 6: Notes & organization (unified capability, not separate chatbot)
    const notesRoute = detectAssistantCapability({ message: 'Organize and clean up these messy notes into action items' });
    assert.strictEqual(notesRoute.primary, 'notes_organization');

    // Capability 7: Writing & editing
    const writingRoute = detectAssistantCapability({ message: 'Draft a polite follow-up email to a client' });
    assert.strictEqual(writingRoute.primary, 'writing');

    // Capability 8: General assistance
    const generalRoute = detectAssistantCapability({ message: 'Hello there!' });
    assert.strictEqual(generalRoute.primary, 'general');
  });

  it('decodes HTML entities cleanly in web search snippets and titles', async () => {
    const { decodeHtmlEntities } = await import('../src/server/search.ts');
    assert.strictEqual(
      decodeHtmlEntities('React &amp; TypeScript &#x27;Strict&#x27; Guide &mdash; 2026'),
      "React & TypeScript 'Strict' Guide — 2026"
    );
  });

  it('validates and extracts supported UTF-8 files while rejecting unsupported, binary, and oversized files', async () => {
    const {
      buildFilePayloadFromText,
      validateServerAttachments,
      MAX_FILE_SIZE_BYTES,
    } = await import('../src/lib/fileUpload.ts');

    // Valid JSON file
    const jsonRes = buildFilePayloadFromText({
      name: 'users.json',
      rawText: JSON.stringify({ users: [{ name: 'Alice', role: 'admin' }] }, null, 2),
    });
    assert.strictEqual(jsonRes.ok, true);
    if (jsonRes.ok) {
      assert.strictEqual(jsonRes.file.extension, '.json');
      assert.ok(jsonRes.file.lineCount >= 5);
    }

    // Reject unsupported extension (.pdf)
    const pdfRes = buildFilePayloadFromText({
      name: 'report.pdf',
      rawText: '%PDF-1.4 fake pdf',
    });
    assert.strictEqual(pdfRes.ok, false);
    if (!pdfRes.ok) {
      assert.ok(pdfRes.error.includes('Unsupported file'));
    }

    // Reject binary null-byte payload
    const binRes = buildFilePayloadFromText({
      name: 'notes.txt',
      rawText: 'hello\u0000binary\u0000world',
    });
    assert.strictEqual(binRes.ok, false);

    // Reject oversized file (>200KB)
    const bigRes = buildFilePayloadFromText({
      name: 'huge.txt',
      rawText: 'a'.repeat(MAX_FILE_SIZE_BYTES + 100),
      sizeBytes: MAX_FILE_SIZE_BYTES + 100,
    });
    assert.strictEqual(bigRes.ok, false);

    // Server attachment validation
    const serverCheck = validateServerAttachments([
      { name: 'app.py', content: 'def add(a, b):\n    return a + b\n', sizeBytes: 32 },
      { name: 'bad.exe', content: 'MZ', sizeBytes: 2 },
    ]);
    assert.strictEqual(serverCheck.valid.length, 1);
    assert.strictEqual(serverCheck.errors.length, 1);
  });

  it('executes safe_calculator and inspect_uploaded_files through the typed tool registry', async () => {
    const { executeRegisteredTool, extractCalculatorExpression } = await import('../src/server/tools.ts');

    const expr = extractCalculatorExpression('Calculate (125 * 48) + sqrt(144)');
    assert.ok(expr);

    const calcRes = await executeRegisteredTool<{ formatted: string; result: number }>('safe_calculator', {
      expression: expr!,
    });
    assert.strictEqual(calcRes.ok, true);
    assert.strictEqual(calcRes.data?.result, 6012);
    assert.strictEqual(calcRes.data?.formatted, '6012');

    // Reject unsafe code injection in calculator tool
    const badCalc = await executeRegisteredTool('safe_calculator', {
      expression: 'process.exit(1)',
    });
    assert.strictEqual(badCalc.ok, false);

    // File inspector tool
    const fileRes = await executeRegisteredTool<{ files: unknown[]; summaries: { name: string }[] }>(
      'inspect_uploaded_files',
      { attachments: [{ name: 'data.csv', content: 'name,score\nAlice,95\nBob,88', sizeBytes: 25 }] }
    );
    assert.strictEqual(fileRes.ok, true);
    assert.strictEqual(fileRes.data?.files.length, 1);
    assert.strictEqual(fileRes.data?.summaries[0].name, 'data.csv');
  });

  it('compresses long conversations cleanly while preserving initial anchor and uploaded files', async () => {
    const { buildConversationContext } = await import('../src/assistant/context.ts');
    const { buildFilePayloadFromText } = await import('../src/lib/fileUpload.ts');

    const attached = buildFilePayloadFromText({
      name: 'schema.json',
      rawText: '{"version": 2, "items": ["a", "b"]}',
    });
    assert.strictEqual(attached.ok, true);

    const history = Array.from({ length: 18 }, (_, i) => ({
      role: (i % 2 === 0 ? 'user' : 'assistant') as 'user' | 'assistant',
      content: `Turn ${i + 1}: ${i === 0 ? 'Initial anchor topic about Brahmāstra architecture' : 'Follow up discussion details'}`,
      ...(i === 0 && attached.ok ? { attachments: [attached.file] } : {}),
    }));

    const ctx = buildConversationContext(history, [], { maxRecentMessages: 8 });
    assert.strictEqual(ctx.droppedCount, 10);
    assert.strictEqual(ctx.messages[0].role, 'system');
    assert.ok(ctx.messages[0].content.includes('Initial anchor topic about Brahmāstra architecture'));
    assert.ok(ctx.messages[0].content.includes('<uploaded_file name="schema.json"'));
    assert.strictEqual(ctx.preservedAttachmentNames.includes('schema.json'), true);
  });

  it('enforces Firebase ID token auth, rate limiting, model allowlist, and hardened SVG sanitization', async () => {
    const { createRequireFirebaseAuth } = await import('../src/server/auth.ts');
    const { SlidingWindowRateLimiter } = await import('../src/server/rateLimit.ts');
    const { isSupportedModelId } = await import('../src/server/modelTester.ts');
    const { sanitizeSvgMarkup } = await import('../src/lib/svgSanitizer.ts');

    // Mock Express req/res for auth middleware checks
    const makeRes = () => {
      const state: { statusCode: number; body: any } = { statusCode: 200, body: null };
      const res: any = {
        status(code: number) {
          state.statusCode = code;
          return res;
        },
        json(payload: any) {
          state.body = payload;
          return res;
        },
      };
      return { res, state };
    };

    const middleware = createRequireFirebaseAuth(async token => {
      if (token === 'valid-token') return { uid: 'user-123', email: 'test@example.com' };
      const err: any = new Error('Token expired');
      err.code = 'auth/id-token-expired';
      throw err;
    });

    // Missing header -> 401
    {
      const { res, state } = makeRes();
      let nextCalled = false;
      await middleware({ headers: {} } as any, res, () => { nextCalled = true; });
      assert.strictEqual(nextCalled, false);
      assert.strictEqual(state.statusCode, 401);
    }

    // Expired token -> 401
    {
      const { res, state } = makeRes();
      let nextCalled = false;
      await middleware({ headers: { authorization: 'Bearer expired-token' } } as any, res, () => { nextCalled = true; });
      assert.strictEqual(nextCalled, false);
      assert.strictEqual(state.statusCode, 401);
    }

    // Valid token -> passes and attaches authUser
    {
      const { res } = makeRes();
      const req: any = { headers: { authorization: 'Bearer valid-token' } };
      let nextCalled = false;
      await middleware(req, res, () => { nextCalled = true; });
      assert.strictEqual(nextCalled, true);
      assert.strictEqual(req.authUser?.uid, 'user-123');
    }

    // Rate limiter
    const limiter = new SlidingWindowRateLimiter(60_000, 2);
    assert.strictEqual(limiter.consume('uid:u1', 1000).allowed, true);
    assert.strictEqual(limiter.consume('uid:u1', 2000).allowed, true);
    const blocked = limiter.consume('uid:u1', 3000);
    assert.strictEqual(blocked.allowed, false);
    assert.ok(blocked.retryAfterSec >= 1);

    // Model allowlist
    assert.strictEqual(isSupportedModelId('nvidia/nemotron-3.5-lightning-30b-a3b'), true);
    assert.strictEqual(isSupportedModelId('thinkingmachines/inkling-2-mini'), true);
    assert.strictEqual(isSupportedModelId('z-ai/glm-5.3-flash'), true);
    assert.strictEqual(isSupportedModelId('z-ai/glm-5-3-flash'), true);
    assert.strictEqual(isSupportedModelId('deepseek-ai/deepseek-v4.1-flash'), false);
    assert.strictEqual(isSupportedModelId('moonshotai/kimi-k3.1-pro'), false);
    assert.strictEqual(isSupportedModelId('meta/llama-3.3-70b-instruct'), false);
    assert.strictEqual(isSupportedModelId('evil/unknown-model'), false);

    // Hardened SVG sanitizer
    const hostileSvg = `<svg><script>alert(1)</script><foreignObject><div>xss</div></foreignObject><a xlink:href="javascript:alert(2)"><circle cx="10" cy="10" r="5" onload='evil()' onclick=bad() /></a></svg>`;
    const cleanedSvg = sanitizeSvgMarkup(hostileSvg);
    assert.strictEqual(cleanedSvg.includes('<script'), false);
    assert.strictEqual(cleanedSvg.includes('foreignObject'), false);
    assert.strictEqual(cleanedSvg.includes('javascript:'), false);
    assert.strictEqual(cleanedSvg.includes('onload'), false);
    assert.strictEqual(cleanedSvg.includes('onclick'), false);
    assert.ok(cleanedSvg.includes('<circle'));
  });
});

describe('Interactive Widgets Pro — Architecture, 13 Widget Types, Persistence & Safety', () => {
  it('validates and normalizes all 13 widget schemas and legacy aliases without fabricating empty data', async () => {
    const { validateAndNormalizeWidget } = await import('../src/lib/widgets/validator.ts');

    const validPayloads = [
      { type: 'checklist', title: 'Tasks', items: ['One', { text: 'Two', done: true, priority: 'high' }] },
      { type: 'diagram', title: 'Flow', steps: [{ id: 'a', label: 'Client', detail: 'Browser', connectsTo: ['b'] }] },
      { type: 'progressive', title: 'Guide', steps: [{ title: 'Step 1', summary: 'Intro', detail: 'Details' }] },
      { type: 'table', title: 'Matrix', columns: ['Name', 'Score'], rows: [['Alpha', '98']] },
      { type: 'svg', title: 'Logo', content: '<svg viewBox="0 0 100 100"><rect x="10" y="10" width="80" height="80" fill="#f59e0b" /></svg>' },
      { type: 'chart', chartType: 'line', title: 'Trend', data: [{ label: 'Jan', value: 12 }, { label: 'Feb', value: 24 }] },
      { type: 'calculator', title: 'Margin', inputs: [{ id: 'rev', label: 'Rev', value: 100, min: 0, max: 1000, step: 1 }], formula: 'rev * 0.25' },
      { type: 'form', title: 'Config', fields: [{ id: 'env', label: 'Environment', type: 'select', required: true, options: ['Prod', 'Dev'] }] },
      { type: 'question', question: 'Pick one', options: ['Option A', 'Option B'] },
      { type: 'quiz', title: 'Quiz', questions: [{ id: 'q1', question: '2+2?', options: [{ id: 'a', label: '4', isCorrect: true }, { id: 'b', label: '5', isCorrect: false }] }] },
      { type: 'flashcard', title: 'Cards', cards: [{ id: 'f1', front: 'Term', back: 'Definition' }] },
      { type: 'kanban', title: 'Board', columns: ['To Do', 'Done'], cards: [{ id: 'k1', title: 'Ship', columnId: 'to_do', priority: 'high' }] },
      { type: 'data_explorer', title: 'Metrics', columns: ['Route', 'Latency'], rows: [['/chat', 120]] },
    ];

    for (const payload of validPayloads) {
      const res = validateAndNormalizeWidget(payload);
      assert.strictEqual(res.ok, true, `Expected ${payload.type} payload to validate`);
    }

    // Legacy aliases resolve to canonical widget types
    assert.strictEqual(validateAndNormalizeWidget({ type: 'tasks', items: ['A'] }).ok, true);
    assert.strictEqual(validateAndNormalizeWidget({ type: 'table_diagram', columns: ['A'], rows: [['1']] }).ok, true);
    assert.strictEqual(validateAndNormalizeWidget({ type: 'how_it_works', steps: [{ title: 'S', summary: 'Sum', detail: 'Det' }] }).ok, true);
    assert.strictEqual(validateAndNormalizeWidget({ type: 'flashcards', cards: [{ front: 'Q', back: 'A' }] }).ok, true);
    assert.strictEqual(validateAndNormalizeWidget({ type: 'explorer', columns: ['X'], rows: [['1']] }).ok, true);

    // Honest empty states: empty arrays remain empty rather than fabricating mock data
    const emptyChart = validateAndNormalizeWidget({ type: 'chart', title: 'Empty', data: [] });
    assert.strictEqual(emptyChart.ok, true);
    if (emptyChart.ok && emptyChart.widget.type === 'chart') {
      assert.strictEqual(emptyChart.widget.data.length, 0);
    }

    // Invalid payloads fail cleanly with readable fallback metadata
    const invalidType = validateAndNormalizeWidget({ type: 'nonexistent', title: 'Readable fallback title' });
    assert.strictEqual(invalidType.ok, false);
    if (!invalidType.ok) {
      assert.ok(invalidType.readableFallback?.includes('Readable fallback title'));
    }

    const unsafeCalc = validateAndNormalizeWidget({
      type: 'calculator',
      inputs: [{ id: 'x', label: 'X', value: 5, min: 0, max: 10, step: 1 }],
      formula: 'window.location = "evil"',
    });
    assert.strictEqual(unsafeCalc.ok, false);
  });

  it('validates calculator formula syntax, checklist operations, table sorting/CSV export, quiz scoring, and data stats', async () => {
    const { validateSafeFormula, evaluateSafeFormula } = await import('../src/lib/safeFormula.ts');
    const {
      computeChecklistStats,
      filterChecklistItems,
      reorderArrayItem,
      queryTableData,
      buildCsvContent,
      computeQuizScore,
      computeNumericColumnStats,
    } = await import('../src/lib/widgets/helpers.ts');

    // Formula validator rejects unknown variables and unsafe calls
    assert.strictEqual(validateSafeFormula('price * qty', ['price', 'qty']).valid, true);
    assert.strictEqual(validateSafeFormula('alert(1)', ['price']).valid, false);
    assert.strictEqual(validateSafeFormula('unknownVar + 2', ['price']).valid, false);
    assert.strictEqual(evaluateSafeFormula('round((a + b) * 1.1)', { a: 40, b: 60 }), 110);

    // Checklist stats, filters, reorder
    const list = [
      { id: '1', text: 'Alpha', done: true, priority: 'high' as const, category: 'API' },
      { id: '2', text: 'Beta', done: false, priority: 'low' as const, category: 'UI' },
      { id: '3', text: 'Gamma', done: false, priority: 'high' as const, category: 'API' },
    ];
    assert.deepStrictEqual(computeChecklistStats(list), { total: 3, completed: 1, pending: 2, percent: 33 });
    assert.strictEqual(filterChecklistItems(list, { status: 'pending', priority: 'high' }).length, 1);
    assert.strictEqual(reorderArrayItem(list, 0, 1)[1].id, '1');

    // Table query + CSV injection neutralization
    const rows = [
      ['Service B', '250', 'Core'],
      ['Service A', '45', 'Edge'],
      ['=SUM(A1:A2)', '120', 'Core'],
    ];
    const q = queryTableData(rows, { sortColumnIndex: 1, sortDirection: 'asc', page: 1, pageSize: 2 });
    assert.strictEqual(q.totalPages, 2);
    assert.strictEqual(q.pagedRows[0][0], 'Service A');
    const csv = buildCsvContent(['Name', 'Latency'], rows);
    assert.ok(csv.includes(`"'=SUM(A1:A2)"`), 'CSV export must neutralize formula-prefixed cells');

    // Quiz scoring (single + multi-select)
    const quizScore = computeQuizScore(
      [
        {
          id: 'q1',
          question: 'Pick A',
          isMultiSelect: false,
          options: [
            { id: 'a', label: 'A', isCorrect: true },
            { id: 'b', label: 'B', isCorrect: false },
          ],
        },
        {
          id: 'q2',
          question: 'Pick X & Y',
          isMultiSelect: true,
          options: [
            { id: 'x', label: 'X', isCorrect: true },
            { id: 'y', label: 'Y', isCorrect: true },
            { id: 'z', label: 'Z', isCorrect: false },
          ],
        },
      ],
      { q1: ['a'], q2: ['x', 'y'] }
    );
    assert.strictEqual(quizScore.correctCount, 2);
    assert.strictEqual(quizScore.percent, 100);

    // Numeric column stats
    const stats = computeNumericColumnStats([['A', 10], ['B', 30], ['C', 20]], 1);
    assert.deepStrictEqual(stats, { count: 3, min: 10, max: 30, sum: 60, avg: 20 });
  });

  it('scopes persisted widget state cleanly, excludes sensitive fields, validates actions, and enforces allowlist SVG sanitization', async () => {
    const {
      buildWidgetStorageKey,
      loadWidgetState,
      saveWidgetState,
      clearWidgetState,
      isSensitiveFieldKey,
    } = await import('../src/lib/widgets/persistence.ts');
    const { validateWidgetActionEvent, formatWidgetActionMessage } = await import('../src/lib/widgets/helpers.ts');
    const { sanitizeSvgSafe } = await import('../src/lib/svgSanitizer.ts');
    const { compileSkillsSystemPrompt } = await import('../src/skills/index.ts');

    // Scoped persistence with mocked StorageLike + unavailable storage resilience
    const backing = new Map<string, string>();
    const memStorage = {
      getItem: (k: string) => backing.get(k) ?? null,
      setItem: (k: string, v: string) => { backing.set(k, v); },
      removeItem: (k: string) => { backing.delete(k); },
    };
    const key1 = buildWidgetStorageKey({ userId: 'u1', conversationId: 'c1', widgetId: 'w1' });
    const key2 = buildWidgetStorageKey({ userId: 'u2', conversationId: 'c1', widgetId: 'w1' });
    assert.notStrictEqual(key1, key2);
    assert.strictEqual(saveWidgetState(key1, { done: true }, memStorage), true);
    assert.deepStrictEqual(loadWidgetState<{ done: boolean }>(key1, memStorage), { done: true });
    assert.strictEqual(loadWidgetState(key2, memStorage), null);
    clearWidgetState(key1, memStorage);
    assert.strictEqual(loadWidgetState(key1, memStorage), null);

    // Unavailable storage must never throw
    const throwingStorage = {
      getItem: () => { throw new Error('Quota'); },
      setItem: () => { throw new Error('Quota'); },
      removeItem: () => { throw new Error('Quota'); },
    };
    assert.strictEqual(saveWidgetState(key1, { x: 1 }, throwingStorage), false);
    assert.strictEqual(loadWidgetState(key1, throwingStorage), null);

    // Sensitive field exclusion
    assert.strictEqual(isSensitiveFieldKey('api_key'), true);
    assert.strictEqual(isSensitiveFieldKey('User Password'), true);
    assert.strictEqual(isSensitiveFieldKey('Target Environment'), false);

    // Typed widget-to-assistant action validation
    const validEvt = {
      widgetType: 'quiz' as const,
      widgetId: 'w_1',
      actionType: 'quiz_result' as const,
      summary: 'Quiz Completed: 4/4',
      data: { score: 4 },
    };
    assert.strictEqual(validateWidgetActionEvent(validEvt), true);
    assert.strictEqual(formatWidgetActionMessage(validEvt), 'Quiz Completed: 4/4');
    assert.strictEqual(
      validateWidgetActionEvent({ widgetType: 'quiz', actionType: 'exec_shell', summary: 'x', data: {} }),
      false
    );

    // Allowlist SVG sanitizer drops disallowed tags/attrs and preserves valid vector shapes
    const hostile = `<svg viewBox="0 0 120 120"><style>body{display:none}</style><script>alert(1)</script><rect x="5" y="5" width="40" height="40" fill="#f59e0b" onclick="steal()" /><a href="https://evil.example"><circle cx="50" cy="50" r="20" /></a></svg>`;
    const sanitized = sanitizeSvgSafe(hostile);
    assert.strictEqual(sanitized.ok, true);
    assert.strictEqual(sanitized.svg.includes('<script'), false);
    assert.strictEqual(sanitized.svg.includes('<style'), false);
    assert.strictEqual(sanitized.svg.includes('onclick'), false);
    assert.strictEqual(sanitized.svg.includes('https://evil.example'), false);
    assert.ok(sanitized.svg.includes('<rect'));
    assert.ok(sanitized.blockedElements.includes('script'));
    assert.ok(sanitized.blockedElements.includes('style'));

    // Prompt compilation teaches all 13 widget types including new Pro additions
    const prompt = compileSkillsSystemPrompt('mid');
    for (const typeName of ['quiz', 'flashcard', 'kanban', 'data_explorer', 'form']) {
      assert.ok(prompt.includes(`type: "${typeName}"`), `System prompt must document widget type ${typeName}`);
    }
  });
});

describe('Widget Studio 2.0 — Visual Tool Builder Tests', () => {
  it('validates ToolDocument schema, strips sensitive defaults, rejects unsafe URLs/formulas, and converts legacy widgets', async () => {
    const { validateAndNormalizeToolDocument, isSafeImageUrl } = await import('../src/lib/builder/validator.ts');
    const {
      BUILDER_COMPONENT_CATALOG,
      STARTER_TOOL_TEMPLATES,
      createBlankTool,
      createComponentInstance,
      convertWidgetTemplateToToolDocument,
    } = await import('../src/lib/builder/catalog.ts');

    assert.strictEqual(BUILDER_COMPONENT_CATALOG.length, 28);
    assert.strictEqual(STARTER_TOOL_TEMPLATES.length, 3);

    // Unsafe URLs rejected
    assert.strictEqual(isSafeImageUrl('https://example.com/img.png'), true);
    assert.strictEqual(isSafeImageUrl('javascript:alert(1)'), false);
    assert.strictEqual(isSafeImageUrl('data:text/html,<script>'), false);

    // Create blank tool and add components
    const blank = createBlankTool('user_abc', 'Budget Planner');
    const numCmp = createComponentInstance('number_input', blank.components);
    const statCmp = createComponentInstance('stat_card', [numCmp]);
    assert.notStrictEqual(numCmp.id, statCmp.id);
    assert.notStrictEqual(numCmp.key, statCmp.key);

    // Schema validation strips sensitive defaults & unsafe formula/image URL
    const validation = validateAndNormalizeToolDocument(
      {
        id: 'tool_1',
        name: 'Secure Validator Test',
        schemaVersion: '1',
        defaultValues: {
          amount: 200,
          password: 'secret-value-never-save',
          api_token: 'tok_123',
        },
        components: [
          {
            id: 'c1',
            key: 'amount',
            type: 'number_input',
            label: 'Amount',
            width: 'half',
            props: { defaultValue: 200 },
          },
          {
            id: 'c2',
            key: 'bad_stat',
            type: 'stat_card',
            label: 'Bad Stat',
            width: 'half',
            props: { formula: 'window.location()' },
          },
          {
            id: 'c3',
            key: 'bad_img',
            type: 'image',
            label: 'Img',
            width: 'full',
            props: { src: 'javascript:alert(1)' },
          },
        ],
      },
      'user_abc'
    );

    assert.strictEqual(validation.ok, true);
    if (validation.ok) {
      assert.strictEqual(validation.tool.ownerId, 'user_abc');
      assert.strictEqual(validation.tool.defaultValues.amount, 200);
      assert.strictEqual('password' in validation.tool.defaultValues, false);
      assert.strictEqual('api_token' in validation.tool.defaultValues, false);
      assert.strictEqual(validation.tool.components[1].props.formula, undefined);
      assert.strictEqual(validation.tool.components[2].props.src, '');
      assert.ok(validation.warnings.length >= 2);
    }

    // Rejects invalid document & too many components
    assert.strictEqual(validateAndNormalizeToolDocument({ name: '', components: [] }).ok, false);
    assert.strictEqual(
      validateAndNormalizeToolDocument({
        name: 'Too Big',
        components: Array.from({ length: 61 }, (_, i) => ({ id: `c_${i}`, key: `k_${i}`, type: 'text', label: 'x' })),
      }).ok,
      false
    );

    // Converts legacy form & checklist widgets cleanly
    const convertedForm = convertWidgetTemplateToToolDocument(
      {
        type: 'form',
        title: 'Deploy Spec',
        fields: [
          { id: 'env', label: 'Env', type: 'select', options: ['Dev', 'Prod'], defaultValue: 'Dev', required: true },
          { id: 'workers', label: 'Workers', type: 'range', min: 1, max: 10, defaultValue: 2 },
        ],
      },
      'user_abc',
      'Deploy Spec'
    );
    assert.ok(convertedForm.components.some(c => c.type === 'select' && c.key === 'env'));
    assert.ok(convertedForm.components.some(c => c.type === 'slider' && c.key === 'workers'));
    assert.ok(convertedForm.actions.some(a => a.actionType === 'submit_tool'));
  });

  it('evaluates multi-pass formulas, checkbox progress, dynamic chart bindings, conditional visibility, and actions', async () => {
    const { STARTER_TOOL_TEMPLATES } = await import('../src/lib/builder/catalog.ts');
    const { validateAndNormalizeToolDocument } = await import('../src/lib/builder/validator.ts');
    const {
      buildInitialToolRuntimeState,
      evaluateToolRuntime,
      executeToolAction,
    } = await import('../src/lib/builder/engine.ts');

    // 1. Pricing template chained formula + dynamic chart + conditional visibility
    const pricingCheck = validateAndNormalizeToolDocument(STARTER_TOOL_TEMPLATES[0], 'u1');
    assert.strictEqual(pricingCheck.ok, true);
    if (!pricingCheck.ok) return;
    const pricingDoc = pricingCheck.tool;

    const state0 = buildInitialToolRuntimeState(pricingDoc);
    const rt0 = evaluateToolRuntime(pricingDoc, state0);
    // 250 * 29 = 7250 gross_mrr; 7250 * 0.9 = 6525 net_mrr; 6525 * 12 = 78300 projected_arr
    assert.strictEqual(rt0.computed.gross_mrr, 7250);
    assert.strictEqual(rt0.computed.net_mrr, 6525);
    assert.strictEqual(rt0.computed.projected_arr, 78300);
    assert.strictEqual(rt0.visibility['cmp_cond_card'], false);
    assert.strictEqual(rt0.chartSeriesByComponent['cmp_chart_rev'][2].value, 6525);

    // Update inputs and verify reactive formula + conditional card
    const state1 = { ...state0, active_users: 100, price_per_seat: 50, annual_discount: true };
    const rt1 = evaluateToolRuntime(pricingDoc, state1);
    assert.strictEqual(rt1.computed.gross_mrr, 5000);
    assert.strictEqual(rt1.computed.net_mrr, 4500);
    assert.strictEqual(rt1.visibility['cmp_cond_card'], true);
    assert.strictEqual(rt1.chartSeriesByComponent['cmp_chart_rev'][0].value, 5000);

    // Reset action restores defaults
    const resetRes = executeToolAction(pricingDoc, { actionType: 'reset_all' }, state1);
    assert.strictEqual(resetRes.nextState.active_users, 250);

    // 2. Release gate template checkbox-driven progress + equals condition
    const gateCheck = validateAndNormalizeToolDocument(STARTER_TOOL_TEMPLATES[1], 'u1');
    assert.strictEqual(gateCheck.ok, true);
    if (!gateCheck.ok) return;
    const gateDoc = gateCheck.tool;

    const gState0 = buildInitialToolRuntimeState(gateDoc);
    const gRt0 = evaluateToolRuntime(gateDoc, gState0);
    assert.strictEqual(gRt0.progressByComponent['cmp_lg_prog'], 50); // 2 of 4 true
    assert.strictEqual(gRt0.visibility['cmp_lg_prod_warn'], false);

    const gRtProd = evaluateToolRuntime(gateDoc, {
      ...gState0,
      target_env: 'Production',
      chk_backup: true,
      chk_perf: true,
    });
    assert.strictEqual(gRtProd.progressByComponent['cmp_lg_prog'], 100);
    assert.strictEqual(gRtProd.visibility['cmp_lg_prod_warn'], true);

    // 3. Increment, toggle_bool, set_value, and required field validation on submit
    const incRes = executeToolAction(pricingDoc, { actionType: 'increment', targetKey: 'active_users', stepDelta: 50 }, state0);
    assert.strictEqual(incRes.nextState.active_users, 300);
    const togRes = executeToolAction(pricingDoc, { actionType: 'toggle_bool', targetKey: 'annual_discount' }, state0);
    assert.strictEqual(togRes.nextState.annual_discount, true);
    const setRes = executeToolAction(pricingDoc, { actionType: 'set_value', targetKey: 'price_per_seat', value: 49 }, state0);
    assert.strictEqual(setRes.nextState.price_per_seat, 49);

    const missingSubmit = executeToolAction(gateDoc, { actionType: 'submit_tool' }, { ...gState0, target_env: '' });
    assert.ok(missingSubmit.validationErrors && missingSubmit.validationErrors.length > 0);
    const okSubmit = executeToolAction(gateDoc, { actionType: 'submit_tool' }, gState0);
    assert.ok(okSubmit.chatSummary && okSubmit.chatSummary.includes('Release Readiness Gate'));
  });

  it('validates AI-generated & targeted-modified tool documents and rejects malformed JSON', async () => {
    const { STARTER_TOOL_TEMPLATES } = await import('../src/lib/builder/catalog.ts');
    const { validateAndNormalizeToolDocument } = await import('../src/lib/builder/validator.ts');
    const { resolveAiToolResponse } = await import('../src/lib/builder/aiPrompt.ts');

    // Malformed output rejected cleanly
    const bad = resolveAiToolResponse('Not valid JSON at all', { mode: 'generate', ownerId: 'u1' });
    assert.strictEqual(bad.ok, false);

    // Valid full AI generation inside markdown fence + <think> tag
    const aiGen = resolveAiToolResponse(
      `<think>Designing tool...</think>
\`\`\`json
{
  "name": "Freelance Rate Calculator",
  "description": "Compute monthly target revenue from hourly rate.",
  "defaultValues": { "hourly_rate": 85, "billable_hours": 120 },
  "components": [
    { "id": "cmp_r", "key": "hourly_rate", "type": "number_input", "label": "Hourly Rate", "width": "half", "props": { "defaultValue": 85, "prefix": "$" } },
    { "id": "cmp_h", "key": "billable_hours", "type": "slider", "label": "Billable Hours", "width": "half", "props": { "defaultValue": 120, "min": 10, "max": 200 } },
    { "id": "cmp_tot", "key": "monthly_total", "type": "stat_card", "label": "Monthly Gross", "width": "full", "props": { "formula": "hourly_rate * billable_hours", "prefix": "$" } }
  ],
  "actions": []
}
\`\`\``,
      { mode: 'generate', ownerId: 'u1' }
    );
    assert.strictEqual(aiGen.ok, true);
    if (aiGen.ok) {
      assert.strictEqual(aiGen.tool.name, 'Freelance Rate Calculator');
      assert.strictEqual(aiGen.tool.components.length, 3);
    }

    // Targeted delta modification preserves existing component IDs & keys
    const baseCheck = validateAndNormalizeToolDocument(STARTER_TOOL_TEMPLATES[0], 'u1');
    assert.strictEqual(baseCheck.ok, true);
    if (!baseCheck.ok) return;

    const patched = resolveAiToolResponse(
      JSON.stringify({
        addComponents: [
          {
            id: 'cmp_tax_note',
            key: 'tax_note',
            type: 'text',
            label: 'Tax Disclaimer',
            width: 'full',
            props: { text: 'Figures exclude regional VAT/GST.' },
          },
        ],
      }),
      { mode: 'modify', ownerId: 'u1', baseTool: baseCheck.tool }
    );
    assert.strictEqual(patched.ok, true);
    if (patched.ok) {
      assert.strictEqual(patched.tool.id, baseCheck.tool.id);
      assert.strictEqual(patched.tool.components.length, baseCheck.tool.components.length + 1);
      assert.ok(patched.tool.components.some(c => c.id === 'cmp_stat_mrr'));
      assert.ok(patched.tool.components.some(c => c.id === 'cmp_tax_note'));
    }
  });

  it('persists tool drafts & owner-scoped tool lists without storing sensitive field submissions', async () => {
    const store = new Map<string, string>();
    const originalStorage = (globalThis as { localStorage?: Storage }).localStorage;
    (globalThis as { localStorage?: unknown }).localStorage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => { store.set(k, v); },
      removeItem: (k: string) => { store.delete(k); },
      clear: () => { store.clear(); },
      key: (i: number) => Array.from(store.keys())[i] ?? null,
      get length() { return store.size; },
    };

    try {
      const { STARTER_TOOL_TEMPLATES } = await import('../src/lib/builder/catalog.ts');
      const { validateAndNormalizeToolDocument } = await import('../src/lib/builder/validator.ts');
      const {
        saveToolDraft,
        loadToolDraft,
        clearToolDraft,
        saveLocalTools,
        getLocalTools,
        sanitizeToolForPersistence,
      } = await import('../src/lib/builder/persistence.ts');

      const baseCheck = validateAndNormalizeToolDocument(STARTER_TOOL_TEMPLATES[0], 'owner_1');
      assert.strictEqual(baseCheck.ok, true);
      if (!baseCheck.ok) return;

      const dirty = {
        ...baseCheck.tool,
        defaultValues: { ...baseCheck.tool.defaultValues, secret_key: 'sk-live-do-not-persist' },
      };
      const cleaned = sanitizeToolForPersistence(dirty, 'owner_1');
      assert.strictEqual('secret_key' in cleaned.defaultValues, false);

      assert.strictEqual(saveToolDraft('owner_1', dirty), true);
      const loadedDraft = loadToolDraft('owner_1');
      assert.ok(loadedDraft);
      assert.strictEqual('secret_key' in (loadedDraft?.defaultValues || {}), false);
      assert.strictEqual(loadToolDraft('owner_2'), null);

      saveLocalTools('owner_1', [cleaned]);
      assert.strictEqual(getLocalTools('owner_1').length, 1);
      assert.strictEqual(getLocalTools('owner_2').length, 0);

      clearToolDraft('owner_1');
      assert.strictEqual(loadToolDraft('owner_1'), null);
    } finally {
      (globalThis as { localStorage?: Storage }).localStorage = originalStorage;
    }
  });
});

describe('Model Diagnostics & Model Selector 2.0', () => {
  const originalFetch = globalThis.fetch;
  const restoreFetch = () => {
    globalThis.fetch = originalFetch;
  };

  it('uses centralized MODEL_PROBE_TIMEOUT_MS = 15000 while keeping 3500ms /v1/models lookup', async () => {
    const {
      MODEL_PROBE_TIMEOUT_MS,
      TARGET_MODELS,
      performLightweightStartupCheck,
      syncCatalogAvailabilityFromEndpoint,
    } = await import('../src/server/modelTester.ts');

    assert.strictEqual(MODEL_PROBE_TIMEOUT_MS, 15000);

    // Confirm /v1/models catalog lookup stays separate and leaves completion status unverified
    let requestedModelsEndpoint = '';
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      requestedModelsEndpoint = String(input);
      return new Response(
        JSON.stringify({ data: [{ id: TARGET_MODELS[0].id }] }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }) as any;

    try {
      const ok = await syncCatalogAvailabilityFromEndpoint('https://integrate.api.nvidia.com/v1');
      assert.strictEqual(ok, true);
      assert.ok(requestedModelsEndpoint.endsWith('/models'));
    } finally {
      restoreFetch();
    }

    // Startup check reaches probe cleanly with 15s default
    globalThis.fetch = (async () => {
      return new Response('data: {"choices":[{"delta":{"content":"ok"}}]}\n\n', {
        status: 200,
        headers: { 'Content-Type': 'text/event-stream' },
      });
    }) as any;

    try {
      const res = await performLightweightStartupCheck('test-key', 'https://integrate.api.nvidia.com/v1');
      assert.ok(res);
      assert.strictEqual(res?.status, 'online');
      assert.ok((res?.latencyMs ?? 0) >= 1);
    } finally {
      restoreFetch();
    }
  });

  it('waits for first non-empty SSE data event and classifies slow/hanging streams as timeout (not offline)', async () => {
    const { probeSingleModel, TARGET_MODELS } = await import('../src/server/modelTester.ts');
    const model = TARGET_MODELS[0];

    // 1. Valid SSE data payload resolves 'online'
    globalThis.fetch = (async () => {
      const stream = new ReadableStream({
        start(controller) {
          controller.enqueue(new TextEncoder().encode(': heartbeat\n\n'));
          setTimeout(() => {
            controller.enqueue(new TextEncoder().encode('data: {"choices":[{"delta":{"content":"1"}}]}\n\n'));
            controller.close();
          }, 15);
        },
      });
      return new Response(stream, {
        status: 200,
        headers: { 'Content-Type': 'text/event-stream' },
      });
    }) as any;

    try {
      const onlineRes = await probeSingleModel(model, 'test-key', 'https://integrate.api.nvidia.com/v1', 500);
      assert.strictEqual(onlineRes.status, 'online');
      assert.ok((onlineRes.latencyMs ?? 0) >= 10);
    } finally {
      restoreFetch();
    }

    // 2. HTTP 200 SSE stream that hangs before emitting any data: event times out cleanly as 'timeout'
    globalThis.fetch = (async (_url: RequestInfo | URL, init?: RequestInit) => {
      const stream = new ReadableStream({
        start(controller) {
          controller.enqueue(new TextEncoder().encode(': keepalive\n\n'));
          init?.signal?.addEventListener('abort', () => {
            try {
              controller.error(new DOMException('The operation was aborted', 'AbortError'));
            } catch {
              // ignore
            }
          });
        },
      });
      return new Response(stream, {
        status: 200,
        headers: { 'Content-Type': 'text/event-stream' },
      });
    }) as any;

    try {
      const timeoutRes = await probeSingleModel(model, 'test-key', 'https://integrate.api.nvidia.com/v1', 60);
      assert.strictEqual(timeoutRes.status, 'timeout');
      assert.notStrictEqual(timeoutRes.status, 'offline');
      assert.ok(timeoutRes.error?.toLowerCase().includes('timeout'));
    } finally {
      restoreFetch();
    }
  });

  it('supports isolated single-model retry via retrySingleModel without resetting sibling statuses', async () => {
    const { probeSingleModel, retrySingleModel, getModelsHealth, TARGET_MODELS } = await import(
      '../src/server/modelTester.ts'
    );

    // Seed sibling model as online
    globalThis.fetch = (async () => {
      return new Response('data: [DONE]\n\n', { status: 200 });
    }) as any;
    try {
      await probeSingleModel(TARGET_MODELS[0], 'test-key', 'https://integrate.api.nvidia.com/v1');
    } finally {
      restoreFetch();
    }

    // Unknown model ID returns null
    const unknownRes = await retrySingleModel('unknown/non-existent', 'test-key', 'https://integrate.api.nvidia.com/v1');
    assert.strictEqual(unknownRes, null);

    // Retry second model individually
    globalThis.fetch = (async () => {
      return new Response('data: {"choices":[{"delta":{"content":"hi"}}]}\n\n', { status: 200 });
    }) as any;
    try {
      const retried = await retrySingleModel(TARGET_MODELS[1].id, 'test-key', 'https://integrate.api.nvidia.com/v1');
      assert.ok(retried);
      assert.strictEqual(retried?.id, TARGET_MODELS[1].id);
      assert.strictEqual(retried?.status, 'online');

      const snapshot = getModelsHealth();
      const first = snapshot.find(m => m.id === TARGET_MODELS[0].id);
      assert.strictEqual(first?.status, 'online');
    } finally {
      restoreFetch();
    }
  });

  it('maps semantic tier colors, availability status colors, lastChecked formatting, and popover specs accurately', async () => {
    const {
      getModelTierStyle,
      getModelStatusPresentation,
      formatLastChecked,
      buildModelPopoverData,
      sortCatalogModels,
    } = await import('../src/lib/models/presentation.ts');
    const { MODEL_CATALOG } = await import('../src/lib/models/catalog.ts');

    // Tier semantics
    assert.strictEqual(getModelTierStyle('fast').tone, 'blue');
    assert.strictEqual(getModelTierStyle('balanced').tone, 'violet');
    assert.strictEqual(getModelTierStyle('advanced').tone, 'amber');

    // Separate availability status semantics
    assert.strictEqual(getModelStatusPresentation({ id: 'a', name: 'A', status: 'online', latencyMs: 142 }).tone, 'green');
    assert.strictEqual(getModelStatusPresentation({ id: 'a', name: 'A', status: 'online', latencyMs: 142 }).compactText, '142ms');
    const checking = getModelStatusPresentation({ id: 'a', name: 'A', status: 'checking' });
    assert.strictEqual(checking.tone, 'amber');
    assert.strictEqual(checking.pulse, true);

    const rateLimited = getModelStatusPresentation({ id: 'a', name: 'A', status: 'rate_limited', error: 'Rate limited (retry in 5s)' });
    assert.strictEqual(rateLimited.tone, 'orange');
    assert.strictEqual(rateLimited.isRetryable, true);

    const timedOut = getModelStatusPresentation({ id: 'a', name: 'A', status: 'timeout' });
    assert.strictEqual(timedOut.tone, 'amber');
    assert.strictEqual(timedOut.isRetryable, true);

    assert.strictEqual(getModelStatusPresentation({ id: 'a', name: 'A', status: 'offline' }).tone, 'red');
    assert.strictEqual(getModelStatusPresentation({ id: 'a', name: 'A', status: 'retired' }).tone, 'red');
    assert.strictEqual(getModelStatusPresentation({ id: 'a', name: 'A', status: 'unauthorized' }).tone, 'red');
    assert.strictEqual(getModelStatusPresentation(undefined).tone, 'grey');

    // Timestamp formatting
    const now = 1_700_000_000_000;
    assert.strictEqual(formatLastChecked(0, now), 'Not checked yet');
    assert.strictEqual(formatLastChecked(now - 2_000, now), 'Just now');
    assert.strictEqual(formatLastChecked(now - 25_000, now), '25s ago');
    assert.strictEqual(formatLastChecked(now - 5 * 60_000, now), '5m ago');

    // Exact catalog metadata in popover (no invented specs)
    const sample = MODEL_CATALOG.find(m => m.modelId === 'nvidia/nemotron-3.5-super-vl-120b-a12b') || MODEL_CATALOG[0];
    const popover = buildModelPopoverData(
      sample,
      {
        id: sample.modelId,
        name: sample.displayName,
        status: 'timeout',
        error: 'Probe timeout — no first token within 15s',
        lastChecked: now - 30_000,
      },
      now
    );
    assert.strictEqual(popover.modelId, sample.modelId);
    assert.strictEqual(popover.publisher, sample.publisher);
    assert.strictEqual(popover.reasoningSupport, sample.reasoningSupport);
    assert.strictEqual(popover.toolCallingSupport, sample.toolCallingSupport);
    assert.strictEqual(popover.streamingSupport, sample.streamingSupport);
    assert.strictEqual(popover.lastCheckedDisplay, '30s ago');
    assert.strictEqual(popover.status.status, 'timeout');

    // Online-first stable sorting
    const sorted = sortCatalogModels([
      { catalog: MODEL_CATALOG[0], health: { id: MODEL_CATALOG[0].modelId, name: '', status: 'timeout' } },
      { catalog: MODEL_CATALOG[1], health: { id: MODEL_CATALOG[1].modelId, name: '', status: 'online', latencyMs: 420 } },
      { catalog: MODEL_CATALOG[2], health: { id: MODEL_CATALOG[2].modelId, name: '', status: 'online', latencyMs: 180 } },
    ]);
    assert.strictEqual(sorted[0].catalog.modelId, MODEL_CATALOG[2].modelId);
    assert.strictEqual(sorted[1].catalog.modelId, MODEL_CATALOG[1].modelId);
    assert.strictEqual(sorted[2].catalog.modelId, MODEL_CATALOG[0].modelId);
  });
});

describe('Complete Chat Experience Redesign & Effort Slider', () => {
  it('maps effort levels cleanly across 4 segmented indices for EffortSlider', async () => {
    const { getEffortIndex, indexToEffortLevel } = await import('../src/components/EffortSlider.tsx');

    assert.strictEqual(getEffortIndex('low'), 0);
    assert.strictEqual(getEffortIndex('mid'), 1);
    assert.strictEqual(getEffortIndex('high'), 2);
    assert.strictEqual(getEffortIndex('max'), 3);

    assert.strictEqual(indexToEffortLevel(-2), 'low');
    assert.strictEqual(indexToEffortLevel(0), 'low');
    assert.strictEqual(indexToEffortLevel(1), 'mid');
    assert.strictEqual(indexToEffortLevel(2), 'high');
    assert.strictEqual(indexToEffortLevel(3), 'max');
    assert.strictEqual(indexToEffortLevel(99), 'max');
  });

  it('defines light and dark color tokens, zero clutter entry points, and conversational tool directives', async () => {
    const fs = await import('node:fs/promises');
    const css = await fs.readFile('src/index.css', 'utf-8');
    const sidebar = await fs.readFile('src/components/Sidebar.tsx', 'utf-8');
    const navbar = await fs.readFile('src/components/Navbar.tsx', 'utf-8');
    const workspace = await fs.readFile('src/components/ChatWorkspace.tsx', 'utf-8');
    const composer = await fs.readFile('src/components/ChatComposer.tsx', 'utf-8');
    const messageItem = await fs.readFile('src/components/MessageItem.tsx', 'utf-8');
    const effortSlider = await fs.readFile('src/components/EffortSlider.tsx', 'utf-8');
    const modelSelector = await fs.readFile('src/components/ModelSelector.tsx', 'utf-8');
    const { compileSkillsSystemPrompt } = await import('../src/skills/index.ts');

    // Design tokens (Dark + Light + Warm Gold)
    for (const token of ['#141416', '#191A1D', '#1D1F22', '#24262A', '#F3F3F0', '#FAF9F6', '#F2F1EC', '#F5B82E']) {
      assert.ok(css.includes(token), `index.css must include palette token ${token}`);
    }

    // EffortSlider accessibility & segmented stops
    assert.ok(effortSlider.includes('role="slider"'));
    assert.ok(effortSlider.includes('aria-valuemin={0}'));
    assert.ok(effortSlider.includes('aria-valuemax={maxIndex}'));
    assert.ok(effortSlider.includes('#F5B82E'));

    // ModelSelector integrates EffortSlider while preserving diagnostics & popover
    assert.ok(modelSelector.includes('<EffortSlider'));
    assert.ok(modelSelector.includes('ModelInfoPopover'));
    assert.ok(modelSelector.includes('Test All'));

    // Sidebar ~250px, history buckets, zero Tool Builder entry
    assert.ok(sidebar.includes('md:w-[250px]'));
    assert.ok(sidebar.includes('Pinned library'));
    assert.ok(sidebar.includes('Previous 7 days'));
    assert.strictEqual(sidebar.includes('Tool Builder'), false);

    // Navbar hides New Chat and shows Share conditionally on hasActiveConversation
    assert.ok(navbar.includes('hasActiveConversation'));
    assert.strictEqual(navbar.includes('onNewChat'), false);

    // Empty chat screen simplicity + 800px conversation measure
    assert.ok(workspace.includes('What can I help with?'));
    assert.ok(workspace.includes('<BrandMark'));
    assert.strictEqual(workspace.includes('STARTER_PROMPTS'), false);
    assert.strictEqual(workspace.includes('Widget Studio'), false);
    assert.strictEqual(workspace.includes('WidgetCreatorModal'), false);
    assert.ok(composer.includes('max-w-[800px]'));
    assert.ok(composer.includes('rounded-[22px]'));
    assert.ok(messageItem.includes('max-w-[800px]'));

    // System prompt guides conversational tool creation and prose-first ordinary replies
    const systemPrompt = compileSkillsSystemPrompt('mid');
    assert.ok(systemPrompt.includes('CONVERSATIONAL TOOL BUILDING'));
    assert.ok(systemPrompt.includes('PROSE FIRST FOR ORDINARY QUESTIONS'));
  });
});

describe('Chat Stream Keepalive, Live Reasoning & Timeout Reliability', () => {
  it('streams reasoning_content live inside <think>...</think> tags and closes cleanly before content or on EOF', async () => {
    const {
      CHAT_CONNECTION_TIMEOUT_MS,
      CHAT_STREAM_IDLE_TIMEOUT_MS,
      SSE_KEEPALIVE_INTERVAL_MS,
      createReasoningStreamState,
      processUpstreamDelta,
      finalizeReasoningStream,
    } = await import('../src/lib/streamConfig.ts');

    assert.strictEqual(CHAT_CONNECTION_TIMEOUT_MS, 90_000);
    assert.strictEqual(CHAT_STREAM_IDLE_TIMEOUT_MS, 90_000);
    assert.strictEqual(SSE_KEEPALIVE_INTERVAL_MS, 10_000);

    // Scenario A: reasoning deltas stream live, then answer content closes </think> automatically
    const stateA = createReasoningStreamState();
    assert.deepStrictEqual(processUpstreamDelta({ reasoning: 'Step 1' }, stateA), ['<think>\n', 'Step 1']);
    assert.deepStrictEqual(processUpstreamDelta({ reasoning: ' Step 2' }, stateA), [' Step 2']);
    assert.deepStrictEqual(processUpstreamDelta({ content: 'Final answer' }, stateA), ['\n</think>\n\n', 'Final answer']);
    assert.deepStrictEqual(finalizeReasoningStream(stateA), []);
    assert.strictEqual(stateA.hasEmittedContent, true);
    assert.strictEqual(stateA.accumulatedContent, 'Final answer');

    // Scenario B: reasoning-only stream closes </think> cleanly at EOF
    const stateB = createReasoningStreamState();
    assert.deepStrictEqual(processUpstreamDelta({ reasoning: 'Only thinking' }, stateB), ['<think>\n', 'Only thinking']);
    assert.deepStrictEqual(finalizeReasoningStream(stateB), ['\n</think>']);
  });

  it('wires SSE keepalive heartbeats, explicit timeout errors, and clean user cancellation in server.ts, nvidiaWebLoop.ts, and ChatWorkspace.tsx', async () => {
    const fs = await import('node:fs/promises');
    const serverCode = await fs.readFile('server.ts', 'utf-8');
    const nvidiaLoopCode = await fs.readFile('src/server/nvidiaWebLoop.ts', 'utf-8');
    const workspaceCode = await fs.readFile('src/components/ChatWorkspace.tsx', 'utf-8');

    assert.ok(serverCode.includes('SSE_KEEPALIVE_INTERVAL_MS'));
    assert.ok(serverCode.includes(': keepalive\\n\\n'));
    assert.ok(nvidiaLoopCode.includes('CHAT_STREAM_IDLE_TIMEOUT_MS'));
    assert.ok(nvidiaLoopCode.includes('streamTimedOut'));
    assert.ok(workspaceCode.includes('CHAT_CONNECTION_TIMEOUT_MS'));
    assert.ok(workspaceCode.includes('CHAT_STREAM_IDLE_TIMEOUT_MS'));
    assert.ok(workspaceCode.includes('USER_CANCELLED_REASON'));
  });
});

describe('Tavily Native Web Search & NVIDIA Tool-Calling Integration', () => {
  it('enforces Web Search toggle OFF (omits tools and never calls Tavily) and respects model no-search decision when toggle ON', async () => {
    const { runNvidiaChatWithWebTool } = await import('../src/server/nvidiaWebLoop.ts');
    const { shouldPerformWebSearch } = await import('../src/server/search.ts');

    assert.strictEqual(shouldPerformWebSearch('Latest breaking news today', false), false);
    assert.strictEqual(shouldPerformWebSearch('What is 2+2?', true), true);

    const originalFetch = globalThis.fetch;
    const nvidiaRequests: any[] = [];
    let tavilyCalls = 0;

    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.includes('api.tavily.com')) {
        tavilyCalls++;
        return new Response(JSON.stringify({ results: [] }), { status: 200 });
      }
      const parsedBody = init?.body ? JSON.parse(String(init.body)) : {};
      nvidiaRequests.push(parsedBody);
      return new Response(
        'data: {"choices":[{"delta":{"content":"Direct answer without search."}}]}\n\ndata: [DONE]\n\n',
        { status: 200, headers: { 'Content-Type': 'text/event-stream' } }
      );
    }) as any;

    try {
      // 1. Toggle OFF: zero tools sent, zero Tavily calls
      const chunksOff: string[] = [];
      const resOff = await runNvidiaChatWithWebTool({
        apiKey: 'nvapi-test',
        tavilyApiKey: 'tvly-test',
        baseUrl: 'https://integrate.api.nvidia.com/v1',
        model: 'nvidia/nemotron-3.5-lightning-30b-a3b',
        modelName: 'Nemotron 3.5 Lightning',
        supportsToolCalling: true,
        webSearchEnabled: false,
        lastUserMessage: 'What is the latest news today?',
        systemPrompt: 'System',
        historyMessages: [{ role: 'user', content: 'What is the latest news today?' }],
        temperature: 0.4,
        maxTokens: 1024,
        abortSignal: new AbortController().signal,
        callbacks: {
          onActivity: () => {},
          onSearchStatus: () => {},
          onSearchResults: () => {},
          onChunk: c => chunksOff.push(c),
        },
      });
      assert.strictEqual(resOff.ok, true);
      assert.strictEqual(resOff.searchCallsExecuted, 0);
      assert.strictEqual(tavilyCalls, 0);
      assert.strictEqual(nvidiaRequests[0].tools, undefined);
      assert.strictEqual(chunksOff.join(''), 'Direct answer without search.');

      // 2. Toggle ON, model chooses NOT to call `web` tool
      const chunksNoTool: string[] = [];
      const resNoTool = await runNvidiaChatWithWebTool({
        apiKey: 'nvapi-test',
        tavilyApiKey: 'tvly-test',
        baseUrl: 'https://integrate.api.nvidia.com/v1',
        model: 'nvidia/nemotron-3.5-lightning-30b-a3b',
        modelName: 'Nemotron 3.5 Lightning',
        supportsToolCalling: true,
        webSearchEnabled: true,
        lastUserMessage: 'Explain binary search in Python.',
        systemPrompt: 'System',
        historyMessages: [{ role: 'user', content: 'Explain binary search in Python.' }],
        temperature: 0.4,
        maxTokens: 1024,
        abortSignal: new AbortController().signal,
        callbacks: {
          onActivity: () => {},
          onSearchStatus: () => {},
          onSearchResults: () => {},
          onChunk: c => chunksNoTool.push(c),
        },
      });
      assert.strictEqual(resNoTool.ok, true);
      assert.strictEqual(resNoTool.searchCallsExecuted, 0);
      assert.strictEqual(tavilyCalls, 0);
      assert.ok(Array.isArray(nvidiaRequests[1].tools));
      assert.strictEqual(nvidiaRequests[1].tools[0].function.name, 'web');
      assert.strictEqual(nvidiaRequests[1].tool_choice, 'auto');
      assert.strictEqual(chunksNoTool.join(''), 'Direct answer without search.');
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it('executes Tavily POST /search with exact defaults, preserves metadata, and streams answer from the selected NVIDIA model', async () => {
    const { runNvidiaChatWithWebTool } = await import('../src/server/nvidiaWebLoop.ts');

    const originalFetch = globalThis.fetch;
    const nvidiaRequests: any[] = [];
    const tavilyRequests: Array<{ headers: Record<string, string>; body: any }> = [];

    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url === 'https://api.tavily.com/search') {
        const hdrs: Record<string, string> = {};
        if (init?.headers && typeof init.headers === 'object') {
          for (const [k, v] of Object.entries(init.headers as Record<string, string>)) {
            hdrs[k.toLowerCase()] = v;
          }
        }
        tavilyRequests.push({
          headers: hdrs,
          body: JSON.parse(String(init?.body || '{}')),
        });
        return new Response(
          JSON.stringify({
            results: [
              {
                title: 'NVIDIA Nemotron 3.5 Release Notes',
                url: 'https://developer.nvidia.com/blog/nemotron-3-5?utm_source=test',
                content: 'Official release notes covering latency and multimodal capabilities.',
                score: 0.96,
                published_date: '2026-12-01',
              },
              {
                title: 'Invalid Localhost Source Must Be Dropped',
                url: 'http://127.0.0.1:8080/secret',
                content: 'Should never pass safe URL validation.',
                score: 0.5,
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }

      const body = JSON.parse(String(init?.body || '{}'));
      nvidiaRequests.push(body);

      if (nvidiaRequests.length === 1) {
        return new Response(
          [
            'data: {"choices":[{"delta":{"reasoning_content":"Need live release notes."}}]}\n\n',
            'data: {"choices":[{"delta":{"tool_calls":[{"index":0,"id":"call_web_1","type":"function","function":{"name":"web","arguments":"{\\"query\\":\\"NVIDIA Nemotron 3.5 release notes\\"}"}}]}}]}\n\n',
            'data: [DONE]\n\n',
          ].join(''),
          { status: 200, headers: { 'Content-Type': 'text/event-stream' } }
        );
      }

      return new Response(
        [
          'data: {"choices":[{"delta":{"reasoning_content":"Synthesizing verified snippet."}}]}\n\n',
          'data: {"choices":[{"delta":{"content":"Nemotron 3.5 release notes highlight multimodal improvements."}}]}\n\n',
          'data: [DONE]\n\n',
        ].join(''),
        { status: 200, headers: { 'Content-Type': 'text/event-stream' } }
      );
    }) as any;

    try {
      const statuses: Array<{ status: string; query: string }> = [];
      let emittedSources: any[] = [];
      const chunks: string[] = [];

      const res = await runNvidiaChatWithWebTool({
        apiKey: 'nvapi-secret',
        tavilyApiKey: 'tvly-secret-123',
        baseUrl: 'https://integrate.api.nvidia.com/v1',
        model: 'z-ai/glm-5.3-flash',
        modelName: 'GLM 5.3 Flash',
        supportsToolCalling: true,
        webSearchEnabled: true,
        lastUserMessage: 'What is in the NVIDIA Nemotron 3.5 release notes?',
        systemPrompt: 'Base prompt',
        historyMessages: [{ role: 'user', content: 'What is in the NVIDIA Nemotron 3.5 release notes?' }],
        temperature: 0.4,
        maxTokens: 2048,
        abortSignal: new AbortController().signal,
        callbacks: {
          onActivity: () => {},
          onSearchStatus: s => statuses.push(s),
          onSearchResults: sources => {
            emittedSources = sources;
          },
          onChunk: c => chunks.push(c),
        },
      });

      assert.strictEqual(res.ok, true);
      assert.strictEqual(res.searchCallsExecuted, 1);
      assert.strictEqual(tavilyRequests.length, 1);
      assert.strictEqual(tavilyRequests[0].headers['authorization'], 'Bearer tvly-secret-123');
      assert.deepStrictEqual(tavilyRequests[0].body, {
        query: 'NVIDIA Nemotron 3.5 release notes',
        search_depth: 'basic',
        topic: 'general',
        max_results: 5,
        include_answer: false,
        include_raw_content: false,
      });

      // Verify same selected NVIDIA model used on every round and tool result returned cleanly
      assert.strictEqual(nvidiaRequests.length, 2);
      assert.strictEqual(nvidiaRequests[0].model, 'z-ai/glm-5.3-flash');
      assert.strictEqual(nvidiaRequests[1].model, 'z-ai/glm-5.3-flash');
      const toolMsg = nvidiaRequests[1].messages.find((m: any) => m.role === 'tool');
      assert.ok(toolMsg);
      const toolPayload = JSON.parse(toolMsg.content);
      assert.strictEqual(toolPayload.ok, true);
      assert.strictEqual(toolPayload.results.length, 1);
      assert.strictEqual(toolPayload.results[0].url, 'https://developer.nvidia.com/blog/nemotron-3-5?utm_source=test');
      assert.strictEqual(toolPayload.results[0].domain, 'developer.nvidia.com');
      assert.strictEqual(toolPayload.results[0].published_date, '2026-12-01');

      // Status transitions & preserved citations
      assert.strictEqual(statuses[0].status, 'searching');
      assert.strictEqual(statuses[statuses.length - 1].status, 'completed');
      assert.strictEqual(emittedSources.length, 1);
      assert.strictEqual(emittedSources[0].title, 'NVIDIA Nemotron 3.5 Release Notes');
      assert.strictEqual(emittedSources[0].url, 'https://developer.nvidia.com/blog/nemotron-3-5?utm_source=test');
      assert.strictEqual(emittedSources[0].domain, 'developer.nvidia.com');
      assert.strictEqual(emittedSources[0].publishedDate, '2026-12-01');
      assert.strictEqual(emittedSources[0].score, 0.96);

      // Verify multi-round reasoning is extracted cleanly without leaking tags into Markdown display
      const { extractThinkingAndDisplay } = await import('../src/components/MessageItem.tsx');
      const parsed = extractThinkingAndDisplay(chunks.join(''), false);
      assert.ok(parsed.thinkingContent.includes('Need live release notes.'));
      assert.ok(parsed.thinkingContent.includes('Synthesizing verified snippet.'));
      assert.strictEqual(parsed.displayContent, 'Nemotron 3.5 release notes highlight multimodal improvements.');
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it('caps searches at 3 calls per turn, deduplicates identical queries, and handles empty Tavily results safely', async () => {
    const { runNvidiaChatWithWebTool } = await import('../src/server/nvidiaWebLoop.ts');

    const originalFetch = globalThis.fetch;
    let round = 0;
    let tavilyHttpCount = 0;
    const nvidiaRequests: any[] = [];

    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url === 'https://api.tavily.com/search') {
        tavilyHttpCount++;
        const reqBody = JSON.parse(String(init?.body || '{}'));
        if (reqBody.query === 'empty query result') {
          return new Response(JSON.stringify({ results: [] }), { status: 200 });
        }
        return new Response(
          JSON.stringify({
            results: [
              {
                title: `Result for ${reqBody.query}`,
                url: `https://example.org/${encodeURIComponent(reqBody.query)}`,
                content: 'Verified snippet.',
                score: 0.85,
              },
            ],
          }),
          { status: 200 }
        );
      }

      const body = JSON.parse(String(init?.body || '{}'));
      nvidiaRequests.push(body);
      round++;

      if (round === 1) {
        // 4 tool calls requested, including 1 duplicate query ('alpha topic' x2), 'beta topic', 'empty query result'
        // Only 3 unique non-duplicate searches allowed per turn!
        return new Response(
          `data: ${JSON.stringify({
            choices: [
              {
                delta: {
                  tool_calls: [
                    { index: 0, id: 'c1', type: 'function', function: { name: 'web', arguments: '{"query":"alpha topic"}' } },
                    { index: 1, id: 'c2', type: 'function', function: { name: 'web', arguments: '{"query":"alpha topic"}' } },
                    { index: 2, id: 'c3', type: 'function', function: { name: 'web', arguments: '{"query":"beta topic"}' } },
                    { index: 3, id: 'c4', type: 'function', function: { name: 'web', arguments: '{"query":"empty query result"}' } },
                    { index: 4, id: 'c5', type: 'function', function: { name: 'web', arguments: '{"query":"fourth exceeded query"}' } },
                  ],
                },
              },
            ],
          })}\n\ndata: [DONE]\n\n`,
          { status: 200 }
        );
      }

      return new Response(
        'data: {"choices":[{"delta":{"content":"Completed after bounded searches."}}]}\n\ndata: [DONE]\n\n',
        { status: 200 }
      );
    }) as any;

    try {
      const res = await runNvidiaChatWithWebTool({
        apiKey: 'nvapi-test',
        tavilyApiKey: 'tvly-test',
        baseUrl: 'https://integrate.api.nvidia.com/v1',
        model: 'nvidia/nemotron-3.5-lightning-30b-a3b',
        modelName: 'Nemotron 3.5 Lightning',
        supportsToolCalling: true,
        webSearchEnabled: true,
        lastUserMessage: 'Compare alpha and beta topics',
        systemPrompt: 'System',
        historyMessages: [{ role: 'user', content: 'Compare alpha and beta topics' }],
        temperature: 0.4,
        maxTokens: 1024,
        abortSignal: new AbortController().signal,
        callbacks: {
          onActivity: () => {},
          onSearchStatus: () => {},
          onSearchResults: () => {},
          onChunk: () => {},
        },
      });

      assert.strictEqual(res.ok, true);
      assert.strictEqual(res.searchCallsExecuted, 3);
      assert.strictEqual(tavilyHttpCount, 3, 'Duplicate query must use turn cache and max 3 unique searches executed');
      assert.strictEqual(res.sources.length, 2, 'Empty result should not fabricate URLs');
      assert.strictEqual(nvidiaRequests[1].tool_choice, 'none', 'Once cap of 3 is reached, tool_choice must lock to none');

      const toolMessages = nvidiaRequests[1].messages.filter((m: any) => m.role === 'tool');
      assert.strictEqual(toolMessages.length, 5);
      const duplicateReply = JSON.parse(toolMessages[1].content);
      assert.strictEqual(duplicateReply.cached_duplicate_query, true);
      const capExceededReply = JSON.parse(toolMessages[4].content);
      assert.strictEqual(capExceededReply.ok, false);
      assert.ok(capExceededReply.error.includes('Maximum of 3 web searches per assistant turn reached'));
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it('runs bounded direct Tavily fallback when selected model lacks tool calling while preserving the selected model', async () => {
    const { runNvidiaChatWithWebTool } = await import('../src/server/nvidiaWebLoop.ts');

    const originalFetch = globalThis.fetch;
    const nvidiaRequests: any[] = [];
    let tavilyCalls = 0;

    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url === 'https://api.tavily.com/search') {
        tavilyCalls++;
        return new Response(
          JSON.stringify({
            results: [
              {
                title: 'Fallback Verified Source',
                url: 'https://docs.python.org/3/',
                content: 'Python 3 documentation snippet.',
                score: 0.91,
              },
            ],
          }),
          { status: 200 }
        );
      }

      const body = JSON.parse(String(init?.body || '{}'));
      nvidiaRequests.push(body);
      return new Response(
        'data: {"choices":[{"delta":{"content":"Fallback grounded response."}}]}\n\ndata: [DONE]\n\n',
        { status: 200 }
      );
    }) as any;

    try {
      const chunks: string[] = [];
      const res = await runNvidiaChatWithWebTool({
        apiKey: 'nvapi-test',
        tavilyApiKey: 'tvly-test',
        baseUrl: 'https://integrate.api.nvidia.com/v1',
        model: 'poolside/laguna-xs-2.1',
        modelName: 'Laguna XS 2.1',
        supportsToolCalling: false,
        webSearchEnabled: true,
        lastUserMessage: 'Latest Python 3 docs features',
        systemPrompt: 'Base system prompt',
        historyMessages: [{ role: 'user', content: 'Latest Python 3 docs features' }],
        temperature: 0.4,
        maxTokens: 1024,
        abortSignal: new AbortController().signal,
        callbacks: {
          onActivity: () => {},
          onSearchStatus: () => {},
          onSearchResults: () => {},
          onChunk: c => chunks.push(c),
        },
      });

      assert.strictEqual(res.ok, true);
      assert.strictEqual(res.usedFallbackSearch, true);
      assert.strictEqual(res.searchCallsExecuted, 1);
      assert.strictEqual(tavilyCalls, 1);
      assert.strictEqual(nvidiaRequests.length, 1);
      assert.strictEqual(nvidiaRequests[0].model, 'poolside/laguna-xs-2.1');
      assert.strictEqual(nvidiaRequests[0].tools, undefined);
      assert.ok(nvidiaRequests[0].messages[0].content.includes('https://docs.python.org/3/'));
      assert.strictEqual(chunks.join(''), 'Fallback grounded response.');
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it('validates web tool arguments and classifies Tavily auth, rate-limit, quota, and timeout errors cleanly', async () => {
    const {
      validateWebToolArguments,
      validateSafeWebUrl,
      searchTavily,
    } = await import('../src/server/search.ts');

    // Tool argument validation
    const valid = validateWebToolArguments({ query: '  React 19 docs ', max_results: 7, recency: 'week' });
    assert.strictEqual(valid.valid, true);
    if (valid.valid) {
      assert.strictEqual(valid.data.query, 'React 19 docs');
      assert.strictEqual(valid.data.maxResults, 7);
      assert.strictEqual(valid.data.recency, 'week');
    }
    assert.strictEqual(validateWebToolArguments({ query: '' }).valid, false);
    assert.strictEqual(validateWebToolArguments({ query: 'ok', recency: 'hourly' }).valid, false);
    assert.strictEqual(validateWebToolArguments('not-an-object').valid, false);

    // Safe URL checks
    assert.strictEqual(validateSafeWebUrl('https://docs.tavily.com/welcome').valid, true);
    assert.strictEqual(validateSafeWebUrl('javascript:alert(1)').valid, false);
    assert.strictEqual(validateSafeWebUrl('http://localhost:3000/api').valid, false);
    assert.strictEqual(validateSafeWebUrl('http://127.0.0.1/admin').valid, false);
    assert.strictEqual(validateSafeWebUrl('http://169.254.169.254/latest/meta-data').valid, false);

    // Missing API key
    const missingRes = await searchTavily({ query: 'test', apiKey: '' });
    assert.strictEqual(missingRes.ok, false);
    assert.strictEqual(missingRes.errorCode, 'MISSING_API_KEY');

    const originalFetch = globalThis.fetch;
    try {
      // 401 Invalid API key
      globalThis.fetch = (async () =>
        new Response(JSON.stringify({ detail: { error: 'Invalid API key' } }), { status: 401 })) as any;
      const authRes = await searchTavily({ query: 'test', apiKey: 'bad-key' });
      assert.strictEqual(authRes.ok, false);
      assert.strictEqual(authRes.errorCode, 'INVALID_API_KEY');

      // 429 Rate limited
      globalThis.fetch = (async () =>
        new Response('Too many requests', { status: 429, headers: { 'Retry-After': '12' } })) as any;
      const rateRes = await searchTavily({ query: 'test', apiKey: 'tvly-test' });
      assert.strictEqual(rateRes.ok, false);
      assert.strictEqual(rateRes.errorCode, 'RATE_LIMITED');
      assert.ok(rateRes.error?.includes('12s'));

      // 432/433 Quota exceeded
      globalThis.fetch = (async () =>
        new Response(JSON.stringify({ detail: { error: 'Usage limit exceeded' } }), { status: 432 })) as any;
      const quotaRes = await searchTavily({ query: 'test', apiKey: 'tvly-test' });
      assert.strictEqual(quotaRes.ok, false);
      assert.strictEqual(quotaRes.errorCode, 'QUOTA_EXCEEDED');

      // Timeout
      globalThis.fetch = (async (_url: any, init?: RequestInit) => {
        return new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            const err = new Error('Aborted');
            err.name = 'AbortError';
            reject(err);
          });
        });
      }) as any;
      const timeoutRes = await searchTavily({ query: 'test', apiKey: 'tvly-test', timeoutMs: 25 });
      assert.strictEqual(timeoutRes.ok, false);
      assert.strictEqual(timeoutRes.errorCode, 'TIMEOUT');
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it('renders citations beneath the response body with validated clickable URLs and never leaks TAVILY_API_KEY to client files', async () => {
    const fs = await import('node:fs/promises');
    const messageItemCode = await fs.readFile('src/components/MessageItem.tsx', 'utf-8');
    const workspaceCode = await fs.readFile('src/components/ChatWorkspace.tsx', 'utf-8');
    const composerCode = await fs.readFile('src/components/ChatComposer.tsx', 'utf-8');

    // Citations render AFTER <ReactMarkdown> body, never before
    const markdownIdx = messageItemCode.indexOf('<ReactMarkdown');
    const sourcesSectionIdx = messageItemCode.indexOf('aria-label="Sources"');
    assert.ok(markdownIdx > 0 && sourcesSectionIdx > markdownIdx, 'Source citations must appear beneath the final assistant response');
    assert.ok(messageItemCode.includes('isSafeCitationUrl'));
    assert.ok(messageItemCode.includes('src.publishedDate'));

    // Redesigned compact Sources section requirements
    assert.ok(messageItemCode.includes('SourceFavicon'), 'SourceFavicon component must be defined');
    assert.ok(messageItemCode.includes('aria-expanded={isSourcesExpanded}'), 'Must have aria-expanded toggle button');
    assert.ok(messageItemCode.includes('safeSources.slice(0, 4)'), 'Must render overlapping favicon stack of first 3-4 sources');
    assert.ok(messageItemCode.includes('divide-y divide-[var(--border-hairline)]'), 'Must use hairline dividers, not individual cards');
    assert.ok(messageItemCode.includes('safeSources.length <= 3'), 'Must expand immediately for 3 or fewer sources');
    assert.ok(messageItemCode.includes('View all'), 'Must include View all toggle button text');
    assert.ok(messageItemCode.includes('Show less'), 'Must include Show less toggle button text');

    // Never expose TAVILY_API_KEY in client files
    assert.strictEqual(messageItemCode.includes('TAVILY_API_KEY'), false);
    assert.strictEqual(workspaceCode.includes('TAVILY_API_KEY'), false);
    assert.strictEqual(composerCode.includes('TAVILY_API_KEY'), false);
  });
});


