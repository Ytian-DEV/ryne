import { isSupabaseConfigured, supabase } from './supabase';
import type {
  HistoryItem,
  PendingDraft,
  RyneUser,
  TrainingDocument,
  VoiceModelData,
  VoiceProfile,
} from '../types';

const DRAFT_KEY = 'ryne_pending_draft';
const LOCAL_USER_KEY = 'ryne_local_user';
const LOCAL_PROFILES_KEY = 'ryne_local_profiles';
const LOCAL_DOCS_KEY = 'ryne_local_docs';
const LOCAL_HISTORY_KEY = 'ryne_local_history';

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeJson(key: string, value: unknown): void {
  localStorage.setItem(key, JSON.stringify(value));
}

export function loadPendingDraft(): PendingDraft | null {
  return readJson<PendingDraft | null>(DRAFT_KEY, null);
}

export function savePendingDraft(draft: PendingDraft): void {
  writeJson(DRAFT_KEY, draft);
}

export function clearPendingDraft(): void {
  localStorage.removeItem(DRAFT_KEY);
}

// --- Auth helpers (Supabase or Local Dev fallback) ---
export async function getCurrentUser(): Promise<RyneUser | null> {
  if (isSupabaseConfigured && supabase) {
    const { data } = await supabase.auth.getSession();
    const session = data.session;
    if (!session?.user) return null;
    return {
      id: session.user.id,
      email: session.user.email || 'user@ryne.app',
      accessToken: session.access_token,
    };
  }
  return readJson<RyneUser | null>(LOCAL_USER_KEY, null);
}

async function requireSupabaseUserId(): Promise<string> {
  if (!supabase) throw new Error('Supabase client not initialized.');
  const { data } = await supabase.auth.getSession();
  const uid = data.session?.user?.id;
  if (!uid) {
    throw new Error(
      'Your session is not active yet—please confirm your email or sign in again (your draft is saved).'
    );
  }
  return uid;
}

export interface SignUpOutcome {
  user: RyneUser | null;
  needsEmailConfirmation: boolean;
}

export async function signUpUser(email: string, password: string): Promise<SignUpOutcome> {
  if (isSupabaseConfigured && supabase) {
    const { data, error } = await supabase.auth.signUp({ email, password });
    if (error) throw new Error(error.message);
    if (!data.session || !data.user) {
      return { user: null, needsEmailConfirmation: true };
    }
    return {
      user: {
        id: data.user.id,
        email: data.user.email || email,
        accessToken: data.session.access_token,
      },
      needsEmailConfirmation: false,
    };
  }
  const user: RyneUser = { id: crypto.randomUUID(), email: email.trim() };
  writeJson(LOCAL_USER_KEY, user);
  return { user, needsEmailConfirmation: false };
}

export async function signInUser(email: string, password: string): Promise<RyneUser> {
  if (isSupabaseConfigured && supabase) {
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) throw new Error(error.message);
    return {
      id: data.user.id,
      email: data.user.email || email,
      accessToken: data.session.access_token,
    };
  }
  const existing = readJson<RyneUser | null>(LOCAL_USER_KEY, null);
  const user: RyneUser = existing && existing.email === email.trim()
    ? existing
    : { id: crypto.randomUUID(), email: email.trim() };
  writeJson(LOCAL_USER_KEY, user);
  return user;
}

export async function signInWithGoogle(): Promise<void> {
  if (isSupabaseConfigured && supabase) {
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: window.location.origin },
    });
    if (error) throw new Error(error.message);
    return;
  }
  throw new Error('Configure VITE_SUPABASE_URL & VITE_SUPABASE_ANON_KEY in .env to enable Google OAuth.');
}

export async function signOutUser(): Promise<void> {
  if (isSupabaseConfigured && supabase) {
    await supabase.auth.signOut();
  }
  localStorage.removeItem(LOCAL_USER_KEY);
}

// --- Data Layer (Supabase PostgreSQL or Local Dev storage) ---
export async function fetchVoiceProfiles(userId: string): Promise<VoiceProfile[]> {
  if (isSupabaseConfigured && supabase) {
    const { data, error } = await supabase
      .from('voice_profiles')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: true });
    if (error) throw new Error(error.message);
    return (data || []) as VoiceProfile[];
  }
  return readJson<VoiceProfile[]>(LOCAL_PROFILES_KEY, []);
}

