/**
 * Translation: prefers TTS server /tts/translate (LibreTranslate) to avoid MyMemory 429.
 * Falls back to MyMemory API when server is unavailable.
 * Supports all Read-in languages (ISO 639-1).
 */
import { getTtsApiUrl } from '../config/tts';

const LANG_TO_CODE: Record<string, string> = {
  // English
  en: 'en',
  eng: 'en',
  english: 'en',
  'en-us': 'en',
  'en-gb': 'en',
  'en-in': 'en',
  // Indic
  hi: 'hi',
  hin: 'hi',
  hindi: 'hi',
  'hi-in': 'hi',
  ta: 'ta',
  tam: 'ta',
  tamil: 'ta',
  'ta-in': 'ta',
  ml: 'ml',
  malayalam: 'ml',
  'ml-in': 'ml',
  te: 'te',
  telugu: 'te',
  'te-in': 'te',
  kn: 'kn',
  kannada: 'kn',
  'kn-in': 'kn',
  bn: 'bn',
  bengali: 'bn',
  'bn-in': 'bn',
  mr: 'mr',
  marathi: 'mr',
  'mr-in': 'mr',
  gu: 'gu',
  gujarati: 'gu',
  'gu-in': 'gu',
  pa: 'pa',
  punjabi: 'pa',
  'pa-in': 'pa',
  or: 'or',
  'or-in': 'or',
  as: 'as',
  'as-in': 'as',
  ne: 'ne',
  'ne-np': 'ne',
  ur: 'ur',
  sa: 'sa',
  // European & others (Piper Read-in)
  ar: 'ar',
  'ar-eg': 'ar',
  'ar-jo': 'ar',
  de: 'de',
  'de-de': 'de',
  german: 'de',
  es: 'es',
  'es-es': 'es',
  spanish: 'es',
  fr: 'fr',
  'fr-fr': 'fr',
  french: 'fr',
  it: 'it',
  'it-it': 'it',
  italian: 'it',
  pt: 'pt',
  'pt-br': 'pt',
  'pt-pt': 'pt',
  portuguese: 'pt',
  ru: 'ru',
  'ru-ru': 'ru',
  russian: 'ru',
  zh: 'zh',
  'zh-cn': 'zh',
  'zh-tw': 'zh',
  chinese: 'zh',
  ja: 'ja',
  'ja-jp': 'ja',
  japanese: 'ja',
  ko: 'ko',
  'ko-kr': 'ko',
  korean: 'ko',
  id: 'id',
  'id-id': 'id',
  indonesian: 'id',
  nl: 'nl',
  'nl-be': 'nl',
  'nl-nl': 'nl',
  dutch: 'nl',
  pl: 'pl',
  'pl-pl': 'pl',
  polish: 'pl',
  tr: 'tr',
  'tr-tr': 'tr',
  turkish: 'tr',
  el: 'el',
  'el-gr': 'el',
  greek: 'el',
  fa: 'fa',
  'fa-ir': 'fa',
  persian: 'fa',
  vi: 'vi',
  'vi-vn': 'vi',
  vietnamese: 'vi',
  uk: 'uk',
  'uk-ua': 'uk',
  ukrainian: 'uk',
  cs: 'cs',
  'cs-cz': 'cs',
  czech: 'cs',
  sv: 'sv',
  'sv-se': 'sv',
  swedish: 'sv',
  da: 'da',
  'da-dk': 'da',
  danish: 'da',
  fi: 'fi',
  'fi-fi': 'fi',
  finnish: 'fi',
  no: 'no',
  'no-no': 'no',
  norwegian: 'no',
  th: 'th',
  thai: 'th',
  default: 'en',
};

export function toMyMemoryLang(lang: string | undefined): string {
  if (!lang || !lang.trim()) return 'en';
  const key = lang.trim().toLowerCase().replace(/\s+/g, '-');
  return LANG_TO_CODE[key] ?? LANG_TO_CODE[lang.split('-')[0]?.toLowerCase() ?? ''] ?? 'en';
}

export function voiceLangToMyMemory(voiceLang: string): string {
  const code = voiceLang.split('-')[0]?.toLowerCase() ?? 'en';
  return LANG_TO_CODE[code] ?? code;
}

