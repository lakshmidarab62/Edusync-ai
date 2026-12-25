import crypto from 'crypto';
import { Router } from 'express';
import { db, logActivity } from '../db/database.ts';
import { requireAuth, type AuthedRequest } from '../middleware/auth.ts';
import { isOnlineAiConfigured, getOnlineChatEngineName } from '../services/onlineAiService.ts';

export const studyRouter = Router();
studyRouter.use(requireAuth);

// ==================== AI & SYSTEM STATUS ====================
studyRouter.get('/status', (_req: AuthedRequest, res) => {
  const onlineConfigured = isOnlineAiConfigured();

  res.json({
    onlineChat: {
      available: onlineConfigured,
      engine: getOnlineChatEngineName(),
      mode: 'online',
      note: onlineConfigured
        ? 'Connected via server-side Gemini API for fast streaming academic Q&A.'
        : 'Online AI key not configured yet. Offline PDF study remains fully functional.',
    },
    offlinePdf: {
      available: true,
      mode: 'offline',
      extractionEngine: 'Mozilla PDF.js (pdfjs-dist) — Local Pure JS',
      nlpEngine: 'Built-in Offline NLP (TF-IDF + TextRank) & Local BM25 RAG',
      activeEngine: 'Local PDF.js + Built-in Offline NLP & BM25 RAG',
      privacyGuarantee: 'Student PDFs stay 100% local in SQLite and are never sent to online AI APIs.',
    },
  });
});

// ==================== QUIZZES & ANALYSIS ====================
studyRouter.get('/quizzes', (req: AuthedRequest, res) => {
  try {
    const userId = req.user!.id;
    const quizzes = db
      .prepare(
        `SELECT q.id, q.pdf_id, p.title as pdf_title, q.title, q.difficulty, q.question_count,
                q.engine_used, q.created_at,
                (SELECT COUNT(*) FROM quiz_attempts a WHERE a.quiz_id = q.id) as attempt_count,
                (SELECT MAX(percentage) FROM quiz_attempts a WHERE a.quiz_id = q.id) as best_score,
                (SELECT percentage FROM quiz_attempts a WHERE a.quiz_id = q.id ORDER BY a.created_at DESC LIMIT 1) as latest_score
         FROM quizzes q
         JOIN pdfs p ON p.id = q.pdf_id
         WHERE q.user_id = ?
         ORDER BY q.created_at DESC`
      )
      .all(userId);

    const recentAttempts = db
      .prepare(
        `SELECT a.id, a.quiz_id, a.pdf_id, q.title as quiz_title, p.title as pdf_title,
                a.score, a.total_questions, a.percentage, a.topic_breakdown_json,
                a.weak_topics_json, a.time_spent_seconds, a.created_at
         FROM quiz_attempts a
         JOIN quizzes q ON q.id = a.quiz_id
         JOIN pdfs p ON p.id = a.pdf_id
         WHERE a.user_id = ?
         ORDER BY a.created_at DESC LIMIT 20`
      )
      .all(userId) as Array<Record<string, unknown>>;

    res.json({
      quizzes,
      attempts: recentAttempts.map((a) => ({
        ...a,
        topicBreakdown: JSON.parse(String(a.topic_breakdown_json || '[]')),
        weakTopics: JSON.parse(String(a.weak_topics_json || '[]')),
      })),
    });
  } catch (err) {
    console.error('List quizzes error:', err);
    res.status(500).json({ error: 'Failed to load quizzes.' });
  }
});

