export type StrengthLevel = 'light' | 'balanced' | 'heavy';

export type AppView = 'editor' | 'onboarding' | 'voices';

export interface VoiceModelData {
  word_count: number;
  avg_sentence_len: number;
  sentence_std: number;
  rhythm_label: string;
  formality: number;
  active_ratio: number;
  contraction_rate: number;
  avg_zipf: number;
  top_unigrams: Record<string, number>;
  top_bigrams: Record<string, number>;
  transitions: Record<string, number>;
  top_transitions: string[];
  feature_vector: number[];
  sample_excerpt: {
    text: string;
    highlights: string[];
  };
  feedback_weights: Record<string, Record<string, number>>;
}

export interface VoiceProfile {
  id: string;
  name: string;
  preset: string;
  is_active: boolean;
  total_words: number;
  model_data: VoiceModelData;
  feedback_weights: Record<string, Record<string, number>>;
  created_at: string;
}

export interface TrainingDocument {
  id: string;
  voice_profile_id: string;
  filename: string;
  source_type: 'upload' | 'paste';
  content: string;
  word_count: number;
  created_at: string;
}

export interface SpanAlternative {
  text: string;
  score: number;
}

export interface ParaphraseSpan {
  id: string;
  start: number;
  end: number;
  original: string;
  current: string;
  kind: 'phrase' | 'word' | 'transition' | 'frozen' | 'structure';
  alternatives: SpanAlternative[];
}

export interface MatchBreakdown {
  vocabulary: number;
  rhythm: number;
  formality: number;
  transitions: number;
}

export interface ParaphraseResult {
  rewritten_text: string;
  original_word_count: number;
  rewritten_word_count: number;
  match_before: number;
  match_after: number;
  breakdown: MatchBreakdown;
  spans: ParaphraseSpan[];
}

export interface HistoryItem {
  id: string;
  voice_profile_id: string | null;
  voice_name: string;
  original_text: string;
  rewritten_text: string;
  strength: StrengthLevel;
  freeze_words: string[];
  match_before: number;
  match_after: number;
  breakdown: MatchBreakdown;
  created_at: string;
}

export interface PendingDraft {
  text: string;
  strength: StrengthLevel;
  freezeWords: string[];
  autoRunAfterAuth: boolean;
}

export interface RyneUser {
  id: string;
  email: string;
  accessToken?: string;
}
