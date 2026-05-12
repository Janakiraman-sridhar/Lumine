/**
 * Script-based language detection using Unicode ranges.
 * Used for segmenting mixed-language text for TTS (browser vs server fallback).
 */

function getScriptCodePoint(char: string): string {
  const code = char.charCodeAt(0);
  if (code >= 0x0b80 && code <= 0x0bff) return 'ta-IN'; // Tamil
  if (code >= 0x0c00 && code <= 0x0c7f) return 'te-IN'; // Telugu
  if (code >= 0x0c80 && code <= 0x0cff) return 'kn-IN'; // Kannada
  if (code >= 0x0d00 && code <= 0x0d7f) return 'ml-IN'; // Malayalam
  if (code >= 0x0900 && code <= 0x097f) return 'hi-IN'; // Devanagari (Hindi, Marathi, etc.)
  if (code >= 0x0980 && code <= 0x09ff) return 'bn-IN'; // Bengali
  // Basic Latin, digits, spaces, punctuation
  if (code <= 0x007f) return 'en-US';
  // Extended Latin / other Latin-derived
  if (code >= 0x00c0 && code <= 0x024f) return 'en-US';
  return 'en-US';
}

export interface LanguageSegment {
  text: string;
  lang: string;
}

/**
 * Detect the primary language of the text based on script.
 * Returns BCP-47 style tag: ta-IN, te-IN, hi-IN, en-US.
 */
export function detectLanguage(text: string): string {
  const t = (text || '').trim();
  if (!t) return 'en-US';
  let hasTamil = false;
  let hasTelugu = false;
  let hasKannada = false;
  let hasMalayalam = false;
  let hasDevanagari = false;
  let hasBengali = false;
  for (let i = 0; i < t.length; i++) {
    const lang = getScriptCodePoint(t[i]);
    if (lang === 'ta-IN') hasTamil = true;
    else if (lang === 'te-IN') hasTelugu = true;
    else if (lang === 'kn-IN') hasKannada = true;
    else if (lang === 'ml-IN') hasMalayalam = true;
    else if (lang === 'hi-IN') hasDevanagari = true;
    else if (lang === 'bn-IN') hasBengali = true;
  }
  if (hasTamil) return 'ta-IN';
  if (hasTelugu) return 'te-IN';
  if (hasKannada) return 'kn-IN';
  if (hasMalayalam) return 'ml-IN';
  if (hasBengali) return 'bn-IN';
  if (hasDevanagari) return 'hi-IN';
  return 'en-US';
}

function isWhitespaceOrPunctuation(char: string): boolean {
  if (!char.length) return true;
  const code = char.charCodeAt(0);
  if (code <= 0x007f) return /[\s\u0020-\u002F\u003A-\u0040\u005B-\u0060\u007B-\u007F]/.test(char);
  return /\s|\p{P}/u.test(char);
}

/**
 * Split text into consecutive segments by script/language.
 * Whitespace/punctuation is attached to the previous segment.
 * Example: "Today நான் temple போனேன்" →
 *   [{ text: "Today ", lang: "en-US" }, { text: "நான் ", lang: "ta-IN" }, { text: "temple ", lang: "en-US" }, { text: "போனேன்", lang: "ta-IN" }]
 */
export function segmentByLanguage(text: string): LanguageSegment[] {
  const t = text || '';
  if (!t.trim()) return [];

  const segments: LanguageSegment[] = [];
  let current = '';
  let currentLang = '';

  for (let i = 0; i < t.length; i++) {
    const char = t[i];
    if (isWhitespaceOrPunctuation(char) && current.length > 0) {
      current += char;
      continue;
    }
    const lang = getScriptCodePoint(char);
    if (lang === currentLang) {
      current += char;
    } else {
      if (current.length > 0) {
        segments.push({ text: current, lang: currentLang });
      }
      current = char;
      currentLang = lang;
    }
  }
  if (current.length > 0) {
    segments.push({ text: current, lang: currentLang });
  }

  return segments.filter((s) => s.text.trim().length > 0);
}
