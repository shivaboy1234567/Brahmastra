import type { AttachedFilePayload, EffortLevel, SearchSource } from '../../types/chat.ts';
import type { ValidatedFileArtifact } from '../fileArtifacts.ts';

export type TaskToolName = 'web' | 'file' | 'code_executor';

export type TaskStepStatus =
  | 'planned'
  | 'running'
  | 'completed'
  | 'recovering'
  | 'failed'
  | 'blocked';

export type TaskOverallStatus =
  | 'planned'
  | 'running'
  | 'completed'
  | 'recovering'
  | 'failed'
  | 'blocked';

export interface TaskStep {
  id: string;
  title: string;
  description: string;
  tool: TaskToolName;
  arguments: Record<string, unknown>;
  dependsOn: string[];
  status: TaskStepStatus;
  retryCount: number;
  maxRetries: number;
  recoveryAttempted?: boolean;
  recoveryNote?: string;
  outputSummary?: string;
  outputText?: string;
  sources?: SearchSource[];
  artifacts?: ValidatedFileArtifact[];
  error?: string;
  blockedReason?: string;
  startedAt?: number;
  completedAt?: number;
  durationMs?: number;
  idempotencyKey?: string;
}

export interface CompactTaskFileRef {
  id: string;
  name: string;
  extension: string;
  mimeType: string;
  sizeBytes: number;
  sizeLabel: string;
  content: string;
  lineCount: number;
}

export interface TaskContextSnapshot {
  model: string;
  effort: EffortLevel;
  webSearchEnabled: boolean;
  activeFiles?: CompactTaskFileRef[];
}

export interface TaskPlan {
  taskId: string;
  userId: string;
  conversationId?: string;
  messageId?: string;
  originalRequest: string;
  goal: string;
  status: TaskOverallStatus;
  steps: TaskStep[];
  sources?: SearchSource[];
  createdAt: string;
  updatedAt: string;
  lastCheckpointAt: string;
  completedAt?: string;
  totalDurationMs?: number;
  finalSummary?: string;
  resumedFromCheckpoint?: boolean;
  contextSnapshot?: TaskContextSnapshot;
}

const ALLOWED_TASK_TOOLS = new Set<TaskToolName>(['web', 'file', 'code_executor']);

const TASK_STATUS_LABELS: Record<TaskStepStatus, string> = {
  planned: 'Planned',
  running: 'Running',
  completed: 'Completed',
  recovering: 'Recovering',
  failed: 'Failed',
  blocked: 'Blocked',
};

export function isAllowedTaskTool(value: unknown): value is TaskToolName {
  return typeof value === 'string' && ALLOWED_TASK_TOOLS.has(value as TaskToolName);
}

export function formatTaskStatusLabel(status: TaskStepStatus | TaskOverallStatus): string {
  return TASK_STATUS_LABELS[status] || 'Planned';
}

export function computeTaskOverallStatus(steps: TaskStep[]): TaskOverallStatus {
  if (!Array.isArray(steps) || steps.length === 0) {
    return 'planned';
  }

  if (steps.some(s => s.status === 'recovering')) return 'recovering';
  if (steps.some(s => s.status === 'running')) return 'running';
  if (steps.some(s => s.status === 'planned')) {
    return steps.some(s => s.status === 'completed' || s.status === 'failed' || s.status === 'blocked')
      ? 'running'
      : 'planned';
  }

  if (steps.some(s => s.status === 'failed')) return 'failed';
  if (steps.every(s => s.status === 'blocked')) return 'blocked';
  if (steps.some(s => s.status === 'blocked')) return 'failed';
  if (steps.every(s => s.status === 'completed')) return 'completed';
  return 'completed';
}

export function buildStepIdempotencyKey(tool: TaskToolName, args: Record<string, unknown>): string {
  const sortedEntries = Object.keys(args || {})
    .sort()
    .map(k => [k, (args as Record<string, unknown>)[k]]);
  return `${tool}:${JSON.stringify(Object.fromEntries(sortedEntries))}`;
}

export function sanitizeStepArgumentsForDisplay(
  tool: TaskToolName,
  args: Record<string, unknown>
): string {
  const safe: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(args || {})) {
    const lowerKey = key.toLowerCase();
    if (
      lowerKey.includes('token') ||
      lowerKey.includes('secret') ||
      lowerKey.includes('password') ||
      lowerKey.includes('apikey') ||
      lowerKey.includes('api_key')
    ) {
      continue;
    }
    if (typeof value === 'string') {
      safe[key] = value.length > 140 ? `${value.slice(0, 140)}… (${value.length} chars)` : value;
    } else if (Array.isArray(value)) {
      safe[key] = value.slice(0, 5);
    } else {
      safe[key] = value;
    }
  }
  const serialized = JSON.stringify(safe);
  return serialized.length > 260 ? `${tool}: ${serialized.slice(0, 260)}…` : `${tool}: ${serialized}`;
}

export function compactTaskFilesForSnapshot(
  files: AttachedFilePayload[] | undefined
): CompactTaskFileRef[] | undefined {
  if (!Array.isArray(files) || files.length === 0) return undefined;
  return files.slice(0, 3).map(file => ({
    id: file.id,
    name: file.name,
    extension: file.extension,
    mimeType: file.mimeType,
    sizeBytes: file.sizeBytes,
    sizeLabel: file.sizeLabel,
    content: (file.content || '').slice(0, 12_000),
    lineCount: file.lineCount,
  }));
}

