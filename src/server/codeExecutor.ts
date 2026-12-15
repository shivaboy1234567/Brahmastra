import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

export type CodeExecutorLanguage = 'python' | 'javascript' | 'html_css';

export interface CodeExecutorInput {
  language: CodeExecutorLanguage;
  code: string;
  css?: string;
  tests?: string;
  timeoutMs: number;
}

export interface CodeExecutorResult {
  language: CodeExecutorLanguage;
  exitCode: number | null;
  timedOut: boolean;
  stdout: string;
  stderr: string;
  truncatedOutput: boolean;
  durationMs: number;
  sandboxPolicy: string[];
  testsPassed?: boolean;
  preview?: {
    sanitizedHtml: string;
    sanitizedCss: string;
    elementCount: number;
    cssRuleCount: number;
    warnings: string[];
  };
}

export const CODE_EXECUTOR_MAX_CODE_CHARS = 32_000;
export const CODE_EXECUTOR_MAX_TESTS_CHARS = 16_000;
export const CODE_EXECUTOR_DEFAULT_TIMEOUT_MS = 3_500;
export const CODE_EXECUTOR_MIN_TIMEOUT_MS = 500;
export const CODE_EXECUTOR_MAX_TIMEOUT_MS = 6_000;
export const CODE_EXECUTOR_MAX_OUTPUT_CHARS = 16_000;

const BLOCKED_JS_SPECIFIERS = [
  'fs',
  'fs/promises',
  'path',
  'os',
  'child_process',
  'worker_threads',
  'cluster',
  'net',
  'dgram',
  'tls',
  'dns',
  'http',
  'http2',
  'https',
  'vm',
  'module',
  'inspector',
  'perf_hooks',
  'v8',
  'repl',
  'readline',
  'wasi',
  'async_hooks',
  'trace_events',
  'process',
];

const JS_PRE_SCAN_PATTERNS: Array<{ pattern: RegExp; reason: string }> = [
  {
    pattern: new RegExp(
      `(?:from\\s+['"](?:node:)?(${BLOCKED_JS_SPECIFIERS.join('|')})['"]|import\\s*\\(\\s*['"](?:node:)?(${BLOCKED_JS_SPECIFIERS.join('|')})['"]|require\\s*\\(\\s*['"](?:node:)?(${BLOCKED_JS_SPECIFIERS.join('|')})['"])`,
      'i'
    ),
    reason: 'Host filesystem, process, network, and native module imports are disabled inside the JavaScript sandbox.',
  },
  {
    pattern: /\bprocess\s*\.\s*(binding|_linkedBinding|dlopen|kill|exit|chdir|umask|setuid|setgid)\b/,
    reason: 'Privileged Node.js process control APIs are blocked inside the sandbox.',
  },
  {
    pattern: /\b(import\.meta\.resolve|createRequire)\b/,
    reason: 'Dynamic module loader resolution is disabled inside the sandbox.',
  },
];

const PYTHON_PRE_SCAN_PATTERNS: Array<{ pattern: RegExp; reason: string }> = [
  {
    pattern:
      /(?:^|\n)\s*(?:import|from)\s+(?:subprocess|socket|http|urllib|ftplib|smtplib|telnetlib|ssl|ctypes|multiprocessing|pty|fcntl|shutil|webbrowser|sqlite3|asyncio\.subprocess)\b/m,
    reason: 'System process, network, and FFI Python modules are blocked inside the sandbox.',
  },
];

export function normalizeCodeLanguage(raw: unknown): CodeExecutorLanguage | null {
  if (typeof raw !== 'string') return null;
  const clean = raw.trim().toLowerCase();
  if (clean === 'python' || clean === 'py' || clean === 'python3') return 'python';
  if (clean === 'javascript' || clean === 'js' || clean === 'node' || clean === 'nodejs') {
    return 'javascript';
  }
  if (
    clean === 'html' ||
    clean === 'css' ||
    clean === 'html_css' ||
    clean === 'html/css' ||
    clean === 'htmlcss'
  ) {
    return 'html_css';
  }
  return null;
}

