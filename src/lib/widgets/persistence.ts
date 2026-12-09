/**
 * Scoped client-side state persistence for interactive widgets.
 * Keys are isolated by userId + conversationId + widgetId and never store sensitive form inputs.
 */

const STORAGE_PREFIX = 'brahmastra_widget_state';
const MAX_STATE_BYTES = 64 * 1024;

export function buildWidgetStorageKey(params: {
  userId?: string;
  conversationId?: string;
  widgetId?: string;
}): string | null {
  const widgetId = params.widgetId?.trim();
  if (!widgetId) return null;
  const userId = (params.userId || 'guest').trim().replace(/[^a-zA-Z0-9_.-]/g, '_');
  const conversationId = (params.conversationId || 'studio').trim().replace(/[^a-zA-Z0-9_.-]/g, '_');
  const cleanWidgetId = widgetId.replace(/[^a-zA-Z0-9_.-]/g, '_');
  return `${STORAGE_PREFIX}:${userId}:${conversationId}:${cleanWidgetId}`;
}

export function computeDeterministicWidgetId(seed: string): string {
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `w_${(hash >>> 0).toString(36)}`;
}

export function isSensitiveFieldKey(fieldKeyOrLabel: string): boolean {
  const normalized = fieldKeyOrLabel.toLowerCase();
  return /(password|passcode|secret|token|apikey|api_key|ssn|social_security|credit_card|card_number|cvv|pin\b)/i.test(
    normalized
  );
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

function getSafeStorage(customStorage?: StorageLike): StorageLike | null {
  if (customStorage) return customStorage;
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    return null;
  }
  return null;
}

export function loadWidgetState<T>(
  key: string | null,
  customStorage?: StorageLike
): T | null {
  if (!key) return null;
  const storage = getSafeStorage(customStorage);
  if (!storage) return null;
  try {
    const raw = storage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export function saveWidgetState<T>(
  key: string | null,
  state: T,
  customStorage?: StorageLike
): boolean {
  if (!key) return false;
  const storage = getSafeStorage(customStorage);
  if (!storage) return false;
  try {
    const serialized = JSON.stringify(state);
    if (serialized.length > MAX_STATE_BYTES) return false;
    storage.setItem(key, serialized);
    return true;
  } catch {
    return false;
  }
}

export function clearWidgetState(
  key: string | null,
  customStorage?: StorageLike
): void {
  if (!key) return;
  const storage = getSafeStorage(customStorage);
  if (!storage) return;
  try {
    storage.removeItem(key);
  } catch {
    // ignore storage failures
  }
}
