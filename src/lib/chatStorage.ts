import {
  collection,
  doc,
  setDoc,
  deleteDoc,
  getDocs,
  query,
  orderBy,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase.ts';
import { AttachedFilePayload, Conversation, ChatMessage, EffortLevel } from '../types/chat.ts';
import { compactTaskPlanForPersistence } from './tasks/types.ts';

const LOCAL_STORAGE_KEY_PREFIX = 'brahmastra_conversations_';

export function getLocalConversations(userId: string): Conversation[] {
  try {
    const raw = localStorage.getItem(`${LOCAL_STORAGE_KEY_PREFIX}${userId}`);
    if (!raw) return [];
    return JSON.parse(raw);
  } catch {
    return [];
  }
}

export function saveLocalConversations(userId: string, conversations: Conversation[]) {
  try {
    localStorage.setItem(`${LOCAL_STORAGE_KEY_PREFIX}${userId}`, JSON.stringify(conversations));
  } catch (err) {
    console.warn('Failed to save to localStorage:', err);
  }
}

export function generateTitle(firstMessage: string): string {
  if (!firstMessage) return 'New Chat';
  // Strip code blocks, markdown symbols, and quotes
  const cleaned = firstMessage
    .replace(/```[\s\S]*?```/g, '')
    .replace(/[#*`_~]/g, '')
    .replace(/^["'\s]+|["'\s]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (!cleaned) return 'New Chat';

  const words = cleaned.split(' ');
  const selectedWords = words.slice(0, 5);
  let snippet = selectedWords.join(' ');
  if (snippet.length > 36) {
    snippet = snippet.slice(0, 36).trim();
  }
  const capitalized = snippet.charAt(0).toUpperCase() + snippet.slice(1);
  if (words.length > 5 || cleaned.length > snippet.length) {
    return `${capitalized}...`;
  }
  return capitalized;
}

export async function fetchUserConversations(userId: string): Promise<Conversation[]> {
  const local = getLocalConversations(userId);

  try {
    const path = `users/${userId}/conversations`;
    const q = query(collection(db, path), orderBy('updatedAt', 'desc'));
    const snapshot = await getDocs(q);

    if (snapshot.empty) {
      return local;
    }

    const conversations: Conversation[] = [];
    for (const docSnap of snapshot.docs) {
      const data = docSnap.data();
      // Fetch messages subcollection
      const messagesPath = `users/${userId}/conversations/${docSnap.id}/messages`;
      let messages: ChatMessage[] = [];
      try {
        const msgQuery = query(collection(db, messagesPath), orderBy('createdAt', 'asc'));
        const msgSnap = await getDocs(msgQuery);
        messages = msgSnap.docs.map(m => {
          const mData = m.data();
          return {
            id: m.id,
            role: mData.role,
            content: mData.content,
            createdAt: mData.createdAt,
            attachments: Array.isArray(mData.attachments) ? mData.attachments : undefined,
            usedWebSearch: typeof mData.usedWebSearch === 'boolean' ? mData.usedWebSearch : undefined,
            sources: mData.sources || [],
            activities: mData.activities || [],
            ...(mData.taskPlan ? { taskPlan: mData.taskPlan } : {}),
            totalDurationMs: typeof mData.totalDurationMs === 'number' ? mData.totalDurationMs : undefined,
            thinkingDurationMs: typeof mData.thinkingDurationMs === 'number' ? mData.thinkingDurationMs : undefined,
          } as ChatMessage;
        });
      } catch {
        // If subcollection fetch fails, check local
        const localConv = local.find(c => c.id === docSnap.id);
        messages = localConv?.messages || [];
      }

      conversations.push({
        id: docSnap.id,
        userId,
        title: data.title || 'Untitled Chat',
        createdAt: data.createdAt,
        updatedAt: data.updatedAt,
        effort: (data.effort as EffortLevel) || 'mid',
        messages,
        pinned: Boolean(data.pinned),
      });
    }

    // Save to local cache
    saveLocalConversations(userId, conversations);
    return conversations;
  } catch (err) {
    console.warn('Failed to fetch from Firestore, using local cache:', err);
    return local;
  }
}

function compactAttachmentsForFirestore(attachments: AttachedFilePayload[]): Record<string, any>[] {
  return attachments.slice(0, 5).map(att => {
    const out: Record<string, any> = {
      id: att.id,
      name: att.name,
      extension: att.extension,
      mimeType: att.mimeType,
      sizeBytes: att.sizeBytes,
      sizeLabel: att.sizeLabel,
      content: (att.content || '').slice(0, 24_000),
      lineCount: att.lineCount,
    };
    if (att.category) out.category = att.category;
    if (typeof att.truncated === 'boolean') out.truncated = att.truncated;
    if (att.partialNote) out.partialNote = att.partialNote.slice(0, 400);
    if (att.structureSummary) out.structureSummary = att.structureSummary.slice(0, 240);
    if (att.metadata && typeof att.metadata === 'object') {
      const cleanMeta: Record<string, any> = {};
      if (typeof att.metadata.pageCount === 'number') cleanMeta.pageCount = att.metadata.pageCount;
      if (typeof att.metadata.extractedPages === 'number') cleanMeta.extractedPages = att.metadata.extractedPages;
      if (typeof att.metadata.slideCount === 'number') cleanMeta.slideCount = att.metadata.slideCount;
      if (att.metadata.statsSummary) cleanMeta.statsSummary = att.metadata.statsSummary.slice(0, 400);
      if (Array.isArray(att.metadata.sheetNames)) cleanMeta.sheetNames = att.metadata.sheetNames.slice(0, 20);
      if (Array.isArray(att.metadata.headings)) cleanMeta.headings = att.metadata.headings.slice(0, 30);
      if (Array.isArray(att.metadata.warnings)) cleanMeta.warnings = att.metadata.warnings.slice(0, 10);
      if (Object.keys(cleanMeta).length > 0) out.metadata = cleanMeta;
    }
    if (Array.isArray(att.chunks) && att.chunks.length > 0) {
      out.chunks = att.chunks.slice(0, 25).map(c => {
        const cleanChunk: Record<string, any> = {
          id: c.id,
          sourceRef: c.sourceRef,
          index: c.index,
          text: (c.text || '').slice(0, 1500),
          charCount: Math.min(c.charCount || 0, 1500),
        };
        if (c.title) cleanChunk.title = c.title;
        if (Array.isArray(c.keywords)) cleanChunk.keywords = c.keywords.slice(0, 12);
        return cleanChunk;
      });
    }
    return out;
  });
}

export async function persistConversation(userId: string, conversation: Conversation): Promise<void> {
  // 1. Save to local first for instant responsive feel
  const current = getLocalConversations(userId);
  const index = current.findIndex(c => c.id === conversation.id);
  let updatedList: Conversation[];
  if (index >= 0) {
    updatedList = [...current];
    updatedList[index] = conversation;
  } else {
    updatedList = [conversation, ...current];
  }
  saveLocalConversations(userId, updatedList);

  // 2. Persist to Firestore
  try {
    const convPath = `users/${userId}/conversations`;
    await setDoc(doc(db, convPath, conversation.id), {
      userId,
      title: conversation.title,
      effort: conversation.effort,
      createdAt: conversation.createdAt,
      updatedAt: conversation.updatedAt,
      pinned: Boolean(conversation.pinned),
    });

    for (const msg of conversation.messages) {
      const msgPath = `users/${userId}/conversations/${conversation.id}/messages`;
      const msgData: Record<string, any> = {
        conversationId: conversation.id,
        userId,
        role: msg.role,
        content: msg.content,
        createdAt: msg.createdAt,
        sources: msg.sources || [],
        activities: msg.activities || [],
      };
      if (Array.isArray(msg.attachments) && msg.attachments.length > 0) {
        msgData.attachments = compactAttachmentsForFirestore(msg.attachments);
      }
      if (typeof msg.usedWebSearch === 'boolean') {
        msgData.usedWebSearch = msg.usedWebSearch;
      }
      if (typeof msg.totalDurationMs === 'number') {
        msgData.totalDurationMs = msg.totalDurationMs;
      }
      if (typeof msg.thinkingDurationMs === 'number') {
        msgData.thinkingDurationMs = msg.thinkingDurationMs;
      }
      if (msg.taskPlan) {
        msgData.taskPlan = compactTaskPlanForPersistence(msg.taskPlan);
      }
      await setDoc(doc(db, msgPath, msg.id), msgData);
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${userId}/conversations/${conversation.id}`);
  }
}

export async function deleteUserConversation(userId: string, conversationId: string): Promise<void> {
  // Remove local
  const current = getLocalConversations(userId);
  saveLocalConversations(userId, current.filter(c => c.id !== conversationId));

  // Remove Firestore doc
  try {
    const convDocRef = doc(db, `users/${userId}/conversations`, conversationId);
    await deleteDoc(convDocRef);
  } catch (err) {
    console.warn('Could not delete from Firestore:', err);
  }
}
