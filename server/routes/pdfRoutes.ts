/**
 * 100% OFFLINE PDF STUDY ROUTES
 * Strictly local processing — never uploads student PDFs to online AI APIs.
 */
import crypto from 'crypto';
import fs from 'fs';
import { Router } from 'express';
import multer from 'multer';
import { db, logActivity } from '../db/database.ts';
import { requireAuth, type AuthedRequest } from '../middleware/auth.ts';
import {
  createSampleStudyPdfBuffer,
  deleteLocalPdfFile,
  extractPdfLocally,
  resolveSafeUserUploadPath,
  type ExtractedPage,
  type PdfChunkInput,
} from '../services/offlinePdfService.ts';
import {
  answerOfflinePdfQuestion,
  generateOfflineFlashcards,
  generateOfflineQuiz,
  generateOfflineSummary,
  type DetectedTopic,
} from '../services/offlineNlpEngine.ts';

export const pdfRouter = Router();
pdfRouter.use(requireAuth);

const MAX_PDF_MB = Math.min(100, Math.max(5, Number(process.env.MAX_PDF_SIZE_MB) || 50));

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_PDF_MB * 1024 * 1024,
  },
});

async function ingestPdfBuffer(
  userId: string,
  buffer: Buffer,
  originalFilename: string,
  customTitle: string | undefined
) {
  const extracted = await extractPdfLocally(buffer);

  const pdfId = `pdf_${crypto.randomUUID()}`;
  const safeStoredFilename = `${pdfId}.pdf`;
  const filePath = resolveSafeUserUploadPath(userId, safeStoredFilename);
  fs.writeFileSync(filePath, buffer);

  const cleanTitle =
    customTitle && customTitle.trim().length > 0
      ? customTitle.trim().slice(0, 120)
      : originalFilename.replace(/\.pdf$/i, '').replace(/[_-]+/g, ' ').trim().slice(0, 120) ||
        'Untitled Study PDF';

  const now = new Date().toISOString();

  // Generate initial offline summary, key points, topics, and important questions locally (instantaneous)
  const summaryResult = generateOfflineSummary(extracted.pages, cleanTitle);

  const insertTx = db.transaction(() => {
    db.prepare(
      `INSERT INTO pdfs (id, user_id, title, original_filename, file_path, file_size, page_count, word_count, full_text, pages_json, status, processing_engine, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'ready', ?, ?)`
    ).run(
      pdfId,
      userId,
      cleanTitle,
      originalFilename.slice(0, 180),
      filePath,
      buffer.length,
      extracted.pageCount,
      extracted.wordCount,
      extracted.fullText,
      JSON.stringify(extracted.pages),
      summaryResult.engineUsed,
      now
    );

    const insertChunk = db.prepare(
      `INSERT INTO pdf_chunks (id, pdf_id, user_id, page_number, chunk_index, content, word_count)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    );
    for (const chunk of extracted.chunks) {
      insertChunk.run(
        `chk_${crypto.randomUUID()}`,
        pdfId,
        userId,
        chunk.pageNumber,
        chunk.chunkIndex,
        chunk.content,
        chunk.wordCount
      );
    }

    db.prepare(
      `INSERT INTO pdf_summaries (id, pdf_id, user_id, summary_text, key_points_json, topics_json, important_questions_json, engine_used, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      `sum_${crypto.randomUUID()}`,
      pdfId,
      userId,
      summaryResult.summaryText,
      JSON.stringify(summaryResult.keyPoints),
      JSON.stringify(summaryResult.topics),
      JSON.stringify(summaryResult.importantQuestions),
      summaryResult.engineUsed,
      now
    );
  });

  insertTx();
  logActivity(userId, 'pdf_uploaded', `Processed PDF offline: ${cleanTitle}`, {
    pdfId,
    pageCount: extracted.pageCount,
  });

  return {
    id: pdfId,
    title: cleanTitle,
    original_filename: originalFilename,
    file_size: buffer.length,
    page_count: extracted.pageCount,
    word_count: extracted.wordCount,
    status: 'ready',
    processing_engine: summaryResult.engineUsed,
    created_at: now,
    topics_count: summaryResult.topics.length,
  };
}

// List student's private PDFs
pdfRouter.get('/', (req: AuthedRequest, res) => {
  try {
    const userId = req.user!.id;
    const rows = db
      .prepare(
        `SELECT p.id, p.title, p.original_filename, p.file_size, p.page_count, p.word_count,
                p.status, p.processing_engine, p.created_at,
                s.topics_json,
                (SELECT COUNT(*) FROM quizzes q WHERE q.pdf_id = p.id) as quiz_count,
                (SELECT COUNT(*) FROM flashcards f WHERE f.pdf_id = p.id) as flashcard_count
         FROM pdfs p
         LEFT JOIN pdf_summaries s ON s.pdf_id = p.id
         WHERE p.user_id = ?
         ORDER BY p.created_at DESC`
      )
      .all(userId) as Array<Record<string, unknown>>;

    const pdfs = rows.map((row) => {
      let topics: DetectedTopic[] = [];
      try {
        topics = row.topics_json ? JSON.parse(String(row.topics_json)) : [];
      } catch {
        topics = [];
      }
      const { topics_json: _ignored, ...rest } = row;
      return {
        ...rest,
        topics: topics.slice(0, 5),
      };
    });

    res.json({ pdfs });
  } catch (err) {
    console.error('List PDFs error:', err);
    res.status(500).json({ error: 'Could not load your PDF library.' });
  }
});

// Upload a PDF and extract/process 100% offline
pdfRouter.post('/upload', upload.single('file'), async (req: AuthedRequest, res) => {
  try {
    const user = req.user!;
    if (!req.file || !req.file.buffer) {
      res.status(400).json({ error: 'Please select a PDF file to upload.' });
      return;
    }

    const customTitle = typeof req.body?.title === 'string' ? req.body.title : undefined;
    const pdfRecord = await ingestPdfBuffer(
      user.id,
      req.file.buffer,
      req.file.originalname || 'document.pdf',
      customTitle
    );

    res.status(201).json({ pdf: pdfRecord });
  } catch (err) {
    const code = err instanceof Error ? err.message : '';
    if (code === 'INVALID_PDF_FORMAT') {
      res.status(400).json({ error: 'Invalid file format. Please upload a valid PDF document (.pdf).' });
      return;
    }
    if (code === 'CORRUPT_OR_ENCRYPTED_PDF') {
      res.status(400).json({
        error: 'Unable to read this PDF. It may be corrupted or password-protected.',
      });
      return;
    }
    if (code === 'EMPTY_PDF' || code === 'EMPTY_TEXT_PDF') {
      res.status(400).json({
        error:
          'This PDF contains no extractable text (it may be empty or a scanned image without an embedded text layer).',
      });
      return;
    }
    console.error('PDF upload error:', err);
    res.status(500).json({ error: 'Failed to process PDF locally. Please try another file.' });
  }
});

// Load built-in real sample study PDF locally (zero internet required)
pdfRouter.post('/load-sample', async (req: AuthedRequest, res) => {
  try {
    const user = req.user!;
    const buffer = await createSampleStudyPdfBuffer();
    const pdfRecord = await ingestPdfBuffer(
      user.id,
      buffer,
      'Distributed_Systems_and_Consensus_Guide.pdf',
      'Distributed Systems & Consensus Study Guide'
    );
    res.status(201).json({ pdf: pdfRecord });
  } catch (err) {
    console.error('Load sample PDF error:', err);
    res.status(500).json({ error: 'Could not generate sample study PDF.' });
  }
});

// Get full PDF details, pages, summary, key points, topics, important questions, QA history
pdfRouter.get('/:id', (req: AuthedRequest, res) => {
  try {
    const userId = req.user!.id;
    const pdfId = req.params.id;

    const pdf = db
      .prepare(
        `SELECT id, title, original_filename, file_size, page_count, word_count,
                pages_json, status, processing_engine, created_at
         FROM pdfs
         WHERE id = ? AND user_id = ?`
      )
      .get(pdfId, userId) as Record<string, unknown> | undefined;

    if (!pdf) {
      res.status(404).json({ error: 'PDF document not found.' });
      return;
    }

    const summaryRow = db
      .prepare(
        `SELECT summary_text, key_points_json, topics_json, important_questions_json, engine_used, created_at
         FROM pdf_summaries WHERE pdf_id = ? AND user_id = ?`
      )
      .get(pdfId, userId) as Record<string, unknown> | undefined;

    const qaRows = db
      .prepare(
        `SELECT id, question, answer, citations_json, engine_used, created_at
         FROM pdf_qa_history WHERE pdf_id = ? AND user_id = ?
         ORDER BY created_at DESC LIMIT 40`
      )
      .all(pdfId, userId) as Array<Record<string, unknown>>;

    const quizzes = db
      .prepare(
        `SELECT q.id, q.title, q.difficulty, q.question_count, q.engine_used, q.created_at,
                (SELECT MAX(percentage) FROM quiz_attempts a WHERE a.quiz_id = q.id) as best_score,
                (SELECT COUNT(*) FROM quiz_attempts a WHERE a.quiz_id = q.id) as attempt_count
         FROM quizzes q
         WHERE q.pdf_id = ? AND q.user_id = ?
         ORDER BY q.created_at DESC`
      )
      .all(pdfId, userId);

    const flashcardsCount = (
      db
        .prepare(`SELECT COUNT(*) as c FROM flashcards WHERE pdf_id = ? AND user_id = ?`)
        .get(pdfId, userId) as { c: number }
    ).c;

    res.json({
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
        pages: JSON.parse(String(pdf.pages_json || '[]')),
      },
      summary: summaryRow
        ? {
            summaryText: summaryRow.summary_text,
            keyPoints: JSON.parse(String(summaryRow.key_points_json || '[]')),
            topics: JSON.parse(String(summaryRow.topics_json || '[]')),
            importantQuestions: JSON.parse(String(summaryRow.important_questions_json || '[]')),
            engineUsed: summaryRow.engine_used,
            createdAt: summaryRow.created_at,
          }
        : null,
      qaHistory: qaRows.map((row) => ({
        id: row.id,
        question: row.question,
        answer: row.answer,
        citations: JSON.parse(String(row.citations_json || '[]')),
        engineUsed: row.engine_used,
        createdAt: row.created_at,
      })),
      quizzes,
      flashcardsCount,
    });
  } catch (err) {
    console.error('Get PDF detail error:', err);
    res.status(500).json({ error: 'Failed to load PDF study workspace.' });
  }
});

