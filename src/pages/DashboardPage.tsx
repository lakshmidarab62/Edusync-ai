import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  CalendarPlus,
  FileText,
  Globe,
  GraduationCap,
  Layers,
  Loader2,
  MessageSquare,
  Sparkles,
  Upload,
  WifiOff,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useAuth } from '../context/AuthContext';
import { api, extractErrorMessage } from '../lib/api';
import type { AnalyticsData } from '../types';

function getGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 18) return 'Good afternoon';
  return 'Good evening';
}

export function DashboardPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [data, setData] = useState<AnalyticsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [loadingSample, setLoadingSample] = useState(false);

  const fetchDashboard = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.get<AnalyticsData>('/study/analytics');
      setData(res.data);
    } catch (err) {
      setError(extractErrorMessage(err, 'Could not load dashboard metrics.'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void fetchDashboard();
  }, []);

  const handleLoadSamplePdf = async () => {
    setLoadingSample(true);
    try {
      const res = await api.post<{ pdf: { id: string } }>('/pdfs/load-sample');
      navigate(`/pdfs/${res.data.pdf.id}`);
    } catch (err) {
      setError(extractErrorMessage(err, 'Could not load sample PDF.'));
    } finally {
      setLoadingSample(false);
    }
  };

  const handleAddWeakTopicTask = async (topicName: string) => {
    try {
      await api.post('/study/tasks', {
        title: `Review weak topic: ${topicName}`,
        subject: topicName,
        priority: 'high',
        duration_minutes: 30,
      });
      navigate('/planner');
    } catch (err) {
      setError(extractErrorMessage(err, 'Could not add task to Study Planner.'));
    }
  };

  if (loading) {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
        <div className="h-24 rounded-2xl bg-slate-200/70 dark:bg-slate-800/60 animate-pulse" />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-28 rounded-xl bg-slate-200/70 dark:bg-slate-800/60 animate-pulse" />
          ))}
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 h-72 rounded-xl bg-slate-200/70 dark:bg-slate-800/60 animate-pulse" />
          <div className="lg:col-span-5 h-72 rounded-xl bg-slate-200/70 dark:bg-slate-800/60 animate-pulse" />
        </div>
      </div>
    );
  }

  const ov = data?.overview;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
      {/* Greeting Banner */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1326] p-6 sm:p-8 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
        <div>
          <p className="text-xs font-medium text-teal-600 dark:text-teal-400">
            {user?.major} · Daily Target {user?.daily_goal_minutes} min
          </p>
          <h2 className="mt-1.5 font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
            {getGreeting()}, {user?.name?.split(' ')[0]}
          </h2>
          <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400 max-w-2xl">
            {user?.study_goal || 'Focus on deep comprehension across your offline PDFs and online AI sessions.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <Link
            to="/pdfs"
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-sm font-semibold text-white bg-gradient-to-r from-indigo-600 to-teal-500 hover:brightness-110 transition-all whitespace-nowrap shrink-0"
          >
            <Upload className="w-4 h-4" />
            <span>Upload PDF (Offline)</span>
          </Link>
          <Link
            to="/chat"
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-sm font-semibold border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
          >
            <Globe className="w-4 h-4 text-sky-500" />
            <span>Online AI Chat</span>
          </Link>
        </div>
      </section>

      {error && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-700 dark:text-rose-200 flex items-center justify-between">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => void fetchDashboard()}
            className="text-xs font-semibold underline"
          >
            Retry
          </button>
        </div>
      )}

      {/* 4-Column Real Database KPI Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1326] p-5">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>Offline PDFs</span>
            <FileText className="w-4 h-4 text-teal-500" />
          </div>
          <p className="mt-3 font-mono text-3xl font-semibold text-slate-900 dark:text-white tabular-nums">
            {ov?.pdfCount ?? 0}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {ov?.totalPages ?? 0} local pages indexed
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1326] p-5">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>Average Quiz Score</span>
            <GraduationCap className="w-4 h-4 text-indigo-500" />
          </div>
          <p className="mt-3 font-mono text-3xl font-semibold text-slate-900 dark:text-white tabular-nums">
            {ov && ov.quizAttemptsCount > 0 ? `${ov.avgQuizScore}%` : '—'}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {ov?.quizAttemptsCount ?? 0} completed attempts
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1326] p-5">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>Study Progress</span>
            <BookOpen className="w-4 h-4 text-sky-500" />
          </div>
          <p className="mt-3 font-mono text-3xl font-semibold text-slate-900 dark:text-white tabular-nums">
            {ov?.studyProgress ?? 0}%
          </p>
          <div className="mt-2.5 h-1.5 w-full rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
            <div
              className="h-full rounded-full bg-gradient-to-r from-indigo-500 to-teal-400 transition-all"
              style={{ width: `${ov?.studyProgress ?? 0}%` }}
            />
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1326] p-5">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>Flashcards Mastered</span>
            <Layers className="w-4 h-4 text-amber-500" />
          </div>
          <p className="mt-3 font-mono text-3xl font-semibold text-slate-900 dark:text-white tabular-nums">
            {ov?.flashcardsMastered ?? 0}
            <span className="text-base font-normal text-slate-400">
              /{ov?.flashcardsTotal ?? 0}
            </span>
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {ov?.tasksCompleted ?? 0}/{ov?.tasksTotal ?? 0} planner tasks done
          </p>
        </div>
      </section>

      {/* Quick Actions Bar */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <button
          type="button"
          onClick={handleLoadSamplePdf}
          disabled={loadingSample}
          className="text-left rounded-xl border border-teal-500/30 bg-teal-500/5 hover:bg-teal-500/10 p-4 transition-colors flex items-center justify-between gap-3"
        >
          <div>
            <p className="text-sm font-semibold text-slate-900 dark:text-white">
              {loadingSample ? 'Creating sample PDF...' : 'Try Sample Study PDF'}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              100% offline Distributed Systems guide
            </p>
          </div>
          {loadingSample ? (
            <Loader2 className="w-4 h-4 animate-spin text-teal-400 shrink-0" />
          ) : (
            <Sparkles className="w-4 h-4 text-teal-400 shrink-0" />
          )}
        </button>

        <Link
          to="/chat"
          className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1326] hover:border-sky-500/50 p-4 transition-colors flex items-center justify-between gap-3"
        >
          <div>
            <p className="text-sm font-semibold text-slate-900 dark:text-white">Ask Online Tutor</p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Streaming Gemini AI Q&amp;A
            </p>
          </div>
          <MessageSquare className="w-4 h-4 text-sky-400 shrink-0" />
        </Link>

        <Link
          to="/flashcards"
          className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1326] hover:border-indigo-500/50 p-4 transition-colors flex items-center justify-between gap-3"
        >
          <div>
            <p className="text-sm font-semibold text-slate-900 dark:text-white">Review Flashcards</p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Active recall from your PDFs
            </p>
          </div>
          <Layers className="w-4 h-4 text-indigo-400 shrink-0" />
        </Link>

        <Link
          to="/planner"
          className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1326] hover:border-amber-500/50 p-4 transition-colors flex items-center justify-between gap-3"
        >
          <div>
            <p className="text-sm font-semibold text-slate-900 dark:text-white">Plan Study Block</p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Schedule exam tasks &amp; deadlines
            </p>
          </div>
          <CalendarPlus className="w-4 h-4 text-amber-400 shrink-0" />
        </Link>
      </section>

      {/* Main Content Split */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Recent Offline PDFs */}
        <div className="lg:col-span-7 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1326] p-6 flex flex-col">
          <div className="flex items-center justify-between mb-5">
            <div>
              <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
                Recent Offline PDFs
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5 mt-0.5">
                <WifiOff className="w-3.5 h-3.5 text-teal-500" />
                <span>Stored &amp; analyzed strictly on your local machine</span>
              </p>
            </div>
            <Link
              to="/pdfs"
              className="text-xs font-semibold text-sky-600 dark:text-sky-400 hover:underline whitespace-nowrap"
            >
              View All
            </Link>
          </div>

          {data && data.recentPdfs.length > 0 ? (
            <div className="divide-y divide-slate-200 dark:divide-slate-800/80">
              {data.recentPdfs.map((pdf) => (
                <Link
                  key={pdf.id}
                  to={`/pdfs/${pdf.id}`}
                  className="py-3.5 flex items-center justify-between gap-4 hover:bg-slate-50 dark:hover:bg-slate-800/30 -mx-2 px-2 rounded-lg transition-colors"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                      {pdf.title}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                      {pdf.page_count} pages · {pdf.word_count.toLocaleString()} words · Offline Ready
                    </p>
                  </div>
                  <ArrowRight className="w-4 h-4 text-slate-400 shrink-0" />
                </Link>
              ))}
            </div>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center text-center py-10">
              <FileText className="w-9 h-9 text-slate-400 mb-3" />
              <p className="text-sm font-semibold text-slate-900 dark:text-white">
                No study PDFs uploaded yet
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-xs">
                Upload a textbook chapter or lecture slides to unlock offline summaries, quizzes,
                and cited Q&amp;A.
              </p>
              <div className="mt-4 flex flex-wrap justify-center gap-2.5">
                <Link
                  to="/pdfs"
                  className="px-4 py-2 rounded-lg text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-500 transition-colors"
                >
                  Upload First PDF
                </Link>
                <button
                  type="button"
                  onClick={handleLoadSamplePdf}
                  disabled={loadingSample}
                  className="px-4 py-2 rounded-lg text-xs font-semibold border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                >
                  Load Sample PDF
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Weak Topics & Focus Panel */}
        <div className="lg:col-span-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1326] p-6 flex flex-col">
          <div className="flex items-center justify-between mb-5">
            <div>
              <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
                Weak Topics to Review
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Detected automatically from quiz scores below 75%
              </p>
            </div>
            <Link
              to="/analytics"
              className="text-xs font-semibold text-sky-600 dark:text-sky-400 hover:underline whitespace-nowrap"
            >
              Analytics
            </Link>
          </div>

          {data && data.weakTopics.length > 0 ? (
            <div className="space-y-3.5">
              {data.weakTopics.slice(0, 5).map((wt) => (
                <div
                  key={wt.topic}
                  className="flex items-center justify-between gap-3 py-2 border-b border-slate-100 dark:border-slate-800/80 last:border-0"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <AlertTriangle className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                      <p className="text-sm font-medium text-slate-900 dark:text-white truncate">
                        {wt.topic}
                      </p>
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                      {wt.accuracy}% accuracy · {wt.correct}/{wt.total} correct
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleAddWeakTopicTask(wt.topic)}
                    className="px-2.5 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
                  >
                    Schedule Review
                  </button>
                </div>
              ))}
            </div>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center text-center py-8">
              <GraduationCap className="w-9 h-9 text-slate-400 mb-3" />
              <p className="text-sm font-semibold text-slate-900 dark:text-white">
                {ov && ov.quizAttemptsCount > 0
                  ? 'No weak topics detected!'
                  : 'Complete a quiz to see topic diagnostics'}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-xs">
                {ov && ov.quizAttemptsCount > 0
                  ? 'You are scoring 75%+ across all tested topics.'
                  : 'Generate an offline MCQ quiz from any uploaded PDF to identify knowledge gaps.'}
              </p>
              <Link
                to="/quizzes"
                className="mt-4 px-4 py-2 rounded-lg text-xs font-semibold border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              >
                Open Quizzes
              </Link>
            </div>
          )}
        </div>
      </section>

      {/* Bottom Split: Recent Online Chats & 7-Day Activity */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-6 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1326] p-6">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
                Recent Online AI Chats
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5 mt-0.5">
                <Globe className="w-3.5 h-3.5 text-sky-500" />
                <span>Internet-connected academic conversations</span>
              </p>
            </div>
            <Link
              to="/chat"
              className="text-xs font-semibold text-sky-600 dark:text-sky-400 hover:underline"
            >
              Open Chat
            </Link>
          </div>

          {data && data.recentChats.length > 0 ? (
            <div className="divide-y divide-slate-200 dark:divide-slate-800/80">
              {data.recentChats.map((chat) => (
                <Link
                  key={chat.id}
                  to={`/chat?session=${chat.id}`}
                  className="py-3 flex items-center justify-between gap-4 hover:bg-slate-50 dark:hover:bg-slate-800/30 -mx-2 px-2 rounded-lg transition-colors"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-900 dark:text-white truncate">
                      {chat.title}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
                      {chat.message_count} messages · Updated {new Date(chat.updated_at).toLocaleDateString()}
                    </p>
                  </div>
                  <ArrowRight className="w-4 h-4 text-slate-400 shrink-0" />
                </Link>
              ))}
            </div>
          ) : (
            <div className="py-8 text-center">
              <p className="text-sm text-slate-500 dark:text-slate-400">
                No online AI conversations yet.
              </p>
              <Link
                to="/chat"
                className="inline-block mt-3 px-4 py-2 rounded-lg text-xs font-semibold text-white bg-sky-600 hover:bg-sky-500 transition-colors"
              >
                Start First Conversation
              </Link>
            </div>
          )}
        </div>

        <div className="lg:col-span-6 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1326] p-6">
          <div className="mb-4">
            <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
              7-Day Study Activity
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Real logged learning actions across PDFs, quizzes, flashcards &amp; chat
            </p>
          </div>
          <div className="h-48 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data?.weeklyActivity ?? []}>
                <XAxis
                  dataKey="label"
                  axisLine={false}
                  tickLine={false}
                  tick={{ fill: '#94A3B8', fontSize: 12 }}
                />
                <YAxis
                  allowDecimals={false}
                  axisLine={false}
                  tickLine={false}
                  width={28}
                  tick={{ fill: '#94A3B8', fontSize: 12 }}
                />
                <Tooltip
                  cursor={{ fill: 'rgba(148, 163, 184, 0.1)' }}
                  contentStyle={{
                    backgroundColor: '#0F172A',
                    borderColor: '#1E293B',
                    borderRadius: '0.5rem',
                    fontSize: '12px',
                    color: '#F8FAFC',
                  }}
                />
                <Bar dataKey="actions" name="Study Actions" fill="#0EA5E9" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </section>
    </div>
  );
}
