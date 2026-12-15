import { sanitizeSvgSafe } from './svgSanitizer.ts';

export const MAX_ARTIFACT_BYTES = 512 * 1024; // 512 KB cap per generated downloadable file

export const ALLOWED_ARTIFACT_EXTENSIONS = [
  '.txt',
  '.md',
  '.markdown',
  '.csv',
  '.json',
  '.html',
  '.htm',
  '.css',
  '.js',
  '.jsx',
  '.mjs',
  '.ts',
  '.tsx',
  '.py',
  '.sql',
  '.yaml',
  '.yml',
  '.xml',
  '.svg',
] as const;

export const DANGEROUS_ARTIFACT_EXTENSIONS = new Set([
  '.exe',
  '.bat',
  '.cmd',
  '.sh',
  '.ps1',
  '.vbs',
  '.vbe',
  '.hta',
  '.msi',
  '.dll',
  '.scr',
  '.com',
  '.pif',
  '.jar',
  '.reg',
  '.app',
  '.dmg',
  '.pkg',
  '.deb',
  '.rpm',
]);

const MIME_BY_EXTENSION: Record<string, string> = {
  '.txt': 'text/plain;charset=utf-8',
  '.md': 'text/markdown;charset=utf-8',
  '.markdown': 'text/markdown;charset=utf-8',
  '.csv': 'text/csv;charset=utf-8',
  '.json': 'application/json;charset=utf-8',
  '.html': 'text/html;charset=utf-8',
  '.htm': 'text/html;charset=utf-8',
  '.css': 'text/css;charset=utf-8',
  '.js': 'text/javascript;charset=utf-8',
  '.jsx': 'text/javascript;charset=utf-8',
  '.mjs': 'text/javascript;charset=utf-8',
  '.ts': 'text/typescript;charset=utf-8',
  '.tsx': 'text/typescript;charset=utf-8',
  '.py': 'text/x-python;charset=utf-8',
  '.sql': 'application/sql;charset=utf-8',
  '.yaml': 'application/yaml;charset=utf-8',
  '.yml': 'application/yaml;charset=utf-8',
  '.xml': 'application/xml;charset=utf-8',
  '.svg': 'image/svg+xml;charset=utf-8',
};

const WINDOWS_RESERVED_NAMES = new Set([
  'con',
  'prn',
  'aux',
  'nul',
  'com1',
  'com2',
  'com3',
  'com4',
  'com5',
  'com6',
  'com7',
  'com8',
  'com9',
  'lpt1',
  'lpt2',
  'lpt3',
  'lpt4',
  'lpt5',
  'lpt6',
  'lpt7',
  'lpt8',
  'lpt9',
]);

export interface ValidatedFileArtifact {
  filename: string;
  extension: string;
  mimeType: string;
  title?: string;
  description?: string;
  content: string;
  sizeBytes: number;
  sizeLabel: string;
  lineCount: number;
  warnings: string[];
  renamedFromOriginal?: boolean;
  isCodePreviewOnly?: boolean;
}

