import React, { useState } from 'react';
import { Check, X } from 'lucide-react';
import { signInUser, signInWithGoogle, signUpUser } from '../lib/store';
import type { RyneUser } from '../types';

interface AuthModalProps {
  open: boolean;
  savedWordCount: number;
  onClose: () => void;
  onAuthenticated: (user: RyneUser, isNewSignup: boolean) => void;
}

export const AuthModal: React.FC<AuthModalProps> = ({
  open,
  savedWordCount,
  onClose,
  onAuthenticated,
}) => {
  const [mode, setMode] = useState<'signup' | 'signin'>('signup');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || password.length < 6) {
      setError('Enter a valid email and a password with at least 6 characters.');
      return;
    }
    setLoading(true);
    setError('');
    setInfo('');
    try {
      if (mode === 'signup') {
        const outcome = await signUpUser(email.trim(), password);
        if (outcome.needsEmailConfirmation || !outcome.user) {
          setInfo(
            'Account created! Check your inbox to confirm your email, then sign in—your draft is saved. (Tip: for instant sign-up during dev, disable Confirm email in Supabase → Auth → Providers → Email.)'
          );
          setMode('signin');
          return;
        }
        onAuthenticated(outcome.user, true);
      } else {
        const user = await signInUser(email.trim(), password);
        onAuthenticated(user, false);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleGoogle = async () => {
    setError('');
    try {
      await signInWithGoogle();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google Sign-In is not configured yet.');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#18181B]/30 backdrop-blur-[3px]">
      <div className="w-full max-w-[464px] bg-white rounded-[28px] p-8 ryne-popover-shadow border border-[#EFE7EC] animate-in fade-in zoom-in-95 duration-150">
        {/* Top brand lockup: logo first then RYNE */}
        <div className="flex items-center justify-between mb-5">
          <div className="flex items-center gap-2.5">
            <img
              src="/ryne-logo.png"
              alt="Ryne"
              className="w-7 h-7 object-contain rounded-lg"
            />
            <span className="text-[19px] font-extrabold tracking-[-0.03em] text-[#18181B]">
              RYNE
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-1.5 rounded-full text-[#8E8A94] hover:text-[#18181B] hover:bg-[#FFF5F9] transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Saved Draft Banner */}
        {savedWordCount > 0 && (
          <div className="flex items-center justify-center gap-2 px-4 py-2 mb-5 rounded-full bg-[#FDE8F2] text-[#E91E79] text-[12px] font-bold">
            <Check className="w-3.5 h-3.5 stroke-[2.5]" />
            <span>Your {savedWordCount}-word draft is saved and waiting</span>
          </div>
        )}

        <div className="text-center mb-5">
          <h2 className="text-[24px] font-bold tracking-[-0.02em] text-[#18181B] mb-1.5">
            Make it sound like you
          </h2>
          <p className="text-[14px] leading-[1.5] text-[#52525B]">
            Create a free account so Ryne can learn your writing voice from your past papers and save your progress.
          </p>
        </div>

        {/* Segmented tabs */}
        <div className="grid grid-cols-2 gap-1 p-1 mb-5 rounded-full bg-[#FFF5F9] border border-[#EFE7EC]">
          {(['signup', 'signin'] as const).map((tab) => {
            const active = mode === tab;
            return (
              <button
                key={tab}
                type="button"
                onClick={() => {
                  setMode(tab);
                  setError('');
                }}
                className={`py-2 rounded-full text-[13px] transition-all cursor-pointer ${
                  active
                    ? 'bg-white border border-[#F8C9DF] font-bold text-[#E91E79]'
                    : 'font-medium text-[#52525B] hover:text-[#18181B]'
                }`}
              >
                {tab === 'signup' ? 'Sign Up' : 'Sign In'}
              </button>
            );
          })}
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div>
            <label className="block text-[12px] font-semibold text-[#18181B] mb-1.5">
              Email address
            </label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@university.edu"
              className="w-full px-4 py-3 rounded-[14px] bg-[#FFF5F9] border border-[#EFE7EC] text-[14px] text-[#18181B] placeholder:text-[#8E8A94] focus:outline-none focus:border-[#E91E79]"
            />
          </div>

          <div>
            <label className="block text-[12px] font-semibold text-[#18181B] mb-1.5">
              Password
            </label>
            <input
              type="password"
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••••••"
              className="w-full px-4 py-3 rounded-[14px] bg-[#FFF5F9] border border-[#EFE7EC] text-[14px] text-[#18181B] placeholder:text-[#8E8A94] focus:outline-none focus:border-[#E91E79]"
            />
          </div>

          {info && (
            <p className="text-[12px] font-medium text-[#18181B] bg-[#FFF5F9] border border-[#F8C9DF] px-3.5 py-2.5 rounded-xl leading-relaxed">
              {info}
            </p>
          )}

          {error && (
            <p className="text-[12px] font-medium text-[#C91566] bg-[#FDE8F2] px-3 py-2 rounded-xl">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full py-3.5 rounded-full bg-[#E91E79] hover:bg-[#C91566] disabled:opacity-60 text-white text-[14px] font-bold transition-colors cursor-pointer"
          >
            {loading
              ? 'One moment...'
              : mode === 'signup'
              ? 'Continue to Voice Training →'
              : 'Sign In & Open Draft →'}
          </button>
        </form>

        <div className="flex items-center gap-3 my-4">
          <div className="h-px flex-1 bg-[#EFE7EC]" />
          <span className="text-[12px] font-medium text-[#8E8A94]">or</span>
          <div className="h-px flex-1 bg-[#EFE7EC]" />
        </div>

        <button
          type="button"
          onClick={handleGoogle}
          className="w-full py-3 rounded-full bg-white border border-[#EFE7EC] hover:border-[#F8C9DF] text-[14px] font-semibold text-[#18181B] transition-colors cursor-pointer"
        >
          Continue with Google
        </button>

        <p className="text-center text-[12px] text-[#8E8A94] mt-4">
          Takes ~30 seconds. Your papers stay private in your account.
        </p>
      </div>
    </div>
  );
};