export async function fetchTrainingDocs(userId: string): Promise<TrainingDocument[]> {
  if (isSupabaseConfigured && supabase) {
    const { data, error } = await supabase
      .from('training_documents')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false });
    if (error) throw new Error(error.message);
    return (data || []) as TrainingDocument[];
  }
  return readJson<TrainingDocument[]>(LOCAL_DOCS_KEY, []);
}

export async function fetchHistory(userId: string): Promise<HistoryItem[]> {
  if (isSupabaseConfigured && supabase) {
    const { data, error } = await supabase
      .from('paraphrase_history')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(40);
    if (error) throw new Error(error.message);
    return (data || []) as HistoryItem[];
  }
  return readJson<HistoryItem[]>(LOCAL_HISTORY_KEY, []);
}

export async function createVoiceWithDocs(params: {
  userId: string;
  name: string;
  preset: string;
  totalWords: number;
  modelData: VoiceModelData;
  docs: Array<{ filename: string; source_type: 'upload' | 'paste'; content: string; word_count: number }>;
}): Promise<{ profile: VoiceProfile; docs: TrainingDocument[] }> {
  const now = new Date().toISOString();
  if (isSupabaseConfigured && supabase) {
    const authedUid = await requireSupabaseUserId();
    // Deactivate other profiles first
    await supabase.from('voice_profiles').update({ is_active: false }).eq('user_id', authedUid);

    const { data: insertedProfile, error: profErr } = await supabase
      .from('voice_profiles')
      .insert({
        user_id: authedUid,
        name: params.name,
        preset: params.preset,
        is_active: true,
        total_words: params.totalWords,
        model_data: params.modelData,
        feedback_weights: {},
      })
      .select()
      .single();
    if (profErr) throw new Error(profErr.message);

    const profile = insertedProfile as VoiceProfile;
    const docRows = params.docs.map((d) => ({
      user_id: authedUid,
      voice_profile_id: profile.id,
      filename: d.filename,
      source_type: d.source_type,
      content: d.content,
      word_count: d.word_count,
    }));
    const { data: insertedDocs, error: docErr } = await supabase
      .from('training_documents')
      .insert(docRows)
      .select();
    if (docErr) throw new Error(docErr.message);
    return { profile, docs: (insertedDocs || []) as TrainingDocument[] };
  }

  const profiles = readJson<VoiceProfile[]>(LOCAL_PROFILES_KEY, []).map((p) => ({
    ...p,
    is_active: false,
  }));
  const profile: VoiceProfile = {
    id: crypto.randomUUID(),
    name: params.name,
    preset: params.preset,
    is_active: true,
    total_words: params.totalWords,
    model_data: params.modelData,
    feedback_weights: {},
    created_at: now,
  };
  writeJson(LOCAL_PROFILES_KEY, [...profiles, profile]);

  const existingDocs = readJson<TrainingDocument[]>(LOCAL_DOCS_KEY, []);
  const createdDocs: TrainingDocument[] = params.docs.map((d) => ({
    id: crypto.randomUUID(),
    voice_profile_id: profile.id,
    filename: d.filename,
    source_type: d.source_type,
    content: d.content,
    word_count: d.word_count,
    created_at: now,
  }));
  writeJson(LOCAL_DOCS_KEY, [...createdDocs, ...existingDocs]);

  return { profile, docs: createdDocs };
}

export async function setActiveVoiceProfile(_userId: string, profileId: string): Promise<void> {
  if (isSupabaseConfigured && supabase) {
    const authedUid = await requireSupabaseUserId();
    await supabase.from('voice_profiles').update({ is_active: false }).eq('user_id', authedUid);
    const { error } = await supabase
      .from('voice_profiles')
      .update({ is_active: true })
      .eq('id', profileId)
      .eq('user_id', authedUid);
    if (error) throw new Error(error.message);
    return;
  }
  const profiles = readJson<VoiceProfile[]>(LOCAL_PROFILES_KEY, []).map((p) => ({
    ...p,
    is_active: p.id === profileId,
  }));
  writeJson(LOCAL_PROFILES_KEY, profiles);
}