export function validateCodeExecutorInput(
  rawInput: unknown
): { valid: true; data: CodeExecutorInput } | { valid: false; error: string } {
  let obj: unknown = rawInput;
  if (typeof rawInput === 'string') {
    try {
      obj = JSON.parse(rawInput);
    } catch {
      return { valid: false, error: '`code_executor` arguments must be valid JSON.' };
    }
  }

  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) {
    return { valid: false, error: '`code_executor` requires a JSON object.' };
  }

  const record = obj as Record<string, unknown>;
  const language = normalizeCodeLanguage(record.language);
  if (!language) {
    return {
      valid: false,
      error: '`language` must be one of: "python", "javascript", or "html_css".',
    };
  }

  if (typeof record.code !== 'string' || !record.code.trim()) {
    return { valid: false, error: '`code` must be a non-empty string.' };
  }

  if (record.code.length > CODE_EXECUTOR_MAX_CODE_CHARS) {
    return {
      valid: false,
      error: `\`code\` cannot exceed ${CODE_EXECUTOR_MAX_CODE_CHARS.toLocaleString()} characters.`,
    };
  }

  let css: string | undefined;
  if (record.css !== undefined && record.css !== null) {
    if (typeof record.css !== 'string') {
      return { valid: false, error: '`css` must be a string when provided.' };
    }
    if (record.css.length > CODE_EXECUTOR_MAX_CODE_CHARS) {
      return {
        valid: false,
        error: `\`css\` cannot exceed ${CODE_EXECUTOR_MAX_CODE_CHARS.toLocaleString()} characters.`,
      };
    }
    css = record.css;
  }

  let tests: string | undefined;
  if (record.tests !== undefined && record.tests !== null) {
    if (typeof record.tests !== 'string') {
      return { valid: false, error: '`tests` must be a string when provided.' };
    }
    if (record.tests.length > CODE_EXECUTOR_MAX_TESTS_CHARS) {
      return {
        valid: false,
        error: `\`tests\` cannot exceed ${CODE_EXECUTOR_MAX_TESTS_CHARS.toLocaleString()} characters.`,
      };
    }
    tests = record.tests;
  }

  let timeoutMs = CODE_EXECUTOR_DEFAULT_TIMEOUT_MS;
  if (record.timeout_ms !== undefined && record.timeout_ms !== null) {
    if (typeof record.timeout_ms !== 'number' || !Number.isFinite(record.timeout_ms)) {
      return { valid: false, error: '`timeout_ms` must be a finite number.' };
    }
    timeoutMs = Math.min(
      CODE_EXECUTOR_MAX_TIMEOUT_MS,
      Math.max(CODE_EXECUTOR_MIN_TIMEOUT_MS, Math.round(record.timeout_ms))
    );
  } else if (record.timeoutMs !== undefined && record.timeoutMs !== null) {
    if (typeof record.timeoutMs !== 'number' || !Number.isFinite(record.timeoutMs)) {
      return { valid: false, error: '`timeoutMs` must be a finite number.' };
    }
    timeoutMs = Math.min(
      CODE_EXECUTOR_MAX_TIMEOUT_MS,
      Math.max(CODE_EXECUTOR_MIN_TIMEOUT_MS, Math.round(record.timeoutMs))
    );
  }

  return {
    valid: true,
    data: {
      language,
      code: record.code,
      ...(css !== undefined ? { css } : {}),
      ...(tests !== undefined && tests.trim() ? { tests } : {}),
      timeoutMs,
    },
  };
}

function capOutput(text: string, maxChars = CODE_EXECUTOR_MAX_OUTPUT_CHARS): { value: string; truncated: boolean } {
  if (text.length <= maxChars) {
    return { value: text, truncated: false };
  }
  return {
    value: `${text.slice(0, maxChars)}\n... [Output truncated at ${maxChars.toLocaleString()} characters]`,
    truncated: true,
  };
}

/**
 * Validates and sanitizes HTML + CSS preview snippets without executing scripts
 * or permitting external network beacons.
 */