// Search inside a PDF locally
pdfRouter.get('/:id/search', (req: AuthedRequest, res) => {
  try {
    const userId = req.user!.id;
    const pdfId = req.params.id;
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';

    if (q.length < 2) {
      res.json({ matches: [] });
      return;
    }

    const pdf = db
      .prepare(`SELECT pages_json FROM pdfs WHERE id = ? AND user_id = ?`)
      .get(pdfId, userId) as { pages_json: string } | undefined;

    if (!pdf) {
      res.status(404).json({ error: 'PDF not found.' });
      return;
    }

    const pages = JSON.parse(pdf.pages_json) as ExtractedPage[];
    const lowerQ = q.toLowerCase();
    const matches: Array<{ pageNumber: number; snippet: string; matchCount: number }> = [];

    for (const page of pages) {
      const lowerText = page.text.toLowerCase();
      let idx = lowerText.indexOf(lowerQ);
      if (idx === -1) continue;

      let count = 0;
      let searchPos = 0;
      while ((searchPos = lowerText.indexOf(lowerQ, searchPos)) !== -1) {
        count++;
        searchPos += lowerQ.length;
      }

      const start = Math.max(0, idx - 90);
      const end = Math.min(page.text.length, idx + q.length + 140);
      const prefix = start > 0 ? '...' : '';
      const suffix = end < page.text.length ? '...' : '';

      matches.push({
        pageNumber: page.pageNumber,
        snippet: `${prefix}${page.text.slice(start, end)}${suffix}`,
        matchCount: count,
      });
    }

    res.json({ matches });
  } catch (err) {
    console.error('Search PDF error:', err);
    res.status(500).json({ error: 'PDF search failed.' });
  }
});