export async function updateVoiceProfileModel(params: {
  userId: string;
  profileId: string;
  name?: string;
  totalWords?: number;
  modelData?: VoiceModelData;
  feedbackWeights?: Record<string, Record<string, number>>;
}): Promise<void> {
  if (isSupabaseConfigured && supabase) {
    const authedUid = await requireSupabaseUserId();
    const patch: Record<string, unknown> = {};
    if (params.name !== undefined) patch.name = params.name;
    if (params.totalWords !== undefined) patch.total_words = params.totalWords;
    if (params.modelData !== undefined) patch.model_data = params.modelData;
    if (params.feedbackWeights !== undefined) patch.feedback_weights = params.feedbackWeights;
    const { error } = await supabase
      .from('voice_profiles')
      .update(patch)
      .eq('id', params.profileId)
      .eq('user_id', authedUid);
    if (error) throw new Error(error.message);
    return;
  }
  const profiles = readJson<VoiceProfile[]>(LOCAL_PROFILES_KEY, []).map((p) => {
    if (p.id !== params.profileId) return p;
    return {
      ...p,
      ...(params.name !== undefined ? { name: params.name } : {}),
      ...(params.totalWords !== undefined ? { total_words: params.totalWords } : {}),
      ...(params.modelData !== undefined ? { model_data: params.modelData } : {}),
      ...(params.feedbackWeights !== undefined ? { feedback_weights: params.feedbackWeights } : {}),
    };
  });
  writeJson(LOCAL_PROFILES_KEY, profiles);
}

export async function addTrainingDoc(params: {
  userId: string;
  profileId: string;
  doc: { filename: string; source_type: 'upload' | 'paste'; content: string; word_count: number };
}): Promise<TrainingDocument> {
  if (isSupabaseConfigured && supabase) {
    const authedUid = await requireSupabaseUserId();
    const { data, error } = await supabase
      .from('training_documents')
      .insert({
        user_id: authedUid,
        voice_profile_id: params.profileId,
        ...params.doc,
      })
      .select()
      .single();
    if (error) throw new Error(error.message);
    return data as TrainingDocument;
  }
  const created: TrainingDocument = {
    id: crypto.randomUUID(),
    voice_profile_id: params.profileId,
    ...params.doc,
    created_at: new Date().toISOString(),
  };
  const docs = readJson<TrainingDocument[]>(LOCAL_DOCS_KEY, []);
  writeJson(LOCAL_DOCS_KEY, [created, ...docs]);
  return created;
}

export async function deleteTrainingDoc(_userId: string, docId: string): Promise<void> {
  if (isSupabaseConfigured && supabase) {
    const authedUid = await requireSupabaseUserId();
    const { error } = await supabase
      .from('training_documents')
      .delete()
      .eq('id', docId)
      .eq('user_id', authedUid);
    if (error) throw new Error(error.message);
    return;
  }
  const docs = readJson<TrainingDocument[]>(LOCAL_DOCS_KEY, []).filter((d) => d.id !== docId);
  writeJson(LOCAL_DOCS_KEY, docs);
}

export async function saveHistoryEntry(
  _userId: string,
  entry: Omit<HistoryItem, 'id' | 'created_at'>
): Promise<HistoryItem> {
  if (isSupabaseConfigured && supabase) {
    const authedUid = await requireSupabaseUserId();
    const { data, error } = await supabase
      .from('paraphrase_history')
      .insert({ user_id: authedUid, ...entry })
      .select()
      .single();
    if (error) throw new Error(error.message);
    return data as HistoryItem;
  }
  const created: HistoryItem = {
    ...entry,
    id: crypto.randomUUID(),
    created_at: new Date().toISOString(),
  };
  const list = readJson<HistoryItem[]>(LOCAL_HISTORY_KEY, []);
  writeJson(LOCAL_HISTORY_KEY, [created, ...list].slice(0, 40));
  return created;
}
