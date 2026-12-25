import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  CalendarPlus,
  CheckCircle2,
  Clock,
  GraduationCap,
  Loader2,
  Play,
  Sparkles,
  Trash2,
  XCircle,
} from 'lucide-react';
import { Bar, BarChart, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { api, extractErrorMessage } from '../lib/api';
import type { PdfListItem, QuizDetail, QuizSubmissionResult, QuizSummaryItem } from '../types';

export function QuizzesPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();

  const [quizzes, setQuizzes] = useState<QuizSummaryItem[]>([]);
  const [pdfs, setPdfs] = useState<PdfListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Quick generator state
  const [selectedPdfId, setSelectedPdfId] = useState('');
  const [difficulty, setDifficulty] = useState<'easy' | 'medium' | 'hard'>('medium');
  const [questionCount, setQuestionCount] = useState(6);
  const [generating, setGenerating] = useState(false);

  // Active quiz runner state
  const [activeQuiz, setActiveQuiz] = useState<QuizDetail | null>(null);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [startTimeMs, setStartTimeMs] = useState<number>(Date.now());
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<QuizSubmissionResult | null>(null);
  const [addedTopic, setAddedTopic] = useState<string | null>(null);

  const loadQuizzesAndPdfs = async () => {
    setLoading(true);
    setError(null);
    try {
      const [qRes, pRes] = await Promise.all([
        api.get<{ quizzes: QuizSummaryItem[] }>('/study/quizzes'),
        api.get<{ pdfs: PdfListItem[] }>('/pdfs'),
      ]);
      setQuizzes(qRes.data.quizzes);
      setPdfs(pRes.data.pdfs);
      if (pRes.data.pdfs.length > 0 && !selectedPdfId) {
        setSelectedPdfId(pRes.data.pdfs[0].id);
      }
    } catch (err) {
      setError(extractErrorMessage(err, 'Could not load quizzes.'));
    } finally {
      setLoading(false);
    }
  };

  const openQuizRunner = async (quizId: string) => {
    setError(null);
    setResult(null);
    setAnswers({});
    try {
      const { data } = await api.get<{ quiz: QuizDetail }>(
        `/study/quizzes/${encodeURIComponent(quizId)}`
      );
      setActiveQuiz(data.quiz);
      setStartTimeMs(Date.now());
      setSearchParams({ take: quizId });
    } catch (err) {
      setError(extractErrorMessage(err, 'Could not load quiz questions.'));
    }
  };

  useEffect(() => {
    void loadQuizzesAndPdfs();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const takeId = searchParams.get('take');
    if (takeId && (!activeQuiz || activeQuiz.id !== takeId)) {
      void openQuizRunner(takeId);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);

  const handleGenerateQuiz = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPdfId) {
      setError('Upload a PDF first before generating an offline quiz.');
      return;
    }
    setGenerating(true);
    setError(null);
    try {
      const { data } = await api.post<{ quiz: QuizDetail }>(
        `/pdfs/${encodeURIComponent(selectedPdfId)}/quiz`,
        { difficulty, questionCount }
      );
      await loadQuizzesAndPdfs();
      setActiveQuiz(data.quiz);
      setAnswers({});
      setResult(null);
      setStartTimeMs(Date.now());
      setSearchParams({ take: data.quiz.id });
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to generate quiz from PDF.'));
    } finally {
      setGenerating(false);
    }
  };

  const handleSubmitQuiz = async () => {
    if (!activeQuiz || submitting) return;
    setSubmitting(true);
    setError(null);
    const elapsedSec = Math.max(1, Math.round((Date.now() - startTimeMs) / 1000));
    try {
      const { data } = await api.post<{ attempt: QuizSubmissionResult }>(
        `/study/quizzes/${encodeURIComponent(activeQuiz.id)}/submit`,
        { answers, timeSpentSeconds: elapsedSec }
      );
      setResult(data.attempt);
      await loadQuizzesAndPdfs();
    } catch (err) {
      setError(extractErrorMessage(err, 'Could not analyze quiz submission.'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteQuiz = async (quizId: string) => {
    try {
      await api.delete(`/study/quizzes/${encodeURIComponent(quizId)}`);
      setQuizzes((prev) => prev.filter((q) => q.id !== quizId));
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to delete quiz.'));
    }
  };

  const handleScheduleWeakTopic = async (topic: string) => {
    try {
      await api.post('/study/tasks', {
        title: `Master weak topic: ${topic}`,
        subject: topic,
        pdf_id: activeQuiz?.pdf_id || null,
        priority: 'high',
        duration_minutes: 30,
      });
      setAddedTopic(topic);
    } catch (err) {
      setError(extractErrorMessage(err, 'Could not schedule review task.'));
    }
  };

  // ==================== RESULT & PERFORMANCE ANALYSIS VIEW ====================
  if (activeQuiz && result) {
    return (
      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
        <button
          type="button"
          onClick={() => {
            setActiveQuiz(null);
            setResult(null);
            setSearchParams({});
          }}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-sky-500"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to All Quizzes</span>
        </button>

        {/* Score Summary Card */}
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1326] p-6 sm:p-8 flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div>
            <p className="text-xs font-semibold text-teal-600 dark:text-teal-400">
              Offline Quiz Performance Analysis
            </p>
            <h2 className="mt-1 font-display text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white">
              {result.percentage}% Accuracy ({result.score} / {result.totalQuestions})
            </h2>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-300 max-w-xl">
              {result.recommendation}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <span className="inline-flex items-center gap-1.5 text-xs font-mono text-slate-500 dark:text-slate-400 tabular-nums">
              <Clock className="w-4 h-4" />
              {result.timeSpentSeconds}s
            </span>
            <button
              type="button"
              onClick={() => {
                setResult(null);
                setAnswers({});
                setStartTimeMs(Date.now());
              }}
              className="px-4 py-2 rounded-lg text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-500"
            >
              Retake Quiz
            </button>
          </div>
        </section>

        {/* Topic Breakdown & Weak Topics */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1326] p-6">
            <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white mb-4">
              Topic Accuracy Breakdown
            </h3>
            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={result.topicBreakdown} layout="vertical" margin={{ left: 16 }}>
                  <XAxis type="number" domain={[0, 100]} tick={{ fill: '#94A3B8', fontSize: 11 }} />
                  <YAxis
                    type="category"
                    dataKey="topic"
                    width={130}
                    tick={{ fill: '#94A3B8', fontSize: 11 }}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0F172A',
                      borderColor: '#1E293B',
                      borderRadius: '0.5rem',
                      fontSize: '12px',
                      color: '#F8FAFC',
                    }}
                  />
                  <Bar dataKey="accuracy" name="Accuracy %" radius={[0, 6, 6, 0]}>
                    {result.topicBreakdown.map((entry, index) => (
                      <Cell
                        key={index}
                        fill={entry.accuracy >= 75 ? '#14B8A6' : '#F59E0B'}
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="lg:col-span-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1326] p-6 space-y-4">
            <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              Weak Topics Detected
            </h3>
            {result.weakTopics.length === 0 ? (
              <div className="py-8 text-center">
                <CheckCircle2 className="w-9 h-9 text-teal-500 mx-auto mb-2" />
                <p className="text-sm font-semibold text-slate-900 dark:text-white">
                  Strong mastery across every topic!
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {result.weakTopics.map((topic) => (
                  <div
                    key={topic}
                    className="p-3 rounded-xl border border-amber-500/30 bg-amber-500/5 flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0" />
                      <span className="text-sm font-medium text-slate-900 dark:text-white truncate">
                        {topic}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleScheduleWeakTopic(topic)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-amber-700 dark:text-amber-300 border border-amber-500/40 hover:bg-amber-500/15 whitespace-nowrap shrink-0"
                    >
                      <CalendarPlus className="w-3.5 h-3.5" />
                      <span>{addedTopic === topic ? 'Scheduled' : 'Add to Planner'}</span>
                    </button>
                  </div>
                ))}
                {addedTopic && (
                  <button
                    type="button"
                    onClick={() => navigate('/planner')}
                    className="text-xs font-semibold text-sky-500 hover:underline"
                  >
                    Open Study Planner →
                  </button>
                )}
              </div>
            )}
          </div>
        </section>

        {/* Detailed Question Review */}
        <section className="space-y-4">
          <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
            Answer Explanations &amp; PDF Citations
          </h3>
          {result.results.map((item, idx) => (
            <div
              key={item.questionId}
              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1326] p-5 space-y-3"
            >
              <div className="flex items-start justify-between gap-4">
                <p className="text-sm font-semibold text-slate-900 dark:text-white">
                  {idx + 1}. {item.questionText}
                </p>
                <span
                  className={`inline-flex items-center gap-1 text-xs font-semibold shrink-0 ${
                    item.isCorrect
                      ? 'text-teal-600 dark:text-teal-400'
                      : 'text-rose-600 dark:text-rose-400'
                  }`}
                >
                  {item.isCorrect ? (
                    <>
                      <CheckCircle2 className="w-4 h-4" />
                      <span>Correct</span>
                    </>
                  ) : (
                    <>
                      <XCircle className="w-4 h-4" />
                      <span>Incorrect</span>
                    </>
                  )}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                {item.options.map((opt, oi) => {
                  const isCorrectOpt = oi === item.correctIndex;
                  const isChosenWrong = oi === item.selectedIndex && !item.isCorrect;
                  return (
                    <div
                      key={oi}
                      className={`px-3 py-2 rounded-lg border ${
                        isCorrectOpt
                          ? 'border-teal-500/60 bg-teal-500/10 text-teal-800 dark:text-teal-200 font-semibold'
                          : isChosenWrong
                            ? 'border-rose-500/60 bg-rose-500/10 text-rose-800 dark:text-rose-200'
                            : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      {String.fromCharCode(65 + oi)}. {opt}
                    </div>
                  );
                })}
              </div>

              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed pt-2 border-t border-slate-100 dark:border-slate-800/80">
                <strong className="text-slate-900 dark:text-white">Explanation ({item.topic} · Page {item.sourcePage}):</strong>{' '}
                {item.explanation}
              </p>
            </div>
          ))}
        </section>
      </div>
    );
  }

  // ==================== ACTIVE QUIZ TAKING VIEW ====================
  if (activeQuiz) {
    const answeredCount = Object.keys(answers).length;
    const totalCount = activeQuiz.questions.length;

    return (
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <button
              type="button"
              onClick={() => {
                setActiveQuiz(null);
                setSearchParams({});
              }}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-sky-500 mb-2"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Exit Quiz</span>
            </button>
            <h2 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
              {activeQuiz.title}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
              {answeredCount} of {totalCount} answered · {activeQuiz.difficulty} difficulty · Offline Generated
            </p>
          </div>
        </div>

        <div className="h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
          <div
            className="h-full rounded-full bg-gradient-to-r from-indigo-600 to-teal-500 transition-all"
            style={{ width: `${(answeredCount / Math.max(1, totalCount)) * 100}%` }}
          />
        </div>

        <div className="space-y-5">
          {activeQuiz.questions.map((q, idx) => (
            <div
              key={q.id}
              className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1326] p-6 space-y-4"
            >
              <div>
                <p className="text-xs font-mono text-teal-600 dark:text-teal-400">
                  Question {idx + 1} · {q.topic} · Page {q.sourcePage}
                </p>
                <p className="mt-1.5 text-base font-semibold text-slate-900 dark:text-white leading-relaxed">
                  {q.questionText}
                </p>
              </div>

              <div className="space-y-2.5">
                {q.options.map((opt, oi) => {
                  const selected = answers[q.id] === oi;
                  return (
                    <button
                      key={oi}
                      type="button"
                      onClick={() => setAnswers((prev) => ({ ...prev, [q.id]: oi }))}
                      className={`w-full text-left px-4 py-3 rounded-xl border text-sm transition-colors flex items-start gap-3 ${
                        selected
                          ? 'border-sky-500 bg-sky-500/10 text-slate-900 dark:text-white font-semibold'
                          : 'border-slate-200 dark:border-slate-800 hover:border-slate-400 dark:hover:border-slate-600 text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      <span className="font-mono text-xs mt-0.5 text-sky-500 shrink-0">
                        {String.fromCharCode(65 + oi)}.
                      </span>
                      <span>{opt}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>

        <div className="flex items-center justify-end gap-3 pt-2">
          <button
            type="button"
            onClick={() => void handleSubmitQuiz()}
            disabled={submitting || answeredCount === 0}
            className="inline-flex items-center gap-2 px-6 py-3 rounded-xl text-sm font-semibold text-white bg-gradient-to-r from-indigo-600 to-teal-500 hover:brightness-110 disabled:opacity-50"
          >
            {submitting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Analyzing your answers...</span>
              </>
            ) : (
              <span>Submit &amp; Analyze Performance</span>
            )}
          </button>
        </div>
      </div>
    );
  }

  // ==================== QUIZ HUB VIEW ====================
  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
      {/* Offline Quiz Generator Bar */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1326] p-6">
        <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
          Generate an Offline MCQ Quiz from Your PDFs
        </h2>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
          Every question, option, and explanation is built locally from your actual PDF content.
        </p>

        <form onSubmit={handleGenerateQuiz} className="mt-5 grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
          <div className="md:col-span-5">
            <label htmlFor="quizPdf" className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
              Source PDF Document
            </label>
            <select
              id="quizPdf"
              value={selectedPdfId}
              onChange={(e) => setSelectedPdfId(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#060B18] text-sm text-slate-900 dark:text-white"
            >
              {pdfs.length === 0 ? (
                <option value="">No PDFs uploaded yet</option>
              ) : (
                pdfs.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title} ({p.page_count} pages)
                  </option>
                ))
              )}
            </select>
          </div>

          <div className="md:col-span-2">
            <label htmlFor="quizDiff" className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
              Difficulty
            </label>
            <select
              id="quizDiff"
              value={difficulty}
              onChange={(e) => setDifficulty(e.target.value as 'easy' | 'medium' | 'hard')}
              className="w-full px-3 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#060B18] text-sm text-slate-900 dark:text-white"
            >
              <option value="easy">Easy</option>
              <option value="medium">Medium</option>
              <option value="hard">Hard</option>
            </select>
          </div>

          <div className="md:col-span-2">
            <label htmlFor="quizQty" className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
              Questions
            </label>
            <select
              id="quizQty"
              value={questionCount}
              onChange={(e) => setQuestionCount(Number(e.target.value))}
              className="w-full px-3 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#060B18] text-sm text-slate-900 dark:text-white"
            >
              {[4, 6, 8, 10, 12].map((n) => (
                <option key={n} value={n}>
                  {n} MCQs
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-3">
            <button
              type="submit"
              disabled={generating || pdfs.length === 0}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-sm font-semibold text-white bg-gradient-to-r from-indigo-600 to-teal-500 hover:brightness-110 disabled:opacity-50"
            >
              {generating ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Preparing your quiz...</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4" />
                  <span>Create Quiz</span>
                </>
              )}
            </button>
          </div>
        </form>

        {error && (
          <div className="mt-4 flex items-center gap-2 text-sm text-rose-500">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}
      </section>

      {/* Saved Quizzes List */}
      <section className="space-y-4">
        <h3 className="font-display text-xl font-semibold text-slate-900 dark:text-white">
          Your Generated Quizzes ({quizzes.length})
        </h3>

        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-40 rounded-xl bg-slate-200/70 dark:bg-slate-800/60 animate-pulse" />
            ))}
          </div>
        ) : quizzes.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1326] py-14 px-6 text-center">
            <GraduationCap className="w-10 h-10 text-slate-400 mx-auto mb-3" />
            <p className="text-base font-semibold text-slate-900 dark:text-white">
              No quizzes generated yet
            </p>
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
              {pdfs.length === 0
                ? 'Upload a PDF in My PDFs first to generate offline multiple-choice quizzes.'
                : 'Select one of your uploaded PDFs above and click "Create Quiz".'}
            </p>
            {pdfs.length === 0 && (
              <Link
                to="/pdfs"
                className="inline-block mt-4 px-4 py-2 rounded-lg text-xs font-semibold text-white bg-indigo-600"
              >
                Go to My PDFs
              </Link>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {quizzes.map((q) => (
              <div
                key={q.id}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1326] p-5 flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-xs font-mono text-teal-600 dark:text-teal-400 capitalize">
                      {q.difficulty} · {q.question_count} Questions
                    </p>
                    <button
                      type="button"
                      onClick={() => void handleDeleteQuiz(q.id)}
                      className="p-1 rounded text-slate-400 hover:text-rose-500"
                      aria-label="Delete quiz"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                  <h4 className="mt-2 font-display text-base font-semibold text-slate-900 dark:text-white">
                    {q.title}
                  </h4>
                  <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                    {q.attempt_count ?? 0} attempts · Best score:{' '}
                    {q.best_score !== null && q.best_score !== undefined ? `${q.best_score}%` : '—'}
                  </p>
                </div>

                <div className="mt-5 pt-4 border-t border-slate-100 dark:border-slate-800/80 flex items-center justify-between">
                  <Link
                    to={`/pdfs/${q.pdf_id}`}
                    className="text-xs text-slate-500 hover:text-sky-500 truncate max-w-[140px]"
                  >
                    Open Source PDF
                  </Link>
                  <button
                    type="button"
                    onClick={() => void openQuizRunner(q.id)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-500 whitespace-nowrap"
                  >
                    <Play className="w-3.5 h-3.5" />
                    <span>Start Quiz</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
