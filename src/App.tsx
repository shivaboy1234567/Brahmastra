import { useState, useEffect } from 'react';
import { AuthProvider, useAuth } from './context/AuthContext.tsx';
import { LandingPage } from './components/LandingPage.tsx';
import { ChatWorkspace } from './components/ChatWorkspace.tsx';

function MainRouter() {
  const { user, loading } = useAuth();
  const [isDark, setIsDark] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('brahmastra_theme');
      if (saved) return saved === 'dark';
      return window.matchMedia('(prefers-color-scheme: dark)').matches;
    } catch {
      return false;
    }
  });

  useEffect(() => {
    if (isDark) {
      document.documentElement.classList.add('dark');
      localStorage.setItem('brahmastra_theme', 'dark');
    } else {
      document.documentElement.classList.remove('dark');
      localStorage.setItem('brahmastra_theme', 'light');
    }
  }, [isDark]);

  const toggleDark = () => setIsDark(prev => !prev);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#FBFBFA] dark:bg-[#141416] text-stone-900 dark:text-stone-100">
        <div className="flex flex-col items-center gap-3">
          <div className="w-8 h-8 rounded-full border-2 border-stone-300 dark:border-stone-700 border-t-[#FDE047] animate-spin" />
          <span className="text-xs font-mono text-stone-500 tracking-wider uppercase">Loading Brahmāstra...</span>
        </div>
      </div>
    );
  }

  // If user is not authenticated, show public Landing Page
  if (!user) {
    return <LandingPage isDark={isDark} onToggleDark={toggleDark} />;
  }

  // Once authenticated with Google, show Chat Workspace
  return <ChatWorkspace isDark={isDark} onToggleDark={toggleDark} />;
}

export default function App() {
  return (
    <AuthProvider>
      <MainRouter />
    </AuthProvider>
  );
}
