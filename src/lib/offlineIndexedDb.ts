/**
 * LOCAL BROWSER INDEXEDDB STORE FOR 100% OFFLINE STUDY PERSISTENCE
 * Stores PDFs, summaries, local Q&A history, quizzes, quiz attempts, flashcards,
 * study tasks, and activity logs privately per student account directly on the user's device.
 */
import type {
  FlashcardItem,
  PdfQaEntry,
  PdfSummary,
  QuizQuestion,
  QuizSubmissionResult,
  StudyTask,
} from '../types';
import type { BrowserExtractedPage, BrowserPdfChunk } from './browserPdfExtractor';

const DB_NAME = 'edusync_offline_study_v1';
const DB_VERSION = 2;

export type StoreName =
  | 'pdfs'
  | 'quizzes'
  | 'quiz_attempts'
  | 'flashcards'
  | 'study_tasks'
  | 'activity_logs'
  | 'chat_sessions'
  | 'chat_messages';

export interface StoredPdfRecord {
  id: string;
  user_id: string;
  title: string;
  original_filename: string;
  file_size: number;
  page_count: number;
  word_count: number;
  status: string;
  processing_engine: string;
  created_at: string;
  pages: BrowserExtractedPage[];
  chunks: BrowserPdfChunk[];
  summary: PdfSummary | null;
  qaHistory: PdfQaEntry[];
}

export interface StoredQuizRecord {
  id: string;
  user_id: string;
  pdf_id: string;
  pdf_title: string;
  title: string;
  difficulty: 'easy' | 'medium' | 'hard';
  question_count: number;
  engine_used: string;
  created_at: string;
  questions: QuizQuestion[];
}

export interface StoredQuizAttemptRecord {
  id: string;
  user_id: string;
  quiz_id: string;
  pdf_id: string;
  quiz_title: string;
  pdf_title: string;
  score: number;
  total_questions: number;
  percentage: number;
  time_spent_seconds: number;
  topicBreakdown: QuizSubmissionResult['topicBreakdown'];
  weakTopics: string[];
  results: QuizSubmissionResult['results'];
  recommendation: string;
  created_at: string;
}

export interface StoredFlashcardRecord extends FlashcardItem {
  user_id: string;
}

export interface StoredTaskRecord extends StudyTask {
  user_id: string;
}

export interface StoredActivityRecord {
  id: string;
  user_id: string;
  activity_type: string;
  label: string;
  created_at: string;
}

export interface StoredChatSessionRecord {
  id: string;
  user_id: string;
  title: string;
  created_at: string;
  updated_at: string;
  message_count: number;
  last_message: string | null;
}

export interface StoredChatMessageRecord {
  id: string;
  session_id: string;
  user_id: string;
  role: 'user' | 'assistant';
  content: string;
  created_at: string;
}

let dbPromise: Promise<IDBDatabase> | null = null;

function openOfflineDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;

  dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      const stores: StoreName[] = [
        'pdfs',
        'quizzes',
        'quiz_attempts',
        'flashcards',
        'study_tasks',
        'activity_logs',
        'chat_sessions',
        'chat_messages',
      ];
      for (const name of stores) {
        if (!db.objectStoreNames.contains(name)) {
          const store = db.createObjectStore(name, { keyPath: 'id' });
          store.createIndex('user_id', 'user_id', { unique: false });
          if (name === 'chat_messages') {
            store.createIndex('session_id', 'session_id', { unique: false });
          }
        } else if (name === 'chat_messages' && request.transaction) {
          const existingStore = request.transaction.objectStore(name);
          if (!existingStore.indexNames.contains('session_id')) {
            existingStore.createIndex('session_id', 'session_id', { unique: false });
          }
        }
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => {
      dbPromise = null;
      reject(request.error || new Error('Could not open local browser storage (IndexedDB).'));
    };
  });

  return dbPromise;
}

export async function idbGetAllByUser<T>(storeName: StoreName, userId: string): Promise<T[]> {
  const db = await openOfflineDb();
  return new Promise<T[]>((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const store = tx.objectStore(storeName);
    const index = store.index('user_id');
    const req = index.getAll(IDBKeyRange.only(userId));
    req.onsuccess = () => resolve((req.result as T[]) || []);
    req.onerror = () => reject(req.error);
  });
}

export async function idbGetById<T>(storeName: StoreName, id: string): Promise<T | undefined> {
  const db = await openOfflineDb();
  return new Promise<T | undefined>((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const store = tx.objectStore(storeName);
    const req = store.get(id);
    req.onsuccess = () => resolve(req.result as T | undefined);
    req.onerror = () => reject(req.error);
  });
}

export async function idbPut<T extends { id: string }>(storeName: StoreName, value: T): Promise<void> {
  const db = await openOfflineDb();
  return new Promise<void>((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    const store = tx.objectStore(storeName);
    store.put(value);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function idbDelete(storeName: StoreName, id: string): Promise<void> {
  const db = await openOfflineDb();
  return new Promise<void>((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    const store = tx.objectStore(storeName);
    store.delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function idbGetAllByIndex<T>(
  storeName: StoreName,
  indexName: string,
  key: IDBValidKey
): Promise<T[]> {
  const db = await openOfflineDb();
  return new Promise<T[]>((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const store = tx.objectStore(storeName);
    const index = store.index(indexName);
    const req = index.getAll(IDBKeyRange.only(key));
    req.onsuccess = () => resolve((req.result as T[]) || []);
    req.onerror = () => reject(req.error);
  });
}

export async function idbPutMany<T extends { id: string }>(
  storeName: StoreName,
  values: T[]
): Promise<void> {
  if (values.length === 0) return;
  const db = await openOfflineDb();
  return new Promise<void>((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    const store = tx.objectStore(storeName);
    for (const value of values) {
      store.put(value);
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function idbDeleteByIndex(
  storeName: StoreName,
  indexName: string,
  key: IDBValidKey
): Promise<void> {
  const db = await openOfflineDb();
  return new Promise<void>((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    const store = tx.objectStore(storeName);
    const index = store.index(indexName);
    const req = index.openKeyCursor(IDBKeyRange.only(key));
    req.onsuccess = () => {
      const cursor = req.result;
      if (cursor) {
        store.delete(cursor.primaryKey);
        cursor.continue();
      }
    };
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function idbLogActivity(
  userId: string,
  activityType: string,
  label: string
): Promise<void> {
  const entry: StoredActivityRecord = {
    id: `act_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    user_id: userId,
    activity_type: activityType,
    label,
    created_at: new Date().toISOString(),
  };
  await idbPut('activity_logs', entry);
}
