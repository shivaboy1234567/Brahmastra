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
      <div className="rounded-2xl bm-surface-subtle overflow-hidden transition-colors shadow-2xs">
        {/* Header Summary Bar */}
        <button
          type="button"
          onClick={() => setIsOpen(prev => !prev)}
          className="w-full px-3.5 py-2.5 flex items-center justify-between text-left hover:bg-stone-100/60 dark:hover:bg-stone-800/40 transition-colors cursor-pointer group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
          aria-expanded={isOpen}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            {isWorking ? (
              <Loader2 className="w-4 h-4 text-amber-500 animate-spin shrink-0" />
            ) : anyFailed ? (
              <AlertCircle className="w-4 h-4 text-rose-500 shrink-0" />
            ) : (
              <div className="w-4 h-4 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                <Check className="w-2.5 h-2.5 stroke-[3]" />
              </div>
            )}

            <div className="flex items-center gap-1.5 text-xs">
              <span className="font-semibold text-stone-800 dark:text-stone-200">
                {isWorking
                  ? 'Working…'
                  : anyFailed
                  ? 'Work completed with warnings'
                  : 'Work completed'}
              </span>
              <span className="text-stone-400 dark:text-stone-500">·</span>
              <span className="text-stone-500 dark:text-stone-400 tabular-nums text-[11px]">
                {isWorking ? formatSeconds(elapsedSeconds) : completedDuration.formatted}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 text-stone-400 group-hover:text-stone-700 dark:group-hover:text-stone-200 transition-colors">
            <span className="text-[11px] hidden sm:inline tabular-nums">
              {isOpen ? 'Hide steps' : `${activities.length} steps`}
            </span>
            {isOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </div>
        </button>

        {/* Collapsible Chronological Timeline */}
        {isOpen && (
          <div className="px-3.5 pb-3 pt-1.5 border-t border-stone-200/60 dark:border-stone-800/60">
            <div className="relative pl-4 space-y-3 my-1.5">
              <div className="absolute left-[7px] top-1.5 bottom-1.5 w-px bg-stone-200 dark:bg-stone-800" />

              {activities.map((item, index) => {
                const isItemRunning = item.status === 'running';
                const isItemCompleted = item.status === 'completed';
                const isItemFailed = item.status === 'failed';
                const hasLogs = item.logs && item.logs.length > 0;
                const isLogOpen = Boolean(expandedLogs[item.id]);

                return (
                  <div key={item.id || index} className="relative group/step">
                    {/* Node Indicator */}
                    <div className="absolute -left-[16px] top-0.5">
                      {isItemCompleted ? (
                        <div className="w-3.5 h-3.5 rounded-full bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-500/60 flex items-center justify-center text-emerald-600 dark:text-emerald-400">
                          <Check className="w-2 h-2 stroke-[3]" />
                        </div>
                      ) : isItemRunning ? (
                        <div className="w-3.5 h-3.5 rounded-full bg-amber-400/15 border border-amber-500/70 flex items-center justify-center">
                          <Loader2 className="w-2.5 h-2.5 text-amber-500 animate-spin" />
                        </div>
                      ) : isItemFailed ? (
                        <div className="w-3.5 h-3.5 rounded-full bg-rose-50 dark:bg-rose-950/60 border border-rose-500 flex items-center justify-center text-rose-500">
                          <X className="w-2.5 h-2.5 stroke-[2.5]" />
                        </div>
                      ) : (
                        <div className="w-3.5 h-3.5 rounded-full bg-white dark:bg-stone-900 border border-stone-300 dark:border-stone-700" />
                      )}
                    </div>

                    {/* Step Content */}
                    <div className="text-xs">
                      <div className="flex items-baseline justify-between gap-2">
                        <div className="flex items-baseline gap-1.5 flex-wrap">
                          <span
                            className={`font-medium ${
                              isItemRunning
                                ? 'text-amber-600 dark:text-amber-400'
                                : isItemFailed
                                ? 'text-rose-600 dark:text-rose-400'
                                : isItemCompleted
                                ? 'text-stone-800 dark:text-stone-200'
                                : 'text-stone-400 dark:text-stone-500'
                            }`}
                          >
                            {item.title}
                          </span>

                          {item.detail && (
                            <span className="text-[11px] text-stone-400 dark:text-stone-500">
                              — {item.detail}
                            </span>
                          )}
                        </div>

                        <div className="shrink-0 text-[11px] tabular-nums text-stone-400">
                          {isItemRunning ? (
                            <span className="text-amber-600 dark:text-amber-400 font-medium">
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

                      {hasLogs && (
                        <div className="mt-1">
                          <button
                            type="button"
                            onClick={e => toggleLog(item.id, e)}
                            className="inline-flex items-center gap-1 text-[11px] text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 rounded"
                          >
                            <ChevronRight
                              className={`w-3 h-3 transition-transform ${
                                isLogOpen ? 'rotate-90' : ''
                              }`}
                            />
                            <span>
                              {isLogOpen ? 'Hide sources' : `${item.logs?.length} sources retrieved`}
                            </span>
                          </button>

                          {isLogOpen && (
                            <div className="mt-1.5 p-2.5 rounded-xl bg-stone-100/80 dark:bg-stone-800/60 border border-stone-200/70 dark:border-stone-700/60 font-mono text-[10px] text-stone-600 dark:text-stone-300 space-y-1 overflow-x-auto max-h-36">
                              {item.logs?.map((log, i) => (
                                <div key={i} className="truncate">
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