export function evaluateHtmlCssPreview(rawHtml: string, rawCss = ''): CodeExecutorResult {
  const start = Date.now();
  const warnings: string[] = [];

  let combinedCss = rawCss;
  let sanitizedHtml = rawHtml;

  // Extract inline <style> blocks into sanitizedCss while validating safely
  sanitizedHtml = sanitizedHtml.replace(/<style\b[^>]*>([\s\S]*?)<\/style>/gi, (_m, styleBody) => {
    combinedCss = `${combinedCss}\n${styleBody}`.trim();
    return '';
  });

  // Strip hazardous executable or network-fetching HTML constructs
  const dangerPatterns: Array<{ regex: RegExp; label: string }> = [
    { regex: /<script\b[^>]*>[\s\S]*?<\/script>/gi, label: 'Removed <script> tags (JavaScript execution is disabled in HTML/CSS preview).' },
    { regex: /<iframe\b[^>]*>[\s\S]*?<\/iframe>/gi, label: 'Removed <iframe> tags.' },
    { regex: /<(object|embed|applet|base)\b[^>]*>([\s\S]*?<\/\1>)?/gi, label: 'Removed active plugin/base tags.' },
    { regex: /<meta\b[^>]*http-equiv\s*=[^>]*>/gi, label: 'Removed <meta http-equiv> directives.' },
    { regex: /<link\b[^>]*>/gi, label: 'Removed external <link> tags.' },
    { regex: /\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, label: 'Removed inline event handler attributes (on*).' },
    { regex: /(href|src|action|formaction)\s*=\s*(['"])\s*(?:javascript:|vbscript:|data:text\/html)[\s\S]*?\2/gi, label: 'Removed unsafe javascript:/vbscript: URI attributes.' },
  ];

  for (const rule of dangerPatterns) {
    if (rule.regex.test(sanitizedHtml)) {
      warnings.push(rule.label);
      sanitizedHtml = sanitizedHtml.replace(rule.regex, '');
    }
  }

  // Strip hazardous CSS patterns (expression(), javascript: URLs, remote @import / url(http...))
  let sanitizedCss = combinedCss;
  const cssDangerPatterns: Array<{ regex: RegExp; replacement: string; label: string }> = [
    { regex: /@import\b[^;]*;?/gi, replacement: '', label: 'Removed @import CSS rules.' },
    { regex: /expression\s*\([^)]*\)/gi, replacement: 'none', label: 'Removed legacy CSS expression() calls.' },
    { regex: /url\s*\(\s*(['"]?)\s*(?:https?:|\/\/|javascript:|data:text\/html)[^)]*\)/gi, replacement: 'none', label: 'Removed external or active CSS url() references.' },
  ];

  for (const rule of cssDangerPatterns) {
    if (rule.regex.test(sanitizedCss)) {
      warnings.push(rule.label);
      sanitizedCss = sanitizedCss.replace(rule.regex, rule.replacement);
    }
  }

  sanitizedHtml = sanitizedHtml.trim();
  sanitizedCss = sanitizedCss.trim();

  const tagMatches = sanitizedHtml.match(/<[a-zA-Z][a-zA-Z0-9-]*/g) || [];
  const cssRuleMatches = sanitizedCss.match(/\{[^}]*\}/g) || [];
  const durationMs = Math.max(1, Date.now() - start);

  const summaryLines = [
    `Validated HTML/CSS preview (${tagMatches.length} HTML elements, ${cssRuleMatches.length} CSS rule blocks).`,
    ...(warnings.length > 0 ? [`Security sanitization notes: ${warnings.join(' ')}`] : ['No unsafe markup detected.']),
  ];

  return {
    language: 'html_css',
    exitCode: 0,
    timedOut: false,
    stdout: summaryLines.join('\n'),
    stderr: warnings.join('\n'),
    truncatedOutput: false,
    durationMs,
    sandboxPolicy: ['static_html_css_sanitizer', 'no_script_execution', 'no_external_requests'],
    testsPassed: true,
    preview: {
      sanitizedHtml,
      sanitizedCss,
      elementCount: tagMatches.length,
      cssRuleCount: cssRuleMatches.length,
      warnings,
    },
  };
}

async function runIsolatedProcess(params: {
  command: string;
  args: string[];
  cwd: string;
  timeoutMs: number;
  abortSignal?: AbortSignal;
}): Promise<{ exitCode: number | null; timedOut: boolean; stdout: string; stderr: string; truncated: boolean }> {
  return new Promise(resolve => {
    const child = spawn(params.command, params.args, {
      cwd: params.cwd,
      shell: false,
      env: {
        PATH: '/usr/local/bin:/usr/bin:/bin',
        HOME: params.cwd,
        TMPDIR: params.cwd,
        LANG: 'C.UTF-8',
        PYTHONDONTWRITEBYTECODE: '1',
        NODE_NO_WARNINGS: '1',
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    let stdout = '';
    let stderr = '';
    let truncated = false;
    let timedOut = false;
    let settled = false;

    const appendStream = (target: 'out' | 'err', chunk: Buffer) => {
      const text = chunk.toString('utf8');
      const currentTotal = stdout.length + stderr.length;
      if (currentTotal >= CODE_EXECUTOR_MAX_OUTPUT_CHARS) {
        truncated = true;
        return;
      }
      const remaining = CODE_EXECUTOR_MAX_OUTPUT_CHARS - currentTotal;
      const slice = text.length > remaining ? text.slice(0, remaining) : text;
      if (text.length > remaining) truncated = true;
      if (target === 'out') stdout += slice;
      else stderr += slice;
    };

    child.stdout?.on('data', chunk => appendStream('out', chunk));
    child.stderr?.on('data', chunk => appendStream('err', chunk));

    const finish = (exitCode: number | null) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      params.abortSignal?.removeEventListener('abort', onAbort);
      resolve({
        exitCode,
        timedOut,
        stdout: stdout.trimEnd(),
        stderr: stderr.trimEnd(),
        truncated,
      });
    };

    const killChild = () => {
      try {
        child.kill('SIGKILL');
      } catch {
        // Ignore already-exited child
      }
    };

    const timer = setTimeout(() => {
      timedOut = true;
      killChild();
    }, params.timeoutMs);
    timer.unref?.();

    const onAbort = () => {
      stderr = stderr ? `${stderr}\nExecution aborted.` : 'Execution aborted.';
      killChild();
    };
    params.abortSignal?.addEventListener('abort', onAbort);

    child.on('error', err => {
      stderr = stderr ? `${stderr}\n${err.message}` : err.message;
      finish(1);
    });

    child.on('close', code => {
      finish(code);
    });
  });
}

async function runPythonSandbox(
  input: CodeExecutorInput,
  abortSignal?: AbortSignal
): Promise<CodeExecutorResult> {
  const start = Date.now();
  const combinedSource = input.tests ? `${input.code}\n${input.tests}` : input.code;
  for (const rule of PYTHON_PRE_SCAN_PATTERNS) {
    if (rule.pattern.test(combinedSource)) {
      return {
        language: 'python',
        exitCode: 1,
        timedOut: false,
        stdout: '',
        stderr: `Sandbox policy blocked execution: ${rule.reason}`,
        truncatedOutput: false,
        durationMs: Math.max(1, Date.now() - start),
        sandboxPolicy: ['isolated_python_process', 'no_env_secrets', 'no_fs_access', 'no_network'],
        testsPassed: false,
      };
    }
  }

  const workDir = await fs.mkdtemp(path.join(os.tmpdir(), 'bm-py-'));
  const runnerPath = path.join(workDir, 'runner.py');
  const cpuSeconds = Math.max(1, Math.ceil(input.timeoutMs / 1000));

  const runnerScript = `import builtins
import json
import os
import resource
import sys

# Clear any inherited environment variables immediately
os.environ.clear()

# Enforce strict CPU, file descriptor, and core dump limits
for limit_name, limit_vals in [
    ('RLIMIT_CPU', (${cpuSeconds}, ${cpuSeconds})),
    ('RLIMIT_NOFILE', (32, 32)),
    ('RLIMIT_CORE', (0, 0)),
]:
    if hasattr(resource, limit_name):
        try:
            resource.setrlimit(getattr(resource, limit_name), limit_vals)
        except Exception:
            pass

# Pre-import safe standard library modules before locking file opens
for _mod in (
    'math', 'statistics', 're', 'datetime', 'collections',
    'itertools', 'functools', 'decimal', 'fractions',
    'random', 'heapq', 'bisect', 'string', 'typing', 'unittest'
):
    try:
        __import__(_mod)
    except Exception:
        pass

_BLOCKED_MODS = {
    'subprocess', 'socket', 'http', 'urllib', 'ftplib', 'smtplib',
    'telnetlib', 'ssl', 'ctypes', 'multiprocessing', 'pty', 'fcntl',
    'shutil', 'pathlib', 'glob', 'tempfile', 'webbrowser', 'sqlite3',
    'posix', 'nt', 'resource'
}

def _blocked_open(*args, **kwargs):
    raise PermissionError('Host filesystem access is disabled inside code_executor sandbox.')

builtins.open = _blocked_open

def _audit_hook(event, args):
    if event in ('os.system', 'os.popen', 'os.spawn', 'os.exec', 'os.fork', 'subprocess.Popen', 'ctypes.dlopen'):
        raise PermissionError(f'Sandbox blocked restricted operation: {event}')
    if event.startswith('socket.') or event.startswith('urllib.') or event.startswith('http.'):
        raise PermissionError(f'Sandbox blocked restricted network operation: {event}')
    if event == 'import' and args:
        mod_name = str(args[0])
        root_mod = mod_name.split('.')[0]
        if root_mod in _BLOCKED_MODS or mod_name in _BLOCKED_MODS:
            raise PermissionError(f'Sandbox blocked restricted module import: {mod_name}')
    if event == 'open' and args:
        target = str(args[0]) if args[0] is not None else ''
        mode = str(args[1]) if len(args) > 1 and args[1] is not None else 'r'
        if any(flag in mode for flag in ('w', 'a', 'x', '+')):
            raise PermissionError('Sandbox blocked file write operation.')
        allowed_prefixes = (sys.prefix, sys.base_prefix)
        if not any(target.startswith(p) for p in allowed_prefixes if p):
            raise PermissionError('Host filesystem read is disabled inside code_executor sandbox.')

sys.addaudithook(_audit_hook)

_USER_CODE = ${JSON.stringify(input.code)}
_USER_TESTS = ${JSON.stringify(input.tests || '')}
_SAFE_GLOBALS = {'__name__': '__main__'}

exec(compile(_USER_CODE, '<sandbox_code>', 'exec'), _SAFE_GLOBALS)
if _USER_TESTS.strip():
    exec(compile(_USER_TESTS, '<sandbox_tests>', 'exec'), _SAFE_GLOBALS)
`;

  try {
    await fs.writeFile(runnerPath, runnerScript, 'utf8');
    const proc = await runIsolatedProcess({
      command: 'python3',
      args: ['-I', '-B', runnerPath],
      cwd: workDir,
      timeoutMs: input.timeoutMs,
      abortSignal,
    });

    const cappedOut = capOutput(proc.stdout);
    const cappedErr = capOutput(
      proc.timedOut
        ? `${proc.stderr ? `${proc.stderr}\n` : ''}Execution timed out after ${input.timeoutMs}ms.`
        : proc.stderr
    );

    return {
      language: 'python',
      exitCode: proc.exitCode,
      timedOut: proc.timedOut,
      stdout: cappedOut.value,
      stderr: cappedErr.value,
      truncatedOutput: proc.truncated || cappedOut.truncated || cappedErr.truncated,
      durationMs: Math.max(1, Date.now() - start),
      sandboxPolicy: [
        'isolated_python_process (-I -B)',
        'no_env_secrets',
        'audit_hook_fs_network_process_block',
        'rlimit_cpu_fds_core',
      ],
      ...(input.tests ? { testsPassed: proc.exitCode === 0 && !proc.timedOut } : {}),
    };
  } finally {
    await fs.rm(workDir, { recursive: true, force: true }).catch(() => {});
  }
}

async function runJavaScriptSandbox(
  input: CodeExecutorInput,
  abortSignal?: AbortSignal
): Promise<CodeExecutorResult> {
  const start = Date.now();
  const combinedSource = input.tests ? `${input.code}\n${input.tests}` : input.code;

  for (const rule of JS_PRE_SCAN_PATTERNS) {
    if (rule.pattern.test(combinedSource)) {
      return {
        language: 'javascript',
        exitCode: 1,
        timedOut: false,
        stdout: '',
        stderr: `Sandbox policy blocked execution: ${rule.reason}`,
        truncatedOutput: false,
        durationMs: Math.max(1, Date.now() - start),
        sandboxPolicy: [
          'isolated_node_permission_model',
          'no_env_secrets',
          'no_fs_access',
          'no_child_process',
          'no_network',
        ],
        testsPassed: false,
      };
    }
  }

  const workDir = await fs.mkdtemp(path.join(os.tmpdir(), 'bm-js-'));
  const runnerPath = path.join(workDir, 'runner.mjs');

  const runnerScript = `
// Strip sensitive process environment & network globals inside child sandbox
for (const key of Object.keys(process.env)) {
  delete process.env[key];
}
try {
  Object.defineProperty(globalThis, 'fetch', {
    value: () => Promise.reject(new Error('Network access (fetch) is disabled inside code_executor sandbox.')),
    writable: false,
    configurable: false,
  });
} catch {}
try {
  Object.defineProperty(globalThis, 'WebSocket', {
    value: undefined,
    writable: false,
    configurable: false,
  });
} catch {}

${input.code}

${input.tests ? `\n// --- Tests ---\n${input.tests}\n` : ''}
`;

  try {
    await fs.writeFile(runnerPath, runnerScript, 'utf8');
    const proc = await runIsolatedProcess({
      command: 'node',
      args: [
        '--permission',
        '--disallow-code-generation-from-strings',
        '--max-old-space-size=64',
        runnerPath,
      ],
      cwd: workDir,
      timeoutMs: input.timeoutMs,
      abortSignal,
    });

    const cappedOut = capOutput(proc.stdout);
    const cappedErr = capOutput(
      proc.timedOut
        ? `${proc.stderr ? `${proc.stderr}\n` : ''}Execution timed out after ${input.timeoutMs}ms.`
        : proc.stderr
    );

    return {
      language: 'javascript',
      exitCode: proc.exitCode,
      timedOut: proc.timedOut,
      stdout: cappedOut.value,
      stderr: cappedErr.value,
      truncatedOutput: proc.truncated || cappedOut.truncated || cappedErr.truncated,
      durationMs: Math.max(1, Date.now() - start),
      sandboxPolicy: [
        'node_permission_model (--permission)',
        'no_code_gen_from_strings',
        'memory_limit_64mb',
        'no_env_secrets',
        'no_fs_network_child_process',
      ],
      ...(input.tests ? { testsPassed: proc.exitCode === 0 && !proc.timedOut } : {}),
    };
  } finally {
    await fs.rm(workDir, { recursive: true, force: true }).catch(() => {});
  }
}

/**
 * Executes code inside an isolated child sandbox (Python / JavaScript)
 * or validates & sanitizes HTML/CSS preview markup without running in Express.
 */
export async function runSandboxedCode(
  input: CodeExecutorInput,
  abortSignal?: AbortSignal
): Promise<CodeExecutorResult> {
  if (input.language === 'html_css') {
    return evaluateHtmlCssPreview(input.code, input.css || '');
  }
  if (input.language === 'python') {
    return runPythonSandbox(input, abortSignal);
  }
  return runJavaScriptSandbox(input, abortSignal);
}
