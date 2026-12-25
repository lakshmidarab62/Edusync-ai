import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AlertCircle, ArrowLeft, BookOpen, Eye, EyeOff, Loader2, Lock, Mail, User as UserIcon, WifiOff } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { extractErrorMessage } from '../lib/api';

const AUTH_IMG = '/src/assets/images/auth_study_backdrop_1795439864670.jpg';

export function AuthPage({ mode }: { mode: 'login' | 'register' }) {
  const { login, register, enterOfflineWorkspace } = useAuth();
  const isOnline = useOnlineStatus();
  const navigate = useNavigate();

  const [name, setName] = useState('');
  const [major, setMajor] = useState('Computer Science');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [imgFailed, setImgFailed] = useState(false);

  const isRegister = mode === 'register';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (isRegister) {
      if (name.trim().length < 2) {
        setError('Please enter your full name.');
        return;
      }
      if (password.length < 8) {
        setError('Password must be at least 8 characters long.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Passwords do not match.');
        return;
      }
    }

    setSubmitting(true);
    try {
      if (isRegister) {
        await register({ name: name.trim(), email: email.trim(), password, major: major.trim() });
      } else {
        await login(email.trim(), password);
      }
      navigate('/dashboard');
    } catch (err) {
      setError(extractErrorMessage(err, isRegister ? 'Registration failed.' : 'Invalid login credentials.'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen grid grid-cols-1 lg:grid-cols-12 bg-[#060B18] text-slate-100">
      {/* Editorial Left Visual Column */}
      <div className="hidden lg:flex lg:col-span-5 relative overflow-hidden border-r border-slate-800/80">
        {!imgFailed ? (
          <img
            src={AUTH_IMG}
            alt="Quiet twilight student desk with hardcover notebooks and warm lamp"
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="w-full h-full object-cover"
          />
        ) : (
          <div className="w-full h-full bg-gradient-to-br from-[#0B1733] via-[#091229] to-[#082430]" />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-[#060B18] via-[#060B18]/45 to-[#060B18]/30" />
        <div className="relative z-10 flex flex-col justify-between p-10 w-full">
          <Link
            to="/"
            className="inline-flex items-center gap-2.5 text-lg font-display font-bold text-white whitespace-nowrap shrink-0"
          >
            <span className="w-8 h-8 rounded-lg bg-gradient-to-br from-indigo-600 via-sky-500 to-teal-400 flex items-center justify-center text-white">
              <BookOpen className="w-4 h-4" />
            </span>
            <span>EduSync AI</span>
          </Link>

          <div className="max-w-sm">
            <p className="text-xs font-medium text-teal-300 mb-3">Private Student Workspace</p>
            <h2 className="font-display text-2xl font-bold text-white leading-snug text-balance">
              Your lecture notes stay offline on your device. Your AI tutor is ready whenever you
              connect.
            </h2>
            <p className="mt-3 text-sm text-slate-300 leading-relaxed">
              Synchronize summaries, spaced-repetition flashcards, quiz diagnostics, and daily study
              schedules in one calm workspace.
            </p>
          </div>
        </div>
      </div>

      {/* Right Form Column */}
      <div className="lg:col-span-7 flex flex-col justify-center px-6 sm:px-12 py-12">
        <div className="w-full max-w-md mx-auto">
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-400 hover:text-white transition-colors mb-8"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Home</span>
          </Link>

          <h1 className="font-display text-3xl font-bold tracking-tight text-white">
            {isRegister ? 'Create your student account' : 'Welcome back'}
          </h1>
          <p className="mt-2 text-sm text-slate-400">
            {isRegister
              ? 'Start studying offline with your PDFs and online with your AI tutor.'
              : 'Sign in to access your private PDFs, quizzes, flashcards, and chats.'}
          </p>

          {error && (
            <div
              role="alert"
              className="mt-6 flex items-start gap-3 rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-200"
            >
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-7 space-y-4">
            {isRegister && (
              <>
                <div>
                  <label htmlFor="name" className="block text-xs font-medium text-slate-300 mb-1.5">
                    Full Name
                  </label>
                  <div className="relative">
                    <UserIcon className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      id="name"
                      type="text"
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Aarav Sharma"
                      className="w-full pl-10 pr-4 py-2.5 rounded-lg border border-slate-800 bg-[#0B1326] text-sm text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-sky-500/60 focus:border-sky-500"
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="major" className="block text-xs font-medium text-slate-300 mb-1.5">
                    Field of Study / Major
                  </label>
                  <input
                    id="major"
                    type="text"
                    value={major}
                    onChange={(e) => setMajor(e.target.value)}
                    placeholder="Computer Science, Biology, Economics..."
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-800 bg-[#0B1326] text-sm text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-sky-500/60 focus:border-sky-500"
                  />
                </div>
              </>
            )}

            <div>
              <label htmlFor="email" className="block text-xs font-medium text-slate-300 mb-1.5">
                Email Address
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  id="email"
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="student@university.edu"
                  className="w-full pl-10 pr-4 py-2.5 rounded-lg border border-slate-800 bg-[#0B1326] text-sm text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-sky-500/60 focus:border-sky-500"
                />
              </div>
            </div>

            <div>
              <label htmlFor="password" className="block text-xs font-medium text-slate-300 mb-1.5">
                Password
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  id="password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  autoComplete={isRegister ? 'new-password' : 'current-password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={isRegister ? 'Minimum 8 characters' : 'Enter your password'}
                  className="w-full pl-10 pr-10 py-2.5 rounded-lg border border-slate-800 bg-[#0B1326] text-sm text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-sky-500/60 focus:border-sky-500"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-200 transition-colors"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {isRegister && (
              <div>
                <label
                  htmlFor="confirmPassword"
                  className="block text-xs font-medium text-slate-300 mb-1.5"
                >
                  Confirm Password
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    id="confirmPassword"
                    type="password"
                    required
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Repeat your password"
                    className="w-full pl-10 pr-4 py-2.5 rounded-lg border border-slate-800 bg-[#0B1326] text-sm text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-sky-500/60 focus:border-sky-500"
                  />
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full mt-2 py-2.5 px-4 rounded-lg text-sm font-semibold text-white bg-gradient-to-r from-indigo-600 via-blue-600 to-teal-500 hover:brightness-110 disabled:opacity-60 transition-all flex items-center justify-center gap-2"
            >
              {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>
                {submitting
                  ? isRegister
                    ? 'Creating workspace...'
                    : 'Signing in...'
                  : isRegister
                    ? 'Create Student Account'
                    : 'Sign In'}
              </span>
            </button>
          </form>

          <p className="mt-6 text-center text-sm text-slate-400">
            {isRegister ? 'Already have an account?' : "Don't have an account yet?"}{' '}
            <Link
              to={isRegister ? '/login' : '/register'}
              className="font-semibold text-sky-400 hover:text-sky-300 transition-colors"
            >
              {isRegister ? 'Sign in' : 'Register free'}
            </Link>
          </p>

          <div className="mt-6 pt-5 border-t border-slate-800/80">
            <button
              type="button"
              onClick={() => {
                enterOfflineWorkspace();
                navigate('/pdfs');
              }}
              className={`w-full py-2.5 px-4 rounded-lg text-xs font-semibold flex items-center justify-center gap-2 border transition-colors ${
                !isOnline
                  ? 'border-teal-500/60 bg-teal-500/15 text-teal-200 hover:bg-teal-500/25'
                  : 'border-slate-800 bg-[#0B1326] text-slate-300 hover:border-teal-500/40 hover:text-teal-300'
              }`}
            >
              <WifiOff className="w-3.5 h-3.5 text-teal-400 shrink-0" />
              <span>
                {!isOnline
                  ? 'You are offline — Continue to Offline PDF Study'
                  : 'Continue Directly to Offline PDF Study (No Internet Needed)'}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
