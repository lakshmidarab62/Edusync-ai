import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  ArrowRight,
  BarChart3,
  BookOpen,
  CheckCircle2,
  FileText,
  Globe,
  GraduationCap,
  Layers,
  Lock,
  MessageSquare,
  WifiOff,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { PWAInstallButton } from '../components/PWAInstallButton';

const HERO_IMG = '/src/assets/images/hero_study_desk_1795439731411.jpg';
const BOOK_AI_IMG = '/src/assets/images/feature_open_book_ai_1795439742397.jpg';
const LIBRARY_IMG = '/src/assets/images/feature_offline_library_1795439781265.jpg';

function ResilientImage({
  src,
  alt,
  className,
  fallbackTitle,
}: {
  src: string;
  alt: string;
  className?: string;
  fallbackTitle: string;
}) {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-gradient-to-br from-[#0D1832] via-[#102042] to-[#0B2A35] text-slate-300 p-8 ${className ?? ''}`}
      >
        <BookOpen className="w-10 h-10 text-teal-400 mb-3" />
        <p className="text-sm font-medium text-slate-200">{fallbackTitle}</p>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}

const WORKFLOW_STEPS = [
  {
    num: '01.',
    title: 'Create your private student workspace',
    description:
      'Sign up with email and password. Every PDF, quiz attempt, flashcard deck, and chat thread is stored privately under your account in local SQLite.',
  },
  {
    num: '02.',
    title: 'Upload lecture PDFs for offline study',
    description:
      'PDF extraction, chunking, topic detection, summaries, and Q&A run strictly on your machine. Your notes are never uploaded to external chatbot APIs.',
  },
  {
    num: '03.',
    title: 'Test retention with quizzes and flashcards',
    description:
      'Generate contextual multiple-choice quizzes and active-recall flashcards directly from your uploaded chapters, complete with exact page citations.',
  },
  {
    num: '04.',
    title: 'Close gaps with analytics and online tutoring',
    description:
      'Pinpoint weak topics from quiz performance, schedule focused revision blocks, and switch to Online AI Chat whenever you need broader subject tutoring.',
  },
];

export function LandingPage() {
  const { user } = useAuth();

  return (
    <div className="min-h-screen bg-[#060B18] text-slate-100">
      {/* Top Bar Contract: 3 clean zones separated by gap-8 */}
      <header className="sticky top-0 z-30 border-b border-slate-800/80 bg-[#060B18]/85 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-6 lg:px-8 h-16 flex items-center justify-between gap-8">
          <Link
            to="/"
            className="flex items-center gap-2.5 text-lg font-display font-bold tracking-tight text-white whitespace-nowrap shrink-0"
          >
            <span className="w-8 h-8 rounded-lg bg-gradient-to-br from-indigo-600 via-sky-500 to-teal-400 flex items-center justify-center text-white">
              <BookOpen className="w-4 h-4" />
            </span>
            <span>EduSync AI</span>
          </Link>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-300">
            <a
              href="#features"
              className="hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Features
            </a>
            <a
              href="#offline-architecture"
              className="hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Offline PDF Study
            </a>
            <a
              href="#how-it-works"
              className="hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              How It Works
            </a>
            <Link
              to={user ? '/dashboard' : '/login'}
              className="hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              {user ? 'Workspace' : 'Sign In'}
            </Link>
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            <PWAInstallButton />
            <Link
              to={user ? '/dashboard' : '/register'}
              className="px-4 py-2 rounded-lg text-sm font-semibold text-white bg-gradient-to-r from-indigo-600 to-sky-600 hover:from-indigo-500 hover:to-sky-500 transition-all shadow-sm whitespace-nowrap shrink-0"
            >
              {user ? 'Open Dashboard' : 'Start Learning'}
            </Link>
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section className="relative overflow-hidden border-b border-slate-800/70">
        <div className="absolute inset-0">
          <ResilientImage
            src={HERO_IMG}
            alt="Modern student study desk at twilight with open textbook, notebook, and laptop"
            fallbackTitle="EduSync AI Study Environment"
            className="w-full h-full object-cover opacity-40"
          />
          <div className="absolute inset-0 bg-gradient-to-r from-[#060B18] via-[#060B18]/88 to-[#060B18]/55" />
          <div className="absolute inset-0 bg-gradient-to-t from-[#060B18] via-transparent to-[#060B18]/40" />
        </div>

        <div className="relative max-w-7xl mx-auto px-6 lg:px-8 py-20 lg:py-28">
          <div className="max-w-2xl">
            <motion.p
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.25 }}
              className="text-sm font-medium text-teal-300 tracking-wide mb-4"
            >
              Online AI Tutoring · 100% Offline PDF Study · Real Performance Analytics
            </motion.p>

            <motion.h1
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.3, delay: 0.05 }}
              className="font-display font-bold tracking-tight text-white text-balance leading-[1.08]"
              style={{ fontSize: 'clamp(2.4rem, 4.3vw, 3.85rem)' }}
            >
              Study deeper with private offline PDF intelligence and live AI tutoring.
            </motion.h1>

            <motion.p
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.3, delay: 0.1 }}
              className="mt-6 text-base sm:text-lg text-slate-300 leading-relaxed max-w-xl"
            >
              EduSync AI brings your lecture notes, automated offline quizzes, spaced-repetition
              flashcards, and an internet-connected AI tutor together in one calm, focused student
              workspace.
            </motion.p>

            <motion.div
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.3, delay: 0.15 }}
              className="mt-9 flex flex-wrap items-center gap-4"
            >
              <Link
                to={user ? '/dashboard' : '/register'}
                className="inline-flex items-center gap-2 px-6 py-3 rounded-lg text-sm font-semibold text-white bg-gradient-to-r from-indigo-600 via-blue-600 to-teal-500 hover:brightness-110 transition-all shadow-lg shadow-indigo-950/60 whitespace-nowrap shrink-0"
              >
                <span>{user ? 'Go to Dashboard' : 'Start Learning'}</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
              <Link
                to={user ? '/pdfs' : '/login'}
                className="inline-flex items-center gap-2 px-6 py-3 rounded-lg text-sm font-semibold text-slate-200 border border-slate-700 bg-slate-900/60 hover:bg-slate-800/80 hover:text-white transition-colors whitespace-nowrap shrink-0"
              >
                <span>{user ? 'Open Offline PDFs' : 'Sign In to Account'}</span>
              </Link>
            </motion.div>

            <div className="mt-10 pt-8 border-t border-slate-800/80 grid grid-cols-1 sm:grid-cols-3 gap-6 text-sm">
              <div>
                <p className="font-mono font-semibold text-white tabular-nums">Zero PDF Uploads</p>
                <p className="text-slate-400 mt-1">
                  Student documents stay locally indexed in SQLite
                </p>
              </div>
              <div>
                <p className="font-mono font-semibold text-white tabular-nums">Offline Verified</p>
                <p className="text-slate-400 mt-1">
                  Summaries, quizzes, flashcards &amp; Q&amp;A work without Wi-Fi
                </p>
              </div>
              <div>
                <p className="font-mono font-semibold text-white tabular-nums">Real Metrics</p>
                <p className="text-slate-400 mt-1">
                  Weak topics and progress tracked from actual quiz attempts
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Core Dual-Mode Capabilities — Asymmetric Bento Grid */}
      <section id="features" className="max-w-7xl mx-auto px-6 lg:px-8 py-20 lg:py-24">
        <div className="max-w-2xl mb-12">
          <p className="text-sm font-medium text-sky-400 mb-2">Clear Separation of Modes</p>
          <h2 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-white text-balance">
            Built for both connected exploration and offline exam prep.
          </h2>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          {/* Primary Offline PDF Study Card (7 cols) */}
          <div
            id="offline-architecture"
            className="lg:col-span-7 rounded-2xl border border-slate-800 bg-[#0B1326] overflow-hidden flex flex-col justify-between"
          >
            <div className="p-7 sm:p-8">
              <div className="flex items-center gap-2 text-xs font-medium text-teal-400 mb-3">
                <WifiOff className="w-4 h-4" />
                <span>Offline PDF Study · 100% Local Processing</span>
              </div>
              <h3 className="font-display text-2xl font-semibold text-white">
                Turn any textbook chapter or lecture deck into a complete offline study kit.
              </h3>
              <p className="mt-3 text-sm sm:text-base text-slate-300 leading-relaxed">
                Upload PDFs locally using Mozilla PDF.js text extraction and our built-in offline
                NLP &amp; BM25 retrieval engine. Generate executive
                summaries, key points, detected topics, contextual MCQ quizzes, flashcards, and
                cited PDF Q&amp;A completely disconnected from the internet.
              </p>

              <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm text-slate-300">
                {[
                  'Page-by-page local reader & instant search',
                  'Extractive summaries & key takeaways',
                  'Document-grounded MCQ quizzes & grading',
                  'Active-recall flashcards & local PDF Q&A',
                ].map((item) => (
                  <div key={item} className="flex items-start gap-2.5">
                    <CheckCircle2 className="w-4 h-4 text-teal-400 shrink-0 mt-0.5" />
                    <span>{item}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="relative h-56 sm:h-64 border-t border-slate-800/80 overflow-hidden">
              <ResilientImage
                src={BOOK_AI_IMG}
                alt="Open academic textbook illuminated with subtle sapphire and teal study synthesis light"
                fallbackTitle="Local Offline PDF Synthesis"
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-[#0B1326] via-transparent to-transparent" />
            </div>
          </div>

          {/* Right Column Stacked Cards (5 cols) */}
          <div className="lg:col-span-5 flex flex-col gap-6">
            <div className="rounded-2xl border border-slate-800 bg-[#0B1326] p-7 flex-1 flex flex-col justify-between">
              <div>
                <div className="flex items-center gap-2 text-xs font-medium text-sky-400 mb-3">
                  <Globe className="w-4 h-4" />
                  <span>Online AI Chat · Google Gemini</span>
                </div>
                <h3 className="font-display text-xl font-semibold text-white">
                  ChatGPT-style academic tutor for broad subject questions.
                </h3>
                <p className="mt-2.5 text-sm text-slate-300 leading-relaxed">
                  Ask follow-up questions with persistent conversation context, real-time token
                  streaming, stop generation, Markdown tables, and syntax-formatted code blocks with
                  one-click copy.
                </p>
              </div>
              <div className="mt-6 pt-4 border-t border-slate-800/80 flex items-center justify-between text-xs text-slate-400">
                <span>Server-side API protection</span>
                <span className="font-mono text-sky-400">Multi-turn context</span>
              </div>
            </div>

            <div className="rounded-2xl border border-slate-800 bg-[#0B1326] overflow-hidden flex-1 flex flex-col">
              <div className="p-7 pb-5">
                <div className="flex items-center gap-2 text-xs font-medium text-indigo-400 mb-3">
                  <BarChart3 className="w-4 h-4" />
                  <span>Diagnostics &amp; Planning</span>
                </div>
                <h3 className="font-display text-xl font-semibold text-white">
                  Weak-topic analytics &amp; daily study planner.
                </h3>
                <p className="mt-2 text-sm text-slate-300 leading-relaxed">
                  Every quiz attempt computes per-topic accuracy, flags weak concepts under 75%, and
                  converts gaps into actionable study planner tasks.
                </p>
              </div>
              <div className="relative h-40 mt-auto border-t border-slate-800/80 overflow-hidden">
                <ResilientImage
                  src={LIBRARY_IMG}
                  alt="Quiet university research library study desk with stacked textbooks and notebook"
                  fallbackTitle="Focused Academic Study Library"
                  className="w-full h-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#0B1326]/90 via-transparent to-transparent" />
              </div>
            </div>
          </div>
        </div>

        {/* Focused Secondary Capabilities Strip */}
        <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
          {[
            {
              icon: Lock,
              title: 'Private Student Data',
              desc: 'Scrypt-hashed passwords, isolated SQLite records per student, and zero cloud sharing of PDFs.',
            },
            {
              icon: GraduationCap,
              title: 'Real Quiz Analysis',
              desc: 'Detailed explanations citing exact PDF page numbers alongside topic accuracy breakdowns.',
            },
            {
              icon: Layers,
              title: '3D Flip Flashcards',
              desc: 'Spaced-repetition confidence tracking (Again, Good, Mastered) built straight from your notes.',
            },
            {
              icon: MessageSquare,
              title: 'Cited Offline PDF Q&A',
              desc: 'Local BM25 semantic passage retrieval answers questions with verifiable page excerpts.',
            },
          ].map((feat) => {
            const Icon = feat.icon;
            return (
              <div
                key={feat.title}
                className="rounded-xl border border-slate-800/90 bg-[#091022] p-6"
              >
                <Icon className="w-5 h-5 text-teal-400 mb-3.5" />
                <h4 className="font-display font-semibold text-white text-base">{feat.title}</h4>
                <p className="mt-2 text-sm text-slate-400 leading-relaxed">{feat.desc}</p>
              </div>
            );
          })}
        </div>
      </section>

      {/* How It Works */}
      <section
        id="how-it-works"
        className="border-t border-slate-800/80 bg-[#091022]/60 py-20 lg:py-24"
      >
        <div className="max-w-7xl mx-auto px-6 lg:px-8">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-14">
            <div className="max-w-xl">
              <p className="text-sm font-medium text-teal-400 mb-2">How It Works</p>
              <h2 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-white text-balance">
                From raw lecture PDF to exam readiness in four steps.
              </h2>
            </div>
            <Link
              to={user ? '/dashboard' : '/register'}
              className="inline-flex items-center gap-2 text-sm font-semibold text-sky-400 hover:text-sky-300 transition-colors whitespace-nowrap shrink-0"
            >
              <span>{user ? 'Continue Studying' : 'Create Free Student Account'}</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-8">
            {WORKFLOW_STEPS.map((step) => (
              <div key={step.num} className="border-t border-slate-800 pt-5">
                <span className="font-mono text-sm font-semibold text-teal-400">{step.num}</span>
                <h3 className="mt-3 font-display text-lg font-semibold text-white">{step.title}</h3>
                <p className="mt-2.5 text-sm text-slate-400 leading-relaxed">{step.description}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Final Conversion Banner */}
      <section className="max-w-7xl mx-auto px-6 lg:px-8 py-20">
        <div className="rounded-2xl border border-slate-800 bg-gradient-to-r from-[#0E1B3A] via-[#0B1730] to-[#0A2533] p-8 sm:p-12 flex flex-col lg:flex-row lg:items-center justify-between gap-8">
          <div className="max-w-xl">
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-white text-balance">
              Ready to unify your notes, quizzes, and AI tutoring?
            </h2>
            <p className="mt-3 text-sm sm:text-base text-slate-300">
              Launch your private EduSync AI study workspace in seconds. Upload your own lecture PDF
              or explore immediately with our built-in offline study guide.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-4 shrink-0">
            <Link
              to={user ? '/dashboard' : '/register'}
              className="inline-flex items-center gap-2 px-6 py-3 rounded-lg text-sm font-semibold text-white bg-gradient-to-r from-indigo-600 to-teal-500 hover:brightness-110 transition-all whitespace-nowrap shrink-0"
            >
              <FileText className="w-4 h-4" />
              <span>{user ? 'Open Workspace' : 'Start Learning Now'}</span>
            </Link>
          </div>
        </div>
      </section>

      {/* Quiet Editorial Footer */}
      <footer className="border-t border-slate-800/80 py-10">
        <div className="max-w-7xl mx-auto px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-sm text-slate-400">
          <div className="flex items-center gap-2 font-display font-semibold text-slate-200">
            <BookOpen className="w-4 h-4 text-teal-400" />
            <span>EduSync AI</span>
          </div>
          <p className="text-xs text-slate-500">
            Online AI Chat via Google Gemini · Offline PDF Study via Local PDF.js &amp; Built-in Offline NLP
          </p>
          <div className="flex items-center gap-6 text-xs">
            <Link to="/login" className="hover:text-white transition-colors">
              Sign In
            </Link>
            <Link to="/register" className="hover:text-white transition-colors">
              Register
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
