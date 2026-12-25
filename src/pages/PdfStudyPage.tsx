import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  FileText,
  GraduationCap,
  HelpCircle,
  Layers,
  ListChecks,
  Loader2,
  MessageSquare,
  RefreshCw,
  Search,
  Send,
  Sparkles,
  WifiOff,
} from 'lucide-react';
import { MarkdownRenderer } from '../components/MarkdownRenderer';
import { api, extractErrorMessage } from '../lib/api';
import type { ExtractedPage, PdfQaEntry, PdfSummary, QuizSummaryItem } from '../types';

type StudyTab = 'summary' | 'points' | 'questions' | 'ask' | 'quiz' | 'flashcards';

interface PdfDetailPayload {
  pdf: {
    id: string;
    title: string;
    original_filename: string;
    file_size: number;
    page_count: number;
    word_count: number;
    processing_engine: string;
    created_at: string;
    pages: ExtractedPage[];
  };
  summary: PdfSummary | null;
  qaHistory: PdfQaEntry[];
  quizzes: QuizSummaryItem[];
  flashcardsCount: number;
}

export function PdfStudyPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();

  const [detail, setDetail] = useState<PdfDetailPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<StudyTab>('summary');
  const [currentPage, setCurrentPage] = useState(1);

  // Local PDF Search state
  const [searchInput, setSearchInput] = useState('');
  const [searching, setSearching] = useState(false);
  const [searchMatches, setSearchMatches] = useState<
    Array<{ pageNumber: number; snippet: string; matchCount: number }>
  >([]);

  // Action states
  const [regeneratingSummary, setRegeneratingSummary] = useState(false);
  const [qaInput, setQaInput] = useState('');
  const [askingPdf, setAskingPdf] = useState(false);
  const [expandedQuestionIdx, setExpandedQuestionIdx] = useState<number | null>(0);

  // Quiz generation controls
  const [quizCount, setQuizCount] = useState(6);
  const [quizDifficulty, setQuizDifficulty] = useState<'easy' | 'medium' | 'hard'>('medium');
  const [generatingQuiz, setGeneratingQuiz] = useState(false);

  // Flashcards generation controls
  const [flashcardCount, setFlashcardCount] = useState(10);
  const [generatingCards, setGeneratingCards] = useState(false);
  const [generatedCardsMessage, setGeneratedCardsMessage] = useState<string | null>(null);

  const loadDetail = async () => {
    if (!id) return;
    setLoading(true);
    setError(null);
    try {
      const { data } = await api.get<PdfDetailPayload>(`/pdfs/${encodeURIComponent(id)}`);
      setDetail(data);
    } catch (err) {
      setError(extractErrorMessage(err, 'Could not load PDF study workspace.'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadDetail();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!id || searchInput.trim().length < 2) {
      setSearchMatches([]);
      return;
    }
    setSearching(true);
    try {
      const { data } = await api.get<{
        matches: Array<{ pageNumber: number; snippet: string; matchCount: number }>;
      }>(`/pdfs/${encodeURIComponent(id)}/search`, { params: { q: searchInput.trim() } });
      setSearchMatches(data.matches);
    } catch (err) {
      setError(extractErrorMessage(err, 'PDF search failed.'));
    } finally {
      setSearching(false);
    }
  };

  const handleRegenerateSummary = async () => {
    if (!id) return;
    setRegeneratingSummary(true);
    setError(null);
    try {
      const { data } = await api.post<{ summary: PdfSummary }>(
        `/pdfs/${encodeURIComponent(id)}/summary`
      );
      setDetail((prev) => (prev ? { ...prev, summary: data.summary } : prev));
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to regenerate offline summary.'));
    } finally {
      setRegeneratingSummary(false);
    }
  };

  const handleAskPdf = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!id || qaInput.trim().length < 2 || askingPdf) return;
    setAskingPdf(true);
    setError(null);
    try {
      const { data } = await api.post<{ entry: PdfQaEntry }>(
        `/pdfs/${encodeURIComponent(id)}/ask`,
        { question: qaInput.trim() }
      );
      setDetail((prev) =>
        prev ? { ...prev, qaHistory: [data.entry, ...prev.qaHistory] } : prev
      );
      setQaInput('');
    } catch (err) {
      setError(extractErrorMessage(err, 'Offline PDF Q&A failed.'));
    } finally {
      setAskingPdf(false);
    }
  };

  const handleGenerateQuiz = async () => {
    if (!id || generatingQuiz) return;
    setGeneratingQuiz(true);
    setError(null);
    try {
      const { data } = await api.post<{ quiz: { id: string } }>(
        `/pdfs/${encodeURIComponent(id)}/quiz`,
        { questionCount: quizCount, difficulty: quizDifficulty }
      );
      navigate(`/quizzes?take=${data.quiz.id}`);
    } catch (err) {
      setError(extractErrorMessage(err, 'Could not generate quiz from this PDF.'));
    } finally {
      setGeneratingQuiz(false);
    }
  };

  const handleGenerateFlashcards = async () => {
    if (!id || generatingCards) return;
    setGeneratingCards(true);
    setError(null);
    setGeneratedCardsMessage(null);
    try {
      const { data } = await api.post<{ flashcards: unknown[]; engineUsed: string }>(
        `/pdfs/${encodeURIComponent(id)}/flashcards`,
        { count: flashcardCount }
      );
      setDetail((prev) =>
        prev ? { ...prev, flashcardsCount: prev.flashcardsCount + data.flashcards.length } : prev
      );
      setGeneratedCardsMessage(
        `Created ${data.flashcards.length} offline flashcards directly from "${detail?.pdf.title}".`
      );
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to generate flashcards.'));
    } finally {
      setGeneratingCards(false);
    }
  };

  if (loading) {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
        <div className="h-16 rounded-xl bg-slate-200/70 dark:bg-slate-800/60 animate-pulse" />
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-5 h-[560px] rounded-2xl bg-slate-200/70 dark:bg-slate-800/60 animate-pulse" />
          <div className="lg:col-span-7 h-[560px] rounded-2xl bg-slate-200/70 dark:bg-slate-800/60 animate-pulse" />
        </div>
      </div>
    );
  }

  if (!detail) {
    return (
      <div className="max-w-3xl mx-auto px-6 py-16 text-center">
        <AlertCircle className="w-10 h-10 text-rose-400 mx-auto mb-3" />
        <p className="text-base font-semibold text-slate-900 dark:text-white">
          {error || 'PDF document not found.'}
        </p>
        <Link
          to="/pdfs"
          className="inline-flex items-center gap-2 mt-4 px-4 py-2 rounded-lg text-sm font-semibold text-white bg-indigo-600"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to My PDFs
        </Link>
      </div>
    );
  }

  const { pdf, summary, qaHistory, quizzes, flashcardsCount } = detail;
  const activePageData = pdf.pages.find((p) => p.pageNumber === currentPage) || pdf.pages[0];

  const TABS: Array<{ id: StudyTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'summary', label: 'Summary', icon: BookOpen },
    { id: 'points', label: 'Key Points & Topics', icon: ListChecks },
    { id: 'questions', label: 'Exam Q&A', icon: HelpCircle },
    { id: 'ask', label: 'Ask PDF', icon: MessageSquare },
    { id: 'quiz', label: 'Quiz', icon: GraduationCap },
    { id: 'flashcards', label: 'Flashcards', icon: Layers },
  ];

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-5">
      {/* Top Document Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <Link to="/pdfs" className="inline-flex items-center gap-1 hover:text-sky-500">
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>My PDFs</span>
            </Link>
            <span>·</span>
            <span className="inline-flex items-center gap-1 text-teal-600 dark:text-teal-400 font-medium">
              <WifiOff className="w-3.5 h-3.5" />
              <span>Offline Local Study</span>
            </span>
          </div>
          <h2 className="mt-1 font-display text-xl sm:text-2xl font-bold text-slate-900 dark:text-white truncate">
            {pdf.title}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
            {pdf.page_count} pages · {pdf.word_count.toLocaleString()} words · {summary?.engineUsed || pdf.processing_engine}
          </p>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => setActiveTab('quiz')}
            className="px-3.5 py-2 rounded-lg text-xs font-semibold text-white bg-gradient-to-r from-indigo-600 to-teal-500 hover:brightness-110 whitespace-nowrap shrink-0"
          >
            Generate Quiz
          </button>
          <Link
            to={`/flashcards?pdfId=${pdf.id}`}
            className="px-3.5 py-2 rounded-lg text-xs font-semibold border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            Flashcards ({flashcardsCount})
          </Link>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-700 dark:text-rose-200 flex items-center gap-2.5"
        >
          <AlertCircle className="w-4 h-4 text-rose-500 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Split Workspace: Left Local PDF Reader + Right Offline Study Intelligence */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Pane: Local Page Reader & Search */}
        <section className="lg:col-span-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1326] flex flex-col overflow-hidden lg:sticky lg:top-20 lg:max-h-[calc(100vh-7rem)]">
          <div className="p-4 border-b border-slate-200 dark:border-slate-800 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200">
                <FileText className="w-4 h-4 text-sky-500" />
                <span>Local PDF Reader</span>
              </div>
              <div className="flex items-center gap-1.5 text-xs tabular-nums">
                <button
                  type="button"
                  disabled={currentPage <= 1}
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                  className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 disabled:opacity-40 hover:bg-slate-100 dark:hover:bg-slate-800"
                  aria-label="Previous page"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>
                <span className="px-2 font-mono text-slate-700 dark:text-slate-200">
                  Page {currentPage} / {pdf.page_count}
                </span>
                <button
                  type="button"
                  disabled={currentPage >= pdf.page_count}
                  onClick={() => setCurrentPage((p) => Math.min(pdf.page_count, p + 1))}
                  className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 disabled:opacity-40 hover:bg-slate-100 dark:hover:bg-slate-800"
                  aria-label="Next page"
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Local Search inside PDF */}
            <form onSubmit={handleSearch} className="flex items-center gap-2">
              <div className="relative flex-1">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder="Search inside this PDF..."
                  className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#060B18] text-xs text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:ring-1 focus:ring-sky-500"
                />
              </div>
              <button
                type="submit"
                disabled={searching}
                className="px-3 py-1.5 rounded-lg text-xs font-semibold border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
              >
                {searching ? '...' : 'Find'}
              </button>
            </form>

            {searchMatches.length > 0 && (
              <div className="max-h-36 overflow-y-auto space-y-1.5 pt-1">
                <div className="flex items-center justify-between text-[11px] text-slate-400">
                  <span>{searchMatches.length} matching page(s)</span>
                  <button
                    type="button"
                    onClick={() => {
                      setSearchMatches([]);
                      setSearchInput('');
                    }}
                    className="hover:text-slate-200 underline"
                  >
                    Clear
                  </button>
                </div>
                {searchMatches.map((m) => (
                  <button
                    key={m.pageNumber}
                    type="button"
                    onClick={() => setCurrentPage(m.pageNumber)}
                    className="w-full text-left p-2 rounded-lg bg-slate-50 dark:bg-[#060B18] border border-slate-200 dark:border-slate-800 hover:border-sky-500/60 transition-colors"
                  >
                    <p className="text-[11px] font-mono font-semibold text-teal-600 dark:text-teal-400">
                      Page {m.pageNumber} · {m.matchCount} match{m.matchCount > 1 ? 'es' : ''}
                    </p>
                    <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2 mt-0.5">
                      {m.snippet}
                    </p>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Extracted Page Text */}
          <div className="p-5 overflow-y-auto flex-1 text-sm leading-7 text-slate-800 dark:text-slate-200 whitespace-pre-wrap font-normal">
            {activePageData?.text || 'No text content on this page.'}
          </div>
        </section>

        {/* Right Pane: Offline AI Study Tabs */}
        <section className="lg:col-span-7 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1326] overflow-hidden">
          {/* Interactive Tab Strip */}
          <div className="p-2 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#091022] flex items-center gap-1 overflow-x-auto">
            {TABS.map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    isActive
                      ? 'bg-white dark:bg-[#13203E] text-indigo-700 dark:text-sky-300 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          <div className="p-6">
            {/* TAB 1: SUMMARY */}
            {activeTab === 'summary' && (
              <div className="space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
                      Offline Document Summary
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      Generated locally using {summary?.engineUsed}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleRegenerateSummary()}
                    disabled={regeneratingSummary}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${regeneratingSummary ? 'animate-spin' : ''}`} />
                    <span>{regeneratingSummary ? 'Reading your PDF...' : 'Refresh Summary'}</span>
                  </button>
                </div>

                {summary ? (
                  <MarkdownRenderer content={summary.summaryText} />
                ) : (
                  <p className="text-sm text-slate-500">Summary not generated yet.</p>
                )}
              </div>
            )}

            {/* TAB 2: KEY POINTS & TOPICS */}
            {activeTab === 'points' && summary && (
              <div className="space-y-8">
                <div>
                  <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-white mb-4">
                    Detected Topics ({summary.topics.length})
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    {summary.topics.map((topic) => (
                      <div
                        key={topic.name}
                        className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#091022]"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                            {topic.name}
                          </p>
                          <span className="font-mono text-xs text-teal-600 dark:text-teal-400 tabular-nums shrink-0">
                            {topic.relevance}%
                          </span>
                        </div>
                        <div className="mt-2 h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                          <div
                            className="h-full rounded-full bg-gradient-to-r from-indigo-500 to-teal-400"
                            style={{ width: `${topic.relevance}%` }}
                          />
                        </div>
                        <div className="mt-2.5 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                          <span>{topic.mentionCount} mentions</span>
                          <div className="flex items-center gap-1.5">
                            {topic.pages.slice(0, 4).map((pg) => (
                              <button
                                key={pg}
                                type="button"
                                onClick={() => setCurrentPage(pg)}
                                className="font-mono text-sky-600 dark:text-sky-400 hover:underline"
                              >
                                p.{pg}
                              </button>
                            ))}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <div>
                  <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-white mb-4">
                    Extracted Key Points ({summary.keyPoints.length})
                  </h3>
                  <ol className="space-y-3">
                    {summary.keyPoints.map((kp, i) => (
                      <li
                        key={i}
                        className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-[#091022] text-sm text-slate-800 dark:text-slate-200 leading-relaxed"
                      >
                        <p>{kp.point}</p>
                        <div className="mt-2 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                          <span>{kp.topic}</span>
                          <button
                            type="button"
                            onClick={() => setCurrentPage(kp.pageNumber)}
                            className="font-mono text-sky-600 dark:text-sky-400 hover:underline"
                          >
                            Jump to Page {kp.pageNumber}
                          </button>
                        </div>
                      </li>
                    ))}
                  </ol>
                </div>
              </div>
            )}

            {/* TAB 3: IMPORTANT EXAM QUESTIONS */}
            {activeTab === 'questions' && summary && (
              <div className="space-y-4">
                <div>
                  <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
                    Important Study Questions
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    High-yield questions extracted locally from definitions and core concepts in your PDF
                  </p>
                </div>

                <div className="space-y-3">
                  {summary.importantQuestions.map((item, idx) => {
                    const isOpen = expandedQuestionIdx === idx;
                    return (
                      <div
                        key={idx}
                        className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden"
                      >
                        <button
                          type="button"
                          onClick={() => setExpandedQuestionIdx(isOpen ? null : idx)}
                          className="w-full text-left px-4 py-3.5 bg-slate-50/70 dark:bg-[#091022] hover:bg-slate-100 dark:hover:bg-slate-800/50 transition-colors flex items-start justify-between gap-4"
                        >
                          <div>
                            <p className="text-sm font-semibold text-slate-900 dark:text-white">
                              {idx + 1}. {item.question}
                            </p>
                            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                              {item.topic} · Page {item.pageNumber}
                            </p>
                          </div>
                          <span className="text-xs font-medium text-sky-600 dark:text-sky-400 shrink-0">
                            {isOpen ? 'Hide Answer' : 'Show Answer'}
                          </span>
                        </button>
                        {isOpen && (
                          <div className="px-4 py-3.5 border-t border-slate-200 dark:border-slate-800 text-sm text-slate-700 dark:text-slate-300 leading-relaxed space-y-2">
                            <p>{item.answer}</p>
                            <button
                              type="button"
                              onClick={() => setCurrentPage(item.pageNumber)}
                              className="text-xs font-mono text-teal-600 dark:text-teal-400 hover:underline"
                            >
                              Verify on Page {item.pageNumber}
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* TAB 4: ASK PDF (OFFLINE LOCAL RAG) */}
            {activeTab === 'ask' && (
              <div className="space-y-5">
                <div>
                  <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
                    Ask Questions About This PDF (Offline)
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Retrieves answers instantaneously from your local PDF chunks using BM25 semantic
                    search. Zero internet required.
                  </p>
                </div>

                <form onSubmit={handleAskPdf} className="flex items-center gap-2.5">
                  <input
                    type="text"
                    value={qaInput}
                    onChange={(e) => setQaInput(e.target.value)}
                    disabled={askingPdf}
                    placeholder="Ask anything covered in this PDF..."
                    className="flex-1 px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#060B18] text-sm text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-500/60"
                  />
                  <button
                    type="submit"
                    disabled={askingPdf || qaInput.trim().length < 2}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold text-white bg-gradient-to-r from-teal-600 to-sky-600 hover:brightness-110 disabled:opacity-50 whitespace-nowrap shrink-0"
                  >
                    {askingPdf ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Searching PDF...</span>
                      </>
                    ) : (
                      <>
                        <Send className="w-4 h-4" />
                        <span>Ask Offline</span>
                      </>
                    )}
                  </button>
                </form>

                {summary && summary.topics.length > 0 && qaHistory.length === 0 && (
                  <div className="flex flex-wrap gap-2">
                    {summary.topics.slice(0, 3).map((t) => (
                      <button
                        key={t.name}
                        type="button"
                        onClick={() => setQaInput(`What does this PDF explain about ${t.name}?`)}
                        className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs text-slate-600 dark:text-slate-300 hover:border-teal-500/60 transition-colors"
                      >
                        Ask about {t.name}
                      </button>
                    ))}
                  </div>
                )}

                <div className="space-y-4">
                  {qaHistory.length === 0 ? (
                    <div className="py-10 text-center text-sm text-slate-500 dark:text-slate-400">
                      Ask your first question above to search across all {pdf.page_count} pages locally.
                    </div>
                  ) : (
                    qaHistory.map((item) => (
                      <div
                        key={item.id}
                        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#091022] p-4 space-y-3"
                      >
                        <p className="text-sm font-semibold text-slate-900 dark:text-white">
                          Q: {item.question}
                        </p>
                        <MarkdownRenderer content={item.answer} />

                        {item.citations.length > 0 && (
                          <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2">
                            <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                              Source Citations · {item.engineUsed}
                            </p>
                            <div className="space-y-1.5">
                              {item.citations.map((cit, ci) => (
                                <button
                                  key={ci}
                                  type="button"
                                  onClick={() => setCurrentPage(cit.pageNumber)}
                                  className="w-full text-left p-2.5 rounded-lg bg-white dark:bg-[#060B18] border border-slate-200 dark:border-slate-800 hover:border-teal-500/60 transition-colors"
                                >
                                  <div className="flex items-center justify-between text-[11px] font-mono text-teal-600 dark:text-teal-400">
                                    <span>Page {cit.pageNumber}</span>
                                    <span>{cit.relevance}% match</span>
                                  </div>
                                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-1 line-clamp-2">
                                    {cit.excerpt}
                                  </p>
                                </button>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}

            {/* TAB 5: GENERATE OFFLINE QUIZ */}
            {activeTab === 'quiz' && (
              <div className="space-y-6">
                <div>
                  <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
                    Generate Offline MCQ Quiz
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Creates multiple-choice questions and distractors directly from concepts in this PDF
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label
                      htmlFor="quizCount"
                      className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5"
                    >
                      Number of Questions ({quizCount})
                    </label>
                    <input
                      id="quizCount"
                      type="range"
                      min={3}
                      max={12}
                      value={quizCount}
                      onChange={(e) => setQuizCount(Number(e.target.value))}
                      className="w-full accent-teal-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                      Difficulty Level
                    </label>
                    <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#060B18] border border-slate-200 dark:border-slate-800">
                      {(['easy', 'medium', 'hard'] as const).map((lvl) => (
                        <button
                          key={lvl}
                          type="button"
                          onClick={() => setQuizDifficulty(lvl)}
                          className={`flex-1 py-1.5 text-xs font-semibold rounded-md capitalize transition-colors ${
                            quizDifficulty === lvl
                              ? 'bg-white dark:bg-[#13203E] text-indigo-700 dark:text-sky-300 shadow-xs'
                              : 'text-slate-600 dark:text-slate-400'
                          }`}
                        >
                          {lvl}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => void handleGenerateQuiz()}
                  disabled={generatingQuiz}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg text-sm font-semibold text-white bg-gradient-to-r from-indigo-600 to-teal-500 hover:brightness-110 disabled:opacity-60"
                >
                  {generatingQuiz ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Preparing your quiz...</span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-4 h-4" />
                      <span>Generate &amp; Start Quiz</span>
                    </>
                  )}
                </button>

                {quizzes.length > 0 && (
                  <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
                    <h4 className="text-sm font-semibold text-slate-900 dark:text-white">
                      Existing Quizzes for This PDF
                    </h4>
                    {quizzes.map((q) => (
                      <div
                        key={q.id}
                        className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4"
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-slate-900 dark:text-white truncate">
                            {q.title}
                          </p>
                          <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
                            {q.question_count} questions · {q.difficulty} · Best:{' '}
                            {q.best_score !== null && q.best_score !== undefined
                              ? `${q.best_score}%`
                              : 'Not attempted'}
                          </p>
                        </div>
                        <Link
                          to={`/quizzes?take=${q.id}`}
                          className="px-3 py-1.5 rounded-lg text-xs font-semibold text-sky-600 dark:text-sky-400 border border-sky-500/40 hover:bg-sky-500/10 whitespace-nowrap shrink-0"
                        >
                          Take Quiz
                        </Link>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* TAB 6: GENERATE FLASHCARDS */}
            {activeTab === 'flashcards' && (
              <div className="space-y-5">
                <div>
                  <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
                    Generate Offline Flashcards
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Automatically extract active-recall Q&amp;A cards from this document for spaced
                    repetition practice.
                  </p>
                </div>

                <div>
                  <label
                    htmlFor="cardCount"
                    className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5"
                  >
                    Cards to Generate ({flashcardCount})
                  </label>
                  <input
                    id="cardCount"
                    type="range"
                    min={4}
                    max={16}
                    value={flashcardCount}
                    onChange={(e) => setFlashcardCount(Number(e.target.value))}
                    className="w-full max-w-sm accent-teal-500"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={() => void handleGenerateFlashcards()}
                    disabled={generatingCards}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg text-sm font-semibold text-white bg-gradient-to-r from-indigo-600 to-teal-500 hover:brightness-110 disabled:opacity-60"
                  >
                    {generatingCards ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Building flashcards...</span>
                      </>
                    ) : (
                      <>
                        <Layers className="w-4 h-4" />
                        <span>Generate Flashcards Offline</span>
                      </>
                    )}
                  </button>

                  {flashcardsCount > 0 && (
                    <Link
                      to={`/flashcards?pdfId=${pdf.id}`}
                      className="px-4 py-2.5 rounded-lg text-sm font-semibold border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      Study {flashcardsCount} Cards Now
                    </Link>
                  )}
                </div>

                {generatedCardsMessage && (
                  <div className="rounded-xl border border-teal-500/40 bg-teal-500/10 px-4 py-3 text-sm text-teal-700 dark:text-teal-200">
                    {generatedCardsMessage}
                  </div>
                )}
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
