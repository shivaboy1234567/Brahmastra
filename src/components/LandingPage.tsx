import React, { useState } from 'react';
import { ArrowRight, Globe, Cpu, Sliders, ShieldCheck, Key, Moon, Sun, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';

interface LandingPageProps {
  isDark: boolean;
  onToggleDark: () => void;
}

export const LandingPage: React.FC<LandingPageProps> = ({ isDark, onToggleDark }) => {
  const { login } = useAuth();
  const [loggingIn, setLoggingIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [showKeyGuide, setShowKeyGuide] = useState(false);

  const handleGoogleSignIn = async () => {
    try {
      setAuthError(null);
      setLoggingIn(true);
      await login();
    } catch (err) {
      console.error('Google Sign In failed:', err);
      setAuthError('Sign in failed. Please try again or check pop-up blocker settings.');
    } finally {
      setLoggingIn(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bm-canvas text-stone-900 dark:text-stone-100 transition-colors">
      {/* Top Bar */}
      <header className="h-16 border-b border-[var(--border-hairline)] px-4 sm:px-10 flex items-center justify-between gap-3 sm:gap-8 sticky top-0 z-40 bg-[#FBFBFA]/90 dark:bg-[#141416]/90 backdrop-blur-md pt-safe">
        <a
          href="/"
          className="flex items-center gap-2.5 text-base sm:text-lg font-bold tracking-tight text-stone-900 dark:text-stone-100 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 rounded-lg"
        >
          <span className="w-2.5 h-2.5 sm:w-3 sm:h-3 rounded-full bg-[#FDE047] shadow-xs" />
          <span>Brahmāstra</span>
        </a>

        <nav className="hidden md:flex items-center gap-8 text-sm font-medium text-stone-600 dark:text-stone-300">
          <a
            href="#features"
            className="hover:text-stone-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 rounded"
          >
            Capabilities
          </a>
          <a
            href="#architecture"
            className="hover:text-stone-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 rounded"
          >
            Architecture
          </a>
          <button
            type="button"
            onClick={() => setShowKeyGuide(true)}
            className="hover:text-stone-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 rounded"
          >
            API Setup
          </button>
        </nav>

        <div className="flex items-center gap-2 sm:gap-3 shrink-0">
          <button
            type="button"
            onClick={onToggleDark}
            className="w-9 h-9 flex items-center justify-center rounded-xl hover:bg-stone-200/60 dark:hover:bg-stone-800 text-stone-600 dark:text-stone-300 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
            title="Toggle theme"
            aria-label="Toggle theme"
          >
            {isDark ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4 text-stone-600" />}
          </button>

          <button
            type="button"
            onClick={handleGoogleSignIn}
            disabled={loggingIn}
            className="flex items-center gap-1.5 sm:gap-2 px-3.5 sm:px-4 py-2 text-xs font-semibold text-stone-950 bg-[#FDE047] hover:bg-[#FACC15] active:scale-98 rounded-xl transition-all shadow-xs cursor-pointer whitespace-nowrap shrink-0 min-h-[36px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
          >
            <svg className="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="#4285F4"
                d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
              />
              <path
                fill="#34A853"
                d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
              />
              <path
                fill="#FBBC05"
                d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
              />
              <path
                fill="#EA4335"
                d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
              />
            </svg>
            <span>{loggingIn ? 'Connecting…' : 'Sign In'}</span>
          </button>
        </div>
      </header>

      {/* Hero Section */}
      <main className="flex-1 max-w-5xl mx-auto px-4 sm:px-6 py-10 sm:py-20 flex flex-col items-center text-center">
        <p className="text-xs font-medium text-amber-700 dark:text-amber-300 tracking-wide mb-4 sm:mb-5">
          NVIDIA NIM · Interactive Widgets · Live Grounding
        </p>

        <h1 className="text-3xl sm:text-5xl md:text-6xl font-bold tracking-tight text-stone-900 dark:text-stone-100 mb-4 sm:mb-6 max-w-3xl leading-[1.14]">
          Minimalist Intelligence. <br />
          <span className="relative inline-block">
            <span className="relative z-10">Real-Time Grounding.</span>
            <span className="absolute bottom-1.5 left-0 right-0 h-2.5 sm:h-3 bg-[#FDE047] dark:bg-[#FACC15]/40 -z-0 rounded-xs -rotate-0.5" />
          </span>
        </h1>

        <p className="text-base sm:text-xl text-stone-600 dark:text-stone-300 max-w-2xl mb-8 sm:mb-10 leading-relaxed font-normal">
          A distraction-free conversational AI workspace. Brahmāstra pairs NVIDIA NIM inference with live web grounding and interactive widgets for clear, verifiable thinking.
        </p>

        <div className="flex flex-col sm:flex-row items-center gap-4 mb-10 sm:mb-14 w-full sm:w-auto">
          <button
            type="button"
            onClick={handleGoogleSignIn}
            disabled={loggingIn}
            className="w-full sm:w-auto flex items-center justify-center gap-3 px-6 sm:px-8 py-3.5 bg-[#FDE047] hover:bg-[#FACC15] text-stone-950 font-semibold text-base rounded-2xl shadow-sm transition-all active:scale-98 cursor-pointer min-h-[48px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
          >
            <svg className="w-5 h-5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="#4285F4"
                d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
              />
              <path
                fill="#34A853"
                d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
              />
              <path
                fill="#FBBC05"
                d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
              />
              <path
                fill="#EA4335"
                d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
              />
            </svg>
            <span>{loggingIn ? 'Connecting Account…' : 'Get Started with Google'}</span>
            <ArrowRight className="w-4 h-4 ml-1 shrink-0" />
          </button>
        </div>

        {authError && (
          <div className="mb-6 px-4 py-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300">
            {authError}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-center gap-2.5 sm:gap-3 text-xs text-stone-500 dark:text-stone-400 mb-12 sm:mb-20 font-medium">
          <span>SSE Token Streaming</span>
          <span aria-hidden="true">·</span>
          <span>Firebase Google Auth</span>
          <span aria-hidden="true">·</span>
          <span>Server-Side API Proxy</span>
        </div>

        {/* Features Section */}
        <section id="features" className="w-full text-left pt-10 border-t border-[var(--border-hairline)]">
          <h2 className="text-xl sm:text-2xl font-bold text-stone-900 dark:text-stone-100 mb-8 text-center">
            Built for Pure Thinking
          </h2>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="p-6 rounded-2xl bm-card shadow-2xs flex flex-col justify-between">
              <div>
                <div className="w-10 h-10 rounded-xl bg-[#FDE047]/30 dark:bg-[#FACC15]/15 flex items-center justify-center text-stone-900 dark:text-amber-300 mb-4">
                  <Globe className="w-5 h-5" />
                </div>
                <h3 className="text-base font-semibold text-stone-900 dark:text-stone-100 mb-2">
                  Real-Time Web Grounding
                </h3>
                <p className="text-sm text-stone-600 dark:text-stone-300 leading-relaxed">
                  Automatically detects queries needing current facts or breaking events. Retrieves verified web pages and provides clickable source citations.
                </p>
              </div>
              <div className="mt-6 pt-4 border-t border-[var(--border-hairline)] text-xs text-stone-500 dark:text-stone-400">
                Live Search · URL Analysis · Source Links
              </div>
            </div>

            <div className="p-6 rounded-2xl bm-card shadow-2xs flex flex-col justify-between">
              <div>
                <div className="w-10 h-10 rounded-xl bg-[#FDE047]/30 dark:bg-[#FACC15]/15 flex items-center justify-center text-stone-900 dark:text-amber-300 mb-4">
                  <Cpu className="w-5 h-5" />
                </div>
                <h3 className="text-base font-semibold text-stone-900 dark:text-stone-100 mb-2">
                  Interactive Widgets Engine
                </h3>
                <p className="text-sm text-stone-600 dark:text-stone-300 leading-relaxed">
                  Generates live diagrams, sortable tables, interactive checklists, Kanban boards, calculators, and SVG visuals directly inside responses.
                </p>
              </div>
              <div className="mt-6 pt-4 border-t border-[var(--border-hairline)] text-xs text-stone-500 dark:text-stone-400">
                13 Interactive Mini-Apps · Export & Persist
              </div>
            </div>

            <div className="p-6 rounded-2xl bm-card shadow-2xs flex flex-col justify-between">
              <div>
                <div className="w-10 h-10 rounded-xl bg-[#FDE047]/30 dark:bg-[#FACC15]/15 flex items-center justify-center text-stone-900 dark:text-amber-300 mb-4">
                  <Sliders className="w-5 h-5" />
                </div>
                <h3 className="text-base font-semibold text-stone-900 dark:text-stone-100 mb-2">
                  Reasoning Effort Control
                </h3>
                <p className="text-sm text-stone-600 dark:text-stone-300 leading-relaxed">
                  No confusing AI hyperparameter forms. Switch effort between Low, Mid, High, and Max to balance response speed and reasoning depth.
                </p>
              </div>
              <div className="mt-6 pt-4 border-t border-[var(--border-hairline)] text-xs text-stone-500 dark:text-stone-400">
                Low · Mid · High · Max Control
              </div>
            </div>
          </div>
        </section>

        {/* Architecture details */}
        <section id="architecture" className="w-full text-left mt-16 pt-12 border-t border-[var(--border-hairline)]">
          <div className="p-6 rounded-2xl bm-surface-subtle">
            <div className="flex items-center gap-2 mb-3">
              <ShieldCheck className="w-5 h-5 text-stone-900 dark:text-amber-400" />
              <h3 className="text-sm font-semibold text-stone-900 dark:text-stone-100">
                Server-Side API Key Isolation
              </h3>
            </div>
            <p className="text-xs sm:text-sm text-stone-600 dark:text-stone-300 leading-relaxed">
              Your NVIDIA API Key stays strictly inside the server environment and is never sent to the browser, saved in client storage, or exposed in network payloads. Inference requests stream through the Express proxy (<code className="font-mono bg-white dark:bg-stone-800 px-1.5 py-0.5 rounded text-xs">/api/chat</code>).
            </p>
          </div>
        </section>
      </main>

      {/* Setup Guide Modal */}
      {showKeyGuide && (
        <div className="fixed inset-0 bg-stone-900/40 dark:bg-black/60 z-50 flex items-center justify-center p-3.5 sm:p-4 backdrop-blur-xs">
          <div className="w-full max-w-lg bm-card rounded-2xl p-5 sm:p-6 shadow-xl relative max-h-[90dvh] overflow-y-auto">
            <button
              type="button"
              onClick={() => setShowKeyGuide(false)}
              className="absolute top-3.5 right-3.5 w-8 h-8 flex items-center justify-center rounded-lg text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
              aria-label="Close dialog"
            >
              <X className="w-4 h-4" />
            </button>
            <div className="flex items-center gap-2 mb-3">
              <Key className="w-5 h-5 text-amber-500" />
              <h3 className="text-lg font-bold text-stone-900 dark:text-stone-100">
                NVIDIA API Configuration
              </h3>
            </div>
            <p className="text-sm text-stone-600 dark:text-stone-300 mb-4 leading-relaxed">
              To connect Brahmāstra to your NVIDIA NIM API account, create or edit the <code className="font-mono bg-stone-100 dark:bg-stone-800 px-1.5 py-0.5 rounded text-xs">.env</code> file in the app root:
            </p>
            <pre className="p-3.5 bg-stone-900 text-stone-100 rounded-xl text-xs font-mono mb-4 overflow-x-auto leading-relaxed">
{`NVIDIA_API_KEY=your_nvidia_api_key_here
NVIDIA_MODEL=nvidia/nemotron-3.5-lightning-30b-a3b
NVIDIA_BASE_URL=https://integrate.api.nvidia.com/v1`}
            </pre>
            <div className="text-xs text-stone-500 dark:text-stone-400 space-y-1.5 mb-6">
              <p>• Get your key from <a href="https://build.nvidia.com" target="_blank" rel="noreferrer" className="underline hover:text-stone-800 dark:hover:text-stone-200">build.nvidia.com</a>.</p>
              <p>• Restart the application dev server after modifying environment variables.</p>
            </div>
            <button
              type="button"
              onClick={() => setShowKeyGuide(false)}
              className="w-full py-2.5 bg-stone-900 hover:bg-stone-800 dark:bg-amber-400 dark:hover:bg-amber-300 text-white dark:text-stone-950 text-sm font-semibold rounded-xl transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
            >
              Understood
            </button>
          </div>
        </div>
      )}

      <footer className="py-6 border-t border-[var(--border-hairline)] text-center text-xs text-stone-500 dark:text-stone-400">
        <p>Brahmāstra AI · Minimalist Intelligence. Real-Time Grounding.</p>
      </footer>
    </div>
  );
};
