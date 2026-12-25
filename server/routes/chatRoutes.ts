import crypto from 'crypto';
import { Router } from 'express';
import { db, logActivity } from '../db/database.ts';
import { requireAuth, type AuthedRequest } from '../middleware/auth.ts';
import {
  classifyOnlineAiError,
  streamOnlineChatResponse,
  type ChatTurn,
} from '../services/onlineAiService.ts';

export const chatRouter = Router();
chatRouter.use(requireAuth);

// List all chat sessions for current student
chatRouter.get('/sessions', (req: AuthedRequest, res) => {
  try {
    const userId = req.user!.id;
    const sessions = db
      .prepare(
        `SELECT s.id, s.title, s.created_at, s.updated_at,
                (SELECT COUNT(*) FROM chat_messages m WHERE m.session_id = s.id) as message_count,
                (SELECT content FROM chat_messages m WHERE m.session_id = s.id ORDER BY m.created_at DESC LIMIT 1) as last_message
         FROM chat_sessions s
         WHERE s.user_id = ?
         ORDER BY s.updated_at DESC`
      )
      .all(userId);
    res.json({ sessions });
  } catch (err) {
    console.error('List chat sessions error:', err);
    res.status(500).json({ error: 'Failed to load chat history.' });
  }
});

// Create a new chat session
chatRouter.post('/sessions', (req: AuthedRequest, res) => {
  try {
    const userId = req.user!.id;
    const rawTitle = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
    const title = rawTitle ? rawTitle.slice(0, 100) : 'New Study Conversation';
    const id = `chat_${crypto.randomUUID()}`;
    const now = new Date().toISOString();

    db.prepare(
      `INSERT INTO chat_sessions (id, user_id, title, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?)`
    ).run(id, userId, title, now, now);

    res.status(201).json({
      session: { id, title, created_at: now, updated_at: now, message_count: 0, last_message: null },
    });
  } catch (err) {
    console.error('Create chat session error:', err);
    res.status(500).json({ error: 'Could not create new chat session.' });
  }
});

// Rename a chat session
chatRouter.patch('/sessions/:id', (req: AuthedRequest, res) => {
  try {
    const userId = req.user!.id;
    const sessionId = req.params.id;
    const title = typeof req.body?.title === 'string' ? req.body.title.trim().slice(0, 100) : '';
    if (!title) {
      res.status(400).json({ error: 'Chat title cannot be empty.' });
      return;
    }

    const result = db
      .prepare(`UPDATE chat_sessions SET title = ?, updated_at = ? WHERE id = ? AND user_id = ?`)
      .run(title, new Date().toISOString(), sessionId, userId);

    if (result.changes === 0) {
      res.status(404).json({ error: 'Chat session not found.' });
      return;
    }
    res.json({ success: true, id: sessionId, title });
  } catch (err) {
    console.error('Rename chat session error:', err);
    res.status(500).json({ error: 'Failed to rename chat.' });
  }
});

// Delete a chat session
chatRouter.delete('/sessions/:id', (req: AuthedRequest, res) => {
  try {
    const userId = req.user!.id;
    const sessionId = req.params.id;
    const result = db
      .prepare(`DELETE FROM chat_sessions WHERE id = ? AND user_id = ?`)
      .run(sessionId, userId);

    if (result.changes === 0) {
      res.status(404).json({ error: 'Chat session not found.' });
      return;
    }
    res.json({ success: true });
  } catch (err) {
    console.error('Delete chat session error:', err);
    res.status(500).json({ error: 'Failed to delete chat.' });
  }
});

// Get messages for a chat session
chatRouter.get('/sessions/:id/messages', (req: AuthedRequest, res) => {
  try {
    const userId = req.user!.id;
    const sessionId = req.params.id;

    const session = db
      .prepare(`SELECT id, title, created_at, updated_at FROM chat_sessions WHERE id = ? AND user_id = ?`)
      .get(sessionId, userId);

    if (!session) {
      res.status(404).json({ error: 'Chat session not found.' });
      return;
    }

    const messages = db
      .prepare(
        `SELECT id, role, content, created_at
         FROM chat_messages
         WHERE session_id = ? AND user_id = ?
         ORDER BY created_at ASC`
      )
      .all(sessionId, userId);

    res.json({ session, messages });
  } catch (err) {
    console.error('Fetch chat messages error:', err);
    res.status(500).json({ error: 'Failed to fetch messages.' });
  }
});

const SAFE_SESSION_ID = /^[a-zA-Z0-9_-]{3,120}$/;
const MAX_CLIENT_HISTORY_TURNS = 24;
const MAX_TURN_CONTENT_LENGTH = 12000;

function sanitizeClientHistory(raw: unknown): ChatTurn[] {
  if (!Array.isArray(raw)) return [];
  const turns: ChatTurn[] = [];
  for (const item of raw.slice(-MAX_CLIENT_HISTORY_TURNS)) {
    if (!item || typeof item !== 'object') continue;
    const role = (item as { role?: unknown }).role;
    const content = (item as { content?: unknown }).content;
    if ((role !== 'user' && role !== 'assistant') || typeof content !== 'string') continue;
    const trimmed = content.trim();
    if (!trimmed) continue;
    turns.push({ role, content: trimmed.slice(0, MAX_TURN_CONTENT_LENGTH) });
  }
  return turns;
}