// Regenerate offline summary / key points / topics / important questions locally
pdfRouter.post('/:id/summary', async (req: AuthedRequest, res) => {
  try {
    const user = req.user!;
    const pdfId = req.params.id;

    const pdf = db
      .prepare(`SELECT id, title, pages_json FROM pdfs WHERE id = ? AND user_id = ?`)
      .get(pdfId, user.id) as { id: string; title: string; pages_json: string } | undefined;

    if (!pdf) {
      res.status(404).json({ error: 'PDF document not found.' });
      return;
    }

    const pages = JSON.parse(pdf.pages_json) as ExtractedPage[];
    const summaryResult = generateOfflineSummary(pages, pdf.title);

    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO pdf_summaries (id, pdf_id, user_id, summary_text, key_points_json, topics_json, important_questions_json, engine_used, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(pdf_id) DO UPDATE SET
         summary_text = excluded.summary_text,
         key_points_json = excluded.key_points_json,
         topics_json = excluded.topics_json,
         important_questions_json = excluded.important_questions_json,
         engine_used = excluded.engine_used,
         created_at = excluded.created_at`
    ).run(
      `sum_${crypto.randomUUID()}`,
      pdfId,
      user.id,
      summaryResult.summaryText,
      JSON.stringify(summaryResult.keyPoints),
      JSON.stringify(summaryResult.topics),
      JSON.stringify(summaryResult.importantQuestions),
      summaryResult.engineUsed,
      now
    );

    res.json({
      summary: {
        summaryText: summaryResult.summaryText,
        keyPoints: summaryResult.keyPoints,
        topics: summaryResult.topics,
        importantQuestions: summaryResult.importantQuestions,
        engineUsed: summaryResult.engineUsed,
        createdAt: now,
      },
    });
  } catch (err) {
    console.error('Offline summary error:', err);
    res.status(500).json({ error: 'Could not regenerate offline summary.' });
  }
});

// Ask a question about the PDF 100% OFFLINE (Local BM25 RAG)
pdfRouter.post('/:id/ask', (req: AuthedRequest, res) => {
  try {
    const user = req.user!;
    const pdfId = req.params.id;
    const question = typeof req.body?.question === 'string' ? req.body.question.trim() : '';

    if (question.length < 2) {
      res.status(400).json({ error: 'Please enter a question about your PDF.' });
      return;
    }

    const pdf = db
      .prepare(`SELECT id, title, pages_json FROM pdfs WHERE id = ? AND user_id = ?`)
      .get(pdfId, user.id) as { id: string; title: string; pages_json: string } | undefined;

    if (!pdf) {
      res.status(404).json({ error: 'PDF document not found.' });
      return;
    }

    const chunkRows = db
      .prepare(
        `SELECT page_number as pageNumber, chunk_index as chunkIndex, content, word_count as wordCount
         FROM pdf_chunks WHERE pdf_id = ? AND user_id = ? ORDER BY chunk_index ASC`
      )
      .all(pdfId, user.id) as PdfChunkInput[];

    const pages = JSON.parse(pdf.pages_json) as ExtractedPage[];

    const qaResult = answerOfflinePdfQuestion(question, chunkRows, pages, pdf.title);

    const qaId = `qa_${crypto.randomUUID()}`;
    const now = new Date().toISOString();

    db.prepare(
      `INSERT INTO pdf_qa_history (id, pdf_id, user_id, question, answer, citations_json, engine_used, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      qaId,
      pdfId,
      user.id,
      question,
      qaResult.answer,
      JSON.stringify(qaResult.citations),
      qaResult.engineUsed,
      now
    );

    logActivity(user.id, 'pdf_qa', `Asked offline PDF question in ${pdf.title}`);

    res.json({
      entry: {
        id: qaId,
        question,
        answer: qaResult.answer,
        citations: qaResult.citations,
        engineUsed: qaResult.engineUsed,
        createdAt: now,
      },
    });
  } catch (err) {
    console.error('Offline PDF Q&A error:', err);
    res.status(500).json({ error: 'Offline PDF question answering failed.' });
  }
});

// Generate an offline MCQ Quiz directly from PDF content
pdfRouter.post('/:id/quiz', async (req: AuthedRequest, res) => {
  try {
    const userId = req.user!.id;
    const pdfId = req.params.id;
    const requestedCount = Number(req.body?.questionCount) || 6;
    const questionCount = Math.min(Math.max(3, requestedCount), 15);
    const difficulty =
      req.body?.difficulty === 'easy' || req.body?.difficulty === 'hard'
        ? req.body.difficulty
        : 'medium';

    const pdf = db
      .prepare(`SELECT id, title, pages_json FROM pdfs WHERE id = ? AND user_id = ?`)
      .get(pdfId, userId) as { id: string; title: string; pages_json: string } | undefined;

    if (!pdf) {
      res.status(404).json({ error: 'PDF document not found.' });
      return;
    }

    const summaryRow = db
      .prepare(`SELECT topics_json FROM pdf_summaries WHERE pdf_id = ? AND user_id = ?`)
      .get(pdfId, userId) as { topics_json: string } | undefined;

    const topics: DetectedTopic[] = summaryRow ? JSON.parse(summaryRow.topics_json) : [];
    const pages = JSON.parse(pdf.pages_json) as ExtractedPage[];

    const generated = await generateOfflineQuiz(pages, topics, questionCount, difficulty);

    if (generated.questions.length === 0) {
      res.status(422).json({
        error:
          'This PDF does not contain enough structured text to generate multiple-choice questions. Try a richer text PDF.',
      });
      return;
    }

    const quizId = `quiz_${crypto.randomUUID()}`;
    const now = new Date().toISOString();
    const quizTitle = `${pdf.title} — ${difficulty.charAt(0).toUpperCase() + difficulty.slice(1)} Quiz`;

    const tx = db.transaction(() => {
      db.prepare(
        `INSERT INTO quizzes (id, user_id, pdf_id, title, difficulty, question_count, engine_used, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        quizId,
        userId,
        pdfId,
        quizTitle,
        difficulty,
        generated.questions.length,
        generated.engineUsed,
        now
      );

      const insertQ = db.prepare(
        `INSERT INTO quiz_questions (id, quiz_id, question_index, question_text, options_json, correct_index, explanation, topic, source_page)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );
      generated.questions.forEach((q, idx) => {
        insertQ.run(
          `qq_${crypto.randomUUID()}`,
          quizId,
          idx,
          q.questionText,
          JSON.stringify(q.options),
          q.correctIndex,
          q.explanation,
          q.topic,
          q.sourcePage
        );
      });
    });

    tx();
    logActivity(userId, 'quiz_generated', `Generated offline quiz for ${pdf.title}`, { quizId });

    const savedQuestions = db
      .prepare(
        `SELECT id, question_index, question_text, options_json, correct_index, explanation, topic, source_page
         FROM quiz_questions WHERE quiz_id = ? ORDER BY question_index ASC`
      )
      .all(quizId) as Array<Record<string, unknown>>;

    res.status(201).json({
      quiz: {
        id: quizId,
        pdf_id: pdfId,
        title: quizTitle,
        difficulty,
        question_count: generated.questions.length,
        engine_used: generated.engineUsed,
        created_at: now,
        questions: savedQuestions.map((q) => ({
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
    console.error('Offline quiz generation error:', err);
    res.status(500).json({ error: 'Quiz generation failed. Please try again.' });
  }
});

// Generate offline flashcards from PDF content
pdfRouter.post('/:id/flashcards', (req: AuthedRequest, res) => {
  try {
    const userId = req.user!.id;
    const pdfId = req.params.id;
    const requestedCount = Number(req.body?.count) || 10;
    const count = Math.min(Math.max(4, requestedCount), 20);

    const pdf = db
      .prepare(`SELECT id, title, pages_json FROM pdfs WHERE id = ? AND user_id = ?`)
      .get(pdfId, userId) as { id: string; title: string; pages_json: string } | undefined;

    if (!pdf) {
      res.status(404).json({ error: 'PDF document not found.' });
      return;
    }

    const summaryRow = db
      .prepare(`SELECT topics_json FROM pdf_summaries WHERE pdf_id = ? AND user_id = ?`)
      .get(pdfId, userId) as { topics_json: string } | undefined;

    const topics: DetectedTopic[] = summaryRow ? JSON.parse(summaryRow.topics_json) : [];
    const pages = JSON.parse(pdf.pages_json) as ExtractedPage[];

    const generated = generateOfflineFlashcards(pages, topics, count);
    const now = new Date().toISOString();

    const createdCards: Array<Record<string, unknown>> = [];
    const tx = db.transaction(() => {
      const insertCard = db.prepare(
        `INSERT INTO flashcards (id, user_id, pdf_id, topic, front, back, source_page, confidence_level, review_count, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 0, 0, ?)`
      );
      for (const card of generated.flashcards) {
        const id = `fc_${crypto.randomUUID()}`;
        insertCard.run(id, userId, pdfId, card.topic, card.front, card.back, card.sourcePage, now);
        createdCards.push({
          id,
          pdf_id: pdfId,
          pdf_title: pdf.title,
          topic: card.topic,
          front: card.front,
          back: card.back,
          source_page: card.sourcePage,
          confidence_level: 0,
          review_count: 0,
          created_at: now,
        });
      }
    });

    tx();
    logActivity(userId, 'flashcards_generated', `Generated ${createdCards.length} flashcards for ${pdf.title}`);

    res.status(201).json({
      flashcards: createdCards,
      engineUsed: generated.engineUsed,
    });
  } catch (err) {
    console.error('Offline flashcards generation error:', err);
    res.status(500).json({ error: 'Failed to generate flashcards from PDF.' });
  }
});

// Delete a PDF and its local file
pdfRouter.delete('/:id', (req: AuthedRequest, res) => {
  try {
    const userId = req.user!.id;
    const pdfId = req.params.id;
    const row = db
      .prepare(`SELECT file_path FROM pdfs WHERE id = ? AND user_id = ?`)
      .get(pdfId, userId) as { file_path: string } | undefined;

    if (!row) {
      res.status(404).json({ error: 'PDF document not found.' });
      return;
    }

    db.prepare(`DELETE FROM pdfs WHERE id = ? AND user_id = ?`).run(pdfId, userId);
    deleteLocalPdfFile(row.file_path);

    res.json({ success: true });
  } catch (err) {
    console.error('Delete PDF error:', err);
    res.status(500).json({ error: 'Could not delete PDF.' });
  }
});
