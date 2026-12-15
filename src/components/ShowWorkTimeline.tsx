import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Check,
  AlertCircle,
  ChevronRight,
  Loader2,
  X,
} from 'lucide-react';
import { ActivityEvent } from '../types/chat.ts';

interface ShowWorkTimelineProps {
  activities?: ActivityEvent[];
  isStreaming?: boolean;
  globalShowWork?: boolean;
  totalDurationMs?: number;
  messageCreatedAt?: string;
}

export const ShowWorkTimeline: React.FC<ShowWorkTimelineProps> = ({
  activities = [],
  isStreaming = false,
  globalShowWork = true,
  totalDurationMs,
  messageCreatedAt,
}) => {
  const hasRunning = activities.some(a => a.status === 'running' || a.status === 'pending');
  const isWorking = isStreaming || hasRunning;

  const [isOpen, setIsOpen] = useState(isWorking);
  const [expandedLogs, setExpandedLogs] = useState<Record<string, boolean>>({});

  const liveStartRef = useRef<number>(0);
  const lastElapsedSecRef = useRef<number>(1);
  const [elapsedSeconds, setElapsedSeconds] = useState<number>(1);

  useEffect(() => {
    if (isWorking) {
      setIsOpen(true);
    }
  }, [isWorking]);

  const calculatedStartTime = useMemo(() => {
    const validStarts = activities
      .map(a => a.startTime)
      .filter((t): t is number => typeof t === 'number' && t > 0);

    if (validStarts.length > 0) {
      return Math.min(...validStarts);
    }

    if (messageCreatedAt) {
      const parsed = Date.parse(messageCreatedAt);
      if (!isNaN(parsed) && parsed > 0) {
        return parsed;
      }
    }

    return 0;
  }, [activities, messageCreatedAt]);

  useEffect(() => {
    if (!isWorking) {
      return;
    }

    const now = Date.now();

    if (!liveStartRef.current || liveStartRef.current <= 0) {
      if (calculatedStartTime > 0 && Math.abs(now - calculatedStartTime) < 1800000) {
        liveStartRef.current = calculatedStartTime;
      } else {
        liveStartRef.current = now;
      }
    } else if (
      calculatedStartTime > 0 &&
      calculatedStartTime < liveStartRef.current &&
      Math.abs(now - calculatedStartTime) < 1800000
    ) {
      liveStartRef.current = calculatedStartTime;
    }

    const tick = () => {
      const currentNow = Date.now();
      const rawDiff = currentNow - liveStartRef.current;
      const sec = Math.max(1, Math.floor(rawDiff / 1000));
      lastElapsedSecRef.current = sec;
      setElapsedSeconds(sec);
    };

    tick();
    const interval = setInterval(tick, 200);

    return () => clearInterval(interval);
  }, [isWorking, calculatedStartTime]);

  if (!globalShowWork || activities.length === 0) {
    return null;
  }

  const formatSeconds = (sec: number): string => {
    if (sec < 60) {
      return `${sec} ${sec === 1 ? 'second' : 'seconds'}`;
    }
    const mins = Math.floor(sec / 60);
    const remainingSecs = sec % 60;
    if (remainingSecs === 0) {
      return `${mins} ${mins === 1 ? 'minute' : 'minutes'}`;
    }
    return `${mins}m ${remainingSecs}s`;
  };

  const computeCompletedDuration = (): { seconds: number; formatted: string } => {
    if (typeof totalDurationMs === 'number' && totalDurationMs > 0) {
      const sec = Math.max(1, Math.round(totalDurationMs / 1000));
      return { seconds: sec, formatted: formatSeconds(sec) };
    }

    const validPairs = activities.filter(
      a => typeof a.completedTime === 'number' && typeof a.startTime === 'number' && a.completedTime >= a.startTime
    );
    if (validPairs.length > 0) {
      const minStart = Math.min(...validPairs.map(a => a.startTime));
      const maxEnd = Math.max(...validPairs.map(a => a.completedTime!));
      const diffMs = maxEnd - minStart;
      if (diffMs >= 500) {
        const sec = Math.max(1, Math.round(diffMs / 1000));
        return { seconds: sec, formatted: formatSeconds(sec) };
      }
    }

    if (lastElapsedSecRef.current && lastElapsedSecRef.current > 1) {
      const sec = lastElapsedSecRef.current;
      return { seconds: sec, formatted: formatSeconds(sec) };
    }

    const sumDurationMs = activities.reduce(
      (sum, a) => sum + (typeof a.durationMs === 'number' && a.durationMs > 0 ? a.durationMs : 0),
      0
    );
    if (sumDurationMs >= 500) {
      const sec = Math.max(1, Math.round(sumDurationMs / 1000));
      return { seconds: sec, formatted: formatSeconds(sec) };
    }

    return { seconds: 1, formatted: '1 second' };
  };

  const completedDuration = computeCompletedDuration();
  const anyFailed = activities.some(a => a.status === 'failed');

  const toggleLog = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setExpandedLogs(prev => ({ ...prev, [id]: !prev[id] }));
  };

  return (
    <div className="w-full mb-3 select-none">
      <div className="rounded-2xl bm-surface-subtle border overflow-hidden transition-colors">
        {/* Header Summary Bar */}
        <button
          type="button"
          onClick={() => setIsOpen(prev => !prev)}
          className="w-full px-3.5 py-2.5 flex items-center justify-between text-left hover:bg-black/[0.03] dark:hover:bg-white/[0.04] transition-colors cursor-pointer group"
          aria-expanded={isOpen}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            {isWorking ? (
              <Loader2 className="w-4 h-4 text-[#F5B82E] animate-spin shrink-0" />
            ) : anyFailed ? (
              <AlertCircle className="w-4 h-4 text-rose-500 shrink-0" />
            ) : (
              <div className="w-4 h-4 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                <Check className="w-2.5 h-2.5 stroke-[3]" />
              </div>
            )}

            <div className="flex items-center gap-1.5 text-xs">
              <span className="font-semibold text-[#18181A] dark:text-[#F3F3F0]">
                {isWorking
                  ? 'Working…'
                  : anyFailed
                  ? 'Work completed with warnings'
                  : 'Work completed'}
              </span>
              <span className="text-[#8A8A84] dark:text-[#777A80]">·</span>
              <span className="text-[#5C5C57] dark:text-[#A4A4A0] tabular-nums text-[11px]">
                {isWorking ? formatSeconds(elapsedSeconds) : completedDuration.formatted}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 text-[#8A8A84] dark:text-[#777A80] group-hover:text-[#18181A] dark:group-hover:text-[#F3F3F0] transition-colors">
            <span className="text-[11px] hidden sm:inline tabular-nums">
              {isOpen ? 'Hide steps' : `${activities.length} steps`}
            </span>
            {isOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </div>
        </button>

        {/* Collapsible Chronological Timeline */}
        {isOpen && (
          <div className="px-3.5 pb-3 pt-1.5 border-t border-[var(--border-hairline)]">
            <div className="relative pl-4 space-y-3 my-1.5">
              <div className="absolute left-[7px] top-1.5 bottom-1.5 w-px bg-[var(--border-hairline)]" />

              {activities.map((item, index) => {
                const isItemRunning = item.status === 'running';
                const isItemCompleted = item.status === 'completed';
                const isItemFailed = item.status === 'failed';
                const hasLogs = Boolean(item.logs && item.logs.length > 0);
                const tech = item.technicalDetails;
                const hasTechnicalDetails = Boolean(
                  tech &&
                    (tech.argumentsSummary ||
                      tech.resultPreview ||
                      (tech.metrics && tech.metrics.length > 0) ||
                      (tech.logs && tech.logs.length > 0))
                );
                const hasDetails = hasLogs || hasTechnicalDetails;
                const isLogOpen = Boolean(expandedLogs[item.id]);

                return (
                  <div key={item.id || index} className="relative group/step">
                    {/* Node Indicator */}
                    <div className="absolute -left-[16px] top-0.5">
                      {isItemCompleted ? (
                        <div className="w-3.5 h-3.5 rounded-full bg-emerald-500/15 border border-emerald-500/60 flex items-center justify-center text-emerald-600 dark:text-emerald-400">
                          <Check className="w-2 h-2 stroke-[3]" />
                        </div>
                      ) : isItemRunning ? (
                        <div className="w-3.5 h-3.5 rounded-full bg-[#F5B82E]/15 border border-[#F5B82E]/70 flex items-center justify-center">
                          <Loader2 className="w-2.5 h-2.5 text-[#F5B82E] animate-spin" />
                        </div>
                      ) : isItemFailed ? (
                        <div className="w-3.5 h-3.5 rounded-full bg-rose-500/15 border border-rose-500 flex items-center justify-center text-rose-500">
                          <X className="w-2.5 h-2.5 stroke-[2.5]" />
                        </div>
                      ) : (
                        <div className="w-3.5 h-3.5 rounded-full bm-card border" />
                      )}
                    </div>

                    {/* Step Content */}
                    <div className="text-xs">
                      <div className="flex items-baseline justify-between gap-2">
                        <div className="flex items-baseline gap-1.5 flex-wrap">
                          {item.toolName && (
                            <span className="font-mono text-[10px] text-[#5C5C57] dark:text-[#A4A4A0] border-r border-[var(--border-hairline)] pr-1.5">
                              {item.toolName}
                            </span>
                          )}
                          <span
                            className={`font-medium ${
                              isItemRunning
                                ? 'text-[#8F5E00] dark:text-[#F5B82E]'
                                : isItemFailed
                                ? 'text-rose-600 dark:text-rose-400'
                                : isItemCompleted
                                ? 'text-[#18181A] dark:text-[#F3F3F0]'
                                : 'text-[#8A8A84] dark:text-[#777A80]'
                            }`}
                          >
                            {item.title}
                          </span>

                          {item.detail && (
                            <span className="text-[11px] text-[#8A8A84] dark:text-[#777A80]">
                              — {item.detail}
                            </span>
                          )}
                        </div>

                        <div className="shrink-0 text-[11px] tabular-nums text-[#8A8A84] dark:text-[#777A80]">
                          {isItemRunning ? (
                            <span className="text-[#8F5E00] dark:text-[#F5B82E] font-medium">
                              running
                            </span>
                          ) : typeof item.durationMs === 'number' && item.durationMs > 0 ? (
                            item.durationMs >= 1000 ? (
                              `${(item.durationMs / 1000).toFixed(1)}s`
                            ) : (
                              `${item.durationMs}ms`
                            )
                          ) : null}
                        </div>
                      </div>

                      {item.resultSummary && (
                        <p className="text-[11px] text-stone-500 dark:text-stone-400 mt-0.5">
                          {item.resultSummary}
                        </p>
                      )}

                      {item.error && (
                        <p className="text-[11px] text-rose-600 dark:text-rose-400 mt-0.5">
                          {item.error}
                        </p>
                      )}

                      {hasDetails && (
                        <div className="mt-1">
                          <button
                            type="button"
                            onClick={e => toggleLog(item.id, e)}
                            aria-expanded={isLogOpen}
                            className="inline-flex items-center gap-1 text-[11px] text-[#8A8A84] hover:text-[#18181A] dark:text-[#777A80] dark:hover:text-[#F3F3F0] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 rounded"
                          >
                            <ChevronRight
                              className={`w-3 h-3 transition-transform ${
                                isLogOpen ? 'rotate-90' : ''
                              }`}
                            />
                            <span>
                              {isLogOpen
                                ? 'Hide details'
                                : item.type === 'search' && item.logs?.length && !tech?.argumentsSummary
                                ? `${item.logs.length} sources retrieved`
                                : 'Technical details'}
                            </span>
                          </button>

                          {isLogOpen && (
                            <div className="mt-1.5 p-2.5 rounded-xl bg-stone-100/80 dark:bg-stone-800/60 border border-[var(--border-hairline)] font-mono text-[10px] text-[#5C5C57] dark:text-[#D1D1CB] space-y-1.5 overflow-x-auto max-h-48">
                              {tech?.argumentsSummary && (
                                <div className="break-all">
                                  <span className="text-[#8A8A84] dark:text-[#777A80]">args: </span>
                                  {tech.argumentsSummary}
                                </div>
                              )}
                              {tech?.metrics && tech.metrics.length > 0 && (
                                <div className="tabular-nums text-[#8A8A84] dark:text-[#A4A4A0]">
                                  {tech.metrics.join(' · ')}
                                </div>
                              )}
                              {tech?.resultPreview && (
                                <pre className="whitespace-pre-wrap break-words text-[10px] leading-relaxed pt-1 border-t border-[var(--border-hairline)]">
                                  {tech.resultPreview}
                                </pre>
                              )}
                              {(tech?.logs || item.logs)?.map((log, i) => (
                                <div key={i} className="whitespace-pre-wrap break-words">
                                  {log}
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
