import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  Check,
  Copy,
  Edit3,
  Globe,
  History,
  Loader2,
  MessageSquare,
  Plus,
  Search,
  Send,
  Square,
  Trash2,
  WifiOff,
  X,
} from 'lucide-react';
import { MarkdownRenderer } from '../components/MarkdownRenderer';
import { useAuth } from '../context/AuthContext';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { api, getActiveUserId, streamOnlineChat } from '../lib/api';
import {
  appendLocalChatMessage,
  buildAutoChatTitle,
  createChatId,
  deleteLocalChatSession,
  getLastActiveChatId,
  getLocalChatMessages,
  groupChatsByDate,
  listLocalChats,
  mergeChatMessages,
  mergeChatSessions,
  renameLocalChatSession,
  replaceLocalMessageId,
  saveLastActiveChatId,
  saveLocalChatMessages,
  saveLocalChatSession,
  saveLocalChatSessions,
  syncChatSummaryCache,
} from '../lib/chatStorage';
import type { ChatMessage, ChatSession } from '../types';

const STARTER_PROMPTS = [
  'Explain the CAP theorem with a real-world distributed database example.',
  'Walk me through dynamic programming vs. greedy algorithms step by step.',
  'Compare mitosis and meiosis in a clean Markdown study table.',
  'Write a clean Python implementation of binary search and explain its O(log n) complexity.',
];

