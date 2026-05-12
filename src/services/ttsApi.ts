/**
 * Client for Piper TTS backend: detect language, synthesize chunk or batch.
 */

import { getTtsApiUrl, TTS_DEFAULT_DESCRIPTION } from '../config/tts';

const BASE = () => getTtsApiUrl();

export async function detectLanguage(text: string): Promise<string> {
  const url = `${BASE()}/detect`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text: (text || '').trim().slice(0, 2000) }),
  });
  if (!res.ok) throw new Error(`TTS detect failed: ${res.status}`);
  const data = (await res.json()) as { lang?: string };
  return (data?.lang || 'en').toLowerCase();
}

export interface SynthesizeOptions {
  description?: string;
  /** Piper/server: speaker ID (optional). */
  speakerId?: string;
  /** Language for voice selection: "en", "hi", etc. Required for correct voice. */
  lang?: string;
  /** Style/emotion: expressive, calm, neutral, warm, narrative. Server applies as gain when rate is set. */
  style?: string;
  /** Playback speed 0.5–2. When set, same speed for all languages (Tamil, Malayalam, etc.). */
  rate?: number;
  /** When aborted (e.g. user stop), fetch is cancelled. */
  signal?: AbortSignal;
}

/** TTS can take 1–3 min per chunk on CPU; use a long timeout. */
const TTS_FETCH_TIMEOUT_MS = 5 * 60 * 1000;

/** Synthesize one chunk; returns WAV as ArrayBuffer. */
export async function synthesizeChunk(
  text: string,
  options: SynthesizeOptions = {}
): Promise<ArrayBuffer> {
  const url = `${BASE()}/tts/chunk`;
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), TTS_FETCH_TIMEOUT_MS);
  if (options.signal) {
    options.signal.addEventListener('abort', () => {
      clearTimeout(timeoutId);
      controller.abort();
    });
  }
  const body: { text: string; description?: string; speaker_id?: string; lang?: string; style?: string; rate?: number } = {
    text: (text || '').trim(),
    description: options.description ?? TTS_DEFAULT_DESCRIPTION,
  };
  if (options.speakerId) body.speaker_id = options.speakerId;
  if (options.lang) body.lang = options.lang;
  if (options.style) body.style = options.style;
  if (options.rate != null && options.rate > 0) body.rate = Math.max(0.5, Math.min(2, options.rate));
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: controller.signal,
  });
  clearTimeout(timeoutId);
  if (!res.ok) throw new Error(`TTS failed: ${res.status}`);
  const buffer = await res.arrayBuffer();
  if (!buffer || buffer.byteLength === 0) {
    throw new Error('TTS returned empty audio');
  }
  return buffer;
}

/** Synthesize full text (server splits into chunks and returns one WAV). */
export async function synthesizeFull(
  text: string,
  options: SynthesizeOptions = {}
): Promise<ArrayBuffer> {
  const url = `${BASE()}/tts`;
  const body: { text: string; description?: string; speaker_id?: string; lang?: string; style?: string; rate?: number } = {
    text: (text || '').trim(),
    description: options.description ?? TTS_DEFAULT_DESCRIPTION,
  };
  if (options.speakerId) body.speaker_id = options.speakerId;
  if (options.lang) body.lang = options.lang;
  if (options.style) body.style = options.style;
  if (options.rate != null && options.rate > 0) body.rate = Math.max(0.5, Math.min(2, options.rate));
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`TTS failed: ${res.status}`);
  return res.arrayBuffer();
}

/** Fetch list of languages the TTS server can speak (for Read in dropdown). */
export async function fetchTtsLanguages(): Promise<string[]> {
  const url = `${BASE()}/tts/languages`;
  const res = await fetch(url, { method: 'GET' });
  if (!res.ok) return [];
  const data = (await res.json()) as { languages?: string[] };
  return Array.isArray(data?.languages) ? data.languages : [];
}

/** Fetch list of languages the backend can translate to. Only these should appear in Piper and Fast read-in dropdowns. */
export async function fetchTranslateLanguages(): Promise<string[]> {
  const url = `${BASE()}/tts/translate-languages`;
  const res = await fetch(url, { method: 'GET' });
  if (!res.ok) return TRANSLATE_LANGUAGES_FALLBACK;
  const data = (await res.json()) as { languages?: string[] };
  return Array.isArray(data?.languages) && data.languages.length > 0 ? data.languages : TRANSLATE_LANGUAGES_FALLBACK;
}