const MYMEMORY_BASE = 'https://api.mymemory.translated.net/get';
/** Delay between requests to avoid 429 (MyMemory free tier is strict). */
const DELAY_MS_BETWEEN_CHUNKS = 3000;
/** Max chunks per translate call to stay under rate limit. */
const MAX_CHUNKS_PER_PLAY = 4;
/** Max chars per chunk (MyMemory handles ~500 words). */
const MAX_CHUNK_CHARS = 400;

function delay(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

/** Try TTS server /tts/translate. Returns null if server unreachable. Throws when server returns 502/429 or untranslated:true so client plays in original language. */
async function translateChunkViaServer(chunk: string, from: string, to: string): Promise<string | null> {
  const base = getTtsApiUrl().replace(/\/$/, '');
  try {
    const res = await fetch(`${base}/tts/translate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ q: chunk, source: from, target: to }),
    });
    if (res.status === 502 || res.status === 429 || res.status === 503) {
      throw new Error('Translation unavailable (rate limit or server error). Playing in original language.');
    }
    if (!res.ok) return null;
    const data = (await res.json()) as { translatedText?: string; untranslated?: boolean };
    if (data.untranslated) {
      throw new Error('Translation unavailable (rate limit or server error). Playing in original language.');
    }
    const out = data?.translatedText?.trim();
    return out ?? null;
  } catch (e) {
    if (e instanceof Error && e.message.includes('Translation unavailable')) throw e;
    return null;
  }
}

async function fetchOneChunkMyMemory(url: string, chunk: string): Promise<string> {
  let res = await fetch(url);
  if (res.status === 429) {
    await delay(10000);
    res = await fetch(url);
  }
  if (res.status === 429) {
    throw new Error('Translation rate limit reached. Please try again in a few minutes.');
  }
  if (!res.ok) return chunk;
  const data = (await res.json()) as { responseData?: { translatedText?: string } };
  const translated = data?.responseData?.translatedText;
  return (translated?.trim() || chunk);
}

/** Translate text. Returns original if translation fails or languages match. Rate-limits to avoid 429. */
export async function translateText(
  text: string,
  fromLang: string,
  toLang: string
): Promise<string> {
  const from = toMyMemoryLang(fromLang);
  const to = voiceLangToMyMemory(toLang);
  if (from === to || !text?.trim()) return text;

  const chunks: string[] = [];
  let remaining = text.trim();
  while (remaining.length > 0) {
    if (remaining.length <= MAX_CHUNK_CHARS) {
      chunks.push(remaining);
      break;
    }
    const lastSpace = remaining.lastIndexOf(' ', MAX_CHUNK_CHARS);
    const cut = lastSpace > MAX_CHUNK_CHARS * 0.5 ? lastSpace : MAX_CHUNK_CHARS;
    chunks.push(remaining.slice(0, cut));
    remaining = remaining.slice(cut).trim();
  }

  const toProcess = chunks.slice(0, MAX_CHUNKS_PER_PLAY);
  const results: string[] = [];
  for (let i = 0; i < toProcess.length; i++) {
    if (i > 0) await delay(DELAY_MS_BETWEEN_CHUNKS);
    const chunk = toProcess[i];
    try {
      const viaServer = await translateChunkViaServer(chunk, from, to);
      if (viaServer !== null) {
        results.push(viaServer);
        continue;
      }
      const url = `${MYMEMORY_BASE}?q=${encodeURIComponent(chunk)}&langpair=${from}|${to}`;
      results.push(await fetchOneChunkMyMemory(url, chunk));
    } catch (e) {
      if (e instanceof Error && (e.message.includes('rate limit') || e.message.includes('Translation unavailable'))) throw e;
      results.push(chunk);
    }
  }
  const out = results.join(' ').trim();
  const truncated = chunks.length > MAX_CHUNKS_PER_PLAY;
  const final = truncated ? out : out || text;
  const allUnchanged = toProcess.length > 0 && toProcess.every((c, i) => (results[i] ?? '').trim() === c.trim());
  if (from !== to && allUnchanged) {
    throw new Error('Translation failed – try again or check connection');
  }
  return final;
}
