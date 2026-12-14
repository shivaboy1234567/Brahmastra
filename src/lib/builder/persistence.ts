import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  setDoc,
  updateDoc,
  serverTimestamp,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase.ts';
import { isSensitiveFieldKey } from '../widgets/persistence.ts';
import type { ToolDocument, ToolPrimitiveValue } from './types.ts';
import { validateAndNormalizeToolDocument } from './validator.ts';

const LOCAL_TOOLS_PREFIX = 'brahmastra_tools_';
const LOCAL_DRAFT_PREFIX = 'brahmastra_tool_draft_';
const MAX_LOCAL_DRAFT_BYTES = 180 * 1024;

function sanitizeDefaults(defaults: Record<string, ToolPrimitiveValue>): Record<string, ToolPrimitiveValue> {
  const clean: Record<string, ToolPrimitiveValue> = {};
  for (const [k, v] of Object.entries(defaults || {})) {
    if (isSensitiveFieldKey(k)) continue;
    clean[k] = v;
  }
  return clean;
}

/**
 * Strips any runtime submission data or sensitive keys from a ToolDocument before saving to draft or Firestore.
 */
export function sanitizeToolForPersistence(tool: ToolDocument, ownerId: string): ToolDocument {
  const validated = validateAndNormalizeToolDocument(
    {
      ...tool,
      ownerId,
      defaultValues: sanitizeDefaults(tool.defaultValues),
    },
    ownerId
  );

  if (validated.ok) {
    return validated.tool;
  }

  return {
    ...tool,
    ownerId,
    defaultValues: sanitizeDefaults(tool.defaultValues),
  };
}

