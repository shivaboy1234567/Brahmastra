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

  // Parse thinking content (supports <think>...</think> and <thought>...</thought>, including unclosed streaming state)
  let thinkingContent = '';
  let displayContent = message.content;
  let isThinkingActive = false;

  const thinkStartTag = message.content.includes('<think>')
    ? '<think>'
    : message.content.includes('<thought>')
    ? '<thought>'
    : null;
  const thinkEndTag = thinkStartTag === '<think>' ? '</think>' : '</thought>';

  if (thinkStartTag) {
    if (message.content.includes(thinkEndTag)) {
      const parts = message.content.split(thinkEndTag);
      thinkingContent = parts[0].replace(thinkStartTag, '').trim();
      displayContent = parts.slice(1).join(thinkEndTag).trim();
    } else {
      // Actively thinking (unclosed tag while streaming)
      isThinkingActive = Boolean(isStreaming);
      thinkingContent = message.content.replace(thinkStartTag, '').trim();
      displayContent = '';
    }
  }

  // Live thinking timer stopwatch
  const thinkStartRef = useRef<number>(Date.now());
  const [liveThinkingSec, setLiveThinkingSec] = useState<number>(1);
  const recordedThinkingSecRef = useRef<number>(0);

  // Auto-expand thinking drawer while actively thinking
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

  // Compute completed thinking duration
  const getThinkingDurationFormatted = (): string => {
    if (typeof message.thinkingDurationMs === 'number' && message.thinkingDurationMs > 0) {
      const sec = Math.max(1, Math.round(message.thinkingDurationMs / 1000));
      return sec < 60 ? `${sec} ${sec === 1 ? 'second' : 'seconds'}` : `${Math.floor(sec / 60)}m ${sec % 60}s`;
    }
    if (recordedThinkingSecRef.current > 0) {
      const sec = recordedThinkingSecRef.current;
      return sec < 60 ? `${sec} ${sec === 1 ? 'second' : 'seconds'}` : `${Math.floor(sec / 60)}m ${sec % 60}s`;
    }
    // Fallback: estimate from content length if no timer was recorded (approx 30 tokens/sec)
    if (thinkingContent) {
      const words = thinkingContent.split(/\s+/).length;
      const estimatedSec = Math.max(1, Math.round(words / 25));
      return estimatedSec < 60 ? `${estimatedSec} ${estimatedSec === 1 ? 'second' : 'seconds'}` : `${Math.floor(estimatedSec / 60)}m ${estimatedSec % 60}s`;
    }
    return '1 second';
  };

  return (
    <div
      className={`group w-full py-2.5 sm:py-4 px-2.5 sm:px-6 transition-colors animate-message-appear ${
        isUser ? 'flex justify-end' : 'flex justify-start'
      }`}
    >
      <div className={`w-full max-w-3xl mx-auto flex flex-col ${isUser ? 'items-end' : 'items-start'}`}>
        {/* User query: Soft rounded bubble */}
        {isUser ? (
          <div className="bg-stone-100 dark:bg-stone-800 text-stone-900 dark:text-stone-100 rounded-2xl sm:rounded-3xl px-3.5 sm:px-4 py-2 sm:py-2.5 max-w-[90%] sm:max-w-[75%] text-[15px] leading-relaxed shadow-2xs space-y-2">
            {message.attachments && message.attachments.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {message.attachments.map((att, idx) => (
                  <span
                    key={att.id || idx}
                    className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-lg bg-white/80 dark:bg-stone-900/80 border border-stone-200/80 dark:border-stone-700 text-xs text-stone-700 dark:text-stone-200"
                  >
                    <FileText className="w-3 h-3 text-amber-500 shrink-0" />
                    <span className="font-medium truncate max-w-[160px]">{att.name}</span>
                    <span className="text-[10px] text-stone-400">
                      ({att.lineCount}L · {att.sizeLabel})
                    </span>
                  </span>
                ))}
              </div>
            )}
            <p className="whitespace-pre-wrap">{message.content}</p>
          </div>
        ) : (
          /* Assistant reply: Full width, calm typography, touch & hover action bar */
          <div className="w-full space-y-3">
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

            {/* Grounding Sources (if search was used) */}
            {message.sources && message.sources.length > 0 && (
              <div className="mb-3 p-3 rounded-2xl bg-amber-400/10 dark:bg-amber-400/5 border border-amber-400/20 text-xs">
                <div className="flex items-center gap-1.5 font-medium text-amber-900 dark:text-amber-200 mb-2">
                  <Globe className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                  <span>Grounding Sources ({message.sources.length})</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {message.sources.map((src, i) => (
                    <a
                      key={i}
                      href={src.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-start gap-1.5 p-2 rounded-xl bg-white/70 dark:bg-stone-900/70 border border-stone-200/60 dark:border-stone-800 hover:border-amber-400 transition-colors group/item"
                    >
                      <span className="text-[10px] font-mono font-semibold text-amber-600 dark:text-amber-400 shrink-0">
                        [{i + 1}]
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="text-[11px] font-medium text-stone-800 dark:text-stone-200 truncate group-hover/item:text-amber-600 dark:group-hover/item:text-amber-300">
                          {src.title}
                        </p>
                        <p className="text-[10px] text-stone-400 truncate">
                          {src.url.replace(/^https?:\/\/(www\.)?/, '').split('/')[0]}
                        </p>
                      </div>
                      <ExternalLink className="w-3 h-3 text-stone-400 group-hover/item:text-stone-600 shrink-0 mt-0.5" />
                    </a>
                  ))}
                </div>
              </div>
            )}

            {/* Progressive Collapsible Thinking Block with Live Stopwatch & Completed Time */}
            {thinkingContent && (
              <div className="mb-2 rounded-2xl border border-stone-200/80 dark:border-stone-800 bg-stone-50/60 dark:bg-stone-900/30 overflow-hidden text-xs">
                <button
                  type="button"
                  onClick={() => setShowThinking(prev => !prev)}
                  className="w-full px-3.5 py-2 flex items-center justify-between text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-200 transition-colors cursor-pointer group"
                >
                  <div className="flex items-center gap-2 font-mono">
                    {isThinkingActive ? (
                      <div className="relative flex items-center justify-center w-3.5 h-3.5 shrink-0">
                        <span className="w-3.5 h-3.5 rounded-full border border-amber-500 border-t-transparent animate-spin" />
                        <span className="w-1.5 h-1.5 rounded-full bg-amber-400 absolute" />
                      </div>
                    ) : (
                      <Brain className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                    )}
                    <span className="font-medium text-stone-700 dark:text-stone-300">
                      {isThinkingActive ? 'Thinking…' : 'Thought for'}
                    </span>
                    <span className="text-stone-400 dark:text-stone-500">·</span>
                    <span className="text-stone-500 dark:text-stone-400 font-mono text-[11px]">
                      {isThinkingActive ? `${liveThinkingSec}s` : getThinkingDurationFormatted()}
                    </span>
                  </div>
                  <div className="flex items-center gap-1 text-stone-400 group-hover:text-stone-700 dark:group-hover:text-stone-200">
                    <span className="text-[10px] font-sans hidden sm:inline text-stone-400">
                      {showThinking ? 'Hide thinking' : 'Show reasoning'}
                    </span>
                    {showThinking ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                  </div>
                </button>
                {showThinking && (
                  <div className="px-3.5 pb-3 pt-1 text-stone-500 dark:text-stone-400 font-mono text-[11px] leading-relaxed border-t border-stone-200/60 dark:border-stone-800/60 whitespace-pre-wrap">
                    {thinkingContent}
                    {isThinkingActive && (
                      <span className="inline-block w-1.5 h-3 ml-1 bg-amber-400 animate-pulse align-middle" />
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Markdown rendered body with interactive components */}
            <div className="prose prose-stone dark:prose-invert max-w-none text-[15px] leading-relaxed">
              <ReactMarkdown
                remarkPlugins={[remarkGfm]}
                components={{
                  // Interactive Checkbox support (GFM Task Lists)
                  input({ type, checked, disabled, ...props }) {
                    if (type === 'checkbox') {
                      return <InteractiveCheckbox defaultChecked={Boolean(checked)} />;
                    }
                    return <input type={type} checked={checked} disabled={disabled} {...props} />;
                  },

                  // Interactive Table Diagram & GFM Tables
                  table({ children }) {
                    return (
                      <div className="not-prose my-3 overflow-x-auto rounded-xl border border-stone-200 dark:border-stone-800 bg-white/70 dark:bg-stone-900/50 shadow-2xs">
                        <table className="w-full text-left text-xs border-collapse">
                          {children}
                        </table>
                      </div>
                    );
                  },
                  thead({ children }) {
                    return (
                      <thead className="bg-stone-100/90 dark:bg-stone-800/90 border-b border-stone-200 dark:border-stone-700 text-stone-900 dark:text-stone-100 font-semibold">
                        {children}
                      </thead>
                    );
                  },
                  tbody({ children }) {
                    return (
                      <tbody className="divide-y divide-stone-100 dark:divide-stone-800/60">
                        {children}
                      </tbody>
                    );
                  },
                  tr({ children }) {
                    return (
                      <tr className="hover:bg-amber-400/5 dark:hover:bg-amber-400/5 transition-colors">
                        {children}
                      </tr>
                    );
                  },
                  th({ children }) {
                    return (
                      <th className="px-3.5 py-2.5 font-semibold text-stone-800 dark:text-stone-200">
                        {children}
                      </th>
                    );
                  },
                  td({ children }) {
                    return (
                      <td className="px-3.5 py-2.5 text-stone-700 dark:text-stone-300">
                        {children}
                      </td>
                    );
                  },

                  // Custom code block & widget renderer
                  code({ node, className, children, ...props }) {
                    const match = /language-(\w+)/.exec(className || '');
                    const codeText = String(children).replace(/\n$/, '');
                    const lang = match ? match[1].toLowerCase() : '';
                    const isInline = !match && !codeText.includes('\n');

                    if (isInline) {
                      return (
                        <code
                          className="font-mono text-xs px-1.5 py-0.5 rounded-md bg-stone-100 dark:bg-stone-800 text-stone-900 dark:text-stone-100 border border-stone-200/60 dark:border-stone-700 font-medium"
                          {...props}
                        >
                          {children}
                        </code>
                      );
                    }

                    // 1. Check for SVG Graphics in code block (lang is svg or contains <svg>...</svg>)
                    if (
                      lang === 'svg' ||
                      (codeText.includes('<svg') && codeText.includes('</svg>'))
                    ) {
                      const svgWidgetId = `${message.id}_${computeDeterministicWidgetId(codeText)}`;
                      return (
                        <div className="not-prose my-3">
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

                    // 2. Check for Interactive Widgets (explicit widget/interactive tags OR JSON with widget payload)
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
                            <div className="not-prose my-3">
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
                            <div className="not-prose my-3">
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
                        // Fallback to standard code renderer for non-explicit JSON blocks while streaming or invalid
                      }
                    }

                    return <CodeBlock lang={lang} codeText={codeText} />;
                  },
                }}
              >
                {displayContent}
              </ReactMarkdown>

              {/* Thinking placeholder before first token */}
              {isStreaming && !message.content && (
                <div className="flex items-center gap-2 text-xs text-stone-500 dark:text-stone-400 py-1 font-mono">
                  <span className="w-2 h-2 rounded-full bg-amber-400 animate-ping shrink-0" />
                  <span>Thinking & reasoning on NVIDIA NIM...</span>
                </div>
              )}

              {/* Streaming Cursor */}
              {isStreaming && message.content && (
                <span className="inline-block w-2 h-4 ml-1 bg-amber-400 animate-pulse align-middle" />
              )}
            </div>

            {/* Error badge if marked */}
            {message.error && (
              <div className="mt-2 text-xs text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/30 p-3 rounded-xl border border-rose-200 dark:border-rose-800">
                ⚠️ Generation error occurred. Please check your credentials or retry.
              </div>
            )}

            {/* Action Bar: Always visible on mobile touchscreens, hover on desktop */}
            {!isStreaming && message.content && (
              <div className="opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity flex items-center gap-0.5 sm:gap-1 pt-1 text-stone-400 flex-wrap">
                {/* Copy */}
                <button
                  type="button"
                  onClick={handleCopyMessage}
                  className="w-8 h-8 min-w-[32px] min-h-[32px] flex items-center justify-center text-xs hover:text-stone-700 dark:hover:text-stone-200 transition-colors rounded-lg hover:bg-stone-100 dark:hover:bg-stone-800 active:bg-stone-200 dark:active:bg-stone-700 cursor-pointer"
                  title="Copy message"
                  aria-label="Copy message"
                >
                  {copied ? (
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                </button>

                {/* Regenerate */}
                {canRegenerate && onRegenerate && (
                  <button
                    type="button"
                    onClick={onRegenerate}
                    className="w-8 h-8 min-w-[32px] min-h-[32px] flex items-center justify-center text-xs hover:text-stone-700 dark:hover:text-stone-200 transition-colors rounded-lg hover:bg-stone-100 dark:hover:bg-stone-800 active:bg-stone-200 dark:active:bg-stone-700 cursor-pointer"
                    title="Regenerate reply"
                    aria-label="Regenerate reply"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                  </button>
                )}

                {/* Thumbs Up */}
                <button
                  type="button"
                  onClick={() => setFeedback(prev => (prev === 'up' ? null : 'up'))}
                  className={`w-8 h-8 min-w-[32px] min-h-[32px] flex items-center justify-center rounded-lg transition-colors cursor-pointer ${
                    feedback === 'up'
                      ? 'text-amber-500 bg-amber-50 dark:bg-amber-950/30'
                      : 'hover:text-stone-700 dark:hover:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-800 active:bg-stone-200 dark:active:bg-stone-700'
                  }`}
                  title="Good response"
                  aria-label="Good response"
                >
                  <ThumbsUp className="w-3.5 h-3.5" />
                </button>

                {/* Thumbs Down */}
                <button
                  type="button"
                  onClick={() => setFeedback(prev => (prev === 'down' ? null : 'down'))}
                  className={`w-8 h-8 min-w-[32px] min-h-[32px] flex items-center justify-center rounded-lg transition-colors cursor-pointer ${
                    feedback === 'down'
                      ? 'text-rose-500 bg-rose-50 dark:bg-rose-950/30'
                      : 'hover:text-stone-700 dark:hover:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-800 active:bg-stone-200 dark:active:bg-stone-700'
                  }`}
                  title="Poor response"
                  aria-label="Poor response"
                >
                  <ThumbsDown className="w-3.5 h-3.5" />
                </button>

                {/* Share message */}
                <button
                  type="button"
                  onClick={handleShareMessage}
                  className="w-8 h-8 min-w-[32px] min-h-[32px] flex items-center justify-center rounded-lg hover:text-stone-700 dark:hover:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-800 active:bg-stone-200 dark:active:bg-stone-700 transition-colors cursor-pointer relative"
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
    <div className="not-prose my-3 rounded-2xl overflow-hidden border border-stone-200 dark:border-stone-800 bg-stone-900 text-stone-100 shadow-xs">
      <div className="flex items-center justify-between px-3.5 py-2 bg-stone-800/80 border-b border-stone-700/80 text-xs font-mono text-stone-400">
        <div className="flex items-center gap-2 min-w-0">
          <span>{lang || 'code'}</span>
          {detectedFilename && (
            <span className="px-1.5 py-0.5 rounded bg-stone-700/70 text-stone-200 text-[11px] truncate max-w-[220px]">
              {detectedFilename}
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={handleCopy}
          className="flex items-center gap-1 hover:text-white transition-colors cursor-pointer shrink-0"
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
    <span
      onClick={() => setIsChecked(prev => !prev)}
      className="inline-flex items-center mr-2 cursor-pointer select-none align-middle"
    >
      <span
        className={`w-4 h-4 rounded-md border flex items-center justify-center transition-all ${
          isChecked
            ? 'bg-amber-400 border-amber-400 text-stone-950 font-bold'
            : 'border-stone-400 dark:border-stone-600 hover:border-stone-700'
        }`}
      >
        {isChecked && <Check className="w-3 h-3 stroke-[3]" />}
      </span>
    </span>
  );
};
