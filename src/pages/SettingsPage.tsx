import React, { useEffect, useState } from 'react';
import {
  Globe,
  Moon,
  RefreshCw,
  ShieldCheck,
  Sun,
  WifiOff,
  Zap,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { api, extractErrorMessage } from '../lib/api';
import type { AiSystemStatus } from '../types';

export function SettingsPage() {
  const { theme, setTheme } = useAuth();
  const [status, setStatus] = useState<AiSystemStatus | null>(null);
  const [loadingStatus, setLoadingStatus] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadStatus = async () => {
    setLoadingStatus(true);
    setError(null);
    try {
      const { data } = await api.get<AiSystemStatus>('/study/status');
      setStatus(data);
    } catch (err) {
      setError(extractErrorMessage(err, 'Could not fetch AI engine status.'));
    } finally {
      setLoadingStatus(false);
    }
  };

  useEffect(() => {
    void loadStatus();
  }, []);

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
      <div>
        <h2 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
          Workspace Settings &amp; AI Architecture
        </h2>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
          Configure appearance and inspect the clear separation between Online AI Chat and Offline
          PDF Study engines.
        </p>
      </div>

      {/* Appearance Theme */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1326] p-6">
        <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
          Interface Theme
        </h3>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
          Choose between Midnight Navy Dark Mode and Academic Light Mode.
        </p>

        <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-4 max-w-lg">
          <button
            type="button"
            onClick={() => void setTheme('dark')}
            className={`p-4 rounded-xl border text-left transition-colors flex items-center gap-3 ${
              theme === 'dark'
                ? 'border-sky-500 bg-sky-500/10 text-slate-900 dark:text-white'
                : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400'
            }`}
          >
            <Moon className="w-5 h-5 text-sky-400" />
            <div>
              <p className="text-sm font-semibold">Midnight Navy (Dark)</p>
              <p className="text-xs text-slate-500">Calm low-glare evening focus</p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => void setTheme('light')}
            className={`p-4 rounded-xl border text-left transition-colors flex items-center gap-3 ${
              theme === 'light'
                ? 'border-sky-500 bg-sky-500/10 text-slate-900 dark:text-white'
                : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400'
            }`}
          >
            <Sun className="w-5 h-5 text-amber-500" />
            <div>
              <p className="text-sm font-semibold">Academic Paper (Light)</p>
              <p className="text-xs text-slate-500">Crisp high-contrast daylight canvas</p>
            </div>
          </button>
        </div>
      </section>

      {/* AI Engine Diagnostics */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1326] p-6 space-y-6">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              Online &amp; Offline AI Engines
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Zero external local-model runtimes required — fast, portable, and ready offline
            </p>
          </div>
          <button
            type="button"
            onClick={() => void loadStatus()}
            disabled={loadingStatus}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingStatus ? 'animate-spin' : ''}`} />
            <span>Re-check</span>
          </button>
        </div>

        {loadingStatus && !status ? (
          <div className="h-32 rounded-xl bg-slate-200/70 dark:bg-slate-800/60 animate-pulse" />
        ) : status ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {/* Online AI Card */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#091022] p-5 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
                  <Globe className="w-4 h-4 text-sky-500" />
                  Online AI Chat
                </span>
                <span
                  className={`text-xs font-mono font-semibold ${
                    status.onlineChat.available
                      ? 'text-teal-600 dark:text-teal-400'
                      : 'text-amber-600 dark:text-amber-400'
                  }`}
                >
                  {status.onlineChat.available ? 'Configured' : 'Unavailable'}
                </span>
              </div>
              <p className="text-xs font-mono text-slate-600 dark:text-slate-300">
                Engine: {status.onlineChat.engine}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                {status.onlineChat.note}
              </p>
            </div>

            {/* Offline PDF Engine Card */}
            <div className="rounded-xl border border-teal-500/30 bg-teal-500/5 p-5 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
                  <WifiOff className="w-4 h-4 text-teal-500" />
                  Offline PDF Study
                </span>
                <span className="text-xs font-mono font-semibold text-teal-600 dark:text-teal-400">
                  Always Ready
                </span>
              </div>
              <p className="text-xs font-mono text-slate-600 dark:text-slate-300">
                Extraction: {status.offlinePdf.extractionEngine}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                Intelligence: {status.offlinePdf.nlpEngine}. Runs instantaneously on-device with
                zero internet connection.
              </p>
            </div>
          </div>
        ) : null}

        {error && <p className="text-xs text-rose-500">{error}</p>}

        <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-2.5 text-xs text-slate-500 dark:text-slate-400">
          <div className="flex items-start gap-2.5">
            <Zap className="w-4 h-4 text-sky-500 shrink-0 mt-0.5" />
            <span>
              Fast Zero-Dependency Deployment: No heavy external model servers required. PDF
              extraction, summarization, quizzes, flashcards, and Q&amp;A execute locally in
              milliseconds.
            </span>
          </div>
          <div className="flex items-start gap-2.5">
            <ShieldCheck className="w-4 h-4 text-teal-500 shrink-0 mt-0.5" />
            <span>
              Privacy Guarantee: Your uploaded PDFs, extracted pages, quizzes, and flashcards are
              stored strictly in your local SQLite database and never transmitted to the online chat
              API.
            </span>
          </div>
        </div>
      </section>
    </div>
  );
}
