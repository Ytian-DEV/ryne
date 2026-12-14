import type { ParaphraseResult, StrengthLevel, VoiceModelData } from '../types';

const API_URL = ((import.meta.env.VITE_API_URL as string | undefined) || 'http://localhost:8000').replace(/\/$/, '');

async function requestJson<T>(
  path: string,
  options: RequestInit,
  token?: string
): Promise<T> {
  const headers = new Headers(options.headers);
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  const resp = await fetch(`${API_URL}${path}`, {
    ...options,
    headers,
  });
  if (!resp.ok) {
    let detail = `Request failed (${resp.status})`;
    try {
      const err = (await resp.json()) as { detail?: string };
      if (err.detail) detail = err.detail;
    } catch {
      // ignore json parse failure
    }
    throw new Error(detail);
  }
  return (await resp.json()) as T;
}

export async function extractDocumentFile(
  file: File,
  token?: string
): Promise<{ filename: string; text: string; word_count: number }> {
  const form = new FormData();
  form.append('file', file);
  return requestJson('/api/extract', { method: 'POST', body: form }, token);
}

export async function trainVoiceModel(
  texts: string[],
  feedbackWeights: Record<string, Record<string, number>> = {},
  token?: string
): Promise<{ total_words: number; model_data: VoiceModelData }> {
  return requestJson(
    '/api/voice/train',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ texts, feedback_weights: feedbackWeights }),
    },
    token
  );
}

export async function runParaphrase(
  params: {
    text: string;
    voice_model: VoiceModelData;
    strength: StrengthLevel;
    freeze_words: string[];
    feedback_weights: Record<string, Record<string, number>>;
  },
  token?: string
): Promise<ParaphraseResult> {
  return requestJson(
    '/api/paraphrase',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    },
    token
  );
}

export async function sendSwapFeedback(
  params: {
    original: string;
    chosen: string;
    feedback_weights: Record<string, Record<string, number>>;
  },
  token?: string
): Promise<{ feedback_weights: Record<string, Record<string, number>> }> {
  return requestJson(
    '/api/feedback',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    },
    token
  );
}
