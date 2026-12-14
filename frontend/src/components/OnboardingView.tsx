import React, { useEffect, useRef, useState } from 'react';
import { ArrowRight, Upload, X } from 'lucide-react';
import { extractDocumentFile, trainVoiceModel } from '../lib/api';
import { createVoiceWithDocs } from '../lib/store';
import type { RyneUser, VoiceModelData, VoiceProfile } from '../types';

interface DraftDoc {
  id: string;
  filename: string;
  source_type: 'upload' | 'paste';
  content: string;
  word_count: number;
}

interface OnboardingViewProps {
  user: RyneUser;
  pendingDraftWords: number;
  canCancel: boolean;
  onCancel: () => void;
  onVoiceCreated: (profile: VoiceProfile) => void;
}

export const OnboardingView: React.FC<OnboardingViewProps> = ({
  user,
  pendingDraftWords,
  canCancel,
  onCancel,
  onVoiceCreated,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [inputMode, setInputMode] = useState<'upload' | 'paste'>('upload');
  const [voiceName, setVoiceName] = useState('My Academic Voice');
  const [preset, setPreset] = useState('Academic');
  const [pastedTitle, setPastedTitle] = useState('');
  const [pastedText, setPastedText] = useState('');
  const [docs, setDocs] = useState<DraftDoc[]>([]);
  const [previewModel, setPreviewModel] = useState<VoiceModelData | null>(null);
  const [extracting, setExtracting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const totalWords = docs.reduce((sum, d) => sum + d.word_count, 0);

  // Live preview statistical voice profile whenever docs change
  useEffect(() => {
    if (docs.length === 0) {
      setPreviewModel(null);
      return;
    }
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const res = await trainVoiceModel(
          docs.map((d) => d.content),
          {},
          user.accessToken
        );
        if (!cancelled) setPreviewModel(res.model_data);
      } catch {
        // Backend offline error surfaces on save
      }
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [docs, user.accessToken]);

  const handleFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setExtracting(true);
    setError('');
    try {
      const added: DraftDoc[] = [];
      for (const file of Array.from(fileList)) {
        const res = await extractDocumentFile(file, user.accessToken);
        added.push({
          id: crypto.randomUUID(),
          filename: res.filename,
          source_type: 'upload',
          content: res.text,
          word_count: res.word_count,
        });
      }
      setDocs((prev) => [...prev, ...added]);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Could not extract file. Make sure the FastAPI backend is running on port 8000.'
      );
    } finally {
      setExtracting(false);
    }
  };

  const handleAddPasted = () => {
    const trimmed = pastedText.trim();
    if (!trimmed) return;
    const words = trimmed.split(/\s+/).filter(Boolean).length;
    setDocs((prev) => [
      ...prev,
      {
        id: crypto.randomUUID(),
        filename: pastedTitle.trim() || `Writing_Sample_${prev.length + 1}.txt`,
        source_type: 'paste',
        content: trimmed,
        word_count: words,
      },
    ]);
    setPastedTitle('');
    setPastedText('');
  };

  const handlePresetClick = (p: string) => {
    setPreset(p);
    if (
      voiceName === 'My Academic Voice' ||
      voiceName === 'Casual & Personal' ||
      voiceName === 'Work & Clarity'
    ) {
      setVoiceName(
        p === 'Academic'
          ? 'My Academic Voice'
          : p === 'Casual'
          ? 'Casual & Personal'
          : 'Work & Clarity'
      );
    }
  };

  const handleSaveVoice = async () => {
    if (docs.length === 0) {
      setError('Add at least one paper or writing sample so Ryne can learn your voice.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const trained = await trainVoiceModel(
        docs.map((d) => d.content),
        {},
        user.accessToken
      );
      const { profile } = await createVoiceWithDocs({
        userId: user.id,
        name: voiceName.trim() || 'My Voice',
        preset,
        totalWords: trained.total_words,
        modelData: trained.model_data,
        docs: docs.map((d) => ({
          filename: d.filename,
          source_type: d.source_type,
          content: d.content,
          word_count: d.word_count,
        })),
      });
      onVoiceCreated(profile);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Could not save voice profile. Ensure the FastAPI backend is running.'
      );
    } finally {
      setSaving(false);
    }
  };

  const renderHighlightedExcerpt = () => {
    if (!previewModel?.sample_excerpt?.text) {
      return (
        <p className="text-[13px] leading-[1.6] text-[#8E8A94] italic">
          Upload a paper or paste a paragraph on the left to preview a learned phrasing sample from your own writing.
        </p>
      );
    }
    const { text, highlights } = previewModel.sample_excerpt;
    if (!highlights || highlights.length === 0) {
      return <p className="text-[13px] leading-[1.6] text-[#52525B]">“{text}”</p>;
    }

    const escaped = highlights.map((h) => h.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    const regex = new RegExp(`(${escaped.join('|')})`, 'gi');
    const parts = text.split(regex);
    return (
      <p className="text-[13px] leading-[1.6] text-[#52525B]">
        “
        {parts.map((part, i) => {
          const isMatch = highlights.some((h) => h.toLowerCase() === part.toLowerCase());
          return isMatch ? (
            <span key={i} className="font-semibold text-[#E91E79]">
              {part}
            </span>
          ) : (
            <React.Fragment key={i}>{part}</React.Fragment>
          );
        })}
        ”
      </p>
    );
  };

  return (
    <div className="min-h-screen px-4 sm:px-8 lg:px-12 py-7 flex flex-col items-center">
      <div className="w-full max-w-[1200px] space-y-6">
        {/* Top Minimal Header */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <img
              src="/ryne-logo.png"
              alt="Ryne"
              className="w-8 h-8 object-contain rounded-lg"
            />
            <span className="text-[20px] font-extrabold tracking-[-0.03em] text-[#18181B]">
              RYNE
            </span>
          </div>

          <div className="flex items-center gap-4">
            <span className="text-[13px] text-[#52525B]">
              <strong className="font-semibold text-[#18181B]">Step 1 of 2</strong> · Build your voice
            </span>
            {canCancel && (
              <button
                type="button"
                onClick={onCancel}
                className="text-[13px] font-medium text-[#8E8A94] hover:text-[#18181B] cursor-pointer"
              >
                Cancel
              </button>
            )}
          </div>
        </div>

        {/* Editorial Headline */}
        <div>
          <h1 className="text-[32px] sm:text-[40px] font-bold tracking-[-0.03em] text-[#18181B] leading-tight">
            Teach Ryne how you write
          </h1>
          <p className="text-[15px] text-[#52525B] mt-2 max-w-[720px] leading-[1.5]">
            Add a couple of papers you wrote yourself. Ryne picks up your pacing, phrasing, and vocabulary before rewriting your draft.
          </p>
        </div>

        {/* Split-Card Stage */}
        <div className="relative grid grid-cols-1 lg:grid-cols-2 gap-5 items-stretch">
          {/* Center floating pink arrow badge */}
          <div className="hidden lg:flex absolute left-1/2 top-11 -translate-x-1/2 z-10 w-11 h-11 rounded-full bg-[#E91E79] border-[3px] border-white ryne-popover-shadow items-center justify-center text-white">
            <ArrowRight className="w-4 h-4 stroke-[2.5]" />
          </div>

          {/* LEFT CARD: YOUR PAPERS */}
          <section className="bg-white rounded-[24px] p-6 sm:p-7 ryne-card-shadow flex flex-col justify-between min-h-[490px]">
            <div className="space-y-5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <span className="text-[11px] font-bold uppercase tracking-[0.06em] text-[#18181B]">
                    YOUR PAPERS
                  </span>
                  <span className="text-[11px] font-medium text-[#8E8A94]">
                    {docs.length} {docs.length === 1 ? 'file' : 'files'}
                  </span>
                </div>

                <div className="flex items-center gap-0.5 p-0.5 rounded-full bg-[#FAFAFB] border border-[#EFE7EC]">
                  {(['upload', 'paste'] as const).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setInputMode(m)}
                      className={`px-3 py-1 rounded-full text-[12px] transition-colors cursor-pointer ${
                        inputMode === m
                          ? 'bg-[#FDE8F2] font-semibold text-[#18181B]'
                          : 'font-medium text-[#8E8A94] hover:text-[#18181B]'
                      }`}
                    >
                      {m === 'upload' ? 'Upload' : 'Paste text'}
                    </button>
                  ))}
                </div>
              </div>

              {inputMode === 'upload' ? (
                <div
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    void handleFiles(e.dataTransfer.files);
                  }}
                  className="flex items-center justify-between gap-4 px-5 py-4 rounded-[16px] bg-[#FAFAFB] border border-[#EFE7EC]"
                >
                  <div className="flex items-center gap-3.5">
                    <Upload className="w-5 h-5 text-[#52525B] shrink-0" />
                    <div>
                      <p className="text-[14px] font-semibold text-[#18181B]">
                        {extracting ? 'Extracting text...' : 'Drop PDF, DOCX, or TXT files'}
                      </p>
                      <p className="text-[12px] text-[#8E8A94]">
                        At least 300 words works best
                      </p>
                    </div>
                  </div>
                  <input
                    ref={fileInputRef}
                    type="file"
                    multiple
                    accept=".pdf,.docx,.txt,.md"
                    className="hidden"
                    onChange={(e) => void handleFiles(e.target.files)}
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={extracting}
                    className="px-4 py-2 rounded-full bg-white border border-[#EFE7EC] hover:border-[#F8C9DF] text-[12px] font-semibold text-[#18181B] shrink-0 cursor-pointer"
                  >
                    Browse
                  </button>
                </div>
              ) : (
                <div className="space-y-2.5 p-4 rounded-[16px] bg-[#FAFAFB] border border-[#EFE7EC]">
                  <input
                    type="text"
                    value={pastedTitle}
                    onChange={(e) => setPastedTitle(e.target.value)}
                    placeholder="Paper title (e.g. Literature Review)"
                    className="w-full px-3 py-2 rounded-xl bg-white border border-[#EFE7EC] text-[13px] text-[#18181B] placeholder:text-[#8E8A94] focus:outline-none focus:border-[#E91E79]"
                  />
                  <textarea
                    rows={3}
                    value={pastedText}
                    onChange={(e) => setPastedText(e.target.value)}
                    placeholder="Paste 2–4 paragraphs that you originally wrote..."
                    className="w-full px-3 py-2 rounded-xl bg-white border border-[#EFE7EC] text-[13px] text-[#18181B] placeholder:text-[#8E8A94] focus:outline-none focus:border-[#E91E79] resize-none"
                  />
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={handleAddPasted}
                      className="px-4 py-1.5 rounded-full bg-white border border-[#EFE7EC] hover:border-[#E91E79] text-[12px] font-semibold text-[#18181B] cursor-pointer"
                    >
                      + Add writing sample
                    </button>
                  </div>
                </div>
              )}

              {/* Hairline-separated file list */}
              <div>
                {docs.length === 0 ? (
                  <p className="text-[13px] text-[#8E8A94] py-6 border-b border-[#EFE7EC]">
                    No papers added yet. Upload a `.pdf`, `.docx`, or `.txt` file—or switch to <span className="font-medium text-[#18181B]">Paste text</span>.
                  </p>
                ) : (
                  <div className="divide-y divide-[#EFE7EC] border-b border-[#EFE7EC]">
                    {docs.map((doc) => (
                      <div key={doc.id} className="flex items-center justify-between py-3.5 gap-3">
                        <span className="text-[14px] font-medium text-[#18181B] truncate">
                          {doc.filename}
                        </span>
                        <div className="flex items-center gap-4 shrink-0">
                          <span className="text-[13px] text-[#8E8A94]">
                            {doc.word_count.toLocaleString()} words
                          </span>
                          <button
                            type="button"
                            onClick={() => setDocs((prev) => prev.filter((d) => d.id !== doc.id))}
                            className="text-[#8E8A94] hover:text-[#18181B] cursor-pointer"
                            aria-label={`Remove ${doc.filename}`}
                          >
                            <X className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                <div className="flex items-center gap-2 pt-3.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#E91E79]" />
                  <span className="text-[12px] font-medium text-[#52525B]">
                    {totalWords.toLocaleString()} words total
                  </span>
                </div>
              </div>
            </div>

            {/* Bottom Voice Name & Preset Chips */}
            <div className="pt-5 space-y-2">
              <label className="block text-[10px] font-bold uppercase tracking-[0.06em] text-[#8E8A94]">
                VOICE NAME
              </label>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={voiceName}
                  onChange={(e) => setVoiceName(e.target.value)}
                  className="flex-1 min-w-[180px] px-3.5 py-2.5 rounded-[12px] bg-[#FAFAFB] border border-[#EFE7EC] text-[14px] font-semibold text-[#18181B] focus:outline-none focus:border-[#E91E79]"
                />
                {(['Academic', 'Casual', 'Work'] as const).map((p) => {
                  const active = preset === p;
                  return (
                    <button
                      key={p}
                      type="button"
                      onClick={() => handlePresetClick(p)}
                      className={`px-3 py-2 rounded-full text-[12px] border transition-colors cursor-pointer ${
                        active
                          ? 'bg-[#FDE8F2] border-[#F8C9DF] font-semibold text-[#E91E79]'
                          : 'bg-[#FAFAFB] border-[#EFE7EC] font-medium text-[#52525B] hover:text-[#18181B]'
                      }`}
                    >
                      {p}
                    </button>
                  );
                })}
              </div>
            </div>
          </section>

          {/* RIGHT CARD: VOICE PROFILE */}
          <section className="bg-white rounded-[24px] p-6 sm:p-7 ryne-card-shadow flex flex-col justify-between min-h-[490px]">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <span className="text-[11px] font-bold uppercase tracking-[0.06em] text-[#18181B]">
                  VOICE PROFILE
                </span>
                <span className="text-[11px] font-medium text-[#8E8A94]">
                  {totalWords.toLocaleString()} words
                </span>
              </div>
              <span className="text-[12px] font-medium text-[#8E8A94]">Live preview</span>
            </div>

            {/* 2x2 Editorial Typographic Metric Grid */}
            <div className="my-4">
              <div className="grid grid-cols-2 border-b border-[#EFE7EC]">
                <div className="py-3 pr-4 border-r border-[#EFE7EC]">
                  <div className="text-[32px] font-bold tracking-[-0.03em] text-[#18181B] leading-tight">
                    {previewModel ? previewModel.avg_sentence_len : '—'}
                  </div>
                  <div className="text-[12px] text-[#8E8A94] mt-1">words per sentence</div>
                </div>
                <div className="py-3 pl-5">
                  <div className="text-[32px] font-bold tracking-[-0.03em] text-[#18181B] leading-tight">
                    {previewModel ? `${previewModel.formality}%` : '—'}
                  </div>
                  <div className="text-[12px] text-[#8E8A94] mt-1">
                    {preset.toLowerCase()} formality
                  </div>
                </div>
              </div>
              <div className="grid grid-cols-2 border-b border-[#EFE7EC]">
                <div className="py-3.5 pr-4 border-r border-[#EFE7EC]">
                  <div className="text-[32px] font-bold tracking-[-0.03em] text-[#18181B] leading-tight">
                    {previewModel ? `${previewModel.active_ratio}%` : '—'}
                  </div>
                  <div className="text-[12px] text-[#8E8A94] mt-1">active voice</div>
                </div>
                <div className="py-3.5 pl-5">
                  <div className="text-[32px] font-bold tracking-[-0.03em] text-[#18181B] leading-tight">
                    {previewModel ? previewModel.rhythm_label : '—'}
                  </div>
                  <div className="text-[12px] text-[#8E8A94] mt-1">sentence rhythm</div>
                </div>
              </div>
            </div>

            {/* Common Transitions */}
            <div className="space-y-2.5">
              <span className="block text-[10px] font-bold uppercase tracking-[0.06em] text-[#8E8A94]">
                COMMON TRANSITIONS
              </span>
              <div className="flex flex-wrap gap-2">
                {(previewModel?.top_transitions || ['However', 'Therefore', 'Specifically']).map((t) => (
                  <span
                    key={t}
                    className="px-3 py-1.5 rounded-full bg-[#FAFAFB] border border-[#EFE7EC] text-[12px] font-medium text-[#18181B]"
                  >
                    {t}
                  </span>
                ))}
              </div>
            </div>

            {/* Sample from papers */}
            <div className="pt-4 space-y-1.5">
              <span className="block text-[10px] font-bold uppercase tracking-[0.06em] text-[#8E8A94]">
                SAMPLE FROM YOUR PAPERS
              </span>
              {renderHighlightedExcerpt()}
            </div>
          </section>
        </div>

        {error && (
          <div className="px-5 py-3 rounded-2xl bg-[#FDE8F2] border border-[#F8C9DF] text-[13px] font-medium text-[#C91566]">
            {error}
          </div>
        )}

        {/* Bottom Floating White Bar */}
        <div className="bg-white rounded-[22px] px-6 sm:px-7 py-4 ryne-card-shadow flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 text-[13px]">
            <span className="w-2 h-2 rounded-full bg-[#E91E79] shrink-0" />
            <span className="text-[#8E8A94]">
              <strong className="font-semibold text-[#18181B]">
                {pendingDraftWords > 0
                  ? `Your ${pendingDraftWords}-word draft is saved`
                  : 'Ready to personalize your writing'}
              </strong>{' '}
              · Stored privately in your account, delete anytime
            </span>
          </div>

          <button
            type="button"
            onClick={() => void handleSaveVoice()}
            disabled={saving || docs.length === 0}
            className="px-6 py-3 rounded-full bg-[#E91E79] hover:bg-[#C91566] disabled:opacity-50 text-white text-[14px] font-bold transition-colors shrink-0 cursor-pointer"
          >
            {saving
              ? 'Training voice...'
              : pendingDraftWords > 0
              ? 'Save voice & return to draft →'
              : 'Save voice & open editor →'}
          </button>
        </div>
      </div>
    </div>
  );
};
