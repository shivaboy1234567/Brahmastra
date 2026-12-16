import {
  collection,
  doc,
  getDocs,
  orderBy,
  query,
  setDoc,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase.ts';
import {
  compactTaskPlanForPersistence,
  prepareTaskPlanForResume,
  TaskPlan,
} from './tasks/types.ts';

const LOCAL_TASKS_KEY_PREFIX = 'brahmastra_tasks_';
const MAX_LOCAL_TASKS_PER_USER = 30;
const MAX_RESUME_AGE_MS = 24 * 60 * 60 * 1000;

export function getLocalTasks(userId: string): TaskPlan[] {
  try {
    const raw = localStorage.getItem(`${LOCAL_TASKS_KEY_PREFIX}${userId}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as TaskPlan[]) : [];
  } catch {
    return [];
  }
}

export function saveLocalTasks(userId: string, tasks: TaskPlan[]): void {
  try {
    const bounded = tasks
      .slice(0, MAX_LOCAL_TASKS_PER_USER)
      .map(t => compactTaskPlanForPersistence(t));
    localStorage.setItem(`${LOCAL_TASKS_KEY_PREFIX}${userId}`, JSON.stringify(bounded));
  } catch (err) {
    console.warn('Failed to persist local tasks:', err);
  }
}

function stripUndefinedDeep<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map(item => stripUndefinedDeep(item)) as unknown as T;
  }
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = stripUndefinedDeep(v);
      }
    }
    return out as T;
  }
  return value;
}

export async function persistTask(userId: string, task: TaskPlan): Promise<void> {
  if (!userId || !task?.taskId) return;

  const compacted = stripUndefinedDeep(compactTaskPlanForPersistence({ ...task, userId }));

  // 1. Immediate localStorage checkpoint so sudden page refresh never loses progress
  const currentLocal = getLocalTasks(userId);
  const idx = currentLocal.findIndex(t => t.taskId === compacted.taskId);
  const nextLocal =
    idx >= 0
      ? currentLocal.map((item, i) => (i === idx ? compacted : item))
      : [compacted, ...currentLocal];
  saveLocalTasks(userId, nextLocal);

  if (userId === 'guest') return;

  // 2. Durable owner-scoped Firestore checkpoint
  const taskPath = `users/${userId}/tasks`;
  try {
    await setDoc(doc(db, taskPath, compacted.taskId), compacted);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `${taskPath}/${compacted.taskId}`);
  }
}

export async function fetchUserTasks(userId: string): Promise<TaskPlan[]> {
  const local = getLocalTasks(userId);
  if (!userId || userId === 'guest') return local;

  try {
    const tasksPath = `users/${userId}/tasks`;
    const q = query(collection(db, tasksPath), orderBy('updatedAt', 'desc'));
    const snapshot = await getDocs(q);

    const byId = new Map<string, TaskPlan>();
    for (const item of local) {
      byId.set(item.taskId, item);
    }

    for (const snap of snapshot.docs) {
      const remoteTask = snap.data() as TaskPlan;
      const existingLocal = byId.get(snap.id);
      if (!existingLocal) {
        byId.set(snap.id, remoteTask);
      } else {
        const localTime = Date.parse(existingLocal.lastCheckpointAt || existingLocal.updatedAt || '0');
        const remoteTime = Date.parse(remoteTask.lastCheckpointAt || remoteTask.updatedAt || '0');
        if (remoteTime >= localTime) {
          byId.set(snap.id, remoteTask);
        }
      }
    }

    const merged = Array.from(byId.values()).sort(
      (a, b) => Date.parse(b.updatedAt || '0') - Date.parse(a.updatedAt || '0')
    );
    saveLocalTasks(userId, merged);
    return merged;
  } catch (err) {
    console.warn('Could not fetch tasks from Firestore, using local checkpoints:', err);
    return local;
  }
}

export function isTaskInterruptedStatus(status: TaskPlan['status']): boolean {
  return status === 'planned' || status === 'running' || status === 'recovering';
}

/**
 * Finds interrupted tasks from Firestore/localStorage and prepares safe resume checkpoints.
 * Never marks incomplete steps completed; preserves completed steps so they are skipped on resume.
 */
export async function findInterruptedTasks(
  userId: string,
  nowMs = Date.now()
): Promise<TaskPlan[]> {
  const all = await fetchUserTasks(userId);
  const candidates = all.filter(task => {
    if (!isTaskInterruptedStatus(task.status)) return false;
    const updatedMs = Date.parse(task.lastCheckpointAt || task.updatedAt || task.createdAt || '0');
    if (Number.isFinite(updatedMs) && updatedMs > 0 && nowMs - updatedMs > MAX_RESUME_AGE_MS) {
      return false;
    }
    return Array.isArray(task.steps) && task.steps.some(s => s.status !== 'completed');
  });

  return candidates.map(t => prepareTaskPlanForResume(t));
}