// Stream an Online AI Chat response (SSE) with full conversation history & stop support
chatRouter.post('/sessions/:id/stream', async (req: AuthedRequest, res) => {
  const userId = req.user!.id;
  const sessionId = typeof req.params.id === 'string' ? req.params.id.trim() : '';
  const prompt = typeof req.body?.message === 'string' ? req.body.message.trim() : '';
  const rawTitle = typeof req.body?.title === 'string' ? req.body.title.trim().slice(0, 100) : '';
  const clientHistory = sanitizeClientHistory(req.body?.history);

  if (!SAFE_SESSION_ID.test(sessionId)) {
    res.status(400).json({ error: 'Invalid chat session identifier.' });
    return;
  }

  if (!prompt) {
    res.status(400).json({ error: 'Message cannot be empty.' });
    return;
  }

  const now = new Date().toISOString();
  const existingSession = db
    .prepare(`SELECT id, user_id, title FROM chat_sessions WHERE id = ?`)
    .get(sessionId) as { id: string; user_id: string; title: string } | undefined;

  if (existingSession && existingSession.user_id !== userId) {
    res.status(404).json({ error: 'Chat session not found.' });
    return;
  }

  let sessionTitle: string;
  if (!existingSession) {
    sessionTitle = rawTitle || (prompt.length > 52 ? `${prompt.slice(0, 52).trim()}...` : prompt);
    db.prepare(
      `INSERT INTO chat_sessions (id, user_id, title, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?)`
    ).run(sessionId, userId, sessionTitle, now, now);
  } else {
    sessionTitle = existingSession.title;
  }

  // Save user message first
  const userMsgId = `msg_${crypto.randomUUID()}`;
  db.prepare(
    `INSERT INTO chat_messages (id, session_id, user_id, role, content, created_at)
     VALUES (?, ?, ?, 'user', ?, ?)`
  ).run(userMsgId, sessionId, userId, prompt, now);

  // Auto-title conversation on first user prompt
  let updatedTitle = sessionTitle;
  if (sessionTitle === 'New Study Conversation') {
    updatedTitle = rawTitle || (prompt.length > 52 ? `${prompt.slice(0, 52).trim()}...` : prompt);
    db.prepare(`UPDATE chat_sessions SET title = ?, updated_at = ? WHERE id = ? AND user_id = ?`).run(
      updatedTitle,
      now,
      sessionId,
      userId
    );
  } else {
    db.prepare(`UPDATE chat_sessions SET updated_at = ? WHERE id = ? AND user_id = ?`).run(
      now,
      sessionId,
      userId
    );
  }

  // Load history for multi-turn context; prefer client history if server DB lost earlier turns
  const dbHistoryRows = db
    .prepare(
      `SELECT role, content FROM chat_messages WHERE session_id = ? AND user_id = ? ORDER BY created_at ASC`
    )
    .all(sessionId, userId) as ChatTurn[];

  let historyForAi: ChatTurn[] = dbHistoryRows;
  if (clientHistory.length >= dbHistoryRows.length) {
    const lastTurn = clientHistory[clientHistory.length - 1];
    if (lastTurn && lastTurn.role === 'user' && lastTurn.content === prompt) {
      historyForAi = clientHistory;
    } else {
      historyForAi = [...clientHistory, { role: 'user', content: prompt }];
    }
  }

  // Set up SSE headers
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders();

  const sendEvent = (event: string, data: Record<string, unknown>) => {
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  };

  sendEvent('meta', { userMessageId: userMsgId, title: updatedTitle });

  const abortController = new AbortController();
  res.on('close', () => {
    if (!res.writableEnded) {
      abortController.abort();
    }
  });

  let assistantText = '';

  try {
    assistantText = await streamOnlineChatResponse(
      historyForAi,
      (chunkText) => {
        sendEvent('chunk', { text: chunkText });
      },
      abortController.signal
    );

    if (assistantText.trim().length > 0) {
      const assistantMsgId = `msg_${crypto.randomUUID()}`;
      const doneTime = new Date().toISOString();
      db.prepare(
        `INSERT INTO chat_messages (id, session_id, user_id, role, content, created_at)
         VALUES (?, ?, ?, 'assistant', ?, ?)`
      ).run(assistantMsgId, sessionId, userId, assistantText, doneTime);

      db.prepare(`UPDATE chat_sessions SET updated_at = ? WHERE id = ?`).run(doneTime, sessionId);
      logActivity(userId, 'online_chat', `Asked AI Tutor: ${updatedTitle}`);

      sendEvent('done', {
        assistantMessageId: assistantMsgId,
        stopped: abortController.signal.aborted,
      });
    } else {
      sendEvent('done', { assistantMessageId: null, stopped: true });
    }
  } catch (err) {
    const classified = classifyOnlineAiError(err);
    sendEvent('error', {
      code: classified.code,
      message: classified.message,
    });
  } finally {
    res.end();
  }
});
