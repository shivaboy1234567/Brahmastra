import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Check,
  Copy,
  Download,
  Eye,
  EyeOff,
  FileCode2,
  FileSpreadsheet,
  FileText,
  Loader2,
} from 'lucide-react';
import {
  ValidatedFileArtifact,
  validateAndNormalizeFileArtifact,
} from '../lib/fileArtifacts.ts';

interface FileArtifactCardProps {
  rawContent: string;
  isStreaming?: boolean;
  uploadedFilenames?: string[];
}

function getArtifactIcon(extension: string) {
  const ext = extension.toLowerCase();
  if (ext === '.csv') {
    return <FileSpreadsheet className="w-4 h-4 text-[#8F5E00] dark:text-[#F5B82E] shrink-0" />;
  }
  if (['.json', '.js', '.jsx', '.mjs', '.ts', '.tsx', '.py', '.html', '.htm', '.css', '.sql', '.yaml', '.yml', '.xml', '.svg'].includes(ext)) {
    return <FileCode2 className="w-4 h-4 text-[#8F5E00] dark:text-[#F5B82E] shrink-0" />;
  }
  return <FileText className="w-4 h-4 text-[#8F5E00] dark:text-[#F5B82E] shrink-0" />;
}

export function triggerArtifactDownload(artifact: ValidatedFileArtifact): void {
  const blob = new Blob([artifact.content], { type: artifact.mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = artifact.filename;
  link.rel = 'noopener noreferrer';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const FileArtifactCard: React.FC<FileArtifactCardProps> = ({
  rawContent,
  isStreaming = false,
  uploadedFilenames = [],
}) => {
  const [showPreview, setShowPreview] = useState(false);
  const [copied, setCopied] = useState(false);
  const [downloaded, setDownloaded] = useState(false);

  const validation = useMemo(
    () => validateAndNormalizeFileArtifact(rawContent, { uploadedFilenames }),
    [rawContent, uploadedFilenames]
  );

  if (!validation.ok) {
    if (isStreaming) {
      return (
        <div className="rounded-2xl bm-card border border-[var(--border-hairline)] p-4 flex items-center gap-3">
          <Loader2 className="w-4 h-4 text-[#F5B82E] animate-spin shrink-0" />
          <div className="min-w-0">
            <p className="text-xs font-medium text-[#18181A] dark:text-[#F3F3F0]">
              Preparing downloadable file…
            </p>
            <p className="text-[11px] text-[#8A8A84] dark:text-[#777A80]">
              Validating filename, format, and safety rules
            </p>
          </div>
        </div>
      );
    }

    return (
      <div className="rounded-2xl bg-rose-500/8 border border-rose-500/30 p-3.5 flex items-start gap-2.5 text-xs text-rose-700 dark:text-rose-300">
        <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
        <div className="min-w-0 space-y-1">
          <p className="font-semibold">Downloadable file could not be validated</p>
          <p className="text-[11px] opacity-90">{validation.error}</p>
        </div>
      </div>
    );
  }

  const { artifact } = validation;
  const extLabel = artifact.extension.replace('.', '').toUpperCase() || 'FILE';

  const handleCopy = () => {
    navigator.clipboard.writeText(artifact.content);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleDownload = () => {
    triggerArtifactDownload(artifact);
    setDownloaded(true);
    setTimeout(() => setDownloaded(false), 2000);
  };

  return (
    <div className="rounded-2xl bm-card border border-[var(--border-hairline)] overflow-hidden transition-colors">
      <div className="px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-[#F5B82E]/12 border border-[#F5B82E]/30 flex items-center justify-center shrink-0 mt-0.5">
            {getArtifactIcon(artifact.extension)}
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-[13.5px] font-semibold text-[#18181A] dark:text-[#F3F3F0] font-mono truncate max-w-full">
                {artifact.filename}
              </span>
              {artifact.title && artifact.title.toLowerCase() !== artifact.filename.toLowerCase() && (
                <span className="text-xs text-[#5C5C57] dark:text-[#A4A4A0] truncate">
                  — {artifact.title}
                </span>
              )}
            </div>

            <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-[#8A8A84] dark:text-[#777A80] tabular-nums flex-wrap">
              <span className="font-medium text-[#5C5C57] dark:text-[#A4A4A0]">{extLabel}</span>
              <span aria-hidden="true">·</span>
              <span>{artifact.lineCount} lines</span>
              <span aria-hidden="true">·</span>
              <span>{artifact.sizeLabel}</span>
              <span aria-hidden="true">·</span>
              <span>Generated output</span>
            </div>

            {artifact.description && (
              <p className="mt-1 text-xs text-[#5C5C57] dark:text-[#A4A4A0] leading-relaxed">
                {artifact.description}
              </p>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0 self-end sm:self-center">
          <button
            type="button"
            onClick={() => setShowPreview(prev => !prev)}
            aria-expanded={showPreview}
            className="h-8 px-2.5 rounded-xl border border-[var(--border-hairline)] bm-surface-subtle text-xs font-medium text-[#5C5C57] dark:text-[#A4A4A0] hover:text-[#18181A] dark:hover:text-[#F3F3F0] flex items-center gap-1.5 transition-colors cursor-pointer"
            title={showPreview ? 'Hide preview' : 'Preview file source'}
          >
            {showPreview ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
            <span>{showPreview ? 'Hide' : 'Preview'}</span>
          </button>

          <button
            type="button"
            onClick={handleCopy}
            className="h-8 w-8 rounded-xl border border-[var(--border-hairline)] bm-surface-subtle text-[#5C5C57] dark:text-[#A4A4A0] hover:text-[#18181A] dark:hover:text-[#F3F3F0] flex items-center justify-center transition-colors cursor-pointer"
            title="Copy file contents"
            aria-label={`Copy ${artifact.filename}`}
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
          </button>

          <button
            type="button"
            onClick={handleDownload}
            className="h-8 px-3 rounded-xl bg-[#F5B82E] hover:bg-[#F7C752] text-[#18181A] text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer shadow-2xs"
            title={`Download ${artifact.filename}`}
          >
            {downloaded ? (
              <>
                <Check className="w-3.5 h-3.5 stroke-[2.5]" />
                <span>Saved</span>
              </>
            ) : (
              <>
                <Download className="w-3.5 h-3.5 stroke-[2.25]" />
                <span>Download</span>
              </>
            )}
          </button>
        </div>
      </div>

      {artifact.warnings.length > 0 && (
        <div className="px-4 py-2 bg-[#F5B82E]/8 border-t border-[var(--border-hairline)] flex items-start gap-2 text-[11px] text-[#8F5E00] dark:text-[#F5B82E]">
          <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
          <span>{artifact.warnings.join(' ')}</span>
        </div>
      )}

      {showPreview && (
        <div className="border-t border-[var(--border-hairline)] bg-[#191A1D] text-[#F3F3F0]">
          <div className="px-3.5 py-1.5 border-b border-white/[0.08] flex items-center justify-between text-[11px] font-mono text-[#A4A4A0]">
            <span>Plain-text source preview ({artifact.mimeType.split(';')[0]})</span>
            <span>{artifact.lineCount} lines</span>
          </div>
          <pre className="p-3.5 text-xs font-mono overflow-x-auto max-h-72 leading-relaxed">
            <code>{artifact.content}</code>
          </pre>
        </div>
      )}
    </div>
  );
};
