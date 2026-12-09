import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Check,
  AlertCircle,
  ChevronRight,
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
  // Check if any operation is actively running
  const hasRunning = activities.some(a => a.status === 'running' || a.status === 'pending');
  const isWorking = isStreaming || hasRunning;

  // By default: open while working, collapsed when complete to keep chat clean and editorial
  const [isOpen, setIsOpen] = useState(isWorking);
  const [expandedLogs, setExpandedLogs] = useState<Record<string, boolean>>({});

  // Client-side smooth stopwatch timer for live working state
  const liveStartRef = useRef<number>(0);
  const lastElapsedSecRef = useRef<number>(1);
  const [elapsedSeconds, setElapsedSeconds] = useState<number>(1);

  // Auto-expand when generation begins
  useEffect(() => {
    if (isWorking) {
      setIsOpen(true);
    }
  }, [isWorking]);

  // Determine the baseline start timestamp accurately
  const calculatedStartTime = useMemo(() => {
    // 1. Earliest activity startTime
    const validStarts = activities
      .map(a => a.startTime)
      .filter((t): t is number => typeof t === 'number' && t > 0);

    if (validStarts.length > 0) {
      return Math.min(...validStarts);
    }

    // 2. Message creation timestamp
    if (messageCreatedAt) {
      const parsed = Date.parse(messageCreatedAt);
      if (!isNaN(parsed) && parsed > 0) {
        return parsed;
      }
    }

    return 0;
  }, [activities, messageCreatedAt]);

  // Maintain and tick live timer while working
  useEffect(() => {
    if (!isWorking) {
      return;
    }

    const now = Date.now();

    // Initialize or adapt start time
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
      // An earlier verified start time arrived via activity stream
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

  // Format seconds into clean, human-readable editorial time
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

  // Accurately compute completed duration with multiple reliable layers
  const computeCompletedDuration = (): { seconds: number; formatted: string } => {
    // 1. Explicit totalDurationMs recorded on message
    if (typeof totalDurationMs === 'number' && totalDurationMs > 0) {
      const sec = Math.max(1, Math.round(totalDurationMs / 1000));
      return { seconds: sec, formatted: formatSeconds(sec) };
    }

    // 2. Earliest activity start to latest activity completion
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

    // 3. Observed live stopwatch duration during current user session
    if (lastElapsedSecRef.current && lastElapsedSecRef.current > 1) {
      const sec = lastElapsedSecRef.current;
      return { seconds: sec, formatted: formatSeconds(sec) };
    }

    // 4. Sum of recorded individual durationMs across activities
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
      <div className="rounded-2xl border border-stone-200/80 dark:border-stone-800 bg-white/60 dark:bg-stone-900/40 backdrop-blur-xs overflow-hidden transition-all shadow-2xs">
        {/* Header Summary Bar */}
        <button
          type="button"
          onClick={() => setIsOpen(prev => !prev)}
          className="w-full px-3.5 py-2.5 flex items-center justify-between text-left hover:bg-stone-100/50 dark:hover:bg-stone-800/40 transition-colors cursor-pointer group"
          aria-expanded={isOpen}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            {isWorking ? (
              /* Genuine animated indicator while running */
              <div className="relative flex items-center justify-center w-4 h-4 shrink-0">
                <span className="w-3.5 h-3.5 rounded-full border-2 border-amber-500 border-t-transparent animate-spin" />
                <span className="w-1.5 h-1.5 rounded-full bg-amber-400 absolute" />
              </div>
            ) : anyFailed ? (
              <AlertCircle className="w-4 h-4 text-rose-500 shrink-0" />
            ) : (
              <div className="w-4 h-4 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                <Check className="w-2.5 h-2.5 stroke-[3]" />
              </div>
            )}

            <div className="flex items-center gap-1.5 font-sans text-xs">
              <span className="font-semibold text-stone-800 dark:text-stone-200">
                {isWorking
                  ? 'Working…'
                  : anyFailed
                  ? 'Work completed with warnings'
                  : 'Work completed'}
              </span>
              <span className="text-stone-400 dark:text-stone-500">·</span>
              <span className="text-stone-500 dark:text-stone-400 font-mono text-[11px]">
                {isWorking
                  ? formatSeconds(elapsedSeconds)
                  : completedDuration.formatted}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 text-stone-400 group-hover:text-stone-700 dark:group-hover:text-stone-200 transition-colors">
            <span className="text-[11px] font-sans hidden sm:inline text-stone-400">
              {isOpen ? 'Hide actions' : `${activities.length} steps`}
            </span>
            {isOpen ? (
              <ChevronUp className="w-4 h-4" />
            ) : (
              <ChevronDown className="w-4 h-4" />
            )}
          </div>
        </button>

        {/* Collapsible Chronological Timeline */}
        {isOpen && (
          <div className="px-3.5 pb-3 pt-1 border-t border-stone-200/60 dark:border-stone-800/60">
            <div className="relative pl-3.5 space-y-3.5 my-1.5">
              {/* Subtle connecting vertical timeline line */}
              <div className="absolute left-[7px] top-1.5 bottom-1.5 w-px bg-stone-200 dark:bg-stone-800" />

              {activities.map((item, index) => {
                const isItemRunning = item.status === 'running';
                const isItemCompleted = item.status === 'completed';
                const isItemFailed = item.status === 'failed';
                const hasLogs = item.logs && item.logs.length > 0;
                const isLogOpen = Boolean(expandedLogs[item.id]);

                return (
                  <div key={item.id || index} className="relative group/step">
                    {/* Node Indicator on timeline */}
                    <div className="absolute -left-[14px] top-0.5">
                      {isItemCompleted ? (
                        <div className="w-3.5 h-3.5 rounded-full bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-500/60 flex items-center justify-center text-emerald-600 dark:text-emerald-400">
                          <Check className="w-2 h-2 stroke-[3]" />
                        </div>
                      ) : isItemRunning ? (
                        <div className="w-3.5 h-3.5 rounded-full bg-amber-400/20 border border-amber-500 flex items-center justify-center">
                          <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-ping" />
                        </div>
                      ) : isItemFailed ? (
                        <div className="w-3.5 h-3.5 rounded-full bg-rose-50 dark:bg-rose-950/60 border border-rose-500 flex items-center justify-center text-rose-500">
                          <span className="text-[9px] font-bold">✕</span>
                        </div>
                      ) : (
                        /* Pending hollow circle */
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

                        {/* Step duration tag */}
                        <div className="shrink-0 text-[10px] font-mono text-stone-400">
                          {isItemRunning ? (
                            <span className="text-amber-500 dark:text-amber-400 flex items-center gap-1">
                              <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-ping inline-block" />
                              <span>running</span>
                            </span>
                          ) : typeof item.durationMs === 'number' && item.durationMs > 0 ? (
                            item.durationMs >= 1000
                              ? `${(item.durationMs / 1000).toFixed(1)}s`
                              : `${item.durationMs}ms`
                          ) : null}
                        </div>
                      </div>

                      {/* Result summary or safe error */}
                      {item.resultSummary && (
                        <p className="text-[11px] text-stone-500 dark:text-stone-400 mt-0.5 font-sans">
                          {item.resultSummary}
                        </p>
                      )}

                      {item.error && (
                        <p className="text-[11px] text-rose-600 dark:text-rose-400 mt-0.5 font-sans">
                          {item.error}
                        </p>
                      )}

                      {/* Expandable Technical Details (Logs / URLs) */}
                      {hasLogs && (
                        <div className="mt-1">
                          <button
                            type="button"
                            onClick={e => toggleLog(item.id, e)}
                            className="inline-flex items-center gap-1 text-[10px] text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 cursor-pointer"
                          >
                            <ChevronRight
                              className={`w-3 h-3 transition-transform ${
                                isLogOpen ? 'rotate-90' : ''
                              }`}
                            />
                            <span>{isLogOpen ? 'Hide sources' : `${item.logs?.length} sources retrieved`}</span>
                          </button>

                          {isLogOpen && (
                            <div className="mt-1 p-2 rounded-xl bg-stone-100/70 dark:bg-stone-800/60 border border-stone-200/60 dark:border-stone-700/60 font-mono text-[10px] text-stone-600 dark:text-stone-300 space-y-1 overflow-x-auto max-h-36">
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
