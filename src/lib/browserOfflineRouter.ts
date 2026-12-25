/**
 * 100% IN-BROWSER OFFLINE STUDY ENGINE ROUTER
 * Handles ALL PDF Study, Quizzes, Flashcards, Study Planner, and Analytics operations
 * directly inside the user's browser using Mozilla PDF.js + Offline NLP/BM25 RAG + IndexedDB.
 *
 * Works identically on the published cloud URL even with Wi-Fi / Internet completely turned off.
 * Student PDFs NEVER leave the browser or get uploaded to any cloud/AI server.
 */
import type { AxiosResponse, InternalAxiosRequestConfig } from 'axios';
import {
  answerOfflinePdfQuestion,
  generateOfflineFlashcards,
  generateOfflineQuiz,
  generateOfflineSummary,
} from '../../server/services/offlineNlpEngine';
import {
  createSampleStudyPdfData,
  extractPdfInBrowser,
} from './browserPdfExtractor';
import {
  idbDelete,
  idbGetAllByUser,
  idbGetById,
  idbLogActivity,
  idbPut,
  type StoredActivityRecord,
  type StoredChatSessionRecord,
  type StoredFlashcardRecord,
  type StoredPdfRecord,
  type StoredQuizAttemptRecord,
  type StoredQuizRecord,
  type StoredTaskRecord,
} from './offlineIndexedDb';

const CACHED_CHATS_KEY = 'edusync_cached_chats_v1';

export interface CachedChatMeta {
  id: string;
  title: string;
  updated_at: string;
  message_count: number;
}

export function cacheOnlineChatSummaries(userId: string, sessions: CachedChatMeta[]): void {
  try {
    localStorage.setItem(`${CACHED_CHATS_KEY}_${userId}`, JSON.stringify(sessions.slice(0, 20)));
  } catch {
    // ignore storage quota error
  }
}

