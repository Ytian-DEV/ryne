import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  Copy,
  Lock,
  RefreshCw,
  RotateCcw,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import type {
  ParaphraseResult,
  ParaphraseSpan,
  StrengthLevel,
  VoiceProfile,
} from '../types';

interface EditorViewProps {
  originalText: string;
  onChangeOriginalText: (val: string) => void;
  strength: StrengthLevel;
  onChangeStrength: (s: StrengthLevel) => void;
  freezeWords: string[];
  onChangeFreezeWords: (words: string[]) => void;
  voices: VoiceProfile[];
  activeVoice: VoiceProfile | null;
  onSelectVoice: (voiceId: string) => void;
  result: ParaphraseResult | null;
  loading: boolean;
  error: string;
  onParaphrase: () => void;
  onSelectAlternative: (spanId: string, chosenText: string, originalText: string) => void;
  onRevertSpan: (spanId: string) => void;
  onFreezePhrase: (phrase: string) => void;
}

const SAMPLE_ESSAY =
  'Since the ancient Egyptians (Smith, 2023), flowers have played a significant role in our existence. It is important to note that through the ages, poets and painters have drawn inspiration from them as they have served as symbols of love, beauty, and joy. They have a way of hypnotizing us with their alluring scents, vivid colors, and delicate shapes. Furthermore, flowers brighten our moods and serve as a constant reminder of the natural beauty that surrounds us.';

