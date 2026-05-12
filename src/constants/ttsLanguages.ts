/**
 * Read-in languages: only those the backend can translate to (same list for Piper and Fast).
 * Actual dropdown is filled from fetchTranslateLanguages(); this is for labels and fallback.
 */

/** Labels for all translate-supported languages (Read-in dropdown). Must match backend TRANSLATE_TARGETS. */
export const TTS_LANGUAGE_LABELS: Record<string, string> = {
  en: 'English',
  hi: 'Hindi',
  ta: 'Tamil',
  te: 'Telugu',
  kn: 'Kannada',
  ml: 'Malayalam',
  bn: 'Bengali',
  mr: 'Marathi',
  gu: 'Gujarati',
  pa: 'Punjabi',
  or: 'Odia',
  as: 'Assamese',
  ne: 'Nepali',
  ur: 'Urdu',
  sa: 'Sanskrit',
  ar: 'Arabic',
  az: 'Azerbaijani',
  bg: 'Bulgarian',
  ca: 'Catalan',
  cs: 'Czech',
  da: 'Danish',
  de: 'German',
  el: 'Greek',
  eo: 'Esperanto',
  es: 'Spanish',
  et: 'Estonian',
  eu: 'Basque',
  fa: 'Persian',
  fi: 'Finnish',
  fr: 'French',
  ga: 'Irish',
  gl: 'Galician',
  he: 'Hebrew',
  hu: 'Hungarian',
  id: 'Indonesian',
  it: 'Italian',
  ja: 'Japanese',
  ko: 'Korean',
  ky: 'Kyrgyz',
  lt: 'Lithuanian',
  lv: 'Latvian',
  ms: 'Malay',
  nb: 'Norwegian (Bokmål)',
  nl: 'Dutch',
  pl: 'Polish',
  pt: 'Portuguese',
  ro: 'Romanian',
  ru: 'Russian',
  sk: 'Slovak',
  sl: 'Slovenian',
  sq: 'Albanian',
  sr: 'Serbian',
  sv: 'Swedish',
  th: 'Thai',
  tl: 'Tagalog',
  tr: 'Turkish',
  uk: 'Ukrainian',
  vi: 'Vietnamese',
  zh: 'Chinese',
  default: 'Default',
};

/** Same set as backend translate targets; used only where a static list is needed (e.g. fallback). */
export const INDIC_TTS_LANGUAGES: { code: string; label: string }[] = Object.keys(TTS_LANGUAGE_LABELS)
  .filter((c) => c !== 'default')
  .map((code) => ({ code, label: TTS_LANGUAGE_LABELS[code] ?? code }));

const TTS_LANG_KEY = 'lumine_reader_tts_language';
const TTS_MODE_KEY = 'lumine_reader_tts_mode';

export function getStoredTtsLanguage(): string {
  try {
    const v = localStorage.getItem(TTS_LANG_KEY);
    if (v && typeof v === 'string' && v.length >= 2 && v.length <= 5) return v;
  } catch {}
  return 'en';
}

export function setStoredTtsLanguage(code: string): void {
  try {
    localStorage.setItem(TTS_LANG_KEY, code);
  } catch {}
}

export function getStoredTtsMode(): 'read_as_written' | 'read_in_lang' {
  try {
    const v = localStorage.getItem(TTS_MODE_KEY);
    if (v === 'read_as_written' || v === 'read_in_lang') return v;
  } catch {}
  return 'read_as_written';
}

export function setStoredTtsMode(mode: 'read_as_written' | 'read_in_lang'): void {
  try {
    localStorage.setItem(TTS_MODE_KEY, mode);
  } catch {}
}