studyRouter.get('/quizzes/:id', (req: AuthedRequest, res) => {
  try {
    const userId = req.user!.id;
    const quizId = req.params.id;
    const quiz = db
      .prepare(
        `SELECT q.id, q.pdf_id, p.title as pdf_title, q.title, q.difficulty, q.question_count,
                q.engine_used, q.created_at
         FROM quizzes q
         JOIN pdfs p ON p.id = q.pdf_id
         WHERE q.id = ? AND q.user_id = ?`
      )
      .get(quizId, userId);

    if (!quiz) {
      res.status(404).json({ error: 'Quiz not found.' });
      return;
    }

    const questions = db
      .prepare(
        `SELECT id, question_index, question_text, options_json, correct_index, explanation, topic, source_page
         FROM quiz_questions WHERE quiz_id = ? ORDER BY question_index ASC`
      )
      .all(quizId) as Array<Record<string, unknown>>;

    res.json({
      quiz: {
        ...quiz,
        questions: questions.map((q) => ({
          id: q.id,
          questionIndex: q.question_index,
          questionText: q.question_text,
          options: JSON.parse(String(q.options_json)),
          correctIndex: q.correct_index,
          explanation: q.explanation,
          topic: q.topic,
          sourcePage: q.source_page,
        })),
      },
    });
  } catch (err) {
    console.error('Get quiz error:', err);
    res.status(500).json({ error: 'Could not load quiz questions.' });
  }
});

