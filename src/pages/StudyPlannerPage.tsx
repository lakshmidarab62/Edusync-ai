import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  Calendar,
  CheckCircle2,
  Circle,
  Clock,
  Loader2,
  Plus,
  Trash2,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { api, extractErrorMessage } from '../lib/api';
import type { PdfListItem, StudyTask } from '../types';

export function StudyPlannerPage() {
  const { user } = useAuth();
  const [tasks, setTasks] = useState<StudyTask[]>([]);
  const [pdfs, setPdfs] = useState<PdfListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<'all' | 'pending' | 'in_progress' | 'completed'>('all');

  // Create form state
  const [title, setTitle] = useState('');
  const [subject, setSubject] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [priority, setPriority] = useState<'high' | 'medium' | 'low'>('medium');
  const [duration, setDuration] = useState(30);
  const [pdfId, setPdfId] = useState('');
  const [creating, setCreating] = useState(false);

  const loadData = async () => {
    setLoading(true);
    setError(null);
    try {
      const [tRes, pRes] = await Promise.all([
        api.get<{ tasks: StudyTask[] }>('/study/tasks'),
        api.get<{ pdfs: PdfListItem[] }>('/pdfs'),
      ]);
      setTasks(tRes.data.tasks);
      setPdfs(pRes.data.pdfs);
    } catch (err) {
      setError(extractErrorMessage(err, 'Could not load study planner tasks.'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || creating) return;
    setCreating(true);
    setError(null);
    try {
      const { data } = await api.post<{ task: StudyTask }>('/study/tasks', {
        title: title.trim(),
        subject: subject.trim() || 'General Study',
        due_date: dueDate || null,
        priority,
        duration_minutes: duration,
        pdf_id: pdfId || null,
      });
      setTasks((prev) => [data.task, ...prev]);
      setTitle('');
      setSubject('');
      setDueDate('');
      setPdfId('');
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to add study task.'));
    } finally {
      setCreating(false);
    }
  };

  const handleToggleStatus = async (task: StudyTask) => {
    const nextStatus = task.status === 'completed' ? 'pending' : 'completed';
    try {
      const { data } = await api.patch<{ task: StudyTask }>(
        `/study/tasks/${encodeURIComponent(task.id)}`,
        { status: nextStatus }
      );
      setTasks((prev) => prev.map((t) => (t.id === task.id ? data.task : t)));
    } catch (err) {
      setError(extractErrorMessage(err, 'Could not update task status.'));
    }
  };

  const handleDelete = async (taskId: string) => {
    try {
      await api.delete(`/study/tasks/${encodeURIComponent(taskId)}`);
      setTasks((prev) => prev.filter((t) => t.id !== taskId));
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to delete task.'));
    }
  };

  const completedMinutes = tasks
    .filter((t) => t.status === 'completed')
    .reduce((sum, t) => sum + t.duration_minutes, 0);
  const dailyGoal = user?.daily_goal_minutes || 60;
  const goalPct = Math.min(100, Math.round((completedMinutes / Math.max(1, dailyGoal)) * 100));

  const filteredTasks = tasks.filter((t) => (filter === 'all' ? true : t.status === filter));

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
      {/* Header + Daily Study Goal Bar */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1326] p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
        <div>
          <h2 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
            Study Planner
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Organize chapter reviews, exam prep milestones, and weak-topic revision sessions.
          </p>
        </div>

        <div className="w-full lg:w-80 space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="text-slate-600 dark:text-slate-300 font-medium">
              Completed Study Time vs. Daily Goal
            </span>
            <span className="font-mono font-semibold text-teal-600 dark:text-teal-400 tabular-nums">
              {completedMinutes} / {dailyGoal} min ({goalPct}%)
            </span>
          </div>
          <div className="h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
            <div
              className="h-full rounded-full bg-gradient-to-r from-indigo-600 to-teal-500 transition-all"
              style={{ width: `${goalPct}%` }}
            />
          </div>
        </div>
      </section>

      {/* Add Task Form */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1326] p-6">
        <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white mb-4">
          Schedule a Study Session
        </h3>
        <form onSubmit={handleCreate} className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
          <div className="md:col-span-4">
            <label htmlFor="taskTitle" className="block text-xs font-medium text-slate-500 mb-1">
              Task Title
            </label>
            <input
              id="taskTitle"
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Review Raft consensus chapter & take quiz"
              className="w-full px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#060B18] text-sm"
            />
          </div>

          <div className="md:col-span-2">
            <label htmlFor="taskSubject" className="block text-xs font-medium text-slate-500 mb-1">
              Subject
            </label>
            <input
              id="taskSubject"
              type="text"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="Distributed Systems"
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#060B18] text-sm"
            />
          </div>

          <div className="md:col-span-2">
            <label htmlFor="taskPdf" className="block text-xs font-medium text-slate-500 mb-1">
              Linked PDF
            </label>
            <select
              id="taskPdf"
              value={pdfId}
              onChange={(e) => setPdfId(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#060B18] text-sm"
            >
              <option value="">None</option>
              {pdfs.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.title}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-2">
            <label htmlFor="taskDue" className="block text-xs font-medium text-slate-500 mb-1">
              Due Date
            </label>
            <input
              id="taskDue"
              type="date"
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#060B18] text-sm"
            />
          </div>

          <div className="md:col-span-1">
            <label htmlFor="taskPrio" className="block text-xs font-medium text-slate-500 mb-1">
              Priority
            </label>
            <select
              id="taskPrio"
              value={priority}
              onChange={(e) => setPriority(e.target.value as 'high' | 'medium' | 'low')}
              className="w-full px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#060B18] text-sm"
            >
              <option value="high">High</option>
              <option value="medium">Med</option>
              <option value="low">Low</option>
            </select>
          </div>

          <div className="md:col-span-1">
            <label htmlFor="taskDur" className="block text-xs font-medium text-slate-500 mb-1">
              Min
            </label>
            <input
              id="taskDur"
              type="number"
              min={5}
              max={360}
              value={duration}
              onChange={(e) => setDuration(Number(e.target.value))}
              className="w-full px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#060B18] text-sm font-mono tabular-nums"
            />
          </div>

          <div className="md:col-span-12 flex justify-end">
            <button
              type="submit"
              disabled={creating}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg text-sm font-semibold text-white bg-gradient-to-r from-indigo-600 to-teal-500 hover:brightness-110 disabled:opacity-50"
            >
              {creating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
              <span>Add Study Task</span>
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

      {/* Filter & Task List */}
      <section className="space-y-4">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-[#0B1326] border border-slate-200 dark:border-slate-800">
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'pending', label: 'Pending' },
                { id: 'completed', label: 'Completed' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                  filter === tab.id
                    ? 'bg-white dark:bg-[#152445] text-indigo-700 dark:text-sky-300 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
          <span className="text-xs text-slate-500 tabular-nums">
            {filteredTasks.length} task{filteredTasks.length === 1 ? '' : 's'}
          </span>
        </div>

        {loading ? (
          <div className="space-y-3">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-16 rounded-xl bg-slate-200/70 dark:bg-slate-800/60 animate-pulse" />
            ))}
          </div>
        ) : filteredTasks.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1326] py-14 text-center">
            <Calendar className="w-9 h-9 text-slate-400 mx-auto mb-3" />
            <p className="text-sm font-semibold text-slate-900 dark:text-white">
              No study tasks in this list
            </p>
            <p className="text-xs text-slate-500 mt-1">
              Add a study block above or schedule revision tasks directly from Weak Topics Analytics.
            </p>
          </div>
        ) : (
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1326] divide-y divide-slate-200 dark:divide-slate-800/80">
            {filteredTasks.map((task) => {
              const isDone = task.status === 'completed';
              return (
                <div
                  key={task.id}
                  className="p-4 sm:px-5 flex items-center justify-between gap-4 hover:bg-slate-50/70 dark:hover:bg-slate-800/25 transition-colors"
                >
                  <div className="flex items-start gap-3.5 min-w-0">
                    <button
                      type="button"
                      onClick={() => void handleToggleStatus(task)}
                      className="mt-0.5 text-slate-400 hover:text-teal-500 transition-colors shrink-0"
                      aria-label={isDone ? 'Mark as pending' : 'Mark as completed'}
                    >
                      {isDone ? (
                        <CheckCircle2 className="w-5 h-5 text-teal-500" />
                      ) : (
                        <Circle className="w-5 h-5" />
                      )}
                    </button>
                    <div className="min-w-0">
                      <p
                        className={`text-sm font-semibold ${
                          isDone
                            ? 'line-through text-slate-400 dark:text-slate-500'
                            : 'text-slate-900 dark:text-white'
                        }`}
                      >
                        {task.title}
                      </p>
                      <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                        <span>{task.subject}</span>
                        <span>·</span>
                        <span
                          className={
                            task.priority === 'high'
                              ? 'text-rose-500 font-medium'
                              : task.priority === 'medium'
                                ? 'text-amber-500 font-medium'
                                : 'text-slate-400'
                          }
                        >
                          {task.priority.charAt(0).toUpperCase() + task.priority.slice(1)} priority
                        </span>
                        <span>·</span>
                        <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                          <Clock className="w-3 h-3" />
                          {task.duration_minutes}m
                        </span>
                        {task.due_date && (
                          <>
                            <span>·</span>
                            <span className="font-mono tabular-nums">Due {task.due_date}</span>
                          </>
                        )}
                        {task.pdf_id && task.pdf_title && (
                          <>
                            <span>·</span>
                            <Link
                              to={`/pdfs/${task.pdf_id}`}
                              className="text-sky-600 dark:text-sky-400 hover:underline"
                            >
                              {task.pdf_title}
                            </Link>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => void handleDelete(task.id)}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500 shrink-0"
                    aria-label="Delete task"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
