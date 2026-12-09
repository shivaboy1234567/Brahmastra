import React, { useState } from 'react';
import { ArrowRight, Globe, Cpu, Sliders, ShieldCheck, Key, Moon, Sun } from 'lucide-react';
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
    <div className="min-h-screen flex flex-col bg-[#FBFBFA] dark:bg-[#141416] text-stone-900 dark:text-stone-100 transition-colors">
      {/* Top Bar following Top Bar Contract */}
      <header className="h-16 border-b border-stone-200/80 dark:border-stone-800/80 px-3.5 sm:px-10 flex items-center justify-between gap-3 sm:gap-8 sticky top-0 z-40 bg-[#FBFBFA]/90 dark:bg-[#141416]/90 backdrop-blur-md pt-safe">
        {/* Zone 1: Wordmark */}
        <a href="/" className="flex items-center gap-2 text-base sm:text-lg font-bold tracking-tight text-stone-900 dark:text-stone-100 whitespace-nowrap shrink-0">
          <span className="w-2.5 h-2.5 sm:w-3 sm:h-3 rounded-full bg-[#FDE047] shadow-xs" />
          <span>Brahmāstra</span>
        </a>

        {/* Zone 2: Clean unboxed nav links */}
        <nav className="hidden md:flex items-center gap-8 text-sm font-medium text-stone-600 dark:text-stone-300">
          <a href="#features" className="hover:text-stone-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0">
            Capabilities
          </a>
          <a href="#architecture" className="hover:text-stone-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0">
            Architecture
          </a>
          <button
            type="button"
            onClick={() => setShowKeyGuide(true)}
            className="hover:text-stone-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            API Setup
          </button>
        </nav>

        {/* Zone 3: Primary Action & Theme toggle */}
        <div className="flex items-center gap-2 sm:gap-3 shrink-0">
          <button
            type="button"
            onClick={onToggleDark}
            className="w-9 h-9 flex items-center justify-center rounded-xl hover:bg-stone-200/60 dark:hover:bg-stone-800 text-stone-600 dark:text-stone-300 transition-colors"
            title="Toggle theme"
            aria-label="Toggle theme"
          >
            {isDark ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4 text-stone-600" />}
          </button>

          <button
            type="button"
            onClick={handleGoogleSignIn}
            disabled={loggingIn}
            className="flex items-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-2 text-xs font-semibold text-stone-950 bg-[#FDE047] hover:bg-[#FACC15] active:scale-98 rounded-xl transition-all shadow-xs cursor-pointer whitespace-nowrap shrink-0 min-h-[36px]"
          >
            {/* Google SVG */}
            <svg className="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24">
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
            <span>{loggingIn ? 'Connecting...' : 'Sign In'}</span>
          </button>
        </div>
      </header>

      {/* Hero Section */}
      <main className="flex-1 max-w-5xl mx-auto px-4 sm:px-6 py-10 sm:py-20 flex flex-col items-center text-center">
        {/* Subtle marker yellow highlight kicker */}
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#FDE047]/30 dark:bg-[#FACC15]/20 border border-[#FDE047]/80 dark:border-[#FACC15]/40 text-[11px] sm:text-xs font-medium text-stone-800 dark:text-stone-200 mb-5 sm:mb-6 max-w-[95vw] text-center">
          <span className="truncate">Core AI Skills · NOTE · ARRANGE · CLEANUP</span>
        </div>

        <h1 className="text-3xl sm:text-5xl md:text-6xl font-bold tracking-tight text-stone-900 dark:text-stone-100 mb-4 sm:mb-6 max-w-3xl leading-[1.16]">
          Minimalist Intelligence. <br />
          <span className="relative inline-block">
            <span className="relative z-10">Real-Time Grounding.</span>
            <span className="absolute bottom-1.5 left-0 right-0 h-2.5 sm:h-3 bg-[#FDE047] dark:bg-[#FACC15]/40 -z-0 rounded-xs -rotate-0.5" />
          </span>
        </h1>

        <p className="text-base sm:text-xl text-stone-600 dark:text-stone-300 max-w-2xl mb-8 sm:mb-10 leading-relaxed font-normal">
          A distraction-free conversational AI workspace. Brahmāstra pairs NVIDIA NIM inference with live web grounding, interactive widgets, and Core AI Skills to preserve knowledge, improve structure, and remove noise.
        </p>

        {/* Primary CTA Button */}
        <div className="flex flex-col sm:flex-row items-center gap-4 mb-10 sm:mb-14 w-full sm:w-auto">
          <button
            type="button"
            onClick={handleGoogleSignIn}
            disabled={loggingIn}
            className="w-full sm:w-auto flex items-center justify-center gap-3 px-6 sm:px-8 py-3.5 bg-[#FDE047] hover:bg-[#FACC15] text-stone-950 font-semibold text-base rounded-2xl shadow-md transition-all active:scale-98 cursor-pointer min-h-[48px]"
          >
            {/* Google SVG */}
            <svg className="w-5 h-5 shrink-0" viewBox="0 0 24 24">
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
            <span>{loggingIn ? 'Connecting Account...' : 'Get Started with Google'}</span>
            <ArrowRight className="w-4 h-4 ml-1 shrink-0" />
          </button>
        </div>

        {authError && (
          <div className="mb-6 px-4 py-2 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300">
            {authError}
          </div>
        )}

        {/* Unboxed metadata proof line */}
        <div className="flex flex-wrap items-center justify-center gap-2 sm:gap-3 text-[11px] sm:text-xs text-stone-500 dark:text-stone-400 mb-12 sm:mb-20 font-medium">
          <span>Zero-Lag Streaming</span>
          <span aria-hidden="true">·</span>
          <span>Firebase Google Auth</span>
          <span aria-hidden="true">·</span>
          <span>Encrypted Server-Side API</span>
        </div>

        {/* Features Section */}
        <section id="features" className="w-full text-left pt-8 border-t border-stone-200/80 dark:border-stone-800/80">
          <h2 className="text-xl sm:text-2xl font-bold text-stone-900 dark:text-stone-100 mb-8 text-center">
            Built for Pure Thinking
          </h2>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {/* Feature 1 */}
            <div className="p-6 rounded-xl bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 shadow-2xs flex flex-col justify-between">
              <div>
                <div className="w-10 h-10 rounded-lg bg-[#FDE047]/30 dark:bg-[#FACC15]/20 flex items-center justify-center text-stone-900 dark:text-stone-100 mb-4">
                  <Globe className="w-5 h-5" />
                </div>
                <h3 className="text-base font-semibold text-stone-900 dark:text-stone-100 mb-2">
                  Real-Time Web Grounding
                </h3>
                <p className="text-sm text-stone-600 dark:text-stone-300 leading-relaxed">
                  Automatically detects queries needing current facts or breaking events. Retrieves verified web pages and provides clickable source citations.
                </p>
              </div>
              <div className="mt-6 pt-4 border-t border-stone-100 dark:border-stone-800/80 text-xs text-stone-500 dark:text-stone-400">
                Live News · URL Analysis · Source Links
              </div>
            </div>

            {/* Feature 2 */}
            <div className="p-6 rounded-xl bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 shadow-2xs flex flex-col justify-between">
              <div>
                <div className="w-10 h-10 rounded-lg bg-[#FDE047]/30 dark:bg-[#FACC15]/20 flex items-center justify-center text-stone-900 dark:text-stone-100 mb-4">
                  <Cpu className="w-5 h-5" />
                </div>
                <h3 className="text-base font-semibold text-stone-900 dark:text-stone-100 mb-2">
                  Core AI Skills Engine
                </h3>
                <p className="text-sm text-stone-600 dark:text-stone-300 leading-relaxed">
                  Activate NOTE, ARRANGE, and CLEANUP individually or together to capture every detail, organize scattered information, and remove noise without fabrication.
                </p>
              </div>
              <div className="mt-6 pt-4 border-t border-stone-100 dark:border-stone-800/80 text-xs font-mono text-stone-500 dark:text-stone-400">
                NOTE · ARRANGE · CLEANUP
              </div>
            </div>

            {/* Feature 3 */}
            <div className="p-6 rounded-xl bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 shadow-2xs flex flex-col justify-between">
              <div>
                <div className="w-10 h-10 rounded-lg bg-[#FDE047]/30 dark:bg-[#FACC15]/20 flex items-center justify-center text-stone-900 dark:text-stone-100 mb-4">
                  <Sliders className="w-5 h-5" />
                </div>
                <h3 className="text-base font-semibold text-stone-900 dark:text-stone-100 mb-2">
                  Tactile Effort Slider
                </h3>
                <p className="text-sm text-stone-600 dark:text-stone-300 leading-relaxed">
                  No confusing AI hyperparameter forms. Dial effort between Low, Mid, High, and Max with a single drag to regulate reasoning depth and speed.
                </p>
              </div>
              <div className="mt-6 pt-4 border-t border-stone-100 dark:border-stone-800/80 text-xs text-stone-500 dark:text-stone-400">
                Low · Mid · High · Max Control
              </div>
            </div>
          </div>
        </section>

        {/* Architecture details */}
        <section id="architecture" className="w-full text-left mt-16 pt-12 border-t border-stone-200/80 dark:border-stone-800/80">
          <div className="p-6 rounded-xl bg-stone-100/70 dark:bg-stone-900/70 border border-stone-200 dark:border-stone-800">
            <div className="flex items-center gap-2 mb-3">
              <ShieldCheck className="w-5 h-5 text-stone-900 dark:text-stone-100" />
              <h3 className="text-sm font-semibold uppercase tracking-wider text-stone-900 dark:text-stone-100">
                Strict API Key Zero-Exposure Guarantee
              </h3>
            </div>
            <p className="text-xs sm:text-sm text-stone-600 dark:text-stone-300 leading-relaxed">
              Your NVIDIA API Key is held securely inside the server environment and is never transmitted to the browser, stored in client-side storage, or revealed in network payloads. All inference requests are streamed through our encrypted Express proxy (<code className="font-mono bg-white dark:bg-stone-800 px-1 py-0.5 rounded text-xs">/api/chat</code>).
            </p>
          </div>
        </section>
      </main>

      {/* Setup Guide Modal */}
      {showKeyGuide && (
        <div className="fixed inset-0 bg-stone-900/40 dark:bg-black/60 z-50 flex items-center justify-center p-3.5 sm:p-4 backdrop-blur-xs">
          <div className="w-full max-w-lg bg-white dark:bg-stone-900 rounded-2xl border border-stone-200 dark:border-stone-800 p-4 sm:p-6 shadow-xl relative max-h-[90dvh] overflow-y-auto">
            <button
              type="button"
              onClick={() => setShowKeyGuide(false)}
              className="absolute top-3 right-3 sm:top-4 sm:right-4 w-8 h-8 flex items-center justify-center rounded-lg text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-800 text-sm font-semibold cursor-pointer"
              aria-label="Close dialog"
            >
              ✕
            </button>
            <div className="flex items-center gap-2 mb-3">
              <Key className="w-5 h-5 text-stone-800 dark:text-stone-200" />
              <h3 className="text-lg font-bold text-stone-900 dark:text-stone-100">
                NVIDIA API Configuration
              </h3>
            </div>
            <p className="text-sm text-stone-600 dark:text-stone-300 mb-4 leading-relaxed">
              To connect Brahmāstra to your NVIDIA NIM API account, create or edit the <code className="font-mono bg-stone-100 dark:bg-stone-800 px-1.5 py-0.5 rounded text-xs">.env</code> file in the app root:
            </p>
            <pre className="p-3 bg-stone-900 text-stone-100 rounded-lg text-xs font-mono mb-4 overflow-x-auto leading-relaxed">
{`NVIDIA_API_KEY=your_nvidia_api_key_here
NVIDIA_MODEL=meta/llama-3.3-70b-instruct
NVIDIA_BASE_URL=https://integrate.api.nvidia.com/v1`}
            </pre>
            <div className="text-xs text-stone-500 dark:text-stone-400 space-y-1 mb-6">
              <p>• Get your key from <a href="https://build.nvidia.com" target="_blank" rel="noreferrer" className="underline hover:text-stone-800 dark:hover:text-stone-200">build.nvidia.com</a>.</p>
              <p>• Restart the application dev server after modifying environment variables.</p>
            </div>
            <button
              type="button"
              onClick={() => setShowKeyGuide(false)}
              className="w-full py-2.5 bg-stone-900 hover:bg-stone-800 dark:bg-stone-100 dark:hover:bg-white text-white dark:text-stone-900 text-sm font-semibold rounded-lg transition-colors cursor-pointer"
            >
              Understood
            </button>
          </div>
        </div>
      )}

      {/* Footer */}
      <footer className="py-6 border-t border-stone-200/80 dark:border-stone-800/80 text-center text-xs text-stone-500 dark:text-stone-400">
        <p>Brahmāstra AI · Preserve knowledge. Improve its structure. Remove its noise.</p>
      </footer>
    </div>
  );
};
