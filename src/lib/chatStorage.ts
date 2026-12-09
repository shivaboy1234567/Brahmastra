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
import { Conversation, ChatMessage, EffortLevel } from '../types/chat.ts';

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
        msgData.attachments = msg.attachments;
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