function stripPreviewMarkdown(text: string | null): string {
  if (!text) return '';
  return text
    .replace(/```[\s\S]*?```/g, '[code]')
    .replace(/[#>*_`~\[\]]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function AiChatPage() {
  const { user } = useAuth();
  const isOnline = useOnlineStatus();
  const [searchParams, setSearchParams] = useSearchParams();

  const storageUserId = useMemo(
    () => (user?.email?.trim().toLowerCase() || getActiveUserId() || '').trim(),
    [user?.email]
  );

  const [sessions, setSessions] = useState<ChatSession[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(
    searchParams.get('session')
  );
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loadingSessions, setLoadingSessions] = useState(true);
  const [loadingMessages, setLoadingMessages] = useState(false);

  const [input, setInput] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [isStreaming, setIsStreaming] = useState(false);
  const [streamingContent, setStreamingContent] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [mobileHistoryOpen, setMobileHistoryOpen] = useState(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState('');
  const [copiedMsgId, setCopiedMsgId] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const scrollEndRef = useRef<HTMLDivElement | null>(null);
  const composerRef = useRef<HTMLTextAreaElement | null>(null);
  const skipNextFetchRef = useRef<string | null>(null);
  const hasRestoredRef = useRef(false);
  const activeSessionIdRef = useRef<string | null>(activeSessionId);
  const deletedSessionIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    activeSessionIdRef.current = activeSessionId;
  }, [activeSessionId]);

  // Load saved chats immediately from IndexedDB, then merge with server when online
  useEffect(() => {
    if (!storageUserId) {
      setLoadingSessions(false);
      return;
    }

    let cancelled = false;
    hasRestoredRef.current = false;

    const hydrateChats = async () => {
      let localList: ChatSession[] = [];
      try {
        localList = await listLocalChats(storageUserId);
      } catch {
        localList = [];
      }

      if (cancelled) return;

      setSessions(localList);
      await syncChatSummaryCache(storageUserId, localList);

      const paramId = searchParams.get('session');
      const rememberedId = getLastActiveChatId(storageUserId);

      if (!hasRestoredRef.current) {
        if (paramId && localList.some((s) => s.id === paramId)) {
          setActiveSessionId(paramId);
          hasRestoredRef.current = true;
        } else if (!paramId && rememberedId && localList.some((s) => s.id === rememberedId)) {
          setActiveSessionId(rememberedId);
          setSearchParams({ session: rememberedId }, { replace: true });
          hasRestoredRef.current = true;
        } else if (!paramId) {
          setActiveSessionId(null);
        }
      }

      setLoadingSessions(false);

      // Merge online server chats without ever wiping local saved chats
      if (typeof navigator !== 'undefined' && navigator.onLine) {
        try {
          const { data } = await api.get<{ sessions: ChatSession[] }>('/chat/sessions');
          if (cancelled || !Array.isArray(data?.sessions)) return;

          const latestLocal = await listLocalChats(storageUserId);
          const merged = mergeChatSessions(latestLocal, data.sessions);
          if (cancelled) return;

          setSessions(merged);
          await saveLocalChatSessions(storageUserId, merged);

          if (!hasRestoredRef.current) {
            if (paramId && merged.some((s) => s.id === paramId)) {
              setActiveSessionId(paramId);
              hasRestoredRef.current = true;
            } else if (!paramId && rememberedId && merged.some((s) => s.id === rememberedId)) {
              setActiveSessionId(rememberedId);
              setSearchParams({ session: rememberedId }, { replace: true });
              hasRestoredRef.current = true;
            }
          }
        } catch {
          // Stay cleanly on locally saved chats when offline or server unavailable
        }
      }
    };

    void hydrateChats();

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storageUserId]);

  // Load messages immediately from IndexedDB when switching chats, then merge with server
  useEffect(() => {
    if (!activeSessionId || !storageUserId) {
      if (!activeSessionId) {
        setMessages([]);
      }
      return;
    }

    if (skipNextFetchRef.current === activeSessionId) {
      skipNextFetchRef.current = null;
      return;
    }

    let cancelled = false;
    setError(null);
    saveLastActiveChatId(storageUserId, activeSessionId);

    const loadConversation = async () => {
      let localMsgs: ChatMessage[] = [];
      try {
        localMsgs = await getLocalChatMessages(storageUserId, activeSessionId);
      } catch {
        localMsgs = [];
      }

      if (cancelled) return;

      if (localMsgs.length > 0) {
        setMessages(localMsgs);
        setLoadingMessages(false);
      } else {
        setMessages([]);
        setLoadingMessages(Boolean(typeof navigator !== 'undefined' && navigator.onLine));
      }

      if (typeof navigator !== 'undefined' && navigator.onLine) {
        try {
          const { data } = await api.get<{ session: ChatSession; messages: ChatMessage[] }>(
            `/chat/sessions/${encodeURIComponent(activeSessionId)}/messages`
          );
          if (cancelled) return;

          const merged = mergeChatMessages(localMsgs, data.messages || []);
          setMessages(merged);
          await saveLocalChatMessages(storageUserId, activeSessionId, merged);

          if (data.session) {
            const latestMsg = merged[merged.length - 1];
            const updatedSession: ChatSession = {
              id: activeSessionId,
              title: data.session.title,
              created_at: data.session.created_at,
              updated_at:
                latestMsg && latestMsg.created_at > data.session.updated_at
                  ? latestMsg.created_at
                  : data.session.updated_at,
              message_count: merged.length,
              last_message: latestMsg?.content ?? null,
            };
            await saveLocalChatSession(storageUserId, updatedSession);
            setSessions((prev) =>
              mergeChatSessions(prev, [updatedSession])
            );
          }
        } catch {
          // Server may have restarted or user is offline; keep local IndexedDB messages silently
        } finally {
          if (!cancelled) setLoadingMessages(false);
        }
      } else if (!cancelled) {
        setLoadingMessages(false);
      }
    };

    void loadConversation();

    return () => {
      cancelled = true;
    };
  }, [activeSessionId, storageUserId]);

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, streamingContent]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const handleSelectSession = (sessionId: string) => {
    if (isStreaming) {
      abortRef.current?.abort();
    }
    setActiveSessionId(sessionId);
    setSearchParams({ session: sessionId });
    if (storageUserId) {
      saveLastActiveChatId(storageUserId, sessionId);
    }
    setMobileHistoryOpen(false);
    setError(null);
  };

  const handleNewChat = () => {
    if (isStreaming) {
      abortRef.current?.abort();
    }
    setError(null);
    setActiveSessionId(null);
    setMessages([]);
    setStreamingContent('');
    setSearchParams({});
    setMobileHistoryOpen(false);
    if (storageUserId) {
      saveLastActiveChatId(storageUserId, null);
    }
    requestAnimationFrame(() => composerRef.current?.focus());
  };

  const handleRenameSubmit = async (id: string) => {
    const trimmed = editingTitle.trim().slice(0, 100);
    if (!trimmed) {
      setEditingId(null);
      return;
    }

    const now = new Date().toISOString();
    setSessions((prev) =>
      prev.map((s) => (s.id === id ? { ...s, title: trimmed, updated_at: now } : s))
    );
    setEditingId(null);

    if (storageUserId) {
      try {
        await renameLocalChatSession(storageUserId, id, trimmed);
      } catch {
        // ignore local rename failure
      }
    }

    if (typeof navigator !== 'undefined' && navigator.onLine) {
      try {
        await api.patch(`/chat/sessions/${encodeURIComponent(id)}`, { title: trimmed });
      } catch {
        // Keep local rename even if server restarted or returned 404
      }
    }
  };

  const handleDeleteSession = async (id: string) => {
    deletedSessionIdsRef.current.add(id);
    if (activeSessionId === id && isStreaming) {
      abortRef.current?.abort();
    }

    const remaining = sessions.filter((s) => s.id !== id);
    setSessions(remaining);

    if (activeSessionId === id) {
      const nextId = remaining[0]?.id ?? null;
      setActiveSessionId(nextId);
      if (nextId) {
        setSearchParams({ session: nextId });
        if (storageUserId) saveLastActiveChatId(storageUserId, nextId);
      } else {
        setSearchParams({});
        setMessages([]);
        if (storageUserId) saveLastActiveChatId(storageUserId, null);
      }
    }

    if (storageUserId) {
      try {
        await deleteLocalChatSession(storageUserId, id);
      } catch {
        // ignore local delete failure
      }
    }

    if (typeof navigator !== 'undefined' && navigator.onLine) {
      try {
        await api.delete(`/chat/sessions/${encodeURIComponent(id)}`);
      } catch {
        // Already removed locally; ignore 404/network error
      }
    }
  };

  const handleStopGeneration = () => {
    abortRef.current?.abort();
  };

  const persistAssistantMessage = async (
    sessionId: string,
    content: string,
    preferredId?: string | null,
    titleOverride?: string
  ) => {
    const trimmed = content.trim();
    if (!trimmed || deletedSessionIdsRef.current.has(sessionId)) return;

    const assistantMsg: ChatMessage = {
      id: preferredId || createChatId('msg'),
      role: 'assistant',
      content: trimmed,
      created_at: new Date().toISOString(),
    };

    if (activeSessionIdRef.current === sessionId) {
      setMessages((prev) => {
        if (prev.some((m) => m.id === assistantMsg.id)) return prev;
        return [...prev, assistantMsg];
      });
    }

    if (storageUserId) {
      try {
        const updatedSession = await appendLocalChatMessage(
          storageUserId,
          sessionId,
          assistantMsg,
          titleOverride ? { titleOverride } : undefined
        );
        if (!deletedSessionIdsRef.current.has(sessionId)) {
          setSessions((prev) => mergeChatSessions(prev, [updatedSession]));
        }
      } catch {
        // ignore storage error
      }
    }
  };

  const handleSend = async (customText?: string) => {
    const text = (customText ?? input).trim();
    if (!text || isStreaming) return;

    setError(null);
    if (!isOnline) {
      setError(
        'You are currently offline. You can browse and search all saved chats here, and reconnect to send new questions to Gemini.'
      );
      return;
    }

    const now = new Date().toISOString();
    const priorHistory = messages.map((m) => ({ role: m.role, content: m.content }));

    let targetSessionId = activeSessionId;
    let targetTitle: string;

    if (!targetSessionId) {
      targetSessionId = createChatId('chat');
      targetTitle = buildAutoChatTitle(text);
      const newSession: ChatSession = {
        id: targetSessionId,
        title: targetTitle,
        created_at: now,
        updated_at: now,
        message_count: 1,
        last_message: text,
      };

      skipNextFetchRef.current = targetSessionId;
      setActiveSessionId(targetSessionId);
      setSearchParams({ session: targetSessionId });
      setSessions((prev) => [newSession, ...prev.filter((s) => s.id !== targetSessionId)]);

      if (storageUserId) {
        saveLastActiveChatId(storageUserId, targetSessionId);
        try {
          await saveLocalChatSession(storageUserId, newSession);
        } catch {
          // ignore
        }
      }
    } else {
      const existing = sessions.find((s) => s.id === targetSessionId);
      targetTitle =
        existing && existing.title !== 'New Study Conversation'
          ? existing.title
          : buildAutoChatTitle(text);
    }

    setInput('');

    const tempUserId = `tmp_user_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const userMsg: ChatMessage = {
      id: tempUserId,
      role: 'user',
      content: text,
      created_at: now,
    };

    setMessages((prev) => [...prev, userMsg]);
    setIsStreaming(true);
    setStreamingContent('');

    if (storageUserId) {
      try {
        const updatedSession = await appendLocalChatMessage(storageUserId, targetSessionId, userMsg, {
          titleOverride: targetTitle,
        });
        setSessions((prev) => mergeChatSessions(prev, [updatedSession]));
      } catch {
        // ignore
      }
    }

    const controller = new AbortController();
    abortRef.current = controller;

    let accumulated = '';
    let finalized = false;

    const finalizeAssistant = async (preferredId?: string | null) => {
      if (finalized) return;
      finalized = true;
      const contentToSave = accumulated;
      setStreamingContent('');
      setIsStreaming(false);
      abortRef.current = null;
      if (contentToSave.trim().length > 0) {
        await persistAssistantMessage(targetSessionId, contentToSave, preferredId, targetTitle);
      }
    };

    await streamOnlineChat(
      targetSessionId,
      text,
      {
        onMeta: (meta) => {
          const resolvedTitle =
            meta.title && meta.title !== 'New Study Conversation' ? meta.title : targetTitle;
          targetTitle = resolvedTitle;

          if (meta.userMessageId && !deletedSessionIdsRef.current.has(targetSessionId)) {
            if (activeSessionIdRef.current === targetSessionId) {
              setMessages((prev) =>
                prev.map((m) => (m.id === tempUserId ? { ...m, id: meta.userMessageId } : m))
              );
            }
            if (storageUserId) {
              void replaceLocalMessageId(
                storageUserId,
                targetSessionId,
                tempUserId,
                meta.userMessageId,
                userMsg
              );
            }
          }

          setSessions((prev) =>
            prev
              .map((s) =>
                s.id === targetSessionId
                  ? { ...s, title: resolvedTitle, updated_at: new Date().toISOString() }
                  : s
              )
              .sort((a, b) => (b.updated_at || '').localeCompare(a.updated_at || ''))
          );
        },
        onChunk: (chunk) => {
          accumulated += chunk;
          setStreamingContent(accumulated);
        },
        onDone: (doneData) => {
          void finalizeAssistant(doneData.assistantMessageId);
        },
        onError: (errObj) => {
          setError(errObj.message);
          void finalizeAssistant(null);
        },
      },
      controller.signal,
      {
        history: priorHistory,
        title: targetTitle,
      }
    );
  };

  const handleCopyMessage = async (id: string, content: string) => {
    try {
      await navigator.clipboard.writeText(content);
      setCopiedMsgId(id);
      setTimeout(() => setCopiedMsgId(null), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const filteredSessions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return sessions;
    return sessions.filter((s) => {
      const titleMatch = s.title.toLowerCase().includes(q);
      const previewMatch = (s.last_message || '').toLowerCase().includes(q);
      return titleMatch || previewMatch;
    });
  }, [sessions, searchQuery]);

  const groupedSessions = useMemo(
    () => groupChatsByDate(filteredSessions),
    [filteredSessions]
  );

  const renderSidebarContent = () => (
    <>
      <div className="p-4 border-b border-slate-200 dark:border-slate-800/80 space-y-3 shrink-0">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleNewChat}
            className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-sm font-semibold text-white bg-gradient-to-r from-indigo-600 to-sky-600 hover:brightness-110 transition-all"
          >
            <Plus className="w-4 h-4" />
            <span>New Chat</span>
          </button>
          <button
            type="button"
            onClick={() => setMobileHistoryOpen(false)}
            className="md:hidden p-2 rounded-lg border border-slate-200 dark:border-slate-800 text-slate-500 hover:text-slate-900 dark:hover:text-white"
            aria-label="Close chat history"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="relative">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search saved chats..."
            className="w-full pl-8 pr-7 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#060B18] text-xs text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:outline-none focus:ring-1 focus:ring-sky-500"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="absolute right-2 top-1/2 -translate-y-1/2 p-0.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
              aria-label="Clear search"
            >
              <X className="w-3 h-3" />
            </button>
          )}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-2.5 space-y-4">
        {loadingSessions ? (
          <div className="space-y-2 p-2">
            {[1, 2, 3].map((i) => (
              <div
                key={i}
                className="h-12 rounded-lg bg-slate-200/70 dark:bg-slate-800/60 animate-pulse"
              />
            ))}
          </div>
        ) : groupedSessions.length === 0 ? (
          <p className="text-xs text-slate-500 text-center py-8 px-4">
            {searchQuery.trim()
              ? 'No chats match your search.'
              : 'No saved chats yet. Send a message to start your conversation history.'}
          </p>
        ) : (
          groupedSessions.map((group) => (
            <div key={group.label} className="space-y-1">
              <p className="px-3 pt-1 pb-0.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                {group.label}
              </p>
              {group.sessions.map((session) => {
                const isActive = session.id === activeSessionId;
                const isEditing = editingId === session.id;
                const preview = stripPreviewMarkdown(session.last_message);
                return (
                  <div
                    key={session.id}
                    className={`group rounded-lg px-3 py-2.5 transition-colors cursor-pointer ${
                      isActive
                        ? 'bg-indigo-600/10 dark:bg-indigo-500/15 text-indigo-700 dark:text-sky-300'
                        : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/60'
                    }`}
                    onClick={() => {
                      if (!isEditing) {
                        handleSelectSession(session.id);
                      }
                    }}
                  >
                    {isEditing ? (
                      <div
                        className="flex items-center gap-1"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <input
                          type="text"
                          value={editingTitle}
                          onChange={(e) => setEditingTitle(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') void handleRenameSubmit(session.id);
                            if (e.key === 'Escape') setEditingId(null);
                          }}
                          autoFocus
                          className="flex-1 min-w-0 px-2 py-1 text-xs rounded border border-sky-500 bg-white dark:bg-[#060B18] text-slate-900 dark:text-white"
                        />
                        <button
                          type="button"
                          onClick={() => void handleRenameSubmit(session.id)}
                          className="p-1 text-teal-500 hover:text-teal-400"
                          aria-label="Save title"
                        >
                          <Check className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingId(null)}
                          className="p-1 text-slate-400 hover:text-slate-200"
                          aria-label="Cancel rename"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ) : (
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-medium truncate">{session.title}</p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                            {preview || new Date(session.updated_at).toLocaleDateString()}
                          </p>
                        </div>
                        <div
                          className={`flex items-center gap-0.5 transition-opacity shrink-0 mt-0.5 ${
                            isActive ? 'opacity-100' : 'opacity-0 group-hover:opacity-100 focus-within:opacity-100'
                          }`}
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            type="button"
                            onClick={() => {
                              setEditingId(session.id);
                              setEditingTitle(session.title);
                            }}
                            className="p-1 rounded hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-500 dark:text-slate-400"
                            title="Rename chat"
                            aria-label="Rename chat"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDeleteSession(session.id)}
                            className="p-1 rounded hover:bg-rose-500/15 text-slate-500 hover:text-rose-500"
                            title="Delete chat"
                            aria-label="Delete chat"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          ))
        )}
      </div>

      <div className="px-4 py-2.5 border-t border-slate-200 dark:border-slate-800/80 text-[11px] text-slate-500 dark:text-slate-400 shrink-0">
        {sessions.length > 0
          ? `${sessions.length} saved conversation${sessions.length === 1 ? '' : 's'} · Available offline`
          : 'Chats save automatically on this device'}
      </div>
    </>
  );

  return (
    <div className="h-[calc(100vh-4rem)] flex overflow-hidden relative">
      {/* Desktop Conversation History Sidebar */}
      <aside className="hidden md:flex md:flex-col w-72 border-r border-slate-200 dark:border-slate-800/80 bg-white dark:bg-[#091022] shrink-0">
        {renderSidebarContent()}
      </aside>

      {/* Mobile Conversation History Drawer */}
      {mobileHistoryOpen && (
        <div className="md:hidden fixed inset-0 z-50 flex">
          <div
            className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs"
            onClick={() => setMobileHistoryOpen(false)}
          />
          <aside className="relative z-10 flex flex-col w-80 max-w-[85vw] h-full border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-[#091022] shadow-2xl">
            {renderSidebarContent()}
          </aside>
        </div>
      )}

      {/* Main Conversation Viewport */}
      <div className="flex-1 flex flex-col min-w-0 bg-slate-50 dark:bg-[#060B18]">
        {/* Mode Distinction Strip */}
        <div className="px-4 sm:px-6 py-2.5 border-b border-slate-200 dark:border-slate-800/80 bg-white/80 dark:bg-[#0B1326]/80 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2 text-slate-700 dark:text-slate-300">
            <button
              type="button"
              onClick={() => setMobileHistoryOpen(true)}
              className="md:hidden inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#060B18] font-medium text-slate-700 dark:text-slate-200"
              aria-label="Open saved chats"
            >
              <History className="w-3.5 h-3.5" />
              <span>Chats</span>
            </button>
            <Globe className="w-4 h-4 text-sky-500 shrink-0 hidden sm:block" />
            <span className="font-semibold text-slate-900 dark:text-white">Online AI Chat</span>
            <span className="text-slate-400 hidden sm:inline">·</span>
            <span className="text-slate-500 dark:text-slate-400 hidden sm:inline">
              {isOnline
                ? 'Powered by Google Gemini (History saved automatically)'
                : 'Offline — Reading saved chat history'}
            </span>
          </div>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={handleNewChat}
              className="md:hidden inline-flex items-center gap-1 font-semibold text-sky-500"
            >
              <Plus className="w-3.5 h-3.5" />
              New
            </button>
            <Link
              to="/pdfs"
              className="inline-flex items-center gap-1.5 text-teal-600 dark:text-teal-400 hover:underline whitespace-nowrap"
            >
              <WifiOff className="w-3.5 h-3.5" />
              <span>Offline PDF Study</span>
            </Link>
          </div>
        </div>

        {/* Messages Area */}
        <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-6">
          <div className="max-w-3xl mx-auto space-y-6">
            {!isOnline && (
              <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-800 dark:text-amber-200 flex items-center gap-2">
                <WifiOff className="w-3.5 h-3.5 shrink-0" />
                <span>
                  You are offline. All previous chats remain readable and searchable; reconnect to send new prompts.
                </span>
              </div>
            )}

            {loadingMessages ? (
              <div className="space-y-4">
                {[1, 2].map((i) => (
                  <div
                    key={i}
                    className="h-24 rounded-2xl bg-slate-200/70 dark:bg-slate-800/60 animate-pulse"
                  />
                ))}
              </div>
            ) : messages.length === 0 && !isStreaming ? (
              <div className="py-12 text-center space-y-6">
                <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-indigo-600 to-sky-500 text-white flex items-center justify-center mx-auto shadow-lg shadow-indigo-950/30">
                  <MessageSquare className="w-6 h-6" />
                </div>
                <div>
                  <h2 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
                    What would you like to learn today?
                  </h2>
                  <p className="mt-2 text-sm text-slate-500 dark:text-slate-400 max-w-lg mx-auto">
                    Ask general study questions, request worked derivations, debug code, or compare
                    academic concepts. Every conversation is saved automatically like ChatGPT.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-left pt-2">
                  {STARTER_PROMPTS.map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() => void handleSend(prompt)}
                      className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1326] hover:border-sky-500/60 p-4 text-xs sm:text-sm text-slate-700 dark:text-slate-200 transition-colors leading-relaxed"
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <>
                {messages.map((msg) => (
                  <div
                    key={msg.id}
                    className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
                  >
                    <div
                      className={`max-w-[92%] sm:max-w-[85%] rounded-2xl px-5 py-4 ${
                        msg.role === 'user'
                          ? 'bg-gradient-to-r from-indigo-600 to-sky-600 text-white'
                          : 'border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1326] text-slate-900 dark:text-slate-100'
                      }`}
                    >
                      {msg.role === 'user' ? (
                        <p className="text-[15px] leading-relaxed whitespace-pre-wrap">
                          {msg.content}
                        </p>
                      ) : (
                        <div>
                          <MarkdownRenderer content={msg.content} />
                          <div className="mt-3 pt-2.5 border-t border-slate-100 dark:border-slate-800/80 flex items-center justify-between text-xs text-slate-400">
                            <span>EduSync Online Tutor</span>
                            <button
                              type="button"
                              onClick={() => void handleCopyMessage(msg.id, msg.content)}
                              className="inline-flex items-center gap-1.5 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white transition-colors"
                            >
                              {copiedMsgId === msg.id ? (
                                <>
                                  <Check className="w-3.5 h-3.5 text-teal-400" />
                                  <span>Copied</span>
                                </>
                              ) : (
                                <>
                                  <Copy className="w-3.5 h-3.5" />
                                  <span>Copy response</span>
                                </>
                              )}
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                ))}

                {/* Active Streaming Response or Thinking Indicator */}
                {isStreaming && (
                  <div className="flex justify-start">
                    <div className="max-w-[92%] sm:max-w-[85%] rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1326] px-5 py-4">
                      {streamingContent ? (
                        <MarkdownRenderer content={streamingContent} />
                      ) : (
                        <div className="flex items-center gap-3 text-sm text-sky-600 dark:text-sky-400">
                          <Loader2 className="w-4 h-4 animate-spin" />
                          <span>EduSync is thinking...</span>
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </>
            )}

            {error && (
              <div
                role="alert"
                className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-4 text-sm text-rose-700 dark:text-rose-200 flex items-start gap-3"
              >
                <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                <div className="flex-1">
                  <p>{error}</p>
                  <Link
                    to="/pdfs"
                    className="inline-block mt-2 text-xs font-semibold text-teal-600 dark:text-teal-300 underline"
                  >
                    Switch to Offline PDF Study (works without internet)
                  </Link>
                </div>
              </div>
            )}
            <div ref={scrollEndRef} />
          </div>
        </div>

        {/* Input Composer */}
        <div className="border-t border-slate-200 dark:border-slate-800/80 bg-white dark:bg-[#091022] px-4 sm:px-6 py-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleSend();
            }}
            className="max-w-3xl mx-auto flex items-end gap-3"
          >
            <textarea
              ref={composerRef}
              rows={1}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  void handleSend();
                }
              }}
              placeholder={
                isOnline
                  ? 'Ask any educational question... (Enter to send, Shift+Enter for new line)'
                  : 'Offline — saved chats are readable; reconnect to ask new questions'
              }
              disabled={isStreaming}
              className="flex-1 resize-none rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#060B18] px-4 py-3 text-sm text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500/60 max-h-36"
            />
            {isStreaming ? (
              <button
                type="button"
                onClick={handleStopGeneration}
                className="inline-flex items-center gap-2 px-4 py-3 rounded-xl text-sm font-semibold text-white bg-rose-600 hover:bg-rose-500 transition-colors whitespace-nowrap shrink-0"
              >
                <Square className="w-4 h-4 fill-current" />
                <span>Stop</span>
              </button>
            ) : (
              <button
                type="submit"
                disabled={!input.trim() || !isOnline}
                className="inline-flex items-center gap-2 px-4 py-3 rounded-xl text-sm font-semibold text-white bg-gradient-to-r from-indigo-600 to-sky-600 hover:brightness-110 disabled:opacity-50 transition-all whitespace-nowrap shrink-0"
              >
                <Send className="w-4 h-4" />
                <span className="hidden sm:inline">Send</span>
              </button>
            )}
          </form>
        </div>
      </div>
    </div>
  );
}