export type FileArtifactValidationResult =
  | { ok: true; artifact: ValidatedFileArtifact }
  | { ok: false; error: string };

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${Math.max(1, Math.round(kb))} KB`;
  return `${(kb / 1024).toFixed(1)} MB`;
}

export function sanitizeArtifactFilename(
  rawFilename: string,
  uploadedFilenames: string[] = []
): { filename: string; extension: string; warnings: string[]; renamedFromOriginal: boolean } {
  const warnings: string[] = [];

  // Strip directory segments, traversal sequences, and control characters
  const leaf = String(rawFilename || 'output.txt')
    .replace(/\\/g, '/')
    .split('/')
    .pop() || 'output.txt';

  let cleaned = leaf
    .replace(/\.\.+/g, '.')
    .replace(/[\r\n\t<>:"|?*\\/\u0000-\u001f]+/g, '_')
    .replace(/^\.+/, '')
    .trim();

  if (!cleaned) {
    cleaned = 'output.txt';
    warnings.push('Empty filename replaced with "output.txt".');
  }

  const lastDot = cleaned.lastIndexOf('.');
  let stem = lastDot > 0 ? cleaned.slice(0, lastDot) : cleaned;
  let ext = lastDot > 0 && lastDot < cleaned.length - 1 ? cleaned.slice(lastDot).toLowerCase() : '.txt';

  if (WINDOWS_RESERVED_NAMES.has(stem.toLowerCase())) {
    stem = `${stem}_file`;
    warnings.push('Reserved system filename adjusted safely.');
  }

  if (DANGEROUS_ARTIFACT_EXTENSIONS.has(ext)) {
    warnings.push(`Executable extension "${ext}" blocked; converted to ".txt".`);
    ext = '.txt';
  } else if (!(ALLOWED_ARTIFACT_EXTENSIONS as readonly string[]).includes(ext)) {
    warnings.push(`Unsupported download extension "${ext}" converted to ".txt".`);
    ext = '.txt';
  }

  stem = stem.replace(/\.+$/, '').slice(0, 88) || 'output';
  let finalName = `${stem}${ext}`;

  // Never overwrite or mirror an uploaded filename directly
  const uploadedLower = new Set(uploadedFilenames.map(n => n.trim().toLowerCase()));
  let renamedFromOriginal = false;
  if (uploadedLower.has(finalName.toLowerCase())) {
    finalName = `${stem}_output${ext}`;
    renamedFromOriginal = true;
    warnings.push(`Renamed to "${finalName}" so original uploaded file is preserved.`);
  }

  return {
    filename: finalName,
    extension: ext,
    warnings,
    renamedFromOriginal,
  };
}

export function getSafeArtifactMimeType(extension: string): string {
  return MIME_BY_EXTENSION[extension.toLowerCase()] || 'text/plain;charset=utf-8';
}

export function validateAndNormalizeFileArtifact(
  rawInput: unknown,
  options: { uploadedFilenames?: string[] } = {}
): FileArtifactValidationResult {
  let parsed: unknown = rawInput;
  if (typeof rawInput === 'string') {
    const trimmed = rawInput.trim();
    if (!trimmed) {
      return { ok: false, error: 'Generated file block is empty.' };
    }
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      return { ok: false, error: 'Generated file metadata is not valid JSON.' };
    }
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, error: 'Generated file payload must be a JSON object.' };
  }

  const rec = parsed as Record<string, unknown>;
  const rawFilename = typeof rec.filename === 'string'
    ? rec.filename
    : typeof rec.name === 'string'
    ? rec.name
    : '';
  const rawContent = typeof rec.content === 'string' ? rec.content : '';

  if (!rawFilename.trim()) {
    return { ok: false, error: 'Generated file payload is missing a filename.' };
  }

  if (!rawContent || rawContent.trim().length === 0) {
    return { ok: false, error: 'Generated file content cannot be empty.' };
  }

  const byteLength = new TextEncoder().encode(rawContent).length;
  if (byteLength > MAX_ARTIFACT_BYTES) {
    return {
      ok: false,
      error: `Generated file (${formatBytes(byteLength)}) exceeds the ${formatBytes(MAX_ARTIFACT_BYTES)} safety limit.`,
    };
  }

  if (rawContent.includes('\u0000')) {
    return { ok: false, error: 'Generated file contains invalid null bytes and was blocked.' };
  }

  const { filename, extension, warnings, renamedFromOriginal } = sanitizeArtifactFilename(
    rawFilename,
    options.uploadedFilenames || []
  );

  let finalContent = rawContent;
  let isCodePreviewOnly = false;

  if (extension === '.json') {
    try {
      JSON.parse(finalContent);
    } catch {
      return { ok: false, error: `Generated JSON file "${filename}" failed JSON syntax validation.` };
    }
  } else if (extension === '.svg') {
    const svgCheck = sanitizeSvgSafe(finalContent);
    if (!svgCheck.ok) {
      return {
        ok: false,
        error: svgCheck.error || `Generated SVG "${filename}" failed security sanitization.`,
      };
    }
    finalContent = svgCheck.svg;
    if (svgCheck.blockedElements.length > 0) {
      warnings.push(`Removed disallowed SVG elements: ${svgCheck.blockedElements.join(', ')}.`);
    }
  } else if (extension === '.html' || extension === '.htm') {
    isCodePreviewOnly = true;
    warnings.push('HTML output is never executed in chat; shown as plain source text for safe download.');
  }

  const mimeType = getSafeArtifactMimeType(extension);
  const finalBytes = new TextEncoder().encode(finalContent).length;
  const lineCount = finalContent.split(/\r?\n/).length;

  return {
    ok: true,
    artifact: {
      filename,
      extension,
      mimeType,
      title: typeof rec.title === 'string' ? rec.title.trim().slice(0, 120) : undefined,
      description: typeof rec.description === 'string' ? rec.description.trim().slice(0, 240) : undefined,
      content: finalContent,
      sizeBytes: finalBytes,
      sizeLabel: formatBytes(finalBytes),
      lineCount,
      warnings,
      ...(renamedFromOriginal ? { renamedFromOriginal } : {}),
      ...(isCodePreviewOnly ? { isCodePreviewOnly } : {}),
    },
  };
}