/** Fallback when TTS server is unreachable; must match backend TRANSLATE_TARGETS. */
export const TRANSLATE_LANGUAGES_FALLBACK = [
  'ar', 'as', 'az', 'bg', 'bn', 'ca', 'cs', 'da', 'de', 'el', 'en', 'eo', 'es', 'et', 'eu', 'fa', 'fi', 'fr', 'ga', 'gl', 'gu', 'he', 'hi', 'hu', 'id', 'it', 'ja', 'kn', 'ko', 'ky', 'lt', 'lv', 'ml', 'mr', 'ms', 'nb', 'ne', 'nl', 'or', 'pa', 'pl', 'pt', 'ro', 'ru', 'sk', 'sl', 'sq', 'sr', 'sv', 'ta', 'te', 'th', 'tl', 'tr', 'uk', 'ur', 'vi', 'zh',
];

const DOWNLOAD_VOICES_TIMEOUT_MS = 10 * 60 * 1000;

/** Ask the TTS server to download one voice per language and reload. Returns new language list. May take 2–5 min. */
export async function downloadTtsVoices(): Promise<{ downloaded: number; languages: string[] }> {
  const url = `${BASE()}/tts/download-voices`;
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), DOWNLOAD_VOICES_TIMEOUT_MS);
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    signal: controller.signal,
  });
  clearTimeout(timeoutId);
  if (!res.ok) {
    const msg = await res.text();
    throw new Error(msg || `Download failed: ${res.status}`);
  }
  const data = (await res.json()) as { downloaded?: number; languages?: string[] };
  return {
    downloaded: typeof data.downloaded === 'number' ? data.downloaded : 0,
    languages: Array.isArray(data.languages) ? data.languages : [],
  };
}

/** Batch synthesize chunks; returns array of WAV ArrayBuffers. Supports abort and long timeout. */
export async function synthesizeBatch(
  chunks: { text: string; description?: string; speakerId?: string; lang?: string; style?: string; rate?: number }[],
  options: { signal?: AbortSignal; lang?: string; style?: string; rate?: number } = {}
): Promise<ArrayBuffer[]> {
  if (chunks.length === 0) return [];
  const url = `${BASE()}/tts/batch`;
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), TTS_FETCH_TIMEOUT_MS);
  if (options.signal) {
    options.signal.addEventListener('abort', () => {
      clearTimeout(timeoutId);
      controller.abort();
    });
  }
  const batchLang = options.lang ?? chunks[0]?.lang;
  const batchStyle = options.style ?? chunks[0]?.style;
  const batchRate = options.rate ?? chunks[0]?.rate;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      lang: batchLang || undefined,
      style: batchStyle || undefined,
      rate: batchRate != null && batchRate > 0 ? Math.max(0.5, Math.min(2, batchRate)) : undefined,
      chunks: chunks.map((c) => {
        const out: { text: string; description?: string; speaker_id?: string; lang?: string; style?: string; rate?: number } = {
          text: (c.text || '').trim(),
          description: c.description ?? TTS_DEFAULT_DESCRIPTION,
        };
        if (c.speakerId) out.speaker_id = c.speakerId;
        if (c.lang || batchLang) out.lang = c.lang || batchLang;
        if (c.style || batchStyle) out.style = c.style || batchStyle;
        if (c.rate != null && c.rate > 0) out.rate = Math.max(0.5, Math.min(2, c.rate));
        return out;
      }),
    }),
    signal: controller.signal,
  });
  clearTimeout(timeoutId);
  if (!res.ok) throw new Error(`TTS batch failed: ${res.status}`);
  const data = (await res.json()) as { audio_base64?: string[] };
  const b64 = data?.audio_base64 || [];
  return b64.map((s) => {
    const binary = atob(s);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return bytes.buffer;
  });
}

export async function ttsHealth(): Promise<boolean> {
  try {
    const res = await fetch(`${BASE()}/health`);
    return res.ok;
  } catch {
    return false;
  }
}

/** Batch translate chunks via TTS server (for upload-time pre-translation). Returns translated strings. */
export async function translateBatch(
  chunks: string[],
  source: string,
  target: string
): Promise<string[]> {
  if (chunks.length === 0) return [];
  const url = `${BASE()}/tts/translate-batch`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ chunks, source: source || 'en', target: target || 'en' }),
  });
  if (!res.ok) throw new Error(`Translate batch failed: ${res.status}`);
  const data = (await res.json()) as { translated?: string[] };
  return Array.isArray(data?.translated) ? data.translated : chunks;
}