function getCachedChatSummaries(userId: string): CachedChatMeta[] {
  try {
    const raw = localStorage.getItem(`${CACHED_CHATS_KEY}_${userId}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function randomId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID()}`;
  }
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

class LocalHttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

function parseBody(data: unknown): Record<string, unknown> {
  if (!data) return {};
  if (typeof data === 'string') {
    try {
      return JSON.parse(data) as Record<string, unknown>;
    } catch {
      return {};
    }
  }
  if (typeof data === 'object' && !(data instanceof FormData)) {
    return data as Record<string, unknown>;
  }
  return {};
}

function ok<T>(config: InternalAxiosRequestConfig, data: T, status = 200): AxiosResponse<T> {
  return {
    data,
    status,
    statusText: status === 201 ? 'Created' : 'OK',
    headers: {},
    config,
  };
}

export function isOfflineStudyRoute(url: string | undefined): boolean {
  if (!url) return false;
  const clean = url.split('?')[0];
  return clean === '/pdfs' || clean.startsWith('/pdfs/') || clean.startsWith('/study/');
}

export async function handleOfflineStudyRequest(
  config: InternalAxiosRequestConfig,
  userId: string | null,
  fallbackOnlineStatus?: () => Promise<Record<string, unknown> | null>
): Promise<AxiosResponse> {
  if (!userId) {
    throw new LocalHttpError(401, 'Authentication required. Please sign in.');
  }

  const rawUrl = config.url || '';
  const [pathPart, queryPart] = rawUrl.split('?');
  const method = (config.method || 'get').toUpperCase();
  const params = new URLSearchParams(queryPart || '');
  if (config.params && typeof config.params === 'object') {
    for (const [k, v] of Object.entries(config.params as Record<string, unknown>)) {
      if (v !== undefined && v !== null) params.set(k, String(v));
    }
  }

  // ==================== /pdfs ====================
  if (pathPart === '/pdfs' && method === 'GET') {
    const [allPdfs, allQuizzes, allCards] = await Promise.all([
      idbGetAllByUser<StoredPdfRecord>('pdfs', userId),
      idbGetAllByUser<StoredQuizRecord>('quizzes', userId),
      idbGetAllByUser<StoredFlashcardRecord>('flashcards', userId),
    ]);

    const pdfs = allPdfs
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .map((p) => ({
        id: p.id,
        title: p.title,
        original_filename: p.original_filename,
        file_size: p.file_size,
        page_count: p.page_count,
        word_count: p.word_count,
        status: p.status,
        processing_engine: p.processing_engine,
        created_at: p.created_at,
        topics: (p.summary?.topics || []).slice(0, 5),
        quiz_count: allQuizzes.filter((q) => q.pdf_id === p.id).length,
        flashcard_count: allCards.filter((c) => c.pdf_id === p.id).length,
      }));

    return ok(config, { pdfs });
  }

  // ==================== POST /pdfs/upload ====================
  if (pathPart === '/pdfs/upload' && method === 'POST') {
    const formData = config.data;
    if (!(formData instanceof FormData)) {
      throw new LocalHttpError(400, 'Please select a PDF file to upload.');
    }
    const file = formData.get('file');
    if (!(file instanceof File)) {
      throw new LocalHttpError(400, 'Please select a PDF file to upload.');
    }
    const customTitleRaw = formData.get('title');
    const customTitle = typeof customTitleRaw === 'string' ? customTitleRaw : undefined;

    let extracted;
    try {
      extracted = await extractPdfInBrowser(file);
    } catch (err) {
      const code = err instanceof Error ? err.message : '';
      if (code === 'INVALID_PDF_FORMAT') {
        throw new LocalHttpError(400, 'Invalid file format. Please upload a valid PDF document (.pdf).');
      }
      if (code === 'PASSWORD_PROTECTED_PDF') {
        throw new LocalHttpError(
          400,
          'This PDF is password-protected. Please remove the password before uploading.'
        );
      }
      if (code === 'CORRUPT_OR_ENCRYPTED_PDF') {
        throw new LocalHttpError(400, 'Unable to read this PDF. The file structure appears corrupted.');
      }
      if (code.startsWith('PDF_PARSE_ERROR:')) {
        const detail = code.slice('PDF_PARSE_ERROR:'.length).trim();
        throw new LocalHttpError(400, `Could not open this PDF in your browser: ${detail}`);
      }
      if (code === 'EMPTY_PDF' || code === 'EMPTY_TEXT_PDF') {
        throw new LocalHttpError(
          400,
          'This PDF contains no extractable text (it may be empty or a scanned image without an embedded text layer).'
        );
      }
      throw new LocalHttpError(500, 'Failed to extract PDF locally in your browser. Please try another file.');
    }

    const cleanTitle =
      customTitle && customTitle.trim().length > 0
        ? customTitle.trim().slice(0, 120)
        : file.name.replace(/\.pdf$/i, '').replace(/[_-]+/g, ' ').trim().slice(0, 120) ||
          'Untitled Study PDF';

    const summaryResult = generateOfflineSummary(extracted.pages, cleanTitle);
    const now = new Date().toISOString();
    const pdfId = randomId('pdf');

    const record: StoredPdfRecord = {
      id: pdfId,
      user_id: userId,
      title: cleanTitle,
      original_filename: file.name.slice(0, 180),
      file_size: file.size,
      page_count: extracted.pageCount,
      word_count: extracted.wordCount,
      status: 'ready',
      processing_engine: 'In-Browser PDF.js + Offline NLP & BM25 RAG',
      created_at: now,
      pages: extracted.pages,
      chunks: extracted.chunks,
      summary: {
        summaryText: summaryResult.summaryText,
        keyPoints: summaryResult.keyPoints,
        topics: summaryResult.topics,
        importantQuestions: summaryResult.importantQuestions,
        engineUsed: 'In-Browser PDF.js + Offline NLP & BM25 RAG',
        createdAt: now,
      },
      qaHistory: [],
    };

    await idbPut('pdfs', record);
    await idbLogActivity(userId, 'pdf_uploaded', `Processed PDF offline: ${cleanTitle}`);

    return ok(
      config,
      {
        pdf: {
          id: record.id,
          title: record.title,
          original_filename: record.original_filename,
          file_size: record.file_size,
          page_count: record.page_count,
          word_count: record.word_count,
          status: record.status,
          processing_engine: record.processing_engine,
          created_at: record.created_at,
          topics_count: summaryResult.topics.length,
        },
      },
      201
    );
  }

  // ==================== POST /pdfs/load-sample ====================
  if (pathPart === '/pdfs/load-sample' && method === 'POST') {
    const extracted = createSampleStudyPdfData();
    const title = 'Distributed Systems & Consensus Study Guide';
    const summaryResult = generateOfflineSummary(extracted.pages, title);
    const now = new Date().toISOString();
    const pdfId = randomId('pdf');

    const record: StoredPdfRecord = {
      id: pdfId,
      user_id: userId,
      title,
      original_filename: 'Distributed_Systems_and_Consensus_Guide.pdf',
      file_size: extracted.fullText.length,
      page_count: extracted.pageCount,
      word_count: extracted.wordCount,
      status: 'ready',
      processing_engine: 'In-Browser PDF.js + Offline NLP & BM25 RAG',
      created_at: now,
      pages: extracted.pages,
      chunks: extracted.chunks,
      summary: {
        summaryText: summaryResult.summaryText,
        keyPoints: summaryResult.keyPoints,
        topics: summaryResult.topics,
        importantQuestions: summaryResult.importantQuestions,
        engineUsed: 'In-Browser PDF.js + Offline NLP & BM25 RAG',
        createdAt: now,
      },
      qaHistory: [],
    };

    await idbPut('pdfs', record);
    await idbLogActivity(userId, 'pdf_uploaded', `Loaded sample PDF offline: ${title}`);

    return ok(
      config,
      {
        pdf: {
          id: record.id,
          title: record.title,
          original_filename: record.original_filename,
          file_size: record.file_size,
          page_count: record.page_count,
          word_count: record.word_count,
          status: record.status,
          processing_engine: record.processing_engine,
          created_at: record.created_at,
          topics_count: summaryResult.topics.length,
        },
      },
      201
    );
  }

  // ==================== /pdfs/:id and sub-routes ====================
  const pdfMatch = pathPart.match(/^\/pdfs\/([^/]+)(?:\/([^/]+))?$/);
  if (pdfMatch) {
    const pdfId = decodeURIComponent(pdfMatch[1]);
    const subAction = pdfMatch[2];
    const pdf = await idbGetById<StoredPdfRecord>('pdfs', pdfId);

    if (!pdf || pdf.user_id !== userId) {
      throw new LocalHttpError(404, 'PDF document not found in your local offline library.');
    }

    if (!subAction && method === 'GET') {
      const [allQuizzes, allAttempts, allCards] = await Promise.all([
        idbGetAllByUser<StoredQuizRecord>('quizzes', userId),
        idbGetAllByUser<StoredQuizAttemptRecord>('quiz_attempts', userId),
        idbGetAllByUser<StoredFlashcardRecord>('flashcards', userId),
      ]);

      const pdfQuizzes = allQuizzes
        .filter((q) => q.pdf_id === pdfId)
        .sort((a, b) => b.created_at.localeCompare(a.created_at))
        .map((q) => {
          const qAttempts = allAttempts.filter((a) => a.quiz_id === q.id);
          const best = qAttempts.length > 0 ? Math.max(...qAttempts.map((a) => a.percentage)) : null;
          return {
            id: q.id,
            title: q.title,
            difficulty: q.difficulty,
            question_count: q.question_count,
            engine_used: q.engine_used,
            created_at: q.created_at,
            best_score: best,
            attempt_count: qAttempts.length,
          };
        });

      const flashcardsCount = allCards.filter((c) => c.pdf_id === pdfId).length;

      return ok(config, {
        pdf: {
          id: pdf.id,
          title: pdf.title,
          original_filename: pdf.original_filename,
          file_size: pdf.file_size,
          page_count: pdf.page_count,
          word_count: pdf.word_count,
          status: pdf.status,
          processing_engine: pdf.processing_engine,
          created_at: pdf.created_at,
          pages: pdf.pages,
        },
        summary: pdf.summary,
        qaHistory: pdf.qaHistory || [],
        quizzes: pdfQuizzes,
        flashcardsCount,
      });
    }

    if (!subAction && method === 'DELETE') {
      await idbDelete('pdfs', pdfId);
      const [allQuizzes, allAttempts, allCards] = await Promise.all([
        idbGetAllByUser<StoredQuizRecord>('quizzes', userId),
        idbGetAllByUser<StoredQuizAttemptRecord>('quiz_attempts', userId),
        idbGetAllByUser<StoredFlashcardRecord>('flashcards', userId),
      ]);
      for (const q of allQuizzes.filter((x) => x.pdf_id === pdfId)) await idbDelete('quizzes', q.id);
      for (const a of allAttempts.filter((x) => x.pdf_id === pdfId)) await idbDelete('quiz_attempts', a.id);
      for (const c of allCards.filter((x) => x.pdf_id === pdfId)) await idbDelete('flashcards', c.id);
      return ok(config, { success: true });
    }

    if (subAction === 'search' && method === 'GET') {
      const q = (params.get('q') || '').trim();
      if (q.length < 2) return ok(config, { matches: [] });
      const lowerQ = q.toLowerCase();
      const matches: Array<{ pageNumber: number; snippet: string; matchCount: number }> = [];

      for (const page of pdf.pages) {
        const lowerText = page.text.toLowerCase();
        const idx = lowerText.indexOf(lowerQ);
        if (idx === -1) continue;
        let count = 0;
        let pos = 0;
        while ((pos = lowerText.indexOf(lowerQ, pos)) !== -1) {
          count++;
          pos += lowerQ.length;
        }
        const start = Math.max(0, idx - 90);
        const end = Math.min(page.text.length, idx + q.length + 140);
        matches.push({
          pageNumber: page.pageNumber,
          snippet: `${start > 0 ? '...' : ''}${page.text.slice(start, end)}${end < page.text.length ? '...' : ''}`,
          matchCount: count,
        });
      }
      return ok(config, { matches });
    }

    if (subAction === 'summary' && method === 'POST') {
      const summaryResult = generateOfflineSummary(pdf.pages, pdf.title);
      const now = new Date().toISOString();
      pdf.summary = {
        summaryText: summaryResult.summaryText,
        keyPoints: summaryResult.keyPoints,
        topics: summaryResult.topics,
        importantQuestions: summaryResult.importantQuestions,
        engineUsed: 'In-Browser PDF.js + Offline NLP & BM25 RAG',
        createdAt: now,
      };
      await idbPut('pdfs', pdf);
      return ok(config, { summary: pdf.summary });
    }

    if (subAction === 'ask' && method === 'POST') {
      const body = parseBody(config.data);
      const question = typeof body.question === 'string' ? body.question.trim() : '';
      if (question.length < 2) {
        throw new LocalHttpError(400, 'Please enter a question about your PDF.');
      }
      const qaResult = answerOfflinePdfQuestion(question, pdf.chunks, pdf.pages, pdf.title);
      const entry = {
        id: randomId('qa'),
        question,
        answer: qaResult.answer,
        citations: qaResult.citations,
        engineUsed: 'In-Browser Local BM25 RAG (Offline)',
        createdAt: new Date().toISOString(),
      };
      pdf.qaHistory = [entry, ...(pdf.qaHistory || [])].slice(0, 40);
      await idbPut('pdfs', pdf);
      await idbLogActivity(userId, 'pdf_qa', `Asked offline PDF question in ${pdf.title}`);
      return ok(config, { entry });
    }

    if (subAction === 'quiz' && method === 'POST') {
      const body = parseBody(config.data);
      const requestedCount = Number(body.questionCount) || 6;
      const questionCount = Math.min(Math.max(3, requestedCount), 15);
      const difficulty: 'easy' | 'medium' | 'hard' =
        body.difficulty === 'easy' || body.difficulty === 'hard' ? body.difficulty : 'medium';

      const topics = pdf.summary?.topics || [];
      const generated = await generateOfflineQuiz(pdf.pages, topics, questionCount, difficulty);

      if (generated.questions.length === 0) {
        throw new LocalHttpError(
          422,
          'This PDF does not contain enough structured text to generate multiple-choice questions.'
        );
      }

      const quizId = randomId('quiz');
      const now = new Date().toISOString();
      const quizTitle = `${pdf.title} — ${difficulty.charAt(0).toUpperCase() + difficulty.slice(1)} Quiz`;

      const savedQuestions = generated.questions.map((q, idx) => ({
        id: randomId('qq'),
        questionIndex: idx,
        questionText: q.questionText,
        options: q.options,
        correctIndex: q.correctIndex,
        explanation: q.explanation,
        topic: q.topic,
        sourcePage: q.sourcePage,
      }));

      const quizRecord: StoredQuizRecord = {
        id: quizId,
        user_id: userId,
        pdf_id: pdfId,
        pdf_title: pdf.title,
        title: quizTitle,
        difficulty,
        question_count: savedQuestions.length,
        engine_used: 'In-Browser Offline Quiz Generator',
        created_at: now,
        questions: savedQuestions,
      };

      await idbPut('quizzes', quizRecord);
      await idbLogActivity(userId, 'quiz_generated', `Generated offline quiz for ${pdf.title}`);

      return ok(config, { quiz: quizRecord }, 201);
    }

    if (subAction === 'flashcards' && method === 'POST') {
      const body = parseBody(config.data);
      const requestedCount = Number(body.count) || 10;
      const count = Math.min(Math.max(4, requestedCount), 20);
      const topics = pdf.summary?.topics || [];

      const generated = generateOfflineFlashcards(pdf.pages, topics, count);
      const now = new Date().toISOString();
      const createdCards: StoredFlashcardRecord[] = [];

      for (const card of generated.flashcards) {
        const record: StoredFlashcardRecord = {
          id: randomId('fc'),
          user_id: userId,
          pdf_id: pdfId,
          pdf_title: pdf.title,
          topic: card.topic,
          front: card.front,
          back: card.back,
          source_page: card.sourcePage,
          confidence_level: 0,
          review_count: 0,
          last_reviewed_at: null,
          created_at: now,
        };
        await idbPut('flashcards', record);
        createdCards.push(record);
      }

      await idbLogActivity(
        userId,
        'flashcards_generated',
        `Generated ${createdCards.length} flashcards for ${pdf.title}`
      );

      return ok(
        config,
        {
          flashcards: createdCards,
          engineUsed: 'In-Browser Offline Flashcard Generator',
        },
        201
      );
    }
  }

  // ==================== /study/status ====================
  if (pathPart === '/study/status' && method === 'GET') {
    const isOnlineNow = typeof navigator !== 'undefined' ? navigator.onLine : true;
    let onlineChatInfo = {
      available: false,
      engine: 'Google Gemini (Internet Required)',
      mode: 'online' as const,
      note: 'You are currently offline. Online AI Chat will reconnect automatically when Wi-Fi is back—Offline PDF Study works right now.',
    };

    if (isOnlineNow && fallbackOnlineStatus) {
      const serverStatus = await fallbackOnlineStatus();
      if (serverStatus && typeof serverStatus.onlineChat === 'object' && serverStatus.onlineChat) {
        onlineChatInfo = serverStatus.onlineChat as typeof onlineChatInfo;
      }
    }

    return ok(config, {
      onlineChat: onlineChatInfo,
      offlinePdf: {
        available: true,
        mode: 'offline',
        extractionEngine: 'In-Browser Mozilla PDF.js (Offline PWA Worker)',
        nlpEngine: 'In-Browser Offline NLP (TF-IDF + TextRank) & Local BM25 RAG + IndexedDB',
        activeEngine: 'In-Browser PDF.js + Offline NLP & IndexedDB (100% Works Offline)',
        privacyGuarantee:
          'Student PDFs are processed and stored 100% inside your browser (IndexedDB). They never leave your device or touch online AI APIs—even on the published app.',
      },
    });
  }

  // ==================== /study/quizzes ====================
  if (pathPart === '/study/quizzes' && method === 'GET') {
    const [allQuizzes, allAttempts] = await Promise.all([
      idbGetAllByUser<StoredQuizRecord>('quizzes', userId),
      idbGetAllByUser<StoredQuizAttemptRecord>('quiz_attempts', userId),
    ]);

    const quizzes = allQuizzes
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .map((q) => {
        const qAttempts = allAttempts
          .filter((a) => a.quiz_id === q.id)
          .sort((a, b) => b.created_at.localeCompare(a.created_at));
        return {
          id: q.id,
          pdf_id: q.pdf_id,
          pdf_title: q.pdf_title,
          title: q.title,
          difficulty: q.difficulty,
          question_count: q.question_count,
          engine_used: q.engine_used,
          created_at: q.created_at,
          attempt_count: qAttempts.length,
          best_score: qAttempts.length > 0 ? Math.max(...qAttempts.map((a) => a.percentage)) : null,
          latest_score: qAttempts.length > 0 ? qAttempts[0].percentage : null,
        };
      });

    const attempts = allAttempts
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .slice(0, 20);

    return ok(config, { quizzes, attempts });
  }

  const quizMatch = pathPart.match(/^\/study\/quizzes\/([^/]+)(?:\/([^/]+))?$/);
  if (quizMatch) {
    const quizId = decodeURIComponent(quizMatch[1]);
    const subAction = quizMatch[2];
    const quiz = await idbGetById<StoredQuizRecord>('quizzes', quizId);

    if (!quiz || quiz.user_id !== userId) {
      throw new LocalHttpError(404, 'Quiz not found.');
    }

    if (!subAction && method === 'GET') {
      return ok(config, { quiz });
    }

    if (!subAction && method === 'DELETE') {
      await idbDelete('quizzes', quizId);
      const allAttempts = await idbGetAllByUser<StoredQuizAttemptRecord>('quiz_attempts', userId);
      for (const a of allAttempts.filter((x) => x.quiz_id === quizId)) {
        await idbDelete('quiz_attempts', a.id);
      }
      return ok(config, { success: true });
    }

    if (subAction === 'submit' && method === 'POST') {
      const body = parseBody(config.data);
      const answersMap = (body.answers as Record<string, number>) || {};
      const timeSpentSeconds = Math.max(1, Math.min(7200, Number(body.timeSpentSeconds) || 30));

      let score = 0;
      const topicStats = new Map<string, { correct: number; total: number }>();
      const detailedResults = quiz.questions.map((q) => {
        const selectedIndex = typeof answersMap[q.id] === 'number' ? answersMap[q.id] : -1;
        const isCorrect = selectedIndex === q.correctIndex;
        if (isCorrect) score++;

        const stat = topicStats.get(q.topic) || { correct: 0, total: 0 };
        stat.total += 1;
        if (isCorrect) stat.correct += 1;
        topicStats.set(q.topic, stat);

        return {
          questionId: q.id,
          questionText: q.questionText,
          options: q.options,
          selectedIndex,
          correctIndex: q.correctIndex,
          isCorrect,
          explanation: q.explanation,
          topic: q.topic,
          sourcePage: q.sourcePage,
        };
      });

      const total = Math.max(1, quiz.questions.length);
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

      const recommendation =
        weakTopics.length > 0
          ? `Focus your next review session on ${weakTopics.join(', ')} using your offline PDF highlights and flashcards.`
          : 'Excellent mastery across all tested topics! Try increasing difficulty or reviewing spaced-repetition flashcards.';

      const attemptId = randomId('att');
      const now = new Date().toISOString();

      const attemptRecord: StoredQuizAttemptRecord = {
        id: attemptId,
        user_id: userId,
        quiz_id: quizId,
        pdf_id: quiz.pdf_id,
        quiz_title: quiz.title,
        pdf_title: quiz.pdf_title,
        score,
        total_questions: total,
        percentage,
        time_spent_seconds: timeSpentSeconds,
        topicBreakdown,
        weakTopics,
        results: detailedResults,
        recommendation,
        created_at: now,
      };

      await idbPut('quiz_attempts', attemptRecord);
      await idbLogActivity(userId, 'quiz_completed', `Scored ${percentage}% on ${quiz.title}`);

      return ok(
        config,
        {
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
            recommendation,
            createdAt: now,
          },
        },
        201
      );
    }
  }

  // ==================== /study/flashcards ====================
  if (pathPart === '/study/flashcards' && method === 'GET') {
    const pdfIdFilter = params.get('pdfId');
    let cards = await idbGetAllByUser<StoredFlashcardRecord>('flashcards', userId);
    if (pdfIdFilter) {
      cards = cards.filter((c) => c.pdf_id === pdfIdFilter);
    }
    cards.sort(
      (a, b) => a.confidence_level - b.confidence_level || b.created_at.localeCompare(a.created_at)
    );
    return ok(config, { flashcards: cards });
  }

  if (pathPart === '/study/flashcards' && method === 'POST') {
    const body = parseBody(config.data);
    const front = typeof body.front === 'string' ? body.front.trim() : '';
    const back = typeof body.back === 'string' ? body.back.trim() : '';
    const topic =
      typeof body.topic === 'string' && body.topic.trim()
        ? body.topic.trim().slice(0, 80)
        : 'General Study';
    const pdfId = typeof body.pdfId === 'string' && body.pdfId ? body.pdfId : null;

    if (!front || !back) {
      throw new LocalHttpError(400, 'Both front question and back answer are required.');
    }

    let pdfTitle = 'Custom Deck';
    if (pdfId) {
      const pdf = await idbGetById<StoredPdfRecord>('pdfs', pdfId);
      if (pdf && pdf.user_id === userId) {
        pdfTitle = pdf.title;
      }
    }

    const now = new Date().toISOString();
    const record: StoredFlashcardRecord = {
      id: randomId('fc'),
      user_id: userId,
      pdf_id: pdfId,
      pdf_title: pdfTitle,
      topic,
      front: front.slice(0, 500),
      back: back.slice(0, 1200),
      source_page: 1,
      confidence_level: 0,
      review_count: 0,
      last_reviewed_at: null,
      created_at: now,
    };

    await idbPut('flashcards', record);
    return ok(config, { flashcard: record }, 201);
  }

  const cardMatch = pathPart.match(/^\/study\/flashcards\/([^/]+)(?:\/([^/]+))?$/);
  if (cardMatch) {
    const cardId = decodeURIComponent(cardMatch[1]);
    const subAction = cardMatch[2];
    const card = await idbGetById<StoredFlashcardRecord>('flashcards', cardId);

    if (!card || card.user_id !== userId) {
      throw new LocalHttpError(404, 'Flashcard not found.');
    }

    if (subAction === 'review' && method === 'PATCH') {
      const body = parseBody(config.data);
      const confidence = Number(body.confidence);
      if (!Number.isInteger(confidence) || confidence < 1 || confidence > 3) {
        throw new LocalHttpError(400, 'Confidence rating must be 1, 2, or 3.');
      }
      const now = new Date().toISOString();
      card.confidence_level = confidence;
      card.review_count += 1;
      card.last_reviewed_at = now;
      await idbPut('flashcards', card);
      await idbLogActivity(userId, 'flashcard_reviewed', 'Reviewed flashcard');
      return ok(config, { success: true, confidence_level: confidence, last_reviewed_at: now });
    }

    if (!subAction && method === 'DELETE') {
      await idbDelete('flashcards', cardId);
      return ok(config, { success: true });
    }
  }

  // ==================== /study/tasks ====================
  if (pathPart === '/study/tasks' && method === 'GET') {
    const tasks = await idbGetAllByUser<StoredTaskRecord>('study_tasks', userId);
    const priorityRank = { high: 1, medium: 2, low: 3 };
    tasks.sort((a, b) => {
      const sA = a.status === 'completed' ? 2 : 1;
      const sB = b.status === 'completed' ? 2 : 1;
      if (sA !== sB) return sA - sB;
      if (priorityRank[a.priority] !== priorityRank[b.priority]) {
        return priorityRank[a.priority] - priorityRank[b.priority];
      }
      return b.created_at.localeCompare(a.created_at);
    });
    return ok(config, { tasks });
  }

  if (pathPart === '/study/tasks' && method === 'POST') {
    const body = parseBody(config.data);
    const title = typeof body.title === 'string' ? body.title.trim() : '';
    if (!title) {
      throw new LocalHttpError(400, 'Task title is required.');
    }
    const subject =
      typeof body.subject === 'string' && body.subject.trim()
        ? body.subject.trim().slice(0, 60)
        : 'General Study';
    const dueDate =
      typeof body.due_date === 'string' && body.due_date.trim()
        ? body.due_date.trim().slice(0, 30)
        : null;
    const priority: 'high' | 'medium' | 'low' =
      body.priority === 'high' || body.priority === 'low' ? body.priority : 'medium';
    const durationMinutes = Math.min(360, Math.max(5, Number(body.duration_minutes) || 30));
    const notes = typeof body.notes === 'string' ? body.notes.trim().slice(0, 500) : '';
    const pdfId = typeof body.pdf_id === 'string' && body.pdf_id ? body.pdf_id : null;

    let pdfTitle: string | null = null;
    if (pdfId) {
      const pdf = await idbGetById<StoredPdfRecord>('pdfs', pdfId);
      if (pdf && pdf.user_id === userId) pdfTitle = pdf.title;
    }

    const now = new Date().toISOString();
    const record: StoredTaskRecord = {
      id: randomId('tsk'),
      user_id: userId,
      pdf_id: pdfId,
      pdf_title: pdfTitle,
      title: title.slice(0, 140),
      subject,
      due_date: dueDate,
      priority,
      status: 'pending',
      duration_minutes: durationMinutes,
      notes,
      created_at: now,
    };

    await idbPut('study_tasks', record);
    await idbLogActivity(userId, 'task_created', `Planned study task: ${title.slice(0, 60)}`);
    return ok(config, { task: record }, 201);
  }

  const taskMatch = pathPart.match(/^\/study\/tasks\/([^/]+)$/);
  if (taskMatch) {
    const taskId = decodeURIComponent(taskMatch[1]);
    const task = await idbGetById<StoredTaskRecord>('study_tasks', taskId);
    if (!task || task.user_id !== userId) {
      throw new LocalHttpError(404, 'Study task not found.');
    }

    if (method === 'PATCH') {
      const body = parseBody(config.data);
      const prevStatus = task.status;
      if (body.status === 'completed' || body.status === 'in_progress' || body.status === 'pending') {
        task.status = body.status;
      }
      if (typeof body.title === 'string' && body.title.trim()) {
        task.title = body.title.trim().slice(0, 140);
      }
      if (body.priority === 'high' || body.priority === 'medium' || body.priority === 'low') {
        task.priority = body.priority;
      }
      if (typeof body.due_date === 'string') {
        task.due_date = body.due_date.trim().slice(0, 30);
      }
      await idbPut('study_tasks', task);
      if (task.status === 'completed' && prevStatus !== 'completed') {
        await idbLogActivity(userId, 'task_completed', `Completed task: ${task.title.slice(0, 60)}`);
      }
      return ok(config, { task });
    }

    if (method === 'DELETE') {
      await idbDelete('study_tasks', taskId);
      return ok(config, { success: true });
    }
  }

  // ==================== /study/analytics ====================
  if (pathPart === '/study/analytics' && method === 'GET') {
    const [pdfs, attempts, flashcards, tasks, activities, localChats] = await Promise.all([
      idbGetAllByUser<StoredPdfRecord>('pdfs', userId),
      idbGetAllByUser<StoredQuizAttemptRecord>('quiz_attempts', userId),
      idbGetAllByUser<StoredFlashcardRecord>('flashcards', userId),
      idbGetAllByUser<StoredTaskRecord>('study_tasks', userId),
      idbGetAllByUser<StoredActivityRecord>('activity_logs', userId),
      idbGetAllByUser<StoredChatSessionRecord>('chat_sessions', userId).catch(() => []),
    ]);

    const sortedAttempts = [...attempts].sort((a, b) => a.created_at.localeCompare(b.created_at));
    const totalPages = pdfs.reduce((sum, p) => sum + p.page_count, 0);
    const avgQuizScore =
      sortedAttempts.length > 0
        ? Math.round(sortedAttempts.reduce((sum, a) => sum + a.percentage, 0) / sortedAttempts.length)
        : 0;

    const topicAgg = new Map<string, { correct: number; total: number }>();
    for (const att of sortedAttempts) {
      for (const item of att.topicBreakdown || []) {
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

    const weeklyActivity: Array<{ date: string; label: string; actions: number }> = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const isoPrefix = d.toISOString().slice(0, 10);
      const label = d.toLocaleDateString('en-US', { weekday: 'short' });
      const count = activities.filter((act) => act.created_at.slice(0, 10) === isoPrefix).length;
      weeklyActivity.push({ date: isoPrefix, label, actions: count });
    }

    const masteredCards = flashcards.filter((f) => f.confidence_level === 3).length;
    const flashcardReviews = flashcards.reduce((sum, f) => sum + f.review_count, 0);
    const completedTasks = tasks.filter((t) => t.status === 'completed').length;
    const studyMinutesCompleted = tasks
      .filter((t) => t.status === 'completed')
      .reduce((sum, t) => sum + t.duration_minutes, 0);

    const components: number[] = [];
    if (sortedAttempts.length > 0) components.push(avgQuizScore);
    if (flashcards.length > 0) components.push((masteredCards / flashcards.length) * 100);
    if (tasks.length > 0) components.push((completedTasks / tasks.length) * 100);
    const studyProgress =
      components.length > 0
        ? Math.round(components.reduce((a, b) => a + b, 0) / components.length)
        : pdfs.length > 0
          ? 25
          : 0;

    const cachedChats =
      localChats.length > 0
        ? [...localChats]
            .sort((a, b) => (b.updated_at || '').localeCompare(a.updated_at || ''))
            .map((c) => ({
              id: c.id,
              title: c.title,
              updated_at: c.updated_at,
              message_count: c.message_count ?? 0,
            }))
        : getCachedChatSummaries(userId);

    return ok(config, {
      overview: {
        pdfCount: pdfs.length,
        totalPages,
        chatCount: cachedChats.length,
        quizAttemptsCount: sortedAttempts.length,
        avgQuizScore,
        studyProgress,
        flashcardsTotal: flashcards.length,
        flashcardsMastered: masteredCards,
        flashcardReviews,
        tasksTotal: tasks.length,
        tasksCompleted: completedTasks,
        studyMinutesCompleted,
      },
      quizTrend: sortedAttempts.slice(-10).map((a, idx) => ({
        attemptLabel: `#${idx + 1}`,
        quizTitle: a.quiz_title,
        percentage: a.percentage,
        score: `${a.score}/${a.total_questions}`,
        date: a.created_at.slice(0, 10),
      })),
      topicMastery,
      weakTopics,
      weeklyActivity,
      recentPdfs: [...pdfs]
        .sort((a, b) => b.created_at.localeCompare(a.created_at))
        .slice(0, 4)
        .map((p) => ({
          id: p.id,
          title: p.title,
          page_count: p.page_count,
          word_count: p.word_count,
          processing_engine: p.processing_engine,
          created_at: p.created_at,
        })),
      recentChats: cachedChats.slice(0, 4),
      recentActivity: [...activities]
        .sort((a, b) => b.created_at.localeCompare(a.created_at))
        .slice(0, 8)
        .map((a) => ({
          id: a.id,
          activity_type: a.activity_type,
          label: a.label,
          created_at: a.created_at,
        })),
    });
  }

  throw new LocalHttpError(404, `Offline endpoint not found: ${method} ${pathPart}`);
}
