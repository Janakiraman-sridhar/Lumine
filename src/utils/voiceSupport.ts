/**
 * Browser voice support detection for Web Speech API.
 * Used to decide whether to use browser TTS or fall back to Piper server for a given language.
 */

let voicesCache: SpeechSynthesisVoice[] | null = null;

export function getVoices(): SpeechSynthesisVoice[] {
  if (typeof window === 'undefined' || !window.speechSynthesis) return [];
  if (voicesCache && voicesCache.length > 0) return voicesCache;
  const v = window.speechSynthesis.getVoices();
  if (v.length > 0) voicesCache = v;
  return v;
}

// Some browsers populate voices asynchronously
export function ensureVoicesLoaded(): Promise<SpeechSynthesisVoice[]> {
  return new Promise((resolve) => {
    if (typeof window === 'undefined' || !window.speechSynthesis) {
      resolve([]);
      return;
    }
    const v = window.speechSynthesis.getVoices();
    if (v.length > 0) {
      voicesCache = v;
      resolve(v);
      return;
    }
    window.speechSynthesis.onvoiceschanged = () => {
      const v2 = window.speechSynthesis.getVoices();
      voicesCache = v2;
      resolve(v2);
    };
    // Timeout in case voiceschanged never fires
    setTimeout(() => resolve(window.speechSynthesis.getVoices()), 500);
  });
}

/**
 * Returns true if the browser has at least one voice for the given language.
 * @param lang - BCP-47 style tag (e.g. "en-US", "ta-IN", "hi-IN").
 */
export function hasVoice(lang: string): boolean {
  const voices = getVoices();
  const normalized = (lang || '').trim().toLowerCase();
  if (!normalized) return false;
  const primary = normalized.split('-')[0];
  return voices.some((v) => {
    const vLang = (v.lang || '').toLowerCase();
    return vLang.startsWith(normalized) || vLang.startsWith(primary);
  });
}
