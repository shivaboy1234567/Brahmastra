import React, { useState } from 'react';
import { AlertCircle, Loader2, Sparkles, Wand2 } from 'lucide-react';
import { getAuthHeaders } from '../../lib/firebase.ts';
import type { ToolDocument } from '../../lib/builder/types.ts';
import { validateAndNormalizeToolDocument } from '../../lib/builder/validator.ts';

interface AiToolAssistantBarProps {
  currentTool: ToolDocument;
  selectedModel?: string;
  inputRef?: React.RefObject<HTMLInputElement | null>;
  onApplyTool: (nextTool: ToolDocument, summary: string) => void;
}

export const AiToolAssistantBar: React.FC<AiToolAssistantBarProps> = ({
  currentTool,
  selectedModel,
  inputRef,
  onApplyTool,
}) => {
  const [prompt, setPrompt] = useState('');
  const [mode, setMode] = useState<'generate' | 'modify'>('modify');
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const hasComponents = currentTool.components.length > 0;
  const effectiveMode: 'generate' | 'modify' = hasComponents ? mode : 'generate';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = prompt.trim();
    if (!trimmed || isLoading) return;

    setIsLoading(true);
    setErrorMsg(null);

    try {
      const headers = await getAuthHeaders();
      const response = await fetch('/api/tools/generate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...headers,
        },
        body: JSON.stringify({
          instruction: trimmed,
          mode: effectiveMode,
          ...(effectiveMode === 'modify' ? { currentTool } : {}),
          ...(selectedModel ? { model: selectedModel } : {}),
        }),
      });

      const data = (await response.json().catch(() => ({}))) as {
        ok?: boolean;
        tool?: unknown;
        error?: string;
      };

      if (!response.ok || !data.ok || !data.tool) {
        setErrorMsg(data.error || `Request failed (HTTP ${response.status}).`);
        return;
      }

      const validated = validateAndNormalizeToolDocument(data.tool, currentTool.ownerId);
      if (!validated.ok) {
        setErrorMsg(validated.error);
        return;
      }

      onApplyTool(
        validated.tool,
        effectiveMode === 'modify'
          ? `AI modified tool: "${trimmed.slice(0, 60)}"`
          : `AI generated tool: "${validated.tool.name}"`
      );
      setPrompt('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to reach AI tool generator.');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="px-3 sm:px-4 py-2 border-b border-[var(--border-hairline)] bg-stone-50/80 dark:bg-[#18181C] shrink-0">
      <form onSubmit={handleSubmit} className="flex flex-wrap sm:flex-nowrap items-center gap-2">
        <div className="flex items-center gap-1.5 shrink-0">
          <Sparkles className="w-3.5 h-3.5 text-amber-500" />
          {hasComponents ? (
            <select
              aria-label="AI tool operation mode"
              value={effectiveMode}
              onChange={e => setMode(e.target.value as 'generate' | 'modify')}
              className="text-[11px] font-medium px-2 py-1 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-stone-700 dark:text-stone-200 cursor-pointer"
            >
              <option value="modify">Edit current tool</option>
              <option value="generate">Create new tool</option>
            </select>
          ) : (
            <span className="text-[11px] font-semibold text-stone-600 dark:text-stone-300">
              AI Builder
            </span>
          )}
        </div>

        <input
          ref={inputRef}
          type="text"
          value={prompt}
          onChange={e => {
            setPrompt(e.target.value);
            if (errorMsg) setErrorMsg(null);
          }}
          placeholder={
            effectiveMode === 'modify'
              ? 'Ask AI to modify this tool (e.g. "Add a tax rate slider and chart breakdown")…'
              : 'Describe a tool to build (e.g. "Freelance hourly rate & project margin calculator")…'
          }
          className="flex-1 min-w-[200px] px-3 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-xs text-stone-900 dark:text-stone-100 placeholder-stone-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
        />

        <button
          type="submit"
          disabled={isLoading || !prompt.trim()}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 disabled:opacity-50 text-stone-950 text-xs font-semibold cursor-pointer shrink-0 transition-colors"
        >
          {isLoading ? (
            <>
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              <span>Building…</span>
            </>
          ) : (
            <>
              <Wand2 className="w-3.5 h-3.5" />
              <span>{effectiveMode === 'modify' ? 'Apply Edit' : 'Generate'}</span>
            </>
          )}
        </button>
      </form>

      {errorMsg && (
        <div className="mt-1.5 flex items-center gap-1.5 text-[11px] text-rose-600 dark:text-rose-400">
          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}
    </div>
  );
};
