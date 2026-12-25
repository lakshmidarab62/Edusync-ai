import axios, { AxiosError, type AxiosAdapter, type InternalAxiosRequestConfig } from 'axios';
import {
  cacheOnlineChatSummaries,
  handleOfflineStudyRequest,
  isOfflineStudyRoute,
  type CachedChatMeta,
} from './browserOfflineRouter';

// Held strictly in JS memory (never written to localStorage/sessionStorage);
// HttpOnly cookie provides persistent reload sessions.
let inMemoryToken: string | null = null;
let activeUserId: string | null = null;

export function setAuthToken(token: string | null): void {
  inMemoryToken = token;
}

export function getAuthToken(): string | null {
  return inMemoryToken;
}

export function setActiveUserId(userId: string | null): void {
  activeUserId = userId;
}

export function getActiveUserId(): string | null {
  return activeUserId;
}

const defaultNetworkAdapter: AxiosAdapter = axios.getAdapter(axios.defaults.adapter);

const hybridOfflineFirstAdapter: AxiosAdapter = async (config: InternalAxiosRequestConfig) => {
  const url = config.url || '';

  if (isOfflineStudyRoute(url)) {
    try {
      const fetchOnlineStatus = async (): Promise<Record<string, unknown> | null> => {
        if (typeof navigator !== 'undefined' && !navigator.onLine) return null;
        try {
          const statusConfig: InternalAxiosRequestConfig = {
            ...config,
            url: '/study/status',
            timeout: 2500,
          };
          const res = await defaultNetworkAdapter(statusConfig);
          if (typeof res.data === 'string') {
            return JSON.parse(res.data) as Record<string, unknown>;
          }
          return (res.data as Record<string, unknown>) || null;
        } catch {
          return null;
        }
      };

      return await handleOfflineStudyRequest(config, activeUserId, fetchOnlineStatus);
    } catch (err) {
      const status =
        typeof err === 'object' && err !== null && 'status' in err
          ? Number((err as { status: number }).status) || 500
          : 500;
      const message = err instanceof Error ? err.message : 'Offline study request failed.';
      throw new AxiosError(
        message,
        String(status),
        config,
        null,
        {
          data: { error: message },
          status,
          statusText: 'Error',
          headers: {},
          config,
        }
      );
    }
  }

  const response = await defaultNetworkAdapter(config);

  // Mirror online chat session summaries locally so Dashboard shows recent chats offline
  if (
    activeUserId &&
    (config.method || 'get').toLowerCase() === 'get' &&
    url.split('?')[0] === '/chat/sessions' &&
    response.status >= 200 &&
    response.status < 300
  ) {
    try {
      const parsed =
        typeof response.data === 'string' ? JSON.parse(response.data) : response.data;
      if (parsed && Array.isArray(parsed.sessions)) {
        cacheOnlineChatSummaries(activeUserId, parsed.sessions as CachedChatMeta[]);
      }
    } catch {
      // ignore non-JSON
    }
  }

  return response;
};

export const api = axios.create({
  baseURL: '/api',
  withCredentials: true,
  adapter: hybridOfflineFirstAdapter,
  headers: {
    'X-Requested-With': 'EduSync-Client',
  },
});

api.interceptors.request.use((config) => {
  if (inMemoryToken) {
    config.headers.Authorization = `Bearer ${inMemoryToken}`;
  }
  config.headers['X-Requested-With'] = 'EduSync-Client';
  return config;
});

export function extractErrorMessage(err: unknown, fallback = 'Something went wrong. Please try again.'): string {
  if (axios.isAxiosError(err)) {
    const serverMsg = err.response?.data?.error;
    if (typeof serverMsg === 'string' && serverMsg.trim()) {
      return serverMsg;
    }
    if (!err.response) {
      return 'You appear to be offline. Online AI Chat requires internet, while Offline PDF Study, Quizzes & Flashcards work right here without Wi-Fi.';
    }
  }
  if (err instanceof Error && err.message) {
    return err.message;
  }
  return fallback;
}

export async function streamOnlineChat(
  sessionId: string,
  message: string,
  handlers: {
    onMeta?: (data: { userMessageId: string; title: string }) => void;
    onChunk: (text: string) => void;
    onDone?: (data: { assistantMessageId: string | null; stopped: boolean }) => void;
    onError: (err: { code: string; message: string }) => void;
  },
  signal: AbortSignal,
  options?: {
    history?: Array<{ role: 'user' | 'assistant'; content: string }>;
    title?: string;
  }
): Promise<void> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    handlers.onError({
      code: 'OFFLINE',
      message:
        'You are currently offline. Online AI Chat requires internet—your Offline PDF Study tools work completely without Wi-Fi.',
    });
    return;
  }

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'X-Requested-With': 'EduSync-Client',
  };
  if (inMemoryToken) {
    headers.Authorization = `Bearer ${inMemoryToken}`;
  }

  const payload: {
    message: string;
    history?: Array<{ role: 'user' | 'assistant'; content: string }>;
    title?: string;
  } = { message };
  if (options?.history && options.history.length > 0) {
    payload.history = options.history;
  }
  if (options?.title) {
    payload.title = options.title;
  }

  const response = await fetch(`/api/chat/sessions/${encodeURIComponent(sessionId)}/stream`, {
    method: 'POST',
    credentials: 'include',
    headers,
    body: JSON.stringify(payload),
    signal,
  });

  if (!response.ok || !response.body) {
    let errText = 'Online AI Chat request failed.';
    try {
      const json = await response.json();
      if (json?.error) errText = json.error;
    } catch {
      // ignore parse failure
    }
    handlers.onError({ code: 'HTTP_ERROR', message: errText });
    return;
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      const frames = buffer.split('\n\n');
      buffer = frames.pop() ?? '';

      for (const frame of frames) {
        const lines = frame.split('\n');
        let eventName = 'message';
        let dataStr = '';
        for (const line of lines) {
          if (line.startsWith('event:')) {
            eventName = line.slice(6).trim();
          } else if (line.startsWith('data:')) {
            dataStr += line.slice(5).trim();
          }
        }
        if (!dataStr) continue;
        try {
          const parsed = JSON.parse(dataStr);
          if (eventName === 'meta' && handlers.onMeta) {
            handlers.onMeta(parsed);
          } else if (eventName === 'chunk' && typeof parsed.text === 'string') {
            handlers.onChunk(parsed.text);
          } else if (eventName === 'done' && handlers.onDone) {
            handlers.onDone(parsed);
          } else if (eventName === 'error') {
            handlers.onError({
              code: parsed.code || 'STREAM_ERROR',
              message: parsed.message || 'Online AI stream interrupted.',
            });
          }
        } catch {
          // ignore malformed SSE chunk
        }
      }
    }
  } catch (err) {
    if (signal.aborted) {
      handlers.onDone?.({ assistantMessageId: null, stopped: true });
      return;
    }
    handlers.onError({
      code: 'NETWORK_INTERRUPTED',
      message:
        err instanceof Error
          ? err.message
          : 'Connection lost while receiving Online AI response.',
    });
  }
}
