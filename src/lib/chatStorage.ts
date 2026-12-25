/**
 * ChatGPT-style permanent local chat history store (IndexedDB per user account).
 * Keeps conversations and full message threads safe across page reloads, offline mode,
 * cloud server restarts, and app republishes.
 */
import type { ChatMessage, ChatSession } from '../types';
import { cacheOnlineChatSummaries } from './browserOfflineRouter';
import {
  idbDelete,
  idbDeleteByIndex,
  idbGetAllByIndex,
  idbGetAllByUser,
  idbGetById,
  idbPut,
  idbPutMany,
  type StoredChatMessageRecord,
  type StoredChatSessionRecord,
} from './offlineIndexedDb';

const LAST_CHAT_KEY = 'edusync_last_chat_id_v1';

export type ChatDateGroupLabel = 'Today' | 'Yesterday' | 'Previous 7 Days' | 'Older';

export interface ChatDateGroup {
  label: ChatDateGroupLabel;
  sessions: ChatSession[];
}

export function createChatId(prefix: 'chat' | 'msg' = 'chat'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID()}`;
  }
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

export function buildAutoChatTitle(prompt: string): string {
  const cleaned = prompt.replace(/\s+/g, ' ').trim();
  if (!cleaned) return 'New Study Conversation';
  return cleaned.length > 52 ? `${cleaned.slice(0, 52).trim()}...` : cleaned;
}

export function saveLastActiveChatId(userId: string, sessionId: string | null): void {
  try {
    const key = `${LAST_CHAT_KEY}_${userId}`;
    if (sessionId) {
      localStorage.setItem(key, sessionId);
    } else {
      localStorage.removeItem(key);
    }
  } catch {
    // ignore storage errors
  }
}

export function getLastActiveChatId(userId: string): string | null {
  try {
    return localStorage.getItem(`${LAST_CHAT_KEY}_${userId}`);
  } catch {
    return null;
  }
}

function toChatSession(record: StoredChatSessionRecord): ChatSession {
  return {
    id: record.id,
    title: record.title,
    created_at: record.created_at,
    updated_at: record.updated_at,
    message_count: record.message_count ?? 0,
    last_message: record.last_message ?? null,
  };
}

function toChatMessage(record: StoredChatMessageRecord): ChatMessage {
  return {
    id: record.id,
    role: record.role,
    content: record.content,
    created_at: record.created_at,
  };
}

function isTempId(id: string): boolean {
  return id.startsWith('tmp_');
}

export async function listLocalChats(userId: string): Promise<ChatSession[]> {
  if (!userId) return [];
  const rows = await idbGetAllByUser<StoredChatSessionRecord>('chat_sessions', userId);
  return rows
    .sort((a, b) => (b.updated_at || '').localeCompare(a.updated_at || ''))
    .map(toChatSession);
}

export async function syncChatSummaryCache(userId: string, sessions?: ChatSession[]): Promise<void> {
  if (!userId) return;
  const list = sessions ?? (await listLocalChats(userId));
  cacheOnlineChatSummaries(
    userId,
    list.map((s) => ({
      id: s.id,
      title: s.title,
      updated_at: s.updated_at,
      message_count: s.message_count,
    }))
  );
}

export async function saveLocalChatSession(
  userId: string,
  session: ChatSession
): Promise<void> {
  if (!userId) return;
  const record: StoredChatSessionRecord = {
    id: session.id,
    user_id: userId,
    title: session.title,
    created_at: session.created_at,
    updated_at: session.updated_at,
    message_count: session.message_count ?? 0,
    last_message: session.last_message ?? null,
  };
  await idbPut('chat_sessions', record);
}

export async function saveLocalChatSessions(
  userId: string,
  sessions: ChatSession[]
): Promise<void> {
  if (!userId || sessions.length === 0) return;
  const records: StoredChatSessionRecord[] = sessions.map((session) => ({
    id: session.id,
    user_id: userId,
    title: session.title,
    created_at: session.created_at,
    updated_at: session.updated_at,
    message_count: session.message_count ?? 0,
    last_message: session.last_message ?? null,
  }));
  await idbPutMany('chat_sessions', records);
  await syncChatSummaryCache(userId);
}

export async function getLocalChatMessages(
  userId: string,
  sessionId: string
): Promise<ChatMessage[]> {
  if (!userId || !sessionId) return [];
  const rows = await idbGetAllByIndex<StoredChatMessageRecord>(
    'chat_messages',
    'session_id',
    sessionId
  );
  return rows
    .filter((r) => r.user_id === userId)
    .sort((a, b) => a.created_at.localeCompare(b.created_at))
    .map(toChatMessage);
}

export async function saveLocalChatMessages(
  userId: string,
  sessionId: string,
  messages: ChatMessage[]
): Promise<void> {
  if (!userId || !sessionId || messages.length === 0) return;
  const records: StoredChatMessageRecord[] = messages.map((msg) => ({
    id: msg.id,
    session_id: sessionId,
    user_id: userId,
    role: msg.role,
    content: msg.content,
    created_at: msg.created_at,
  }));
  await idbPutMany('chat_messages', records);
}

export async function appendLocalChatMessage(
  userId: string,
  sessionId: string,
  message: ChatMessage,
  options?: { titleOverride?: string }
): Promise<ChatSession> {
  const record: StoredChatMessageRecord = {
    id: message.id,
    session_id: sessionId,
    user_id: userId,
    role: message.role,
    content: message.content,
    created_at: message.created_at,
  };
  await idbPut('chat_messages', record);

  const existing = await idbGetById<StoredChatSessionRecord>('chat_sessions', sessionId);
  const allMessages = await getLocalChatMessages(userId, sessionId);
  const now = message.created_at || new Date().toISOString();

  const updatedSession: ChatSession = {
    id: sessionId,
    title:
      options?.titleOverride ||
      existing?.title ||
      (message.role === 'user' ? buildAutoChatTitle(message.content) : 'New Study Conversation'),
    created_at: existing?.created_at || now,
    updated_at: now,
    message_count: allMessages.length,
    last_message: message.content,
  };

  await saveLocalChatSession(userId, updatedSession);
  await syncChatSummaryCache(userId);
  return updatedSession;
}

export async function replaceLocalMessageId(
  userId: string,
  sessionId: string,
  oldId: string,
  newId: string,
  fallbackMessage?: ChatMessage
): Promise<void> {
  if (!oldId || !newId || oldId === newId) return;
  const existing = await idbGetById<StoredChatMessageRecord>('chat_messages', oldId);
  const base = existing || (fallbackMessage ? { ...fallbackMessage, session_id: sessionId, user_id: userId } : null);
  if (!base || base.user_id !== userId) return;

  await idbPut('chat_messages', {
    ...base,
    id: newId,
    session_id: sessionId,
    user_id: userId,
  });
  if (existing) {
    await idbDelete('chat_messages', oldId);
  }
}

export async function renameLocalChatSession(
  userId: string,
  sessionId: string,
  title: string
): Promise<void> {
  const existing = await idbGetById<StoredChatSessionRecord>('chat_sessions', sessionId);
  if (!existing || existing.user_id !== userId) return;
  await idbPut('chat_sessions', {
    ...existing,
    title: title.trim().slice(0, 100),
    updated_at: new Date().toISOString(),
  });
  await syncChatSummaryCache(userId);
}

export async function deleteLocalChatSession(
  userId: string,
  sessionId: string
): Promise<void> {
  const existing = await idbGetById<StoredChatSessionRecord>('chat_sessions', sessionId);
  if (existing && existing.user_id !== userId) return;
  await idbDelete('chat_sessions', sessionId);
  // Remove only messages belonging to this session & user
  const msgs = await idbGetAllByIndex<StoredChatMessageRecord>(
    'chat_messages',
    'session_id',
    sessionId
  );
  const hasOtherUser = msgs.some((m) => m.user_id !== userId);
  if (!hasOtherUser) {
    await idbDeleteByIndex('chat_messages', 'session_id', sessionId);
  } else {
    for (const m of msgs) {
      if (m.user_id === userId) {
        await idbDelete('chat_messages', m.id);
      }
    }
  }
  await syncChatSummaryCache(userId);
}

export function mergeChatSessions(
  localSessions: ChatSession[],
  serverSessions: ChatSession[]
): ChatSession[] {
  const byId = new Map<string, ChatSession>();

  for (const s of localSessions) {
    byId.set(s.id, s);
  }

  for (const srv of serverSessions) {
    const loc = byId.get(srv.id);
    if (!loc) {
      byId.set(srv.id, srv);
      continue;
    }

    const locTime = Date.parse(loc.updated_at || '') || 0;
    const srvTime = Date.parse(srv.updated_at || '') || 0;
    const preferLocalTitle =
      loc.title !== 'New Study Conversation' &&
      (srv.title === 'New Study Conversation' || locTime >= srvTime);

    const bestCount = Math.max(loc.message_count ?? 0, srv.message_count ?? 0);
    const useServerPreview = srvTime > locTime && srv.last_message;

    byId.set(srv.id, {
      id: srv.id,
      title: preferLocalTitle ? loc.title : srv.title,
      created_at: loc.created_at < srv.created_at ? loc.created_at : srv.created_at,
      updated_at: locTime >= srvTime ? loc.updated_at : srv.updated_at,
      message_count: bestCount,
      last_message: useServerPreview ? srv.last_message : loc.last_message ?? srv.last_message,
    });
  }

  return Array.from(byId.values()).sort((a, b) =>
    (b.updated_at || '').localeCompare(a.updated_at || '')
  );
}

export function mergeChatMessages(
  localMessages: ChatMessage[],
  serverMessages: ChatMessage[]
): ChatMessage[] {
  const byId = new Map<string, ChatMessage>();

  for (const msg of serverMessages) {
    byId.set(msg.id, msg);
  }

  const serverFingerprints = serverMessages.map((m) => ({
    role: m.role,
    content: m.content.trim(),
    time: Date.parse(m.created_at || '') || 0,
  }));

  for (const loc of localMessages) {
    if (byId.has(loc.id)) continue;

    // Avoid duplicating an optimistic temp message when server returned its persisted copy
    if (isTempId(loc.id)) {
      const locTime = Date.parse(loc.created_at || '') || 0;
      const locContent = loc.content.trim();
      const matched = serverFingerprints.some(
        (sf) =>
          sf.role === loc.role &&
          sf.content === locContent &&
          Math.abs(sf.time - locTime) < 120_000
      );
      if (matched) continue;
    }

    byId.set(loc.id, loc);
  }

  return Array.from(byId.values()).sort((a, b) => a.created_at.localeCompare(b.created_at));
}

export function groupChatsByDate(sessions: ChatSession[]): ChatDateGroup[] {
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startOfYesterday = startOfToday - 24 * 60 * 60 * 1000;
  const startOfLast7Days = startOfToday - 7 * 24 * 60 * 60 * 1000;

  const buckets: Record<ChatDateGroupLabel, ChatSession[]> = {
    Today: [],
    Yesterday: [],
    'Previous 7 Days': [],
    Older: [],
  };

  for (const session of sessions) {
    const ts = Date.parse(session.updated_at || session.created_at || '') || 0;
    if (ts >= startOfToday) {
      buckets.Today.push(session);
    } else if (ts >= startOfYesterday) {
      buckets.Yesterday.push(session);
    } else if (ts >= startOfLast7Days) {
      buckets['Previous 7 Days'].push(session);
    } else {
      buckets.Older.push(session);
    }
  }

  const order: ChatDateGroupLabel[] = ['Today', 'Yesterday', 'Previous 7 Days', 'Older'];
  return order
    .filter((label) => buckets[label].length > 0)
    .map((label) => ({ label, sessions: buckets[label] }));
}
