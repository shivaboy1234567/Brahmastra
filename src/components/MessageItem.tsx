import React, { useState, useEffect, useRef } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  Copy,
  Check,
  RotateCcw,
  ExternalLink,
  Globe,
  Brain,
  ChevronDown,
  ChevronUp,
  ThumbsUp,
  ThumbsDown,
  Share2,
  FileText,
  Loader2,
  AlertTriangle,
} from 'lucide-react';
import { ChatMessage } from '../types/chat.ts';
import type { WidgetActionEvent } from '../lib/widgets/types.ts';
import { computeDeterministicWidgetId } from '../lib/widgets/persistence.ts';
import { InteractiveWidget } from './InteractiveWidget.tsx';
import { ShowWorkTimeline } from './ShowWorkTimeline.tsx';

interface MessageItemProps {
  message: ChatMessage;
  userId?: string;
  conversationId?: string;
  isStreaming?: boolean;
  onRegenerate?: () => void;
  canRegenerate?: boolean;
  onSendMessage?: (text: string) => void;
  onWidgetAction?: (event: WidgetActionEvent) => void;
  globalShowWork?: boolean;
}

export function isSafeCitationUrl(rawUrl: string): boolean {
  if (typeof rawUrl !== 'string') return false;
  const trimmed = rawUrl.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return false;
    }
    if (parsed.username || parsed.password) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export function extractCitationDomain(rawUrl: string, providedDomain?: string): string {
  if (typeof providedDomain === 'string' && providedDomain.trim()) {
    return providedDomain.trim().replace(/^www\./i, '');
  }
  try {
    return new URL(rawUrl).hostname.replace(/^www\./i, '');
  } catch {
    return rawUrl.replace(/^https?:\/\/(www\.)?/i, '').split('/')[0] || '';
  }
}

export function extractThinkingAndDisplay(
  rawContent: string,
  isStreaming = false
): {
  thinkingContent: string;
  displayContent: string;
  isThinkingActive: boolean;
} {
  if (!rawContent) {
    return { thinkingContent: '', displayContent: '', isThinkingActive: false };
  }

  const thinkingParts: string[] = [];
  let remaining = rawContent.replace(/<(think|thought)>([\s\S]*?)<\/\1>/gi, (_match, _tag, inner: string) => {
    const cleaned = inner.trim();
    if (cleaned) thinkingParts.push(cleaned);
    return '\n';
  });

  let isThinkingActive = false;
  const trailingMatch = remaining.match(/<(think|thought)>([\s\S]*)$/i);
  if (trailingMatch) {
    const cleanedTrailing = trailingMatch[2].trim();
    if (cleanedTrailing) thinkingParts.push(cleanedTrailing);
    remaining = remaining.slice(0, trailingMatch.index);
    isThinkingActive = Boolean(isStreaming);
  }

  return {
    thinkingContent: thinkingParts.join('\n\n---\n\n').trim(),
    displayContent: remaining.trim(),
    isThinkingActive,
  };
}

