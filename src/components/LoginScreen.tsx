import React, { useState } from 'react';
import { ShieldCheck, ArrowRight, BarChart3, ScanLine, BotMessageSquare, Wallet } from 'lucide-react';
import { signInWithGoogle } from '../lib/firebase';

export function LoginScreen() {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [imgFailed, setImgFailed] = useState(false);

  const handleSignIn = async () => {
    setLoading(true);
    setError('');
    try {
      await signInWithGoogle();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Sign-in could not be completed.';
      if (msg.includes('popup-closed-by-user')) {
        setError('Sign-in window was closed before completing.');
      } else if (msg.includes('popup-blocked')) {
        setError('Browser blocked the sign-in popup. Please allow popups and try again.');
      } else if (msg.includes('unauthorized-domain')) {
        setError('This domain is not authorized for Google Sign-In yet. Add it in Firebase Console → Authentication → Settings → Authorized domains.');
      } else {
        setError('Unable to sign in right now. Please try again.');
      }
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#08101C] text-slate-100 grid lg:grid-cols-12">
      {/* Left visual column */}
      <div className="relative hidden lg:flex lg:col-span-7 flex-col justify-between p-12 overflow-hidden border-r border-slate-800/70">
        {!imgFailed ? (
          <img
            src="/src/assets/images/spendwise_login_visual.jpg"
            alt="Modern dark navy financial atrium with subtle emerald architectural lighting"
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="absolute inset-0 w-full h-full object-cover"
          />
        ) : (
          <div className="absolute inset-0 bg-gradient-to-br from-[#08101C] via-[#0D2130] to-[#0A1926]" />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-[#08101C]/95 via-[#08101C]/55 to-[#08101C]/40" />

        <div className="relative z-10 flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-emerald-500/15 border border-emerald-500/35 flex items-center justify-center">
            <Wallet className="w-5 h-5 text-emerald-400" />
          </div>
          <span className="text-xl font-semibold tracking-tight text-white">SpendWise AI</span>
        </div>

        <div className="relative z-10 max-w-xl">
          <h1 className="text-4xl font-semibold tracking-tight text-white leading-tight [text-wrap:balance]">
            Personal finance clarity built for every account and decision.
          </h1>
          <p className="mt-4 text-base text-slate-300 leading-relaxed max-w-lg">
            Track income, expenses, budgets, recurring bills, and savings goals in one private workspace powered by AI analysis and receipt OCR.
          </p>

          <div className="mt-10 grid grid-cols-3 gap-6 pt-8 border-t border-slate-700/60">
            <div>
              <BarChart3 className="w-5 h-5 text-emerald-400 mb-2" />
              <div className="text-sm font-medium text-white">Live Analytics</div>
              <div className="text-xs text-slate-400 mt-1">Monthly cashflow and budget tracking</div>
            </div>
            <div>
              <BotMessageSquare className="w-5 h-5 text-emerald-400 mb-2" />
              <div className="text-sm font-medium text-white">AI Advisor</div>
              <div className="text-xs text-slate-400 mt-1">Instant insights from your real ledger</div>
            </div>
            <div>
              <ScanLine className="w-5 h-5 text-emerald-400 mb-2" />
              <div className="text-sm font-medium text-white">Receipt OCR</div>
              <div className="text-xs text-slate-400 mt-1">Scan, review, and log in seconds</div>
            </div>
          </div>
        </div>
      </div>

      {/* Right auth column */}
      <div className="lg:col-span-5 flex flex-col justify-center px-6 py-12 sm:px-12 lg:px-16">
        <div className="max-w-sm w-full mx-auto">
          <div className="flex items-center gap-3 lg:hidden mb-10">
            <div className="w-9 h-9 rounded-lg bg-emerald-500/15 border border-emerald-500/35 flex items-center justify-center">
              <Wallet className="w-5 h-5 text-emerald-400" />
            </div>
            <span className="text-xl font-semibold tracking-tight text-white">SpendWise AI</span>
          </div>

          <h2 className="text-2xl font-semibold text-white tracking-tight">Sign in to your ledger</h2>
          <p className="text-sm text-slate-400 mt-2 leading-relaxed">
            Access your private financial accounts, budgets, recurring bills, savings targets, and AI reports.
          </p>

          {error && (
            <div
              role="alert"
              className="mt-6 px-4 py-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-sm text-rose-300"
            >
              {error}
            </div>
          )}

          <button
            type="button"
            onClick={handleSignIn}
            disabled={loading}
            className="mt-8 w-full flex items-center justify-center gap-3 px-5 py-3.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 disabled:opacity-60 text-[#04120C] font-semibold text-sm transition-colors cursor-pointer"
          >
            {loading ? (
              <span>Connecting to Google...</span>
            ) : (
              <>
                <span>Continue with Google</span>
                <ArrowRight className="w-4 h-4" />
              </>
            )}
          </button>

          <div className="mt-8 pt-6 border-t border-slate-800/80 space-y-3 text-xs text-slate-400">
            <div className="flex items-start gap-2.5">
              <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              <p className="leading-relaxed">
                Every account, transaction, receipt, and conversation is strictly isolated to your authenticated user profile.
              </p>
            </div>
            <p className="text-slate-500">
              After signing in, you can add your own records or load a starter sample workspace with one click.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