export function getLocalTools(userId: string): ToolDocument[] {
  try {
    const raw = localStorage.getItem(`${LOCAL_TOOLS_PREFIX}${userId}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const valid: ToolDocument[] = [];
    for (const item of parsed) {
      const res = validateAndNormalizeToolDocument(item, userId);
      if (res.ok && res.tool.ownerId === userId) {
        valid.push(res.tool);
      }
    }
    return valid;
  } catch {
    return [];
  }
}

export function saveLocalTools(userId: string, tools: ToolDocument[]): void {
  try {
    localStorage.setItem(`${LOCAL_TOOLS_PREFIX}${userId}`, JSON.stringify(tools));
  } catch {
    // Ignore storage quota errors cleanly
  }
}

export function saveToolDraft(userId: string, tool: ToolDocument): boolean {
  try {
    const sanitized = sanitizeToolForPersistence(tool, userId);
    const serialized = JSON.stringify(sanitized);
    if (serialized.length > MAX_LOCAL_DRAFT_BYTES) return false;
    localStorage.setItem(`${LOCAL_DRAFT_PREFIX}${userId}`, serialized);
    return true;
  } catch {
    return false;
  }
}

export function loadToolDraft(userId: string): ToolDocument | null {
  try {
    const raw = localStorage.getItem(`${LOCAL_DRAFT_PREFIX}${userId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    const res = validateAndNormalizeToolDocument(parsed, userId);
    if (!res.ok) return null;
    if (res.tool.ownerId !== userId) return null;
    return res.tool;
  } catch {
    return null;
  }
}

export function clearToolDraft(userId: string): void {
  try {
    localStorage.removeItem(`${LOCAL_DRAFT_PREFIX}${userId}`);
  } catch {
    // ignore
  }
}

function formatFirestoreTimestamp(raw: unknown, fallbackIso: string): string {
  if (typeof raw === 'string' && raw) return raw;
  if (raw && typeof raw === 'object' && typeof (raw as { toDate?: () => Date }).toDate === 'function') {
    return (raw as { toDate: () => Date }).toDate().toISOString();
  }
  return fallbackIso;
}

export async function listUserTools(userId: string): Promise<ToolDocument[]> {
  const local = getLocalTools(userId);
  if (!userId || userId === 'guest') return local;

  const path = `users/${userId}/tools`;
  try {
    const q = query(collection(db, path), orderBy('updatedAt', 'desc'), limit(50));
    const snap = await getDocs(q);
    if (snap.empty) {
      return local;
    }

    const now = new Date().toISOString();
    const docs: ToolDocument[] = [];
    for (const docSnap of snap.docs) {
      const data = docSnap.data();
      const candidate = {
        ...data,
        id: docSnap.id,
        ownerId: userId,
        createdAt: formatFirestoreTimestamp(data.createdAt, now),
        updatedAt: formatFirestoreTimestamp(data.updatedAt, now),
      };
      const res = validateAndNormalizeToolDocument(candidate, userId);
      if (res.ok) {
        docs.push(res.tool);
      }
    }

    saveLocalTools(userId, docs);
    return docs;
  } catch (err) {
    console.warn('Could not list Firestore tools, falling back to local cache:', err);
    return local;
  }
}

export async function saveUserTool(userId: string, tool: ToolDocument): Promise<ToolDocument> {
  const now = new Date().toISOString();
  const prepared = sanitizeToolForPersistence(
    {
      ...tool,
      ownerId: userId,
      createdAt: tool.createdAt || now,
      updatedAt: now,
    },
    userId
  );

  // Optimistic local save first
  const local = getLocalTools(userId);
  const existingIdx = local.findIndex(t => t.id === prepared.id);
  const nextLocal =
    existingIdx >= 0
      ? local.map(t => (t.id === prepared.id ? prepared : t))
      : [prepared, ...local];
  saveLocalTools(userId, nextLocal);

  if (!userId || userId === 'guest') {
    return prepared;
  }

  const docPath = `users/${userId}/tools/${prepared.id}`;
  const docRef = doc(db, `users/${userId}/tools`, prepared.id);
  const cleanPayload = {
    name: prepared.name,
    description: prepared.description,
    schemaVersion: prepared.schemaVersion,
    components: JSON.parse(JSON.stringify(prepared.components)),
    bindings: JSON.parse(JSON.stringify(prepared.bindings)),
    actions: JSON.parse(JSON.stringify(prepared.actions)),
    defaultValues: JSON.parse(JSON.stringify(prepared.defaultValues)),
  };

  try {
    const existingSnap = await getDoc(docRef);
    if (!existingSnap.exists()) {
      await setDoc(docRef, {
        id: prepared.id,
        ownerId: userId,
        ...cleanPayload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(docRef, {
        ...cleanPayload,
        updatedAt: serverTimestamp(),
      });
    }
    return prepared;
  } catch (err) {
    handleFirestoreError(err, existingIdx >= 0 ? OperationType.UPDATE : OperationType.WRITE, docPath);
    throw err;
  }
}

export async function duplicateUserTool(userId: string, sourceTool: ToolDocument): Promise<ToolDocument> {
  const now = new Date().toISOString();
  const copy: ToolDocument = {
    ...JSON.parse(JSON.stringify(sourceTool)),
    id: `tool_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    ownerId: userId,
    name: `${sourceTool.name} (Copy)`.slice(0, 120),
    isTemplate: false,
    createdAt: now,
    updatedAt: now,
  };
  return saveUserTool(userId, copy);
}

export async function renameUserTool(
  userId: string,
  tool: ToolDocument,
  newName: string
): Promise<ToolDocument> {
  const trimmed = newName.trim().slice(0, 120);
  if (!trimmed) throw new Error('Tool name cannot be empty.');
  return saveUserTool(userId, { ...tool, name: trimmed });
}

export async function deleteUserTool(userId: string, toolId: string): Promise<void> {
  const local = getLocalTools(userId);
  saveLocalTools(
    userId,
    local.filter(t => t.id !== toolId)
  );

  if (!userId || userId === 'guest') return;

  const docPath = `users/${userId}/tools/${toolId}`;
  try {
    await deleteDoc(doc(db, `users/${userId}/tools`, toolId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, docPath);
  }
}