/**
 * Inspects a saved task checkpoint before resuming.
 * - Keeps genuinely completed steps (`status === 'completed'` AND recorded output/timestamp) as `'completed'` so they are NOT repeated.
 * - Resets any interrupted mid-flight `'running'` or `'recovering'` step back to `'planned'` so it is NEVER silently marked completed.
 * - Preserves `'failed'` and `'blocked'` steps honestly unless they were reset upstream.
 */
export function prepareTaskPlanForResume(saved: TaskPlan): TaskPlan {
  const nowIso = new Date().toISOString();
  const normalizedSteps: TaskStep[] = (saved.steps || []).map(step => {
    const genuinelyCompleted =
      step.status === 'completed' &&
      (Boolean(step.completedAt) || Boolean(step.outputSummary) || Boolean(step.outputText));

    if (genuinelyCompleted) {
      return {
        ...step,
        status: 'completed',
      };
    }

    if (step.status === 'completed') {
      return {
        ...step,
        status: 'planned',
        error: undefined,
        recoveryNote: 'Incomplete checkpoint detected; re-queued safely.',
      };
    }

    if (step.status === 'running' || step.status === 'recovering') {
      return {
        ...step,
        status: 'planned',
        startedAt: undefined,
        recoveryNote: step.recoveryNote || 'Interrupted during previous session; resuming from checkpoint.',
      };
    }

    return { ...step };
  });

  const nextStatus = computeTaskOverallStatus(normalizedSteps);
  return {
    ...saved,
    steps: normalizedSteps,
    status: nextStatus === 'running' ? 'planned' : nextStatus,
    resumedFromCheckpoint: true,
    updatedAt: nowIso,
    lastCheckpointAt: nowIso,
  };
}

/**
 * Compacts a TaskPlan for safe UI attachment & Firestore storage (< 1 MiB ceiling).
 */
export function compactTaskPlanForPersistence(plan: TaskPlan): TaskPlan {
  const compactedSteps: TaskStep[] = (plan.steps || []).slice(0, 20).map(step => {
    const compactArgs: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(step.arguments || {})) {
      if (typeof v === 'string' && v.length > 6000) {
        compactArgs[k] = `${v.slice(0, 6000)}\n/* truncated */`;
      } else {
        compactArgs[k] = v;
      }
    }

    return {
      id: step.id,
      title: String(step.title || '').slice(0, 180),
      description: String(step.description || '').slice(0, 500),
      tool: step.tool,
      arguments: compactArgs,
      dependsOn: Array.isArray(step.dependsOn) ? step.dependsOn.slice(0, 10) : [],
      status: step.status,
      retryCount: Math.max(0, Number(step.retryCount) || 0),
      maxRetries: Math.max(0, Number(step.maxRetries) || 0),
      ...(step.recoveryAttempted ? { recoveryAttempted: true } : {}),
      ...(step.recoveryNote ? { recoveryNote: step.recoveryNote.slice(0, 300) } : {}),
      ...(step.outputSummary ? { outputSummary: step.outputSummary.slice(0, 500) } : {}),
      ...(step.outputText ? { outputText: step.outputText.slice(0, 3500) } : {}),
      ...(Array.isArray(step.sources) && step.sources.length > 0
        ? { sources: step.sources.slice(0, 6) }
        : {}),
      ...(Array.isArray(step.artifacts) && step.artifacts.length > 0
        ? {
            artifacts: step.artifacts.slice(0, 2).map(a => ({
              ...a,
              content: (a.content || '').slice(0, 8000),
            })),
          }
        : {}),
      ...(step.error ? { error: step.error.slice(0, 500) } : {}),
      ...(step.blockedReason ? { blockedReason: step.blockedReason.slice(0, 300) } : {}),
      ...(typeof step.startedAt === 'number' ? { startedAt: step.startedAt } : {}),
      ...(typeof step.completedAt === 'number' ? { completedAt: step.completedAt } : {}),
      ...(typeof step.durationMs === 'number' ? { durationMs: step.durationMs } : {}),
      ...(step.idempotencyKey ? { idempotencyKey: step.idempotencyKey.slice(0, 500) } : {}),
    };
  });

  return {
    ...plan,
    goal: String(plan.goal || '').slice(0, 1000),
    originalRequest: String(plan.originalRequest || '').slice(0, 40_000),
    steps: compactedSteps,
    ...(Array.isArray(plan.sources) && plan.sources.length > 0
      ? { sources: plan.sources.slice(0, 12) }
      : {}),
    ...(plan.finalSummary ? { finalSummary: plan.finalSummary.slice(0, 1000) } : {}),
    ...(plan.contextSnapshot
      ? {
          contextSnapshot: {
            model: plan.contextSnapshot.model,
            effort: plan.contextSnapshot.effort,
            webSearchEnabled: Boolean(plan.contextSnapshot.webSearchEnabled),
            ...(Array.isArray(plan.contextSnapshot.activeFiles)
              ? {
                  activeFiles: plan.contextSnapshot.activeFiles.slice(0, 3).map(f => ({
                    ...f,
                    content: (f.content || '').slice(0, 12_000),
                  })),
                }
              : {}),
          },
        }
      : {}),
  };
}
