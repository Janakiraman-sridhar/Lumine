/**
 * TTS engine choice: Fast (browser) or Piper server (lightweight, multi-language).
 */

export type TTSEngineId = 'browser' | 'indic-parler';

export const TTS_ENGINES: { id: TTSEngineId; label: string; title: string }[] = [
  { id: 'browser', label: 'Fast', title: 'Browser voice – starts immediately' },
  { id: 'indic-parler', label: 'Piper', title: 'Server TTS: Piper, all downloaded languages' },
];

const TTS_ENGINE_KEY = 'lumine_reader_tts_engine';

export function getStoredTtsEngine(): TTSEngineId {
  try {
    const v = localStorage.getItem(TTS_ENGINE_KEY);
    if (v === 'browser' || v === 'indic-parler') return v;
  } catch {}
  return 'browser';
}

export function setStoredTtsEngine(id: TTSEngineId): void {
  try {
    localStorage.setItem(TTS_ENGINE_KEY, id);
  } catch {}
}
