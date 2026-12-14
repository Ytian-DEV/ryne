import { useCallback, useEffect, useState } from 'react';
import { AuthModal } from './components/AuthModal';
import { DashboardView } from './components/DashboardView';
import { EditorView } from './components/EditorView';
import { OnboardingView } from './components/OnboardingView';
import { TopNav } from './components/TopNav';
import { isSupabaseConfigured, supabase } from './lib/supabase';
import { runParaphrase, sendSwapFeedback } from './lib/api';
import {
  clearPendingDraft,
  fetchHistory,
  fetchTrainingDocs,
  fetchVoiceProfiles,
  getCurrentUser,
  loadPendingDraft,
  saveHistoryEntry,
  savePendingDraft,
  setActiveVoiceProfile,
  signOutUser,
  updateVoiceProfileModel,
} from './lib/store';
import type {
  AppView,
  HistoryItem,
  ParaphraseResult,
  RyneUser,
  StrengthLevel,
  TrainingDocument,
  VoiceProfile,
} from './types';

function countWords(text: string): number {
  const m = text.trim().match(/\b[\w'-]+\b/g);
  return m ? m.length : 0;
}

export function App() {
  const [user, setUser] = useState<RyneUser | null>(null);
  const [view, setView] = useState<AppView>('editor');
  const [authModalOpen, setAuthModalOpen] = useState(false);

  const [voices, setVoices] = useState<VoiceProfile[]>([]);
  const [docs, setDocs] = useState<TrainingDocument[]>([]);
  const [history, setHistory] = useState<HistoryItem[]>([]);

  const [originalText, setOriginalText] = useState(() => loadPendingDraft()?.text || '');
  const [strength, setStrength] = useState<StrengthLevel>(
    () => loadPendingDraft()?.strength || 'balanced'
  );
  const [freezeWords, setFreezeWords] = useState<string[]>(
    () => loadPendingDraft()?.freezeWords || []
  );

  const [result, setResult] = useState<ParaphraseResult | null>(null);
  const [paraphrasing, setParaphrasing] = useState(false);
  const [error, setError] = useState('');

  const activeVoice = voices.find((v) => v.is_active) || voices[0] || null;

  const loadUserData = useCallback(async (u: RyneUser) => {
    const [p, d, h] = await Promise.all([
      fetchVoiceProfiles(u.id),
      fetchTrainingDocs(u.id),
      fetchHistory(u.id),
    ]);
    setVoices(p);
    setDocs(d);
    setHistory(h);
    return p;
  }, []);

  const executeParaphrase = useCallback(
    async (
      textToRun: string,
      voice: VoiceProfile,
      currentUser: RyneUser,
      currentStrength: StrengthLevel,
      currentFreeze: string[]
    ) => {
      if (!textToRun.trim()) return;
      setParaphrasing(true);
      setError('');
      try {
        const res = await runParaphrase(
          {
            text: textToRun,
            voice_model: voice.model_data,
            strength: currentStrength,
            freeze_words: currentFreeze,
            feedback_weights: voice.feedback_weights || {},
          },
          currentUser.accessToken
        );
        setResult(res);
        clearPendingDraft();

        const saved = await saveHistoryEntry(currentUser.id, {
          voice_profile_id: voice.id,
          voice_name: voice.name,
          original_text: textToRun,
          rewritten_text: res.rewritten_text,
          strength: currentStrength,
          freeze_words: currentFreeze,
          match_before: res.match_before,
          match_after: res.match_after,
          breakdown: res.breakdown,
        });
        setHistory((prev) => [saved, ...prev]);
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : 'Could not reach the Ryne NLP backend on port 8000.'
        );
      } finally {
        setParaphrasing(false);
      }
    },
    []
  );

  // Restore session on mount & listen for Supabase auth state changes (email confirm / OAuth)
  useEffect(() => {
    const syncSession = async (current: RyneUser | null) => {
      if (!current) {
        setUser(null);
        return;
      }
      setUser(current);
      setAuthModalOpen(false);
      const loadedVoices = await loadUserData(current);
      if (loadedVoices.length === 0) {
        setView('onboarding');
      } else {
        const pending = loadPendingDraft();
        if (pending?.autoRunAfterAuth && pending.text.trim()) {
          const v = loadedVoices.find((item) => item.is_active) || loadedVoices[0];
          void executeParaphrase(pending.text, v, current, pending.strength, pending.freezeWords);
        }
      }
    };

    void getCurrentUser().then((current) => {
      if (current) void syncSession(current);
    });

    if (isSupabaseConfigured && supabase) {
      const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
        if (event === 'SIGNED_IN' && session?.user) {
          void syncSession({
            id: session.user.id,
            email: session.user.email || 'user@ryne.app',
            accessToken: session.access_token,
          });
        } else if (event === 'SIGNED_OUT') {
          setUser(null);
          setVoices([]);
          setDocs([]);
          setHistory([]);
          setView('editor');
        }
      });
      return () => sub.subscription.unsubscribe();
    }
  }, [executeParaphrase, loadUserData]);

  // Keep draft persisted while guest edits
  useEffect(() => {
    if (!user && originalText.trim()) {
      const existing = loadPendingDraft();
      savePendingDraft({
        text: originalText,
        strength,
        freezeWords,
        autoRunAfterAuth: existing?.autoRunAfterAuth ?? false,
      });
    }
  }, [user, originalText, strength, freezeWords]);

  const handleParaphraseClick = () => {
    if (!originalText.trim()) return;
    if (!user) {
      savePendingDraft({
        text: originalText,
        strength,
        freezeWords,
        autoRunAfterAuth: true,
      });
      setAuthModalOpen(true);
      return;
    }
    if (!activeVoice) {
      savePendingDraft({
        text: originalText,
        strength,
        freezeWords,
        autoRunAfterAuth: true,
      });
      setView('onboarding');
      return;
    }
    void executeParaphrase(originalText, activeVoice, user, strength, freezeWords);
  };

  const handleAuthenticated = async (authedUser: RyneUser) => {
    setUser(authedUser);
    setAuthModalOpen(false);
    const loadedVoices = await loadUserData(authedUser);
    if (loadedVoices.length === 0) {
      // Mandatory Voice Training for new users before returning to saved draft
      setView('onboarding');
      return;
    }
    setView('editor');
    const pending = loadPendingDraft();
    const chosenVoice = loadedVoices.find((v) => v.is_active) || loadedVoices[0];
    if (pending?.autoRunAfterAuth && pending.text.trim()) {
      void executeParaphrase(
        pending.text,
        chosenVoice,
        authedUser,
        pending.strength,
        pending.freezeWords
      );
    }
  };

  const handleVoiceCreated = async (newProfile: VoiceProfile) => {
    if (!user) return;
    await loadUserData(user);
    setView('editor');
    const pending = loadPendingDraft();
    const textToRun = pending?.text || originalText;
    if (textToRun.trim()) {
      setOriginalText(textToRun);
      void executeParaphrase(
        textToRun,
        newProfile,
        user,
        pending?.strength || strength,
        pending?.freezeWords || freezeWords
      );
    }
  };

  const handleSelectVoice = async (voiceId: string) => {
    if (!user) return;
    await setActiveVoiceProfile(user.id, voiceId);
    const updated = await loadUserData(user);
    const nextVoice = updated.find((v) => v.id === voiceId);
    if (nextVoice && originalText.trim() && view === 'editor') {
      void executeParaphrase(originalText, nextVoice, user, strength, freezeWords);
    }
  };

  const handleSelectAlternative = async (
    spanId: string,
    chosenText: string,
    spanOriginal: string
  ) => {
    if (!result) return;
    const target = result.spans.find((s) => s.id === spanId);
    if (!target) return;

    const delta = chosenText.length - target.current.length;
    const newText =
      result.rewritten_text.slice(0, target.start) +
      chosenText +
      result.rewritten_text.slice(target.end);

    const newSpans = result.spans.map((s) => {
      if (s.id === spanId) {
        return { ...s, end: s.start + chosenText.length, current: chosenText };
      }
      if (s.start >= target.end) {
        return { ...s, start: s.start + delta, end: s.end + delta };
      }
      return s;
    });

    setResult({
      ...result,
      rewritten_text: newText,
      rewritten_word_count: countWords(newText),
      spans: newSpans,
    });

    if (user && activeVoice) {
      try {
        const fb = await sendSwapFeedback(
          {
            original: spanOriginal,
            chosen: chosenText,
            feedback_weights: activeVoice.feedback_weights || {},
          },
          user.accessToken
        );
        await updateVoiceProfileModel({
          userId: user.id,
          profileId: activeVoice.id,
          feedbackWeights: fb.feedback_weights,
        });
        setVoices((prev) =>
          prev.map((v) =>
            v.id === activeVoice.id ? { ...v, feedback_weights: fb.feedback_weights } : v
          )
        );
      } catch {
        // non-blocking feedback failure
      }
    }
  };

  const handleRevertSpan = (spanId: string) => {
    if (!result) return;
    const target = result.spans.find((s) => s.id === spanId);
    if (!target) return;
    void handleSelectAlternative(spanId, target.original, target.original);
  };

  const handleFreezePhrase = (phrase: string) => {
    if (!freezeWords.some((w) => w.toLowerCase() === phrase.toLowerCase())) {
      setFreezeWords([...freezeWords, phrase]);
    }
  };

  const handleSignOut = async () => {
    await signOutUser();
    setUser(null);
    setVoices([]);
    setDocs([]);
    setHistory([]);
    setResult(null);
    setView('editor');
  };

  if (view === 'onboarding' && user) {
    return (
      <OnboardingView
        user={user}
        pendingDraftWords={countWords(originalText)}
        canCancel={voices.length > 0}
        onCancel={() => setView('voices')}
        onVoiceCreated={(prof) => void handleVoiceCreated(prof)}
      />
    );
  }

  return (
    <div className="min-h-screen px-4 sm:px-8 lg:px-12 py-6 flex flex-col gap-6">
      <TopNav
        view={view}
        onNavigate={(next) => {
          if (next === 'voices' && user && voices.length === 0) {
            setView('onboarding');
            return;
          }
          setView(next);
        }}
        user={user}
        activeVoice={activeVoice}
        onOpenAuth={() => setAuthModalOpen(true)}
        onSignOut={() => void handleSignOut()}
        showBrand={view !== 'editor'}
      />

      {view === 'editor' && (
        <EditorView
          originalText={originalText}
          onChangeOriginalText={setOriginalText}
          strength={strength}
          onChangeStrength={setStrength}
          freezeWords={freezeWords}
          onChangeFreezeWords={setFreezeWords}
          voices={voices}
          activeVoice={activeVoice}
          onSelectVoice={(id) => void handleSelectVoice(id)}
          result={result}
          loading={paraphrasing}
          error={error}
          onParaphrase={handleParaphraseClick}
          onSelectAlternative={(id, chosen, orig) =>
            void handleSelectAlternative(id, chosen, orig)
          }
          onRevertSpan={handleRevertSpan}
          onFreezePhrase={handleFreezePhrase}
        />
      )}

      {view === 'voices' && user && (
        <DashboardView
          user={user}
          voices={voices}
          docs={docs}
          history={history}
          activeVoice={activeVoice}
          onSelectVoice={(id) => void handleSelectVoice(id)}
          onCreateNewVoice={() => setView('onboarding')}
          onOpenEditor={() => setView('editor')}
          onReopenHistory={(item) => {
            setOriginalText(item.original_text);
            setStrength(item.strength);
            setFreezeWords(item.freeze_words);
            setResult({
              rewritten_text: item.rewritten_text,
              original_word_count: countWords(item.original_text),
              rewritten_word_count: countWords(item.rewritten_text),
              match_before: item.match_before,
              match_after: item.match_after,
              breakdown: item.breakdown,
              spans: [],
            });
            setView('editor');
          }}
          onRefreshData={async () => {
            await loadUserData(user);
          }}
        />
      )}

      <AuthModal
        open={authModalOpen}
        savedWordCount={countWords(originalText)}
        onClose={() => setAuthModalOpen(false)}
        onAuthenticated={(u) => void handleAuthenticated(u)}
      />
    </div>
  );
}

export default App;
