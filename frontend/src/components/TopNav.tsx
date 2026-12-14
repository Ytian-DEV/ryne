import React from 'react';
import { LogOut, Sparkles } from 'lucide-react';
import type { AppView, RyneUser, VoiceProfile } from '../types';
import { isSupabaseConfigured } from '../lib/supabase';

interface TopNavProps {
  view: AppView;
  onNavigate: (view: AppView) => void;
  user: RyneUser | null;
  activeVoice: VoiceProfile | null;
  onOpenAuth: () => void;
  onSignOut: () => void;
  showBrand?: boolean;
}

export const TopNav: React.FC<TopNavProps> = ({
  view,
  onNavigate,
  user,
  activeVoice,
  onOpenAuth,
  onSignOut,
  showBrand = false,
}) => {
  const initial = user?.email?.[0]?.toUpperCase() || 'R';

  return (
    <header className="w-full max-w-[1200px] mx-auto flex flex-wrap items-center justify-between gap-3 pt-1">
      <div className="flex items-center gap-5">
        {showBrand && (
          <button
            type="button"
            onClick={() => onNavigate('editor')}
            className="flex items-center gap-2.5 cursor-pointer group"
          >
            <img
              src="/ryne-logo.png"
              alt="Ryne logo"
              className="w-8 h-8 object-contain rounded-lg transition-transform group-hover:scale-105"
            />
            <span className="text-[20px] font-extrabold tracking-[-0.03em] text-[#18181B]">
              RYNE
            </span>
          </button>
        )}

        <nav className="flex items-center gap-1 p-1 rounded-full bg-white/60 backdrop-blur-sm border border-[#EFE7EC]/80">
          {([
            ['editor', 'Editor'],
            ['voices', 'Voice Profiles'],
          ] as const).map(([key, label]) => {
            const active = view === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => {
                  if (key === 'voices' && !user) {
                    onOpenAuth();
                    return;
                  }
                  onNavigate(key);
                }}
                className={`px-4 py-1.5 rounded-full text-[13px] transition-all cursor-pointer ${
                  active
                    ? 'bg-white font-bold text-[#18181B] shadow-xs'
                    : 'font-medium text-[#52525B] hover:text-[#18181B]'
                }`}
              >
                {label}
              </button>
            );
          })}
        </nav>
      </div>

      <div className="flex items-center gap-2.5">
        {!isSupabaseConfigured && (
          <span
            title="Supabase env vars not set — saving locally in browser"
            className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/70 border border-[#EFE7EC] text-[11px] font-medium text-[#8E8A94]"
          >
            <Sparkles className="w-3 h-3 text-[#E91E79]" />
            Local Dev Mode
          </span>
        )}

        {activeVoice && (
          <button
            type="button"
            onClick={() => onNavigate('voices')}
            className="flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white border border-[#F8C9DF] text-[12px] font-semibold text-[#18181B] hover:border-[#E91E79] transition-colors cursor-pointer"
          >
            <span className="w-2 h-2 rounded-full bg-[#E91E79]" />
            <span>{activeVoice.name}</span>
          </button>
        )}

        {user ? (
          <div className="flex items-center gap-2">
            <div
              title={user.email}
              className="w-9 h-9 rounded-full bg-[#E91E79] text-white text-[14px] font-bold flex items-center justify-center shadow-xs"
            >
              {initial}
            </div>
            <button
              type="button"
              onClick={onSignOut}
              title="Sign out"
              className="p-2 rounded-full bg-white/80 border border-[#EFE7EC] text-[#52525B] hover:text-[#E91E79] hover:border-[#F8C9DF] transition-colors cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={onOpenAuth}
            className="px-4 py-2 rounded-full bg-[#E91E79] hover:bg-[#C91566] text-white text-[13px] font-bold transition-colors cursor-pointer"
          >
            Sign in
          </button>
        )}
      </div>
    </header>
  );
};
