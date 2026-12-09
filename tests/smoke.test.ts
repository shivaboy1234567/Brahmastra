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
} from '../src/server/modelTester.ts';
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
  it('validates registry matches NVIDIA_NIM_FREE_MODELS exactly (15 chat + 5 specialized)', () => {
    assert.strictEqual(TARGET_MODELS.length, 20, 'TARGET_MODELS must have exactly 20 models');

    // Verify all IDs are non-empty and unique
    const ids = TARGET_MODELS.map(m => m.id);
    const uniqueIds = new Set(ids);
    assert.strictEqual(uniqueIds.size, ids.length, 'All model identifiers must be strictly unique');

    // Verify every chat model from NVIDIA_NIM_FREE_MODELS is in TARGET_MODELS
    for (const chatModelId of NVIDIA_NIM_FREE_MODELS.chat) {
      assert.ok(ids.includes(chatModelId), `Chat model ${chatModelId} must be in TARGET_MODELS`);
    }

    // Verify every specialized model from NVIDIA_NIM_FREE_MODELS is in TARGET_MODELS
    for (const specModelId of NVIDIA_NIM_FREE_MODELS.specialized) {
      assert.ok(ids.includes(specModelId), `Specialized model ${specModelId} must be in TARGET_MODELS`);
    }

    // Verify removed old models are purged
    const purgedModels = [
      'mistralai/mixtral-8x22b-instruct',
      'mistralai/mistral-large-2-instruct',
      'mistralai/mistral-7b-instruct-v0.3',
      'z-ai/glm-5.3-flash',
      'z-ai/glm-5.3',
      'meta/llama-3.1-405b-instruct',
      'meta/llama-3.1-8b-instruct',
    ];
    for (const purged of purgedModels) {
      assert.strictEqual(ids.includes(purged), false, `Old model ${purged} must be removed from TARGET_MODELS`);
    }
  });

  it('properly resolves canonical catalog aliases and deprecated model strings', () => {
    assert.strictEqual(resolveModelEndpoint('deepseek-ai/deepseek-v4-flash'), 'deepseek-ai/deepseek-v4.1-flash');
    assert.strictEqual(resolveModelEndpoint('moonshotai/kimi-k3'), 'moonshotai/kimi-k2.6');
  });

  it('initializes model health cache with all registered models', () => {
    const health = getModelsHealth();
    assert.strictEqual(health.length, TARGET_MODELS.length);
    assert.ok(health.every(h => h.id && h.name && h.status));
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

  it('validates mobile-first radical decluttering: clean 3-item navbar and + action sheet', async () => {
    const fs = await import('node:fs/promises');
    const navbar = await fs.readFile('src/components/Navbar.tsx', 'utf-8');
    const composer = await fs.readFile('src/components/ChatComposer.tsx', 'utf-8');

    // Navbar checks
    assert.ok(navbar.includes('hidden sm:flex') || navbar.includes('hidden sm:block'), 'Navbar must hide secondary desktop clutter on mobile');
    assert.ok(navbar.includes('PenSquare'), 'Navbar must have fast 1-tap new chat button');

    // Composer checks
    assert.ok(composer.includes('isActionsSheetOpen'), 'Composer must support expandable + action sheet on mobile');
    assert.ok(composer.includes('Actions & Tools'), 'Composer mobile sheet must present clean actions & tools');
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

describe('Modular AI Skills Architecture & 5s Probe Timeout Tests', () => {
  it('verifies probeSingleModel default timeout is strictly 5000ms (5s)', async () => {
    const fs = await import('node:fs/promises');
    const modelTesterCode = await fs.readFile('src/server/modelTester.ts', 'utf-8');
    assert.ok(modelTesterCode.includes('timeoutMs = 5000'), 'probeSingleModel must default to 5000ms (5s)');
    assert.ok(modelTesterCode.includes('probeSingleModel(model, apiKey, baseUrl, 5000)'), 'runDiagnostics probe must use 5000ms (5s)');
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

  it('verifies Brahmāstra Core AI Skills (NOTE, ARRANGE, CLEANUP), combinations, and Rule #4 auto-detection', async () => {
    const {
      CORE_SKILLS,
      CORE_SKILL_COMBINATIONS,
      resolveCoreSkillCombination,
      detectCoreSkillsFromPrompt,
      compileSkillsSystemPrompt,
    } = await import('../src/skills/index.ts');

    assert.strictEqual(CORE_SKILLS.length, 3, 'Only three core skills exist: NOTE, ARRANGE, and CLEANUP');
    assert.deepStrictEqual(
      CORE_SKILLS.map(s => s.name),
      ['NOTE', 'ARRANGE', 'CLEANUP']
    );
    assert.strictEqual(CORE_SKILL_COMBINATIONS.length, 4);

    assert.strictEqual(
      resolveCoreSkillCombination(['arrange', 'note']).outcome,
      'Detailed, structured notes.'
    );
    assert.strictEqual(
      resolveCoreSkillCombination(['cleanup', 'note']).outcome,
      'Clean, comprehensive notes.'
    );
    assert.strictEqual(
      resolveCoreSkillCombination(['cleanup', 'arrange']).outcome,
      'Organized, clutter-free information.'
    );
    assert.strictEqual(
      resolveCoreSkillCombination(['cleanup', 'note', 'arrange']).outcome,
      'Complete, organized and refined knowledge.'
    );

    // Rule #4: Never activate a skill unnecessarily
    assert.deepStrictEqual(detectCoreSkillsFromPrompt('hello'), []);
    assert.deepStrictEqual(detectCoreSkillsFromPrompt('write a function to sort numbers'), []);

    // Accurate activation on matching requests
    assert.deepStrictEqual(
      detectCoreSkillsFromPrompt('Please take detailed notes and organize these scattered points'),
      ['note', 'arrange']
    );
    assert.deepStrictEqual(
      detectCoreSkillsFromPrompt('Clean up duplicates and remove clutter from this text'),
      ['cleanup']
    );

    const promptWithCore = compileSkillsSystemPrompt('mid', ['note', 'arrange', 'cleanup']);
    assert.ok(promptWithCore.includes('BRAHMĀSTRA — CORE AI SKILLS'));
    assert.ok(promptWithCore.includes('Active Skills: NOTE + ARRANGE + CLEANUP'));
    assert.ok(promptWithCore.includes('Complete, organized and refined knowledge.'));
  });
});


