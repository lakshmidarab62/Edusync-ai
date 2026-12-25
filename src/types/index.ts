export interface User {
  id: string;
  name: string;
  email: string;
  major: string;
  study_goal: string;
  daily_goal_minutes: number;
  theme_preference: 'dark' | 'light';
  created_at: string;
}

export interface DetectedTopic {
  name: string;
  relevance: number;
  mentionCount: number;
  pages: number[];
  snippet: string;
}

export interface KeyPointItem {
  point: string;
  pageNumber: number;
  topic: string;
}

export interface ImportantQuestionItem {
  question: string;
  answer: string;
  topic: string;
  pageNumber: number;
}

export interface PdfListItem {
  id: string;
  title: string;
  original_filename: string;
  file_size: number;
  page_count: number;
  word_count: number;
  status: string;
  processing_engine: string;
  created_at: string;
  quiz_count?: number;
  flashcard_count?: number;
  topics?: DetectedTopic[];
}

export interface ExtractedPage {
  pageNumber: number;
  text: string;
  wordCount: number;
}

export interface PdfSummary {
  summaryText: string;
  keyPoints: KeyPointItem[];
  topics: DetectedTopic[];
  importantQuestions: ImportantQuestionItem[];
  engineUsed: string;
  createdAt: string;
}

export interface PdfQaCitation {
  pageNumber: number;
  excerpt: string;
  relevance: number;
}

export interface PdfQaEntry {
  id: string;
  question: string;
  answer: string;
  citations: PdfQaCitation[];
  engineUsed: string;
  createdAt: string;
}

export interface QuizSummaryItem {
  id: string;
  pdf_id: string;
  pdf_title?: string;
  title: string;
  difficulty: 'easy' | 'medium' | 'hard';
  question_count: number;
  engine_used: string;
  created_at: string;
  attempt_count?: number;
  best_score?: number | null;
  latest_score?: number | null;
}

export interface QuizQuestion {
  id: string;
  questionIndex: number;
  questionText: string;
  options: string[];
  correctIndex: number;
  explanation: string;
  topic: string;
  sourcePage: number;
}

export interface QuizDetail extends QuizSummaryItem {
  questions: QuizQuestion[];
}

export interface TopicAccuracy {
  topic: string;
  correct: number;
  total: number;
  accuracy: number;
}

export interface QuizSubmissionResult {
  id: string;
  quizId: string;
  score: number;
  totalQuestions: number;
  percentage: number;
  timeSpentSeconds: number;
  topicBreakdown: TopicAccuracy[];
  weakTopics: string[];
  recommendation: string;
  results: Array<{
    questionId: string;
    questionText: string;
    options: string[];
    selectedIndex: number;
    correctIndex: number;
    isCorrect: boolean;
    explanation: string;
    topic: string;
    sourcePage: number;
  }>;
  createdAt: string;
}

export interface FlashcardItem {
  id: string;
  pdf_id: string | null;
  pdf_title: string;
  topic: string;
  front: string;
  back: string;
  source_page: number;
  confidence_level: number;
  review_count: number;
  last_reviewed_at: string | null;
  created_at: string;
}

export interface ChatSession {
  id: string;
  title: string;
  created_at: string;
  updated_at: string;
  message_count: number;
  last_message: string | null;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  created_at: string;
}

export interface StudyTask {
  id: string;
  pdf_id: string | null;
  pdf_title: string | null;
  title: string;
  subject: string;
  due_date: string | null;
  priority: 'high' | 'medium' | 'low';
  status: 'pending' | 'in_progress' | 'completed';
  duration_minutes: number;
  notes: string;
  created_at: string;
}

export interface AnalyticsData {
  overview: {
    pdfCount: number;
    totalPages: number;
    chatCount: number;
    quizAttemptsCount: number;
    avgQuizScore: number;
    studyProgress: number;
    flashcardsTotal: number;
    flashcardsMastered: number;
    flashcardReviews: number;
    tasksTotal: number;
    tasksCompleted: number;
    studyMinutesCompleted: number;
  };
  quizTrend: Array<{
    attemptLabel: string;
    quizTitle: string;
    percentage: number;
    score: string;
    date: string;
  }>;
  topicMastery: TopicAccuracy[];
  weakTopics: TopicAccuracy[];
  weeklyActivity: Array<{
    date: string;
    label: string;
    actions: number;
  }>;
  recentPdfs: Array<{
    id: string;
    title: string;
    page_count: number;
    word_count: number;
    processing_engine: string;
    created_at: string;
  }>;
  recentChats: Array<{
    id: string;
    title: string;
    updated_at: string;
    message_count: number;
  }>;
  recentActivity: Array<{
    id: string;
    activity_type: string;
    label: string;
    created_at: string;
  }>;
}

export interface AiSystemStatus {
  onlineChat: {
    available: boolean;
    engine: string;
    mode: 'online';
    note: string;
  };
  offlinePdf: {
    available: boolean;
    mode: 'offline';
    extractionEngine: string;
    nlpEngine: string;
    activeEngine: string;
    privacyGuarantee: string;
  };
}