export const MessageItem: React.FC<MessageItemProps> = ({
  message,
  userId,
  conversationId,
  isStreaming,
  onRegenerate,
  canRegenerate,
  onSendMessage,
  onWidgetAction,
  globalShowWork = true,
}) => {
  const isUser = message.role === 'user';
  const [copied, setCopied] = useState(false);
  const [showThinking, setShowThinking] = useState(false);
  const [showCompactSearches, setShowCompactSearches] = useState(false);
  const [feedback, setFeedback] = useState<'up' | 'down' | null>(null);
  const [sharedToast, setSharedToast] = useState(false);

  const handleCopyMessage = () => {
    navigator.clipboard.writeText(message.content);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleShareMessage = () => {
    navigator.clipboard.writeText(message.content);
    setSharedToast(true);
    setTimeout(() => setSharedToast(false), 2000);
  };

  // Parse all thinking blocks (supports multi-round <think>...</think> and <thought>...</thought>, including streaming state)
  const { thinkingContent, displayContent, isThinkingActive } = extractThinkingAndDisplay(
    message.content,
    Boolean(isStreaming)
  );

  const searchActivities = (message.activities || []).filter(a => a.type === 'search');
  const activeSearchActivity = searchActivities.find(a => a.status === 'running');
  const safeSources = (message.sources || []).filter(src => isSafeCitationUrl(src.url));

  // Live thinking timer stopwatch
  const thinkStartRef = useRef<number>(Date.now());
  const [liveThinkingSec, setLiveThinkingSec] = useState<number>(1);
  const recordedThinkingSecRef = useRef<number>(0);

  useEffect(() => {
    if (isThinkingActive) {
      setShowThinking(true);
    }
  }, [isThinkingActive]);

  useEffect(() => {
    if (isThinkingActive) {
      if (!thinkStartRef.current || thinkStartRef.current === 0) {
        thinkStartRef.current = Date.now();
      }

      const updateThinkElapsed = () => {
        const sec = Math.max(1, Math.floor((Date.now() - thinkStartRef.current) / 1000));
        recordedThinkingSecRef.current = sec;
        setLiveThinkingSec(sec);
      };

      updateThinkElapsed();
      const interval = setInterval(updateThinkElapsed, 200);
      return () => clearInterval(interval);
    }
  }, [isThinkingActive]);

  const getThinkingDurationFormatted = (): string => {
    if (typeof message.thinkingDurationMs === 'number' && message.thinkingDurationMs > 0) {
      const sec = Math.max(1, Math.round(message.thinkingDurationMs / 1000));
      return sec < 60 ? `${sec} ${sec === 1 ? 'second' : 'seconds'}` : `${Math.floor(sec / 60)}m ${sec % 60}s`;
    }
    if (recordedThinkingSecRef.current > 0) {
      const sec = recordedThinkingSecRef.current;
      return sec < 60 ? `${sec} ${sec === 1 ? 'second' : 'seconds'}` : `${Math.floor(sec / 60)}m ${sec % 60}s`;
    }
    if (thinkingContent) {
      const words = thinkingContent.split(/\s+/).length;
      const estimatedSec = Math.max(1, Math.round(words / 25));
      return estimatedSec < 60
        ? `${estimatedSec} ${estimatedSec === 1 ? 'second' : 'seconds'}`
        : `${Math.floor(estimatedSec / 60)}m ${estimatedSec % 60}s`;
    }
    return '1 second';
  };

  return (
    <div
      className={`group w-full py-3.5 sm:py-4 px-3 sm:px-6 transition-colors animate-message-appear ${
        isUser ? 'flex justify-end' : 'flex justify-start'
      }`}
    >
      <div className={`w-full max-w-[800px] mx-auto flex flex-col ${isUser ? 'items-end' : 'items-start'}`}>
        {isUser ? (
          <div className="bm-surface-subtle border text-[#18181A] dark:text-[#F3F3F0] rounded-[18px] px-4 py-2.5 max-w-[88%] sm:max-w-[74%] text-[15px] leading-relaxed space-y-2">
            {message.attachments && message.attachments.length > 0 && (
              <div className="flex flex-wrap gap-2 text-xs text-[#5C5C57] dark:text-[#A4A4A0]">
                {message.attachments.map((att, idx) => (
                  <span
                    key={att.id || idx}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[10px] bm-card border"
                  >
                    <FileText className="w-3.5 h-3.5 text-[#F5B82E] shrink-0" />
                    <span className="font-medium truncate max-w-[170px]">{att.name}</span>
                    <span className="text-[11px] text-[#8A8A84] dark:text-[#777A80] tabular-nums">
                      {att.lineCount}L · {att.sizeLabel}
                    </span>
                  </span>
                ))}
              </div>
            )}
            <p className="whitespace-pre-wrap">{message.content}</p>
          </div>
        ) : (
          <div className="w-full space-y-3 min-w-0">
            {/* Live Show Work Activity Timeline */}
            {message.activities && message.activities.length > 0 && (
              <ShowWorkTimeline
                activities={message.activities}
                isStreaming={isStreaming}
                globalShowWork={globalShowWork}
                totalDurationMs={message.totalDurationMs}
                messageCreatedAt={message.createdAt}
              />
            )}

            {/* Compact inline web search progress while streaming */}
            {isStreaming && activeSearchActivity && (
              <div className="mb-2 flex items-center gap-2 px-3 py-1.5 rounded-xl bg-[#F5B82E]/10 border border-[#F5B82E]/30 text-xs text-[#18181A] dark:text-[#F3F3F0] w-fit">
                <Loader2 className="w-3.5 h-3.5 text-[#F5B82E] animate-spin shrink-0" />
                <span className="font-medium">Searching the web...</span>
                {activeSearchActivity.detail && (
                  <span className="text-[#5C5C57] dark:text-[#A4A4A0] truncate max-w-[260px] sm:max-w-md">
                    · {activeSearchActivity.detail}
                  </span>
                )}
              </div>
            )}

            {/* Compact expandable completed searches when global Show Work is off */}
            {!globalShowWork && searchActivities.length > 0 && !activeSearchActivity && (
              <div className="mb-2 rounded-2xl bm-surface-subtle border overflow-hidden text-xs">
                <button
                  type="button"
                  onClick={() => setShowCompactSearches(prev => !prev)}
                  aria-expanded={showCompactSearches}
                  className="w-full px-3.5 py-2 flex items-center justify-between text-[#5C5C57] dark:text-[#A4A4A0] hover:text-[#18181A] dark:hover:text-[#F3F3F0] transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-2">
                    <Globe className="w-3.5 h-3.5 text-[#F5B82E] shrink-0" />
                    <span className="font-medium text-[#18181A] dark:text-[#F3F3F0]">
                      Web searches ({searchActivities.length})
                    </span>
                  </div>
                  {showCompactSearches ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                </button>
                {showCompactSearches && (
                  <div className="px-3.5 pb-2.5 pt-1.5 border-t border-[var(--border-hairline)] space-y-1.5">
                    {searchActivities.map((act, idx) => (
                      <div key={act.id || idx} className="text-[11px] text-[#5C5C57] dark:text-[#A4A4A0]">
                        <span className="font-medium text-[#18181A] dark:text-[#F3F3F0]">{act.title}</span>
                        {act.detail ? ` — ${act.detail}` : ''}
                        {act.resultSummary ? ` (${act.resultSummary})` : ''}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Progressive Collapsible Thinking Block */}
            {thinkingContent && (
              <div className="mb-2 rounded-2xl bm-surface-subtle border overflow-hidden text-xs">
                <button
                  type="button"
                  onClick={() => setShowThinking(prev => !prev)}
                  className="w-full px-3.5 py-2.5 flex items-center justify-between text-[#5C5C57] dark:text-[#A4A4A0] hover:text-[#18181A] dark:hover:text-[#F3F3F0] transition-colors cursor-pointer group"
                >
                  <div className="flex items-center gap-2">
                    {isThinkingActive ? (
                      <Loader2 className="w-3.5 h-3.5 text-[#F5B82E] animate-spin shrink-0" />
                    ) : (
                      <Brain className="w-3.5 h-3.5 text-[#F5B82E] shrink-0" />
                    )}
                    <span className="font-medium text-[#18181A] dark:text-[#F3F3F0]">
                      {isThinkingActive ? 'Reasoning…' : 'Thought for'}
                    </span>
                    <span className="text-[#8A8A84] dark:text-[#777A80]">·</span>
                    <span className="text-[#5C5C57] dark:text-[#A4A4A0] tabular-nums text-[11px]">
                      {isThinkingActive ? `${liveThinkingSec}s` : getThinkingDurationFormatted()}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 text-[#8A8A84] group-hover:text-[#18181A] dark:group-hover:text-[#F3F3F0]">
                    <span className="text-[11px] hidden sm:inline">
                      {showThinking ? 'Hide reasoning' : 'Show reasoning'}
                    </span>
                    {showThinking ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                  </div>
                </button>
                {showThinking && (
                  <div className="px-3.5 pb-3 pt-2 text-[#5C5C57] dark:text-[#A4A4A0] text-xs leading-relaxed border-t border-[var(--border-hairline)] whitespace-pre-wrap">
                    {thinkingContent}
                    {isThinkingActive && (
                      <span className="inline-block w-1.5 h-3 ml-1 bg-[#F5B82E] animate-pulse align-middle" />
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Markdown rendered body with interactive components */}
            <div className="prose prose-stone dark:prose-invert max-w-none text-[15.5px] leading-[1.7] text-[#18181A] dark:text-[#F3F3F0] prose-headings:font-semibold prose-headings:tracking-tight prose-headings:text-[#18181A] dark:prose-headings:text-[#F3F3F0] prose-p:leading-[1.7] prose-pre:bg-transparent prose-pre:p-0">
              <ReactMarkdown
                remarkPlugins={[remarkGfm]}
                components={{
                  input({ type, checked, disabled, ...props }) {
                    if (type === 'checkbox') {
                      return <InteractiveCheckbox defaultChecked={Boolean(checked)} />;
                    }
                    return <input type={type} checked={checked} disabled={disabled} {...props} />;
                  },

                  table({ children }) {
                    return (
                      <div className="not-prose my-4 overflow-x-auto rounded-2xl border border-[var(--border-hairline)] bm-card">
                        <table className="w-full text-left text-xs border-collapse">
                          {children}
                        </table>
                      </div>
                    );
                  },
                  thead({ children }) {
                    return (
                      <thead className="bg-[#F6F5F0] dark:bg-[#24262A] border-b border-[var(--border-hairline)] text-[#18181A] dark:text-[#F3F3F0] font-semibold">
                        {children}
                      </thead>
                    );
                  },
                  tbody({ children }) {
                    return (
                      <tbody className="divide-y divide-[var(--border-hairline)]">
                        {children}
                      </tbody>
                    );
                  },
                  tr({ children }) {
                    return (
                      <tr className="hover:bg-black/[0.02] dark:hover:bg-white/[0.025] transition-colors">
                        {children}
                      </tr>
                    );
                  },
                  th({ children }) {
                    return (
                      <th className="px-3.5 py-2.5 font-semibold text-[#18181A] dark:text-[#F3F3F0]">
                        {children}
                      </th>
                    );
                  },
                  td({ children }) {
                    return (
                      <td className="px-3.5 py-2.5 text-[#5C5C57] dark:text-[#A4A4A0]">
                        {children}
                      </td>
                    );
                  },

                  code({ className, children, ...props }) {
                    const match = /language-(\w+)/.exec(className || '');
                    const codeText = String(children).replace(/\n$/, '');
                    const lang = match ? match[1].toLowerCase() : '';
                    const isInline = !match && !codeText.includes('\n');

                    if (isInline) {
                      return (
                        <code
                          className="font-mono text-[13px] px-1.5 py-0.5 rounded-md bm-elevated text-[#18181A] dark:text-[#F3F3F0] border border-[var(--border-hairline)] font-medium"
                          {...props}
                        >
                          {children}
                        </code>
                      );
                    }

                    if (
                      lang === 'svg' ||
                      (codeText.includes('<svg') && codeText.includes('</svg>'))
                    ) {
                      const svgWidgetId = `${message.id}_${computeDeterministicWidgetId(codeText)}`;
                      return (
                        <div className="not-prose my-3.5">
                          <InteractiveWidget
                            data={{ type: 'svg', content: codeText }}
                            rawContent={codeText}
                            widgetId={svgWidgetId}
                            conversationId={conversationId}
                            userId={userId}
                            isStreaming={isStreaming}
                          />
                        </div>
                      );
                    }

                    const isExplicitWidget = lang === 'widget' || lang === 'interactive';
                    const looksLikeJsonWidget =
                      (lang === 'json' || lang === '' || !lang) &&
                      codeText.trim().startsWith('{') &&
                      (codeText.includes('"type"') ||
                        codeText.includes('"steps"') ||
                        codeText.includes('"items"') ||
                        codeText.includes('"questions"') ||
                        codeText.includes('"cards"'));

                    if (isExplicitWidget || looksLikeJsonWidget) {
                      const widgetKeyId = `${message.id}_${computeDeterministicWidgetId(codeText)}`;
                      try {
                        const parsedWidget = JSON.parse(codeText);
                        if (
                          parsedWidget &&
                          typeof parsedWidget === 'object' &&
                          (parsedWidget.type ||
                            parsedWidget.widgetType ||
                            parsedWidget.steps ||
                            parsedWidget.questions ||
                            parsedWidget.cards ||
                            (parsedWidget.columns && parsedWidget.rows))
                        ) {
                          return (
                            <div className="not-prose my-3.5">
                              <InteractiveWidget
                                data={parsedWidget}
                                rawContent={codeText}
                                widgetId={widgetKeyId}
                                conversationId={conversationId}
                                userId={userId}
                                isStreaming={isStreaming}
                                onSendMessage={onSendMessage}
                                onWidgetAction={onWidgetAction}
                              />
                            </div>
                          );
                        }
                      } catch {
                        if (isExplicitWidget) {
                          return (
                            <div className="not-prose my-3.5">
                              <InteractiveWidget
                                data={null}
                                rawContent={codeText}
                                widgetId={widgetKeyId}
                                conversationId={conversationId}
                                userId={userId}
                                isStreaming={isStreaming}
                              />
                            </div>
                          );
                        }
                      }
                    }

                    return <CodeBlock lang={lang} codeText={codeText} />;
                  },
                }}
              >
                {displayContent}
              </ReactMarkdown>

              {/* Thinking placeholder before first token */}
              {isStreaming && !message.content && !activeSearchActivity && (
                <div className="flex items-center gap-2 text-xs text-[#8A8A84] dark:text-[#777A80] py-1.5">
                  <Loader2 className="w-3.5 h-3.5 text-[#F5B82E] animate-spin shrink-0" />
                  <span>Generating response…</span>
                </div>
              )}

              {/* Streaming Cursor */}
              {isStreaming && message.content && (
                <span className="inline-block w-1.5 h-4 ml-1 bg-[#F5B82E] animate-pulse align-middle rounded-xs" />
              )}
            </div>

            {/* Error badge if marked */}
            {message.error && (
              <div className="mt-2 flex items-center gap-2 text-xs text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/30 p-3 rounded-xl border border-rose-200 dark:border-rose-800">
                <AlertTriangle className="w-4 h-4 text-rose-500 shrink-0" />
                <span>Generation error occurred. Please check your credentials or retry.</span>
              </div>
            )}

            {/* Grounding Source Citations beneath final assistant response */}
            {safeSources.length > 0 && (
              <section
                aria-label="Sources"
                className="mt-3 pt-3 border-t border-[var(--border-hairline)] text-xs"
              >
                <div className="flex items-center gap-2 font-medium text-[#18181A] dark:text-[#F3F3F0] mb-2">
                  <Globe className="w-3.5 h-3.5 text-[#F5B82E] shrink-0" />
                  <span>Sources</span>
                  <span className="text-[#8A8A84] dark:text-[#777A80] tabular-nums">· {safeSources.length}</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {safeSources.map((src, i) => {
                    const domain = extractCitationDomain(src.url, src.domain);
                    return (
                      <a
                        key={`${src.url}-${i}`}
                        href={src.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex items-start gap-2.5 p-2.5 rounded-xl bm-surface-subtle border hover:border-[#F5B82E]/70 transition-colors group/item"
                      >
                        <span className="text-[11px] font-mono font-semibold text-[#8F5E00] dark:text-[#F5B82E] shrink-0 tabular-nums mt-0.5">
                          [{i + 1}]
                        </span>
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <p className="text-xs font-medium text-[#18181A] dark:text-[#F3F3F0] truncate group-hover/item:text-[#8F5E00] dark:group-hover/item:text-[#F5B82E]">
                            {src.title}
                          </p>
                          <div className="flex items-center gap-1.5 text-[11px] text-[#5C5C57] dark:text-[#A4A4A0] truncate">
                            <span className="font-medium truncate">{domain}</span>
                            {src.publishedDate && (
                              <>
                                <span className="text-[#8A8A84] dark:text-[#777A80]">·</span>
                                <span className="shrink-0 tabular-nums">{src.publishedDate}</span>
                              </>
                            )}
                          </div>
                          <p className="text-[10.5px] font-mono text-[#8A8A84] dark:text-[#777A80] truncate">
                            {src.url}
                          </p>
                        </div>
                        <ExternalLink className="w-3 h-3 text-[#8A8A84] group-hover/item:text-[#18181A] dark:group-hover/item:text-[#F3F3F0] shrink-0 mt-0.5" />
                      </a>
                    );
                  })}
                </div>
              </section>
            )}

            {/* Action Bar: Always visible on mobile touchscreens, hover on desktop */}
            {!isStreaming && message.content && (
              <div className="opacity-100 sm:opacity-0 sm:group-hover:opacity-100 focus-within:opacity-100 transition-opacity flex items-center gap-1 pt-1 text-stone-400 flex-wrap">
                <button
                  type="button"
                  onClick={handleCopyMessage}
                  className="w-8 h-8 min-w-[32px] min-h-[32px] flex items-center justify-center text-xs hover:text-stone-700 dark:hover:text-stone-200 transition-colors rounded-lg hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
                  title="Copy message"
                  aria-label="Copy message"
                >
                  {copied ? (
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                </button>

                {canRegenerate && onRegenerate && (
                  <button
                    type="button"
                    onClick={onRegenerate}
                    className="w-8 h-8 min-w-[32px] min-h-[32px] flex items-center justify-center text-xs hover:text-stone-700 dark:hover:text-stone-200 transition-colors rounded-lg hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
                    title="Regenerate reply"
                    aria-label="Regenerate reply"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setFeedback(prev => (prev === 'up' ? null : 'up'))}
                  className={`w-8 h-8 min-w-[32px] min-h-[32px] flex items-center justify-center rounded-lg transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 ${
                    feedback === 'up'
                      ? 'text-amber-500 bg-amber-50 dark:bg-amber-950/30'
                      : 'hover:text-stone-700 dark:hover:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-800'
                  }`}
                  title="Good response"
                  aria-label="Good response"
                >
                  <ThumbsUp className="w-3.5 h-3.5" />
                </button>

                <button
                  type="button"
                  onClick={() => setFeedback(prev => (prev === 'down' ? null : 'down'))}
                  className={`w-8 h-8 min-w-[32px] min-h-[32px] flex items-center justify-center rounded-lg transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 ${
                    feedback === 'down'
                      ? 'text-rose-500 bg-rose-50 dark:bg-rose-950/30'
                      : 'hover:text-stone-700 dark:hover:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-800'
                  }`}
                  title="Poor response"
                  aria-label="Poor response"
                >
                  <ThumbsDown className="w-3.5 h-3.5" />
                </button>

                <button
                  type="button"
                  onClick={handleShareMessage}
                  className="w-8 h-8 min-w-[32px] min-h-[32px] flex items-center justify-center rounded-lg hover:text-stone-700 dark:hover:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors cursor-pointer relative focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
                  title="Share message"
                  aria-label="Share message"
                >
                  {sharedToast ? (
                    <Check className="w-3.5 h-3.5 text-emerald-500" />
                  ) : (
                    <Share2 className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

// Code Block with independent copy feedback state and optional filename label extraction
const CodeBlock: React.FC<{ lang: string; codeText: string }> = ({ lang, codeText }) => {
  const [isCopied, setIsCopied] = useState(false);

  let detectedFilename: string | null = null;
  let cleanCode = codeText;
  const lines = codeText.split('\n');
  if (lines.length > 1) {
    const firstLine = lines[0].trim();
    const fnMatch =
      firstLine.match(/^(?:\/\/|#|\/\*|<!--)\s*(?:filename|file):\s*([^\s*<>]+)\s*(?:\*\/|-->)?$/i) ||
      firstLine.match(/^(?:\/\/|#)\s*([a-zA-Z0-9_.\-/]+\.[a-zA-Z0-9]+)$/);
    if (fnMatch) {
      detectedFilename = fnMatch[1];
      cleanCode = lines.slice(1).join('\n');
    }
  }

  const handleCopy = () => {
    navigator.clipboard.writeText(cleanCode);
    setIsCopied(true);
    setTimeout(() => setIsCopied(false), 2000);
  };

  return (
    <div className="not-prose my-4 rounded-2xl overflow-hidden border border-[var(--border-hairline)] bg-[#191A1D] text-[#F3F3F0]">
      <div className="flex items-center justify-between px-3.5 py-2 bg-[#1D1F22] border-b border-white/[0.08] text-xs font-mono text-[#A4A4A0]">
        <div className="flex items-center gap-2 min-w-0">
          <span>{lang || 'code'}</span>
          {detectedFilename && (
            <span className="px-1.5 py-0.5 rounded bg-white/[0.06] text-[#F3F3F0] text-[11px] truncate max-w-[220px]">
              {detectedFilename}
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={handleCopy}
          className="flex items-center gap-1 hover:text-white transition-colors cursor-pointer shrink-0 rounded px-1"
        >
          {isCopied ? (
            <>
              <Check className="w-3 h-3 text-emerald-400" />
              <span className="text-[11px] text-emerald-400">Copied</span>
            </>
          ) : (
            <>
              <Copy className="w-3 h-3" />
              <span className="text-[11px]">Copy</span>
            </>
          )}
        </button>
      </div>
      <pre className="p-4 text-xs font-mono overflow-x-auto leading-relaxed">
        <code>{cleanCode}</code>
      </pre>
    </div>
  );
};

// Interactive Checkbox Component with local toggle
const InteractiveCheckbox: React.FC<{ defaultChecked?: boolean }> = ({ defaultChecked = false }) => {
  const [isChecked, setIsChecked] = useState(defaultChecked);

  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={isChecked}
      onClick={() => setIsChecked(prev => !prev)}
      className="inline-flex items-center mr-2 cursor-pointer select-none align-middle rounded-md"
    >
      <span
        className={`w-4 h-4 rounded-md border flex items-center justify-center transition-all ${
          isChecked
            ? 'bg-[#F5B82E] border-[#F5B82E] text-[#18181A] font-bold'
            : 'border-[#8A8A84] dark:border-[#777A80] hover:border-[#18181A] dark:hover:border-[#F3F3F0]'
        }`}
      >
        {isChecked && <Check className="w-3 h-3 stroke-[3]" />}
      </span>
    </button>
  );
};