function countWords(text: string): number {
  const m = text.trim().match(/\b[\w'-]+\b/g);
  return m ? m.length : 0;
}

export const EditorView: React.FC<EditorViewProps> = ({
  originalText,
  onChangeOriginalText,
  strength,
  onChangeStrength,
  freezeWords,
  onChangeFreezeWords,
  voices,
  activeVoice,
  onSelectVoice,
  result,
  loading,
  error,
  onParaphrase,
  onSelectAlternative,
  onRevertSpan,
  onFreezePhrase,
}) => {
  const [controlsOpen, setControlsOpen] = useState(false);
  const [voiceMenuOpen, setVoiceMenuOpen] = useState(false);
  const [newFreezeInput, setNewFreezeInput] = useState('');
  const [selectedSpanId, setSelectedSpanId] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const freezeInputRef = useRef<HTMLInputElement | null>(null);

  const origWords = countWords(originalText);
  const rewrittenWords = result?.rewritten_word_count ?? 0;

  useEffect(() => {
    setSelectedSpanId(null);
  }, [result?.rewritten_text]);

  const handleAddFreeze = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = newFreezeInput.trim();
    if (!cleaned) return;
    if (!freezeWords.some((w) => w.toLowerCase() === cleaned.toLowerCase())) {
      onChangeFreezeWords([...freezeWords, cleaned]);
    }
    setNewFreezeInput('');
  };

  const handleCopy = async () => {
    if (!result?.rewritten_text) return;
    await navigator.clipboard.writeText(result.rewritten_text);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const selectedSpan: ParaphraseSpan | null =
    result?.spans.find((s) => s.id === selectedSpanId) || null;

  const renderInteractiveOutput = () => {
    if (loading) {
      return (
        <div className="space-y-3 py-2 animate-pulse">
          <div className="h-4 bg-[#FDE8F2] rounded-full w-11/12" />
          <div className="h-4 bg-[#FFF5F9] rounded-full w-full" />
          <div className="h-4 bg-[#FDE8F2] rounded-full w-9/12" />
          <div className="h-4 bg-[#FFF5F9] rounded-full w-10/12" />
          <div className="h-4 bg-[#FDE8F2] rounded-full w-7/12" />
        </div>
      );
    }

    if (!result || !result.rewritten_text) {
      return (
        <div className="h-full flex flex-col items-start justify-center text-left py-8">
          <p className="text-[15px] leading-[1.6] text-[#8E8A94] max-w-[420px]">
            Paste your text on the left and click{' '}
            <span className="font-semibold text-[#E91E79]">Paraphrase</span>. Ryne will rewrite it to match your own writing rhythm and vocabulary—and let you click any highlighted phrase to swap alternatives.
          </p>
        </div>
      );
    }

    const text = result.rewritten_text;
    const spans = [...result.spans].sort((a, b) => a.start - b.start);
    const nodes: React.ReactNode[] = [];
    let cursor = 0;

    for (const sp of spans) {
      if (sp.start < cursor || sp.end > text.length) continue;
      if (sp.start > cursor) {
        nodes.push(
          <React.Fragment key={`plain-${cursor}`}>
            {text.slice(cursor, sp.start)}
          </React.Fragment>
        );
      }

      const slice = text.slice(sp.start, sp.end);
      const isFrozen = sp.kind === 'frozen';
      const isSelected = sp.id === selectedSpanId;

      if (isFrozen) {
        nodes.push(
          <span
            key={sp.id}
            title="Frozen term (locked from rewriting)"
            className="inline-block px-1 py-0.5 rounded bg-[#F5F3FF] text-[#7C3AED] font-semibold"
          >
            {slice}
          </span>
        );
      } else {
        nodes.push(
          <button
            key={sp.id}
            type="button"
            onClick={() => setSelectedSpanId(isSelected ? null : sp.id)}
            className={`inline text-left rounded-[5px] px-1 -mx-0.5 transition-colors cursor-pointer ${
              isSelected
                ? 'bg-[#E91E79] text-white font-medium'
                : 'text-[#E91E79] font-medium hover:bg-[#FDE8F2]'
            }`}
          >
            {slice}
          </button>
        );
      }
      cursor = sp.end;
    }

    if (cursor < text.length) {
      nodes.push(
        <React.Fragment key={`tail-${cursor}`}>{text.slice(cursor)}</React.Fragment>
      );
    }

    return (
      <div className="text-[15px] leading-[1.65] text-[#18181B] whitespace-pre-wrap">
        {nodes}
      </div>
    );
  };

  const matchAfter = result?.match_after ?? null;
  const matchBefore = result?.match_before ?? null;

  return (
    <div className="w-full max-w-[1200px] mx-auto space-y-5">
      {/* Hero Brand Header: Logo FIRST, then RYNE */}
      <div className="flex items-center justify-center gap-5 sm:gap-7 py-2">
        <img
          src="/ryne-logo.png"
          alt="Ryne logo"
          className="w-14 h-14 sm:w-[88px] sm:h-[88px] object-contain"
        />
        <h1 className="text-[58px] sm:text-[96px] font-extrabold tracking-[-0.04em] leading-none text-[#18181B] select-none">
          RYNE
        </h1>
      </div>

      {/* Split-Card Editor Stage */}
      <div className="relative grid grid-cols-1 lg:grid-cols-2 gap-5 items-stretch">
        {/* Center Floating Circular Pink Badge */}
        <button
          type="button"
          onClick={onParaphrase}
          disabled={loading || !originalText.trim()}
          title="Paraphrase in your voice"
          className="hidden lg:flex absolute left-1/2 top-11 -translate-x-1/2 z-20 w-11 h-11 rounded-full bg-[#E91E79] hover:bg-[#C91566] disabled:opacity-60 border-[3px] border-white ryne-popover-shadow items-center justify-center text-white transition-transform hover:scale-105 cursor-pointer"
        >
          <RefreshCw className={`w-4 h-4 stroke-[2.5] ${loading ? 'animate-spin' : ''}`} />
        </button>

        {/* LEFT CARD: ORIGINAL */}
        <section className="relative bg-white rounded-[24px] p-6 sm:p-7 ryne-card-shadow flex flex-col justify-between min-h-[460px]">
          <div className="flex flex-col flex-1">
            <div className="flex items-center justify-between gap-2 mb-4">
              <div className="flex items-center gap-2.5">
                <span className="text-[11px] font-bold uppercase tracking-[0.06em] text-[#18181B]">
                  ORIGINAL
                </span>
                <span className="text-[11px] font-medium text-[#8E8A94]">{origWords}</span>
              </div>

              <div className="relative">
                <button
                  type="button"
                  onClick={() => setVoiceMenuOpen((v) => !v)}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#FFF5F9] border border-[#F8C9DF] text-[12px] font-semibold text-[#E91E79] hover:bg-[#FDE8F2] transition-colors cursor-pointer"
                >
                  <span>{activeVoice ? activeVoice.name : 'Select Voice'}</span>
                  <ChevronDown className="w-3.5 h-3.5" />
                </button>

                {voiceMenuOpen && voices.length > 0 && (
                  <div className="absolute right-0 mt-2 w-56 bg-white rounded-[16px] border border-[#EFE7EC] ryne-popover-shadow p-1.5 z-30">
                    {voices.map((v) => (
                      <button
                        key={v.id}
                        type="button"
                        onClick={() => {
                          onSelectVoice(v.id);
                          setVoiceMenuOpen(false);
                        }}
                        className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-[13px] text-left transition-colors cursor-pointer ${
                          v.id === activeVoice?.id
                            ? 'bg-[#FDE8F2] font-bold text-[#E91E79]'
                            : 'text-[#18181B] hover:bg-[#FFF5F9]'
                        }`}
                      >
                        <span className="truncate">{v.name}</span>
                        <span className="text-[11px] text-[#8E8A94] ml-2">
                          {v.total_words}w
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <textarea
              value={originalText}
              onChange={(e) => onChangeOriginalText(e.target.value)}
              placeholder="Paste or type your paragraph here to paraphrase it in your own voice..."
              className="w-full flex-1 min-h-[300px] resize-none text-[15px] leading-[1.65] text-[#18181B] placeholder:text-[#8E8A94] focus:outline-none bg-transparent"
            />

            {!originalText.trim() && (
              <button
                type="button"
                onClick={() => onChangeOriginalText(SAMPLE_ESSAY)}
                className="self-start mt-2 text-[12px] font-semibold text-[#E91E79] hover:underline cursor-pointer"
              >
                Try sample essay paragraph →
              </button>
            )}
          </div>

          {/* Floating Controls Popover */}
          {controlsOpen && (
            <div className="absolute left-6 bottom-[76px] z-30 w-[290px] sm:w-[310px] bg-white rounded-[18px] border border-[#EFE7EC] p-4 ryne-popover-shadow space-y-4">
              <div>
                <span className="block text-[10px] font-bold uppercase tracking-[0.06em] text-[#8E8A94] mb-2">
                  STRENGTH
                </span>
                <div className="grid grid-cols-3 gap-1.5">
                  {(['light', 'balanced', 'heavy'] as const).map((lvl) => {
                    const active = strength === lvl;
                    return (
                      <button
                        key={lvl}
                        type="button"
                        onClick={() => onChangeStrength(lvl)}
                        className={`py-1.5 rounded-full text-[12px] capitalize border transition-colors cursor-pointer ${
                          active
                            ? 'bg-[#FDE8F2] border-[#F8C9DF] font-bold text-[#E91E79]'
                            : 'bg-[#FFF5F9] border-[#EFE7EC] font-medium text-[#52525B] hover:text-[#18181B]'
                        }`}
                      >
                        {lvl}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <span className="block text-[10px] font-bold uppercase tracking-[0.06em] text-[#8E8A94] mb-2">
                  FREEZE WORDS
                </span>
                <div className="flex flex-wrap gap-1.5 mb-2.5">
                  {freezeWords.map((fw) => (
                    <span
                      key={fw}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#F5F3FF] border border-[#DDD6FE] text-[11px] font-semibold text-[#7C3AED]"
                    >
                      <Lock className="w-3 h-3" />
                      <span>{fw}</span>
                      <button
                        type="button"
                        onClick={() =>
                          onChangeFreezeWords(freezeWords.filter((item) => item !== fw))
                        }
                        className="hover:text-[#18181B] cursor-pointer"
                        aria-label={`Unfreeze ${fw}`}
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </span>
                  ))}
                  {freezeWords.length === 0 && (
                    <span className="text-[11px] text-[#8E8A94]">
                      Citations & quotes auto-locked. Add custom terms below:
                    </span>
                  )}
                </div>

                <form onSubmit={handleAddFreeze} className="flex gap-1.5">
                  <input
                    ref={freezeInputRef}
                    type="text"
                    value={newFreezeInput}
                    onChange={(e) => setNewFreezeInput(e.target.value)}
                    placeholder="Lock word or term..."
                    className="flex-1 min-w-0 px-3 py-1.5 rounded-full bg-[#FAFAFB] border border-[#EFE7EC] text-[12px] text-[#18181B] placeholder:text-[#8E8A94] focus:outline-none focus:border-[#7C3AED]"
                  />
                  <button
                    type="submit"
                    className="px-3 py-1.5 rounded-full bg-[#F5F3FF] border border-[#DDD6FE] text-[11px] font-bold text-[#7C3AED] cursor-pointer"
                  >
                    + Lock
                  </button>
                </form>
              </div>
            </div>
          )}

          {/* Left Footer Actions */}
          <div className="flex items-center justify-between gap-2 pt-4 mt-2">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onChangeOriginalText('')}
                disabled={!originalText}
                className="px-4 py-2.5 rounded-full bg-white border border-[#EFE7EC] hover:border-[#F8C9DF] disabled:opacity-40 text-[13px] font-semibold text-[#18181B] transition-colors cursor-pointer"
              >
                Clear
              </button>
              <button
                type="button"
                onClick={() => setControlsOpen((o) => !o)}
                className={`inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full border text-[13px] font-bold transition-colors cursor-pointer ${
                  controlsOpen
                    ? 'bg-[#E91E79] border-[#E91E79] text-white'
                    : 'bg-[#FDE8F2] border-[#F8C9DF] text-[#E91E79]'
                }`}
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                <span>Controls</span>
              </button>
            </div>

            <button
              type="button"
              onClick={onParaphrase}
              disabled={loading || !originalText.trim()}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[#E91E79] hover:bg-[#C91566] disabled:opacity-50 text-white text-[14px] font-semibold transition-colors cursor-pointer"
            >
              <span>{loading ? 'Rewriting...' : 'Paraphrase'}</span>
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </section>

        {/* RIGHT CARD: REWRITTEN */}
        <section className="relative bg-white rounded-[24px] p-6 sm:p-7 ryne-card-shadow flex flex-col justify-between min-h-[460px]">
          <div className="flex flex-col flex-1">
            <div className="flex items-center justify-between gap-2 mb-4">
              <div className="flex items-center gap-2.5">
                <span className="text-[11px] font-bold uppercase tracking-[0.06em] text-[#18181B]">
                  REWRITTEN
                </span>
                <span className="text-[11px] font-medium text-[#8E8A94]">
                  {rewrittenWords}
                </span>
              </div>

              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#FDE8F2] text-[12px] font-bold text-[#E91E79]">
                <span className="w-1.5 h-1.5 rounded-full bg-[#E91E79]" />
                {matchAfter !== null ? `${matchAfter}% Voice Match` : 'Ready'}
              </span>
            </div>

            <div className="flex-1 overflow-y-auto pr-1">{renderInteractiveOutput()}</div>
          </div>

          {/* Click-to-Swap Alternatives Popover */}
          {selectedSpan && (
            <div className="absolute left-6 right-6 sm:right-auto sm:w-[360px] top-[128px] z-30 bg-white rounded-[18px] border border-[#EFE7EC] p-2.5 ryne-popover-shadow">
              <div className="px-2.5 py-1 flex items-center justify-between">
                <span className="text-[10px] font-bold uppercase tracking-[0.06em] text-[#8E8A94]">
                  CLICK TO SWAP · YOUR VOICE
                </span>
                <button
                  type="button"
                  onClick={() => setSelectedSpanId(null)}
                  className="text-[#8E8A94] hover:text-[#18181B] cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="space-y-1 my-1">
                {selectedSpan.alternatives.length > 0 ? (
                  selectedSpan.alternatives.map((alt) => {
                    const isCurrent = alt.text === selectedSpan.current;
                    return (
                      <button
                        key={alt.text}
                        type="button"
                        onClick={() => {
                          onSelectAlternative(
                            selectedSpan.id,
                            alt.text,
                            selectedSpan.original
                          );
                          setSelectedSpanId(null);
                        }}
                        className={`w-full flex items-center justify-between px-3 py-2 rounded-[10px] text-[14px] text-left transition-colors cursor-pointer ${
                          isCurrent
                            ? 'bg-[#FDE8F2] font-semibold text-[#E91E79]'
                            : 'text-[#18181B] hover:bg-[#FFF5F9]'
                        }`}
                      >
                        <span>{alt.text}</span>
                        <span className="text-[11px] font-medium text-[#8E8A94] ml-2">
                          {Math.round(alt.score * 100)}%
                        </span>
                      </button>
                    );
                  })
                ) : (
                  <p className="px-3 py-2 text-[13px] text-[#8E8A94]">
                    No additional alternatives for this phrase.
                  </p>
                )}
              </div>

              <div className="h-px bg-[#EFE7EC] my-1.5" />

              <div className="flex items-center justify-between px-2 py-1">
                <button
                  type="button"
                  onClick={() => {
                    onRevertSpan(selectedSpan.id);
                    setSelectedSpanId(null);
                  }}
                  className="inline-flex items-center gap-1.5 text-[12px] font-medium text-[#8E8A94] hover:text-[#18181B] cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Revert to “{selectedSpan.original}”</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    onFreezePhrase(selectedSpan.original);
                    onRevertSpan(selectedSpan.id);
                    setSelectedSpanId(null);
                  }}
                  className="inline-flex items-center gap-1 text-[12px] font-semibold text-[#7C3AED] hover:underline cursor-pointer"
                >
                  <Lock className="w-3 h-3" />
                  <span>Freeze phrase</span>
                </button>
              </div>
            </div>
          )}

          {/* Right Footer Actions */}
          <div className="flex items-center justify-between gap-2 pt-4 mt-2">
            <span className="px-3.5 py-2 rounded-full bg-[#FFF5F9] border border-[#F8C9DF] text-[12px] font-semibold text-[#E91E79]">
              {result?.spans.filter((s) => s.kind !== 'frozen').length
                ? 'Click any pink phrase to swap'
                : `Strength: ${strength}`}
            </span>

            <button
              type="button"
              onClick={() => void handleCopy()}
              disabled={!result?.rewritten_text}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-white border border-[#EFE7EC] hover:border-[#F8C9DF] disabled:opacity-40 text-[14px] font-semibold text-[#18181B] transition-colors cursor-pointer"
            >
              <span>{copied ? 'Copied' : 'Copy text'}</span>
              {copied ? (
                <Check className="w-4 h-4 text-[#E91E79]" />
              ) : (
                <Copy className="w-4 h-4" />
              )}
            </button>
          </div>
        </section>
      </div>

      {error && (
        <div className="px-5 py-3 rounded-2xl bg-[#FDE8F2] border border-[#F8C9DF] text-[13px] font-medium text-[#C91566]">
          {error}
        </div>
      )}

      {/* Bottom Floating Voice Match & Style Breakdown Bar */}
      <div className="bg-white rounded-[22px] px-6 sm:px-7 py-4 ryne-card-shadow flex flex-wrap items-center justify-between gap-5">
        {/* Voice Match + Progress Bar */}
        <div className="flex items-center gap-3.5">
          <span className="text-[13px] font-bold text-[#18181B]">Voice Match</span>
          <span className="px-3 py-1 rounded-full bg-[#FDE8F2] text-[12px] font-bold text-[#E91E79]">
            {matchBefore !== null && matchAfter !== null
              ? `${matchBefore}% → ${matchAfter}%`
              : activeVoice
              ? 'Ready to score'
              : 'Train voice first'}
          </span>
          <div className="hidden sm:block w-[124px] h-2 rounded-full bg-[#FDE8F2] overflow-hidden">
            <div
              className="h-full rounded-full bg-[#E91E79] transition-all duration-500"
              style={{ width: `${matchAfter ?? 0}%` }}
            />
          </div>
        </div>

        {/* 4 Style Breakdown Metrics */}
        <div className="flex items-center gap-5 sm:gap-6">
          {(
            [
              ['Vocabulary', result?.breakdown.vocabulary],
              ['Rhythm', result?.breakdown.rhythm],
              ['Formality', result?.breakdown.formality],
              ['Transitions', result?.breakdown.transitions],
            ] as const
          ).map(([label, val], i) => (
            <div
              key={label}
              className={`${i > 0 ? 'pl-5 border-l border-[#EFE7EC]' : ''}`}
            >
              <div className="text-[11px] font-medium text-[#8E8A94]">{label}</div>
              <div className="text-[15px] font-bold text-[#18181B]">
                {val !== undefined ? `${val}%` : '—'}
              </div>
            </div>
          ))}
        </div>

        {/* Freeze quick bar */}
        <div className="flex items-center gap-2.5">
          <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#F5F3FF] border border-[#DDD6FE] text-[12px] font-semibold text-[#7C3AED]">
            <Lock className="w-3 h-3" />
            {freezeWords.length} Frozen
          </span>
          <button
            type="button"
            onClick={() => {
              setControlsOpen(true);
              setTimeout(() => freezeInputRef.current?.focus(), 50);
            }}
            className="px-3.5 py-1.5 rounded-full bg-[#FFF5F9] border border-dashed border-[#F8C9DF] hover:border-[#E91E79] text-[12px] font-semibold text-[#E91E79] transition-colors cursor-pointer"
          >
            + Freeze word
          </button>
        </div>
      </div>
    </div>
  );
};
