import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  AlertTriangle,
  BarChart3,
  CalendarPlus,
  CheckCircle2,
  GraduationCap,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { api, extractErrorMessage } from '../lib/api';
import type { AnalyticsData } from '../types';

export function AnalyticsPage() {
  const navigate = useNavigate();
  const [data, setData] = useState<AnalyticsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [scheduledTopic, setScheduledTopic] = useState<string | null>(null);

  useEffect(() => {
    api
      .get<AnalyticsData>('/study/analytics')
      .then((res) => setData(res.data))
      .catch((err) => setError(extractErrorMessage(err, 'Failed to load learning analytics.')))
      .finally(() => setLoading(false));
  }, []);

  const handleScheduleWeakTopic = async (topic: string) => {
    try {
      await api.post('/study/tasks', {
        title: `Focused revision: ${topic}`,
        subject: topic,
        priority: 'high',
        duration_minutes: 35,
      });
      setScheduledTopic(topic);
    } catch (err) {
      setError(extractErrorMessage(err, 'Could not add weak topic to Study Planner.'));
    }
  };

  if (loading) {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-24 rounded-xl bg-slate-200/70 dark:bg-slate-800/60 animate-pulse" />
          ))}
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="h-72 rounded-2xl bg-slate-200/70 dark:bg-slate-800/60 animate-pulse" />
          <div className="h-72 rounded-2xl bg-slate-200/70 dark:bg-slate-800/60 animate-pulse" />
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="max-w-3xl mx-auto px-6 py-16 text-center">
        <AlertCircle className="w-10 h-10 text-rose-400 mx-auto mb-3" />
        <p className="text-sm text-rose-500">{error || 'Unable to load analytics.'}</p>
      </div>
    );
  }

  const ov = data.overview;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
      <div>
        <h2 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
          Learning Performance Analytics
        </h2>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
          Computed live from your private SQLite quiz attempts, flashcard reviews, and study tasks.
        </p>
      </div>

      {/* Real Metrics Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1326] p-5">
          <p className="text-xs text-slate-500 dark:text-slate-400">Overall Study Progress</p>
          <p className="mt-2 font-mono text-3xl font-semibold text-slate-900 dark:text-white tabular-nums">
            {ov.studyProgress}%
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1326] p-5">
          <p className="text-xs text-slate-500 dark:text-slate-400">Quiz Average</p>
          <p className="mt-2 font-mono text-3xl font-semibold text-slate-900 dark:text-white tabular-nums">
            {ov.quizAttemptsCount > 0 ? `${ov.avgQuizScore}%` : '—'}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1326] p-5">
          <p className="text-xs text-slate-500 dark:text-slate-400">Flashcard Reviews</p>
          <p className="mt-2 font-mono text-3xl font-semibold text-slate-900 dark:text-white tabular-nums">
            {ov.flashcardReviews}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1326] p-5">
          <p className="text-xs text-slate-500 dark:text-slate-400">Completed Study Time</p>
          <p className="mt-2 font-mono text-3xl font-semibold text-slate-900 dark:text-white tabular-nums">
            {ov.studyMinutesCompleted} min
          </p>
        </div>
      </section>

      {/* Primary Charts */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-6 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1326] p-6">
          <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
            Quiz Accuracy Progression
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 mb-5">
            Score trajectory across your latest offline quiz attempts
          </p>

          {data.quizTrend.length === 0 ? (
            <div className="h-56 flex flex-col items-center justify-center text-center">
              <GraduationCap className="w-8 h-8 text-slate-400 mb-2" />
              <p className="text-sm text-slate-500">Complete a quiz to track score progression.</p>
              <Link to="/quizzes" className="mt-2 text-xs font-semibold text-sky-500 hover:underline">
                Take a Quiz
              </Link>
            </div>
          ) : (
            <div className="h-60 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={data.quizTrend}>
                  <defs>
                    <linearGradient id="scoreGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#14B8A6" stopOpacity={0.35} />
                      <stop offset="95%" stopColor="#14B8A6" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <XAxis dataKey="attemptLabel" tick={{ fill: '#94A3B8', fontSize: 12 }} axisLine={false} tickLine={false} />
                  <YAxis domain={[0, 100]} tick={{ fill: '#94A3B8', fontSize: 12 }} axisLine={false} tickLine={false} width={32} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0F172A',
                      borderColor: '#1E293B',
                      borderRadius: '0.5rem',
                      fontSize: '12px',
                      color: '#F8FAFC',
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="percentage"
                    name="Accuracy %"
                    stroke="#14B8A6"
                    strokeWidth={2.5}
                    fill="url(#scoreGrad)"
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="lg:col-span-6 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1326] p-6">
          <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
            Topic Mastery Distribution
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 mb-5">
            Accuracy grouped by PDF topic (Amber indicates topics needing review under 75%)
          </p>

          {data.topicMastery.length === 0 ? (
            <div className="h-56 flex flex-col items-center justify-center text-center">
              <BarChart3 className="w-8 h-8 text-slate-400 mb-2" />
              <p className="text-sm text-slate-500">Topic mastery appears after your first quiz.</p>
            </div>
          ) : (
            <div className="h-60 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.topicMastery.slice(0, 8)} layout="vertical" margin={{ left: 10 }}>
                  <XAxis type="number" domain={[0, 100]} tick={{ fill: '#94A3B8', fontSize: 11 }} axisLine={false} tickLine={false} />
                  <YAxis type="category" dataKey="topic" width={130} tick={{ fill: '#94A3B8', fontSize: 11 }} axisLine={false} tickLine={false} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0F172A',
                      borderColor: '#1E293B',
                      borderRadius: '0.5rem',
                      fontSize: '12px',
                      color: '#F8FAFC',
                    }}
                  />
                  <Bar dataKey="accuracy" name="Mastery %" radius={[0, 6, 6, 0]}>
                    {data.topicMastery.slice(0, 8).map((entry, idx) => (
                      <Cell key={idx} fill={entry.accuracy >= 75 ? '#0EA5E9' : '#F59E0B'} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </section>

      {/* Weak Topics Action Center & Activity Ledger */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1326] p-6">
          <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white mb-4">
            Recommended Revision Focus
          </h3>

          {data.weakTopics.length === 0 ? (
            <div className="py-8 text-center">
              <CheckCircle2 className="w-8 h-8 text-teal-500 mx-auto mb-2" />
              <p className="text-sm font-medium text-slate-900 dark:text-white">
                {ov.quizAttemptsCount > 0
                  ? 'All tested topics are above 75% mastery.'
                  : 'No weak topics flagged yet.'}
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {data.weakTopics.map((wt) => (
                <div
                  key={wt.topic}
                  className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0" />
                      <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                        {wt.topic}
                      </p>
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
                      {wt.accuracy}% accuracy ({wt.correct}/{wt.total} correct)
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleScheduleWeakTopic(wt.topic)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
                  >
                    <CalendarPlus className="w-3.5 h-3.5 text-teal-500" />
                    <span>{scheduledTopic === wt.topic ? 'Added' : 'Plan'}</span>
                  </button>
                </div>
              ))}
              {scheduledTopic && (
                <button
                  type="button"
                  onClick={() => navigate('/planner')}
                  className="text-xs font-semibold text-sky-500 hover:underline"
                >
                  View in Study Planner →
                </button>
              )}
            </div>
          )}
        </div>

        <div className="lg:col-span-7 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1326] p-6">
          <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white mb-4">
            Recent Learning Activity Log
          </h3>
          {data.recentActivity.length === 0 ? (
            <p className="text-sm text-slate-500 py-8 text-center">
              Your learning timeline will populate as you study PDFs, complete quizzes, and review flashcards.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                    <th className="pb-2.5 font-medium">Activity</th>
                    <th className="pb-2.5 font-medium text-right">Date &amp; Time</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                  {data.recentActivity.map((act) => (
                    <tr key={act.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/30">
                      <td className="py-2.5 pr-4 text-slate-800 dark:text-slate-200">{act.label}</td>
                      <td className="py-2.5 text-right text-xs font-mono text-slate-500 tabular-nums whitespace-nowrap">
                        {new Date(act.created_at).toLocaleString()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
