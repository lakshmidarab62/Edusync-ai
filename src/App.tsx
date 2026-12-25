import React, { Suspense, lazy } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { AppLayout } from './components/AppLayout';
import { OfflineIndicator } from './components/OfflineIndicator';
import { LandingPage } from './pages/LandingPage';
import { AuthPage } from './pages/AuthPage';

// Route-level code splitting for fast initial bundle load and snappy navigation
const DashboardPage = lazy(() =>
  import('./pages/DashboardPage').then((m) => ({ default: m.DashboardPage }))
);
const AiChatPage = lazy(() =>
  import('./pages/AiChatPage').then((m) => ({ default: m.AiChatPage }))
);
const MyPdfsPage = lazy(() =>
  import('./pages/MyPdfsPage').then((m) => ({ default: m.MyPdfsPage }))
);
const PdfStudyPage = lazy(() =>
  import('./pages/PdfStudyPage').then((m) => ({ default: m.PdfStudyPage }))
);
const QuizzesPage = lazy(() =>
  import('./pages/QuizzesPage').then((m) => ({ default: m.QuizzesPage }))
);
const FlashcardsPage = lazy(() =>
  import('./pages/FlashcardsPage').then((m) => ({ default: m.FlashcardsPage }))
);
const AnalyticsPage = lazy(() =>
  import('./pages/AnalyticsPage').then((m) => ({ default: m.AnalyticsPage }))
);
const StudyPlannerPage = lazy(() =>
  import('./pages/StudyPlannerPage').then((m) => ({ default: m.StudyPlannerPage }))
);
const ProfilePage = lazy(() =>
  import('./pages/ProfilePage').then((m) => ({ default: m.ProfilePage }))
);
const SettingsPage = lazy(() =>
  import('./pages/SettingsPage').then((m) => ({ default: m.SettingsPage }))
);

function FullScreenLoader() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-[#060B18] text-slate-300">
      <div className="flex items-center gap-3 text-sm">
        <Loader2 className="w-5 h-5 animate-spin text-teal-400" />
        <span>Loading EduSync AI workspace...</span>
      </div>
    </div>
  );
}

function PageLoader() {
  return (
    <div className="py-24 flex items-center justify-center text-slate-400">
      <div className="flex items-center gap-2.5 text-sm">
        <Loader2 className="w-4 h-4 animate-spin text-teal-400" />
        <span>Loading view...</span>
      </div>
    </div>
  );
}

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) return <FullScreenLoader />;
  if (!user) return <Navigate to="/login" replace />;
  return <>{children}</>;
}

function GuestOnlyRoute({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) return <FullScreenLoader />;
  if (user) return <Navigate to="/dashboard" replace />;
  return <>{children}</>;
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Suspense fallback={<PageLoader />}>
          <Routes>
            <Route path="/" element={<LandingPage />} />
            <Route
              path="/login"
              element={
                <GuestOnlyRoute>
                  <AuthPage mode="login" />
                </GuestOnlyRoute>
              }
            />
            <Route
              path="/register"
              element={
                <GuestOnlyRoute>
                  <AuthPage mode="register" />
                </GuestOnlyRoute>
              }
            />

            <Route
              element={
                <ProtectedRoute>
                  <AppLayout />
                </ProtectedRoute>
              }
            >
              <Route path="/dashboard" element={<DashboardPage />} />
              <Route path="/chat" element={<AiChatPage />} />
              <Route path="/pdfs" element={<MyPdfsPage />} />
              <Route path="/pdfs/:id" element={<PdfStudyPage />} />
              <Route path="/quizzes" element={<QuizzesPage />} />
              <Route path="/flashcards" element={<FlashcardsPage />} />
              <Route path="/analytics" element={<AnalyticsPage />} />
              <Route path="/planner" element={<StudyPlannerPage />} />
              <Route path="/profile" element={<ProfilePage />} />
              <Route path="/settings" element={<SettingsPage />} />
            </Route>

            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
        <OfflineIndicator />
      </BrowserRouter>
    </AuthProvider>
  );
}
