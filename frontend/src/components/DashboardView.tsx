import React, { useRef, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { extractDocumentFile, trainVoiceModel } from '../lib/api';
import {
  addTrainingDoc,
  deleteTrainingDoc,
  updateVoiceProfileModel,
} from '../lib/store';
import type {
  HistoryItem,
  RyneUser,
  TrainingDocument,
  VoiceProfile,
} from '../types';

interface DashboardViewProps {
  user: RyneUser;
  voices: VoiceProfile[];
  docs: TrainingDocument[];
  history: HistoryItem[];
  activeVoice: VoiceProfile | null;
  onSelectVoice: (voiceId: string) => void;
  onCreateNewVoice: () => void;
  onOpenEditor: () => void;
  onReopenHistory: (item: HistoryItem) => void;
  onRefreshData: () => Promise<void>;
}

function formatDate(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString(undefined, {
      month: 'short',
      day: 'numeric',
    });
  } catch {
    return '';
  }
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  user,
  voices,
  docs,
  history,
  activeVoice,
  onSelectVoice,
  onCreateNewVoice,
  onOpenEditor,
  onReopenHistory,
  onRefreshData,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [selectedVoiceId, setSelectedVoiceId] = useState<string>(
    activeVoice?.id || voices[0]?.id || ''
  );
  const [historyFilter, setHistoryFilter] = useState<string>('all');
  const [renaming, setRenaming] = useState(false);
  const [renameVal, setRenameVal] = useState('');
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');

  const inspectedVoice =
    voices.find((v) => v.id === selectedVoiceId) || activeVoice || voices[0] || null;

  const voiceDocs = inspectedVoice
    ? docs.filter((d) => d.voice_profile_id === inspectedVoice.id)
    : [];

  const filteredHistory =
    historyFilter === 'all'
      ? history
      : history.filter((h) => h.voice_profile_id === historyFilter);

  const retrainForDocs = async (voice: VoiceProfile, remainingDocs: TrainingDocument[]) => {
    if (remainingDocs.length === 0) return;
    const trained = await trainVoiceModel(
      remainingDocs.map((d) => d.content),
      voice.feedback_weights,
      user.accessToken
    );
    await updateVoiceProfileModel({
      userId: user.id,
      profileId: voice.id,
      totalWords: trained.total_words,
      modelData: trained.model_data,
    });
  };

  const handleAddPaper = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0 || !inspectedVoice) return;
    setBusy(true);
    setStatusMsg('');
    try {
      const added: TrainingDocument[] = [];
      for (const f of Array.from(fileList)) {
        const ext = await extractDocumentFile(f, user.accessToken);
        const savedDoc = await addTrainingDoc({
          userId: user.id,
          profileId: inspectedVoice.id,
          doc: {
            filename: ext.filename,
            source_type: 'upload',
            content: ext.text,
            word_count: ext.word_count,
          },
        });
        added.push(savedDoc);
      }
      await retrainForDocs(inspectedVoice, [...added, ...voiceDocs]);
      await onRefreshData();
      setStatusMsg('Paper added and voice retrained.');
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Failed to add paper.');
    } finally {
      setBusy(false);
    }
  };

  const handleRemovePaper = async (doc: TrainingDocument) => {
    if (!inspectedVoice) return;
    setBusy(true);
    setStatusMsg('');
    try {
      await deleteTrainingDoc(user.id, doc.id);
      const remaining = voiceDocs.filter((d) => d.id !== doc.id);
      if (remaining.length > 0) {
        await retrainForDocs(inspectedVoice, remaining);
      } else {
        await updateVoiceProfileModel({
          userId: user.id,
          profileId: inspectedVoice.id,
          totalWords: 0,
        });
      }
      await onRefreshData();
      setStatusMsg(`Removed ${doc.filename}.`);
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Could not remove paper.');
    } finally {
      setBusy(false);
    }
  };

  const handleRetrain = async () => {
    if (!inspectedVoice || voiceDocs.length === 0) return;
    setBusy(true);
    setStatusMsg('');
    try {
      await retrainForDocs(inspectedVoice, voiceDocs);
      await onRefreshData();
      setStatusMsg('Voice profile retrained.');
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Retrain failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveRename = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inspectedVoice || !renameVal.trim()) return;
    await updateVoiceProfileModel({
      userId: user.id,
      profileId: inspectedVoice.id,
      name: renameVal.trim(),
    });
    setRenaming(false);
    await onRefreshData();
  };

  const handleExport = () => {
    if (!inspectedVoice) return;
    const blob = new Blob([JSON.stringify(inspectedVoice, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${inspectedVoice.name.toLowerCase().replace(/\s+/g, '-')}-voice.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="w-full max-w-[1200px] mx-auto space-y-6">
      {/* Editorial Page Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[32px] sm:text-[38px] font-bold tracking-[-0.03em] text-[#18181B] leading-tight">
            Your voices & history
          </h1>
          <p className="text-[15px] text-[#52525B] mt-1.5">
            Switch writing styles, manage your saved papers, or pick up a past rewrite.
          </p>
        </div>

        <button
          type="button"
          onClick={onCreateNewVoice}
          className="px-5 py-3 rounded-full bg-[#E91E79] hover:bg-[#C91566] text-white text-[14px] font-bold transition-colors cursor-pointer"
        >
          + New voice
        </button>
      </div>

      {/* Split-Card Stage */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-stretch">
        {/* LEFT CARD: VOICE PROFILES */}
        <section className="bg-white rounded-[24px] p-6 sm:p-7 ryne-card-shadow flex flex-col justify-between min-h-[500px]">
          <div className="space-y-5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <span className="text-[11px] font-bold uppercase tracking-[0.06em] text-[#18181B]">
                  VOICE PROFILES
                </span>
                <span className="text-[11px] font-medium text-[#8E8A94]">
                  {voices.length} {voices.length === 1 ? 'voice' : 'voices'}
                </span>
              </div>

              {inspectedVoice && (
                <button
                  type="button"
                  onClick={() => {
                    onSelectVoice(inspectedVoice.id);
                    onOpenEditor();
                  }}
                  className="text-[12px] font-semibold text-[#E91E79] hover:underline cursor-pointer"
                >
                  Use in editor →
                </button>
              )}
            </div>

            {/* Underline Voice Tab Strip */}
            <div className="flex items-start gap-7 overflow-x-auto border-b border-[#EFE7EC]">
              {voices.map((v) => {
                const selected = v.id === inspectedVoice?.id;
                const docCount = docs.filter((d) => d.voice_profile_id === v.id).length;
                return (
                  <button
                    key={v.id}
                    type="button"
                    onClick={() => {
                      setSelectedVoiceId(v.id);
                      setRenaming(false);
                    }}
                    className={`pb-3 text-left shrink-0 border-b-2 transition-colors cursor-pointer ${
                      selected ? 'border-[#E91E79]' : 'border-transparent'
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      {v.is_active && <span className="w-2 h-2 rounded-full bg-[#E91E79]" />}
                      <span
                        className={`text-[15px] ${
                          selected
                            ? 'font-bold text-[#18181B]'
                            : 'font-medium text-[#8E8A94] hover:text-[#18181B]'
                        }`}
                      >
                        {v.name}
                      </span>
                    </div>
                    <div className="text-[12px] text-[#8E8A94] mt-1">
                      {docCount} {docCount === 1 ? 'paper' : 'papers'} ·{' '}
                      {v.total_words.toLocaleString()} words
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Quiet Metrics Strip */}
            {inspectedVoice && (
              <div className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-[12px] bg-[#FAFAFB]">
                {renaming ? (
                  <form onSubmit={handleSaveRename} className="flex items-center gap-2 w-full">
                    <input
                      type="text"
                      value={renameVal}
                      onChange={(e) => setRenameVal(e.target.value)}
                      className="flex-1 px-2.5 py-1 rounded-lg bg-white border border-[#EFE7EC] text-[13px] font-semibold focus:outline-none focus:border-[#E91E79]"
                      autoFocus
                    />
                    <button
                      type="submit"
                      className="text-[12px] font-bold text-[#E91E79] cursor-pointer"
                    >
                      Save
                    </button>
                    <button
                      type="button"
                      onClick={() => setRenaming(false)}
                      className="text-[12px] text-[#8E8A94] cursor-pointer"
                    >
                      Cancel
                    </button>
                  </form>
                ) : (
                  <>
                    <span className="text-[12px] font-medium text-[#52525B]">
                      {inspectedVoice.model_data.avg_sentence_len} w/sent ·{' '}
                      {inspectedVoice.model_data.formality}% formal ·{' '}
                      {inspectedVoice.model_data.active_ratio}% active ·{' '}
                      {inspectedVoice.model_data.rhythm_label} rhythm
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setRenameVal(inspectedVoice.name);
                        setRenaming(true);
                      }}
                      className="text-[12px] font-medium text-[#8E8A94] hover:text-[#18181B] shrink-0 cursor-pointer"
                    >
                      Rename
                    </button>
                  </>
                )}
              </div>
            )}

            {/* Hairline-Separated Saved Papers List */}
            <div>
              <div className="flex items-center justify-between pb-2">
                <span className="text-[10px] font-bold uppercase tracking-[0.06em] text-[#8E8A94]">
                  SAVED PAPERS
                </span>
                <div className="flex items-center gap-3.5">
                  <input
                    ref={fileInputRef}
                    type="file"
                    multiple
                    accept=".pdf,.docx,.txt,.md"
                    className="hidden"
                    onChange={(e) => void handleAddPaper(e.target.files)}
                  />
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => fileInputRef.current?.click()}
                    className="text-[12px] font-semibold text-[#E91E79] hover:underline cursor-pointer"
                  >
                    + Add paper
                  </button>
                  <button
                    type="button"
                    disabled={busy || voiceDocs.length === 0}
                    onClick={() => void handleRetrain()}
                    className="text-[12px] font-medium text-[#52525B] hover:text-[#18181B] disabled:opacity-40 cursor-pointer"
                  >
                    Retrain
                  </button>
                </div>
              </div>

              {voiceDocs.length === 0 ? (
                <p className="text-[13px] text-[#8E8A94] py-6">
                  No papers stored in this profile yet. Click <span className="font-semibold text-[#E91E79]">+ Add paper</span> to upload one.
                </p>
              ) : (
                <div className="divide-y divide-[#EFE7EC]">
                  {voiceDocs.map((doc) => (
                    <div
                      key={doc.id}
                      className="flex items-center justify-between py-3 gap-3"
                    >
                      <span className="text-[14px] font-medium text-[#18181B] truncate">
                        {doc.filename}
                      </span>
                      <div className="flex items-center gap-4 shrink-0">
                        <span className="text-[12px] text-[#8E8A94]">
                          {doc.word_count.toLocaleString()} words · {formatDate(doc.created_at)}
                        </span>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleRemovePaper(doc)}
                          className="text-[12px] font-medium text-[#52525B] hover:text-[#E91E79] cursor-pointer"
                        >
                          Remove
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          <p className="text-[12px] text-[#8E8A94] pt-4">
            {statusMsg || 'Stored privately in your account · Removing a paper retrains this voice'}
          </p>
        </section>

        {/* RIGHT CARD: RECENT REWRITES */}
        <section className="bg-white rounded-[24px] p-6 sm:p-7 ryne-card-shadow flex flex-col min-h-[500px]">
          <div className="flex items-center justify-between gap-2 mb-3">
            <div className="flex items-center gap-2.5">
              <span className="text-[11px] font-bold uppercase tracking-[0.06em] text-[#18181B]">
                RECENT REWRITES
              </span>
              <span className="text-[11px] font-medium text-[#8E8A94]">
                {filteredHistory.length} saved
              </span>
            </div>

            <div className="relative">
              <select
                value={historyFilter}
                onChange={(e) => setHistoryFilter(e.target.value)}
                className="appearance-none pl-3 pr-7 py-1.5 rounded-full bg-[#FAFAFB] border border-[#EFE7EC] text-[12px] font-medium text-[#52525B] focus:outline-none cursor-pointer"
              >
                <option value="all">All voices</option>
                {voices.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.name}
                  </option>
                ))}
              </select>
              <ChevronDown className="w-3.5 h-3.5 text-[#52525B] pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2" />
            </div>
          </div>

          {filteredHistory.length === 0 ? (
            <div className="flex-1 flex items-center justify-center text-center py-12">
              <p className="text-[14px] text-[#8E8A94] max-w-[300px]">
                No saved rewrites yet. Paraphrase a paragraph in the Editor and it will appear here.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-[#EFE7EC] overflow-y-auto">
              {filteredHistory.slice(0, 6).map((item) => (
                <div key={item.id} className="py-3.5 space-y-2">
                  <p className="text-[14px] leading-[1.5] text-[#18181B] line-clamp-2">
                    {item.rewritten_text}
                  </p>
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-[12px] text-[#8E8A94]">
                      {item.voice_name} · {formatDate(item.created_at)}
                    </span>
                    <div className="flex items-center gap-3.5 shrink-0">
                      <span className="text-[12px] font-semibold text-[#E91E79]">
                        {item.match_before}% → {item.match_after}%
                      </span>
                      <button
                        type="button"
                        onClick={() => onReopenHistory(item)}
                        className="text-[12px] font-semibold text-[#18181B] hover:text-[#E91E79] cursor-pointer"
                      >
                        Reopen →
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Bottom Floating White Bar */}
      <div className="bg-white rounded-[22px] px-6 sm:px-7 py-4 ryne-card-shadow flex flex-col sm:flex-row items-center justify-between gap-4">
        <div className="flex items-center gap-2.5 text-[13px]">
          <span className="w-2 h-2 rounded-full bg-[#E91E79] shrink-0" />
          <span className="text-[#8E8A94]">
            <strong className="font-semibold text-[#18181B]">
              Active voice: {activeVoice?.name || 'None'}
            </strong>{' '}
            {activeVoice ? `· ${activeVoice.total_words.toLocaleString()} trained words` : ''}
          </span>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            disabled={!inspectedVoice}
            onClick={handleExport}
            className="px-4 py-2.5 rounded-full bg-white border border-[#EFE7EC] hover:border-[#F8C9DF] text-[13px] font-semibold text-[#18181B] cursor-pointer"
          >
            Export voice data
          </button>
          <button
            type="button"
            onClick={onOpenEditor}
            className="px-5 py-2.5 rounded-full bg-[#E91E79] hover:bg-[#C91566] text-white text-[13px] font-bold cursor-pointer"
          >
            Open editor →
          </button>
        </div>
      </div>
    </div>
  );
};