studyRouter.post('/quizzes/:id/submit', (req: AuthedRequest, res) => {
  try {
    const userId = req.user!.id;
    const quizId = req.params.id;
    const answersMap = req.body?.answers as Record<string, number> | undefined;
    const timeSpentSeconds = Math.max(1, Math.min(7200, Number(req.body?.timeSpentSeconds) || 30));

    if (!answersMap || typeof answersMap !== 'object') {
      res.status(400).json({ error: 'Please submit your quiz answers.' });
      return;
    }

    const quiz = db
      .prepare(`SELECT id, pdf_id, title FROM quizzes WHERE id = ? AND user_id = ?`)
      .get(quizId, userId) as { id: string; pdf_id: string; title: string } | undefined;

    if (!quiz) {
      res.status(404).json({ error: 'Quiz not found.' });
      return;
    }

    const questions = db
      .prepare(
        `SELECT id, question_text, options_json, correct_index, explanation, topic, source_page
         FROM quiz_questions WHERE quiz_id = ? ORDER BY question_index ASC`
      )
      .all(quizId) as Array<{
      id: string;
      question_text: string;
      options_json: string;
      correct_index: number;
      explanation: string;
      topic: string;
      source_page: number;
    }>;

    let score = 0;
    const topicStats = new Map<string, { correct: number; total: number }>();
    const detailedResults = questions.map((q) => {
      const selectedIndex = typeof answersMap[q.id] === 'number' ? answersMap[q.id] : -1;
      const isCorrect = selectedIndex === q.correct_index;
      if (isCorrect) score++;

      const stat = topicStats.get(q.topic) || { correct: 0, total: 0 };
      stat.total += 1;
      if (isCorrect) stat.correct += 1;
      topicStats.set(q.topic, stat);

      return {
        questionId: q.id,
        questionText: q.question_text,
        options: JSON.parse(q.options_json) as string[],
        selectedIndex,
        correctIndex: q.correct_index,
        isCorrect,
        explanation: q.explanation,
        topic: q.topic,
        sourcePage: q.source_page,
      };
    });

    const total = Math.max(1, questions.length);
    const percentage = Math.round((score / total) * 100);

    const topicBreakdown = Array.from(topicStats.entries()).map(([topic, s]) => ({
      topic,
      correct: s.correct,
      total: s.total,
      accuracy: Math.round((s.correct / s.total) * 100),
    }));

    const weakTopics = topicBreakdown
      .filter((t) => t.accuracy < 75)
      .sort((a, b) => a.accuracy - b.accuracy)
      .map((t) => t.topic);

    const attemptId = `att_${crypto.randomUUID()}`;
    const now = new Date().toISOString();

    db.prepare(
      `INSERT INTO quiz_attempts (id, user_id, quiz_id, pdf_id, score, total_questions, percentage, answers_json, topic_breakdown_json, weak_topics_json, time_spent_seconds, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      attemptId,
      userId,
      quizId,
      quiz.pdf_id,
      score,
      total,
      percentage,
      JSON.stringify(detailedResults),
      JSON.stringify(topicBreakdown),
      JSON.stringify(weakTopics),
      timeSpentSeconds,
      now
    );

    logActivity(userId, 'quiz_completed', `Scored ${percentage}% on ${quiz.title}`, {
      quizId,
      percentage,
    });

    res.status(201).json({
      attempt: {
        id: attemptId,
        quizId,
        score,
        totalQuestions: total,
        percentage,
        timeSpentSeconds,
        topicBreakdown,
        weakTopics,
        results: detailedResults,
        recommendation:
          weakTopics.length > 0
            ? `Focus your next review session on ${weakTopics.join(', ')} using your offline PDF highlights and flashcards.`
            : 'Excellent mastery across all tested topics! Try increasing difficulty or reviewing spaced-repetition flashcards.',
        createdAt: now,
      },
    });
  } catch (err) {
    console.error('Submit quiz error:', err);
    res.status(500).json({ error: 'Could not grade quiz submission.' });
  }
});

studyRouter.delete('/quizzes/:id', (req: AuthedRequest, res) => {
  try {
    const userId = req.user!.id;
    const result = db
      .prepare(`DELETE FROM quizzes WHERE id = ? AND user_id = ?`)
      .run(req.params.id, userId);
    if (result.changes === 0) {
      res.status(404).json({ error: 'Quiz not found.' });
      return;
    }
    res.json({ success: true });
  } catch (err) {
    console.error('Delete quiz error:', err);
    res.status(500).json({ error: 'Failed to delete quiz.' });
  }
});

// ==================== FLASHCARDS ====================
studyRouter.get('/flashcards', (req: AuthedRequest, res) => {
  try {
    const userId = req.user!.id;
    const pdfId = typeof req.query.pdfId === 'string' ? req.query.pdfId : null;

    const flashcards = pdfId
      ? db
          .prepare(
            `SELECT f.id, f.pdf_id, COALESCE(p.title, 'Custom Deck') as pdf_title,
                    f.topic, f.front, f.back, f.source_page, f.confidence_level,
                    f.review_count, f.last_reviewed_at, f.created_at
             FROM flashcards f
             LEFT JOIN pdfs p ON p.id = f.pdf_id
             WHERE f.user_id = ? AND f.pdf_id = ?
             ORDER BY f.confidence_level ASC, f.created_at DESC`
          )
          .all(userId, pdfId)
      : db
          .prepare(
            `SELECT f.id, f.pdf_id, COALESCE(p.title, 'Custom Deck') as pdf_title,
                    f.topic, f.front, f.back, f.source_page, f.confidence_level,
                    f.review_count, f.last_reviewed_at, f.created_at
             FROM flashcards f
             LEFT JOIN pdfs p ON p.id = f.pdf_id
             WHERE f.user_id = ?
             ORDER BY f.confidence_level ASC, f.created_at DESC`
          )
          .all(userId);

    res.json({ flashcards });
  } catch (err) {
    console.error('List flashcards error:', err);
    res.status(500).json({ error: 'Failed to load flashcards.' });
  }
});

studyRouter.post('/flashcards', (req: AuthedRequest, res) => {
  try {
    const userId = req.user!.id;
    const front = typeof req.body?.front === 'string' ? req.body.front.trim() : '';
    const back = typeof req.body?.back === 'string' ? req.body.back.trim() : '';
    const topic =
      typeof req.body?.topic === 'string' && req.body.topic.trim()
        ? req.body.topic.trim().slice(0, 80)
        : 'General Study';
    const pdfId = typeof req.body?.pdfId === 'string' && req.body.pdfId ? req.body.pdfId : null;

    if (!front || !back) {
      res.status(400).json({ error: 'Both front question and back answer are required.' });
      return;
    }

    if (pdfId) {
      const ownsPdf = db
        .prepare(`SELECT id FROM pdfs WHERE id = ? AND user_id = ?`)
        .get(pdfId, userId);
      if (!ownsPdf) {
        res.status(404).json({ error: 'Referenced PDF not found.' });
        return;
      }
    }

    const id = `fc_${crypto.randomUUID()}`;
    const now = new Date().toISOString();

    db.prepare(
      `INSERT INTO flashcards (id, user_id, pdf_id, topic, front, back, source_page, confidence_level, review_count, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 1, 0, 0, ?)`
    ).run(id, userId, pdfId, topic, front.slice(0, 500), back.slice(0, 1200), now);

    res.status(201).json({
      flashcard: {
        id,
        pdf_id: pdfId,
        pdf_title: 'Custom Deck',
        topic,
        front: front.slice(0, 500),
        back: back.slice(0, 1200),
        source_page: 1,
        confidence_level: 0,
        review_count: 0,
        last_reviewed_at: null,
        created_at: now,
      },
    });
  } catch (err) {
    console.error('Create flashcard error:', err);
    res.status(500).json({ error: 'Could not save flashcard.' });
  }
});

studyRouter.patch('/flashcards/:id/review', (req: AuthedRequest, res) => {
  try {
    const userId = req.user!.id;
    const cardId = req.params.id;
    const confidence = Number(req.body?.confidence);
    if (!Number.isInteger(confidence) || confidence < 1 || confidence > 3) {
      res.status(400).json({ error: 'Confidence rating must be 1 (Again), 2 (Good), or 3 (Mastered).' });
      return;
    }

    const now = new Date().toISOString();
    const result = db
      .prepare(
        `UPDATE flashcards
         SET confidence_level = ?, review_count = review_count + 1, last_reviewed_at = ?
         WHERE id = ? AND user_id = ?`
      )
      .run(confidence, now, cardId, userId);

    if (result.changes === 0) {
      res.status(404).json({ error: 'Flashcard not found.' });
      return;
    }

    logActivity(userId, 'flashcard_reviewed', 'Reviewed flashcard');
    res.json({ success: true, confidence_level: confidence, last_reviewed_at: now });
  } catch (err) {
    console.error('Review flashcard error:', err);
    res.status(500).json({ error: 'Could not update flashcard progress.' });
  }
});

studyRouter.delete('/flashcards/:id', (req: AuthedRequest, res) => {
  try {
    const userId = req.user!.id;
    const result = db
      .prepare(`DELETE FROM flashcards WHERE id = ? AND user_id = ?`)
      .run(req.params.id, userId);
    if (result.changes === 0) {
      res.status(404).json({ error: 'Flashcard not found.' });
      return;
    }
    res.json({ success: true });
  } catch (err) {
    console.error('Delete flashcard error:', err);
    res.status(500).json({ error: 'Could not delete flashcard.' });
  }
});

// ==================== STUDY PLANNER TASKS ====================
studyRouter.get('/tasks', (req: AuthedRequest, res) => {
  try {
    const userId = req.user!.id;
    const tasks = db
      .prepare(
        `SELECT t.id, t.pdf_id, p.title as pdf_title, t.title, t.subject, t.due_date,
                t.priority, t.status, t.duration_minutes, t.notes, t.created_at
         FROM study_tasks t
         LEFT JOIN pdfs p ON p.id = t.pdf_id
         WHERE t.user_id = ?
         ORDER BY
           CASE t.status WHEN 'completed' THEN 2 ELSE 1 END ASC,
           CASE t.priority WHEN 'high' THEN 1 WHEN 'medium' THEN 2 ELSE 3 END ASC,
           t.due_date ASC,
           t.created_at DESC`
      )
      .all(userId);
    res.json({ tasks });
  } catch (err) {
    console.error('List tasks error:', err);
    res.status(500).json({ error: 'Failed to load study planner tasks.' });
  }
});

studyRouter.post('/tasks', (req: AuthedRequest, res) => {
  try {
    const userId = req.user!.id;
    const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
    const subject =
      typeof req.body?.subject === 'string' && req.body.subject.trim()
        ? req.body.subject.trim().slice(0, 60)
        : 'General Study';
    const dueDate =
      typeof req.body?.due_date === 'string' && req.body.due_date.trim()
        ? req.body.due_date.trim().slice(0, 30)
        : null;
    const priority =
      req.body?.priority === 'high' || req.body?.priority === 'low' ? req.body.priority : 'medium';
    const durationMinutes = Math.min(360, Math.max(5, Number(req.body?.duration_minutes) || 30));
    const notes = typeof req.body?.notes === 'string' ? req.body.notes.trim().slice(0, 500) : '';
    const pdfId = typeof req.body?.pdf_id === 'string' && req.body.pdf_id ? req.body.pdf_id : null;

    if (!title) {
      res.status(400).json({ error: 'Task title is required.' });
      return;
    }

    if (pdfId) {
      const owns = db.prepare(`SELECT id FROM pdfs WHERE id = ? AND user_id = ?`).get(pdfId, userId);
      if (!owns) {
        res.status(404).json({ error: 'Linked PDF not found.' });
        return;
      }
    }

    const id = `tsk_${crypto.randomUUID()}`;
    const now = new Date().toISOString();

    db.prepare(
      `INSERT INTO study_tasks (id, user_id, pdf_id, title, subject, due_date, priority, status, duration_minutes, notes, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?)`
    ).run(id, userId, pdfId, title.slice(0, 140), subject, dueDate, priority, durationMinutes, notes, now);

    logActivity(userId, 'task_created', `Planned study task: ${title.slice(0, 60)}`);

    const task = db
      .prepare(
        `SELECT t.id, t.pdf_id, p.title as pdf_title, t.title, t.subject, t.due_date,
                t.priority, t.status, t.duration_minutes, t.notes, t.created_at
         FROM study_tasks t
         LEFT JOIN pdfs p ON p.id = t.pdf_id
         WHERE t.id = ?`
      )
      .get(id);

    res.status(201).json({ task });
  } catch (err) {
    console.error('Create task error:', err);
    res.status(500).json({ error: 'Could not create study task.' });
  }
});

studyRouter.patch('/tasks/:id', (req: AuthedRequest, res) => {
  try {
    const userId = req.user!.id;
    const taskId = req.params.id;

    const existing = db
      .prepare(`SELECT * FROM study_tasks WHERE id = ? AND user_id = ?`)
      .get(taskId, userId) as Record<string, unknown> | undefined;

    if (!existing) {
      res.status(404).json({ error: 'Study task not found.' });
      return;
    }

    const nextStatus =
      req.body?.status === 'completed' || req.body?.status === 'in_progress' || req.body?.status === 'pending'
        ? req.body.status
        : existing.status;
    const nextTitle =
      typeof req.body?.title === 'string' && req.body.title.trim()
        ? req.body.title.trim().slice(0, 140)
        : existing.title;
    const nextPriority =
      req.body?.priority === 'high' || req.body?.priority === 'medium' || req.body?.priority === 'low'
        ? req.body.priority
        : existing.priority;
    const nextDue =
      typeof req.body?.due_date === 'string' ? req.body.due_date.trim().slice(0, 30) : existing.due_date;

    db.prepare(
      `UPDATE study_tasks SET title = ?, status = ?, priority = ?, due_date = ? WHERE id = ? AND user_id = ?`
    ).run(nextTitle, nextStatus, nextPriority, nextDue, taskId, userId);

    if (nextStatus === 'completed' && existing.status !== 'completed') {
      logActivity(userId, 'task_completed', `Completed task: ${String(nextTitle).slice(0, 60)}`);
    }

    const updated = db
      .prepare(
        `SELECT t.id, t.pdf_id, p.title as pdf_title, t.title, t.subject, t.due_date,
                t.priority, t.status, t.duration_minutes, t.notes, t.created_at
         FROM study_tasks t
         LEFT JOIN pdfs p ON p.id = t.pdf_id
         WHERE t.id = ?`
      )
      .get(taskId);

    res.json({ task: updated });
  } catch (err) {
    console.error('Update task error:', err);
    res.status(500).json({ error: 'Failed to update study task.' });
  }
});

studyRouter.delete('/tasks/:id', (req: AuthedRequest, res) => {
  try {
    const userId = req.user!.id;
    const result = db
      .prepare(`DELETE FROM study_tasks WHERE id = ? AND user_id = ?`)
      .run(req.params.id, userId);
    if (result.changes === 0) {
      res.status(404).json({ error: 'Study task not found.' });
      return;
    }
    res.json({ success: true });
  } catch (err) {
    console.error('Delete task error:', err);
    res.status(500).json({ error: 'Could not delete task.' });
  }
});

// ==================== REAL DATABASE ANALYTICS & DASHBOARD ====================
studyRouter.get('/analytics', (req: AuthedRequest, res) => {
  try {
    const userId = req.user!.id;

    const pdfCount = (
      db.prepare(`SELECT COUNT(*) as c FROM pdfs WHERE user_id = ?`).get(userId) as { c: number }
    ).c;
    const totalPages = (
      db.prepare(`SELECT COALESCE(SUM(page_count), 0) as s FROM pdfs WHERE user_id = ?`).get(userId) as {
        s: number;
      }
    ).s;
    const chatCount = (
      db.prepare(`SELECT COUNT(*) as c FROM chat_sessions WHERE user_id = ?`).get(userId) as { c: number }
    ).c;
    const flashcardStats = db
      .prepare(
        `SELECT COUNT(*) as total,
                SUM(CASE WHEN confidence_level = 3 THEN 1 ELSE 0 END) as mastered,
                COALESCE(SUM(review_count), 0) as total_reviews
         FROM flashcards WHERE user_id = ?`
      )
      .get(userId) as { total: number; mastered: number | null; total_reviews: number };

    const taskStats = db
      .prepare(
        `SELECT COUNT(*) as total,
                SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END) as completed,
                COALESCE(SUM(CASE WHEN status = 'completed' THEN duration_minutes ELSE 0 END), 0) as completed_minutes
         FROM study_tasks WHERE user_id = ?`
      )
      .get(userId) as { total: number; completed: number | null; completed_minutes: number };

    const attempts = db
      .prepare(
        `SELECT a.id, a.quiz_id, q.title as quiz_title, p.title as pdf_title,
                a.score, a.total_questions, a.percentage, a.topic_breakdown_json,
                a.weak_topics_json, a.time_spent_seconds, a.created_at
         FROM quiz_attempts a
         JOIN quizzes q ON q.id = a.quiz_id
         JOIN pdfs p ON p.id = a.pdf_id
         WHERE a.user_id = ?
         ORDER BY a.created_at ASC`
      )
      .all(userId) as Array<{
      id: string;
      quiz_id: string;
      quiz_title: string;
      pdf_title: string;
      score: number;
      total_questions: number;
      percentage: number;
      topic_breakdown_json: string;
      weak_topics_json: string;
      time_spent_seconds: number;
      created_at: string;
    }>;

    const avgQuizScore =
      attempts.length > 0
        ? Math.round(attempts.reduce((sum, a) => sum + a.percentage, 0) / attempts.length)
        : 0;

    // Aggregate real topic accuracy across all quiz attempts
    const topicAgg = new Map<string, { correct: number; total: number }>();
    for (const att of attempts) {
      let breakdown: Array<{ topic: string; correct: number; total: number }> = [];
      try {
        breakdown = JSON.parse(att.topic_breakdown_json);
      } catch {
        breakdown = [];
      }
      for (const item of breakdown) {
        const cur = topicAgg.get(item.topic) || { correct: 0, total: 0 };
        cur.correct += item.correct;
        cur.total += item.total;
        topicAgg.set(item.topic, cur);
      }
    }

    const topicMastery = Array.from(topicAgg.entries())
      .map(([topic, stat]) => ({
        topic,
        correct: stat.correct,
        total: stat.total,
        accuracy: Math.round((stat.correct / Math.max(1, stat.total)) * 100),
      }))
      .sort((a, b) => a.accuracy - b.accuracy);

    const weakTopics = topicMastery.filter((t) => t.accuracy < 75);

    // Recent 7-day activity counts from real activity_logs
    const last7Days: Array<{ date: string; label: string; actions: number }> = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const isoPrefix = d.toISOString().slice(0, 10);
      const label = d.toLocaleDateString('en-US', { weekday: 'short' });
      const count = (
        db
          .prepare(
            `SELECT COUNT(*) as c FROM activity_logs WHERE user_id = ? AND substr(created_at, 1, 10) = ?`
          )
          .get(userId, isoPrefix) as { c: number }
      ).c;
      last7Days.push({ date: isoPrefix, label, actions: count });
    }

    const recentPdfs = db
      .prepare(
        `SELECT id, title, page_count, word_count, processing_engine, created_at
         FROM pdfs WHERE user_id = ? ORDER BY created_at DESC LIMIT 4`
      )
      .all(userId);

    const recentChats = db
      .prepare(
        `SELECT s.id, s.title, s.updated_at,
                (SELECT COUNT(*) FROM chat_messages m WHERE m.session_id = s.id) as message_count
         FROM chat_sessions s WHERE s.user_id = ? ORDER BY s.updated_at DESC LIMIT 4`
      )
      .all(userId);

    const recentActivity = db
      .prepare(
        `SELECT id, activity_type, label, created_at
         FROM activity_logs WHERE user_id = ? ORDER BY created_at DESC LIMIT 8`
      )
      .all(userId);

    // Compute real study progress percentage based on actual student engagement
    const completedTasks = taskStats.completed || 0;
    const masteredCards = flashcardStats.mastered || 0;
    const taskProgress = taskStats.total > 0 ? (completedTasks / taskStats.total) * 100 : 0;
    const cardProgress = flashcardStats.total > 0 ? (masteredCards / flashcardStats.total) * 100 : 0;
    const components: number[] = [];
    if (attempts.length > 0) components.push(avgQuizScore);
    if (flashcardStats.total > 0) components.push(cardProgress);
    if (taskStats.total > 0) components.push(taskProgress);
    const studyProgress =
      components.length > 0
        ? Math.round(components.reduce((a, b) => a + b, 0) / components.length)
        : pdfCount > 0
          ? 25
          : 0;

    res.json({
      overview: {
        pdfCount,
        totalPages,
        chatCount,
        quizAttemptsCount: attempts.length,
        avgQuizScore,
        studyProgress,
        flashcardsTotal: flashcardStats.total,
        flashcardsMastered: masteredCards,
        flashcardReviews: flashcardStats.total_reviews,
        tasksTotal: taskStats.total,
        tasksCompleted: completedTasks,
        studyMinutesCompleted: taskStats.completed_minutes,
      },
      quizTrend: attempts.slice(-10).map((a, idx) => ({
        attemptLabel: `#${idx + 1}`,
        quizTitle: a.quiz_title,
        percentage: a.percentage,
        score: `${a.score}/${a.total_questions}`,
        date: a.created_at.slice(0, 10),
      })),
      topicMastery,
      weakTopics,
      weeklyActivity: last7Days,
      recentPdfs,
      recentChats,
      recentActivity,
    });
  } catch (err) {
    console.error('Analytics error:', err);
    res.status(500).json({ error: 'Could not compute analytics.' });
  }
});
