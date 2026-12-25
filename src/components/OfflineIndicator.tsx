import React from 'react';
import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-4 left-4 z-50 flex items-center gap-2.5 rounded-xl border border-teal-500/40 bg-[#0B1326]/95 px-3.5 py-2 text-xs font-medium text-teal-200 shadow-xl backdrop-blur-md"
    >
      <WifiOff className="w-3.5 h-3.5 text-teal-400 shrink-0" />
      <span>Offline Mode — Local PDF Study, Quizzes &amp; Flashcards are active</span>
    </div>
  );
};
