/**
 * TTS style/emotion presets.
 * Piper uses a single voice; speakerId is sent for API compatibility but ignored by the server.
 * Presets still control browser TTS rate/pitch when using Fast mode.
 */

export const TTS_EMOTION_PRESETS: {
  id: string;
  label: string;
  description: string;
  /** Optional; Piper ignores (single voice). Kept for API compatibility. */
  speakerId?: string;
}[] = [
  {
    id: 'expressive',
    label: 'Expressive',
    description:
      'Animated, lively delivery with moderate speed and raised pitch. Clear and engaging for dialogue and emphasis.',
    speakerId: 'default',
  },
  {
    id: 'calm',
    label: 'Calm',
    description:
      'Calm and measured speech with a steady, slower pace and neutral pitch. Good for relaxation and focus.',
    speakerId: 'default',
  },
  {
    id: 'neutral',
    label: 'Neutral',
    description:
      'Neutral, clear speech with moderate speed. High quality and balanced for general listening.',
    speakerId: 'default',
  },
  {
    id: 'warm',
    label: 'Warm',
    description:
      'Warm and friendly with a gentle pace and slightly warm pitch. Intimate and reassuring.',
    speakerId: 'default',
  },
  {
    id: 'narrative',
    label: 'Narrative',
    description:
      'Narrative-style with steady pace and slight pitch variation. Suited for storytelling and long passages.',
    speakerId: 'default',
  },
  {
    id: 'sad',
    label: 'Sad',
    description:
      'Slower, softer delivery with lower pitch. Conveys sorrow or melancholy for emotional passages.',
    speakerId: 'default',
  },
  {
    id: 'cheerful',
    label: 'Cheerful',
    description:
      'Bright, upbeat delivery with slightly faster pace and higher pitch. Ideal for happy or light moments.',
    speakerId: 'default',
  },
  {
    id: 'serious',
    label: 'Serious',
    description:
      'Measured, authoritative tone with steady pace. Suited for formal or weighty content.',
    speakerId: 'default',
  },
  {
    id: 'dramatic',
    label: 'Dramatic',
    description:
      'Strong emphasis and variation in pace and pitch. Good for tension, climaxes, and vivid scenes.',
    speakerId: 'default',
  },
  {
    id: 'gentle',
    label: 'Gentle',
    description:
      'Very soft, tender delivery with slow pace. Ideal for lullabies, comfort, or delicate moments.',
    speakerId: 'default',
  },
  {
    id: 'excited',
    label: 'Excited',
    description:
      'Energetic, faster delivery with higher pitch and more variation. Great for action or enthusiasm.',
    speakerId: 'default',
  },
  {
    id: 'storytelling',
    label: 'Storytelling',
    description:
      'Engaging storyteller style with pacing and emphasis that suit plot and character. Best for fiction.',
    speakerId: 'default',
  },
  {
    id: 'suspenseful',
    label: 'Suspenseful',
    description:
      'Slower build, deliberate pacing with subtle tension. Fits thrillers and mystery.',
    speakerId: 'default',
  },
  {
    id: 'lyrical',
    label: 'Lyrical',
    description:
      'Flowing, melodic delivery with gentle rhythm. Suited for poetry and reflective prose.',
    speakerId: 'default',
  },
];

const STORAGE_KEY = 'lumine_reader_tts_emotion';

export function getStoredTtsEmotionId(): string {
  try {
    const v = localStorage.getItem(STORAGE_KEY);
    if (v && TTS_EMOTION_PRESETS.some((p) => p.id === v)) return v;
  } catch {}
  return 'expressive';
}

export function setStoredTtsEmotionId(id: string): void {
  try {
    localStorage.setItem(STORAGE_KEY, id);
  } catch {}
}

export function getDescriptionForEmotionId(id: string): string {
  return TTS_EMOTION_PRESETS.find((p) => p.id === id)?.description ?? TTS_EMOTION_PRESETS[0].description;
}

/** Piper/server: speaker ID (Piper uses single voice; returns 'default'). */
export function getSpeakerIdForEmotionId(id: string): string {
  const preset = TTS_EMOTION_PRESETS.find((p) => p.id === id);
  return preset?.speakerId ?? 'default';
}

/** Rate and pitch multipliers for browser TTS; strong differences so emotions are clear in every language. */
export function getRatePitchForEmotionId(id: string): { rate: number; pitch: number } {
  const m: Record<string, { rate: number; pitch: number }> = {
    expressive: { rate: 1.18, pitch: 1.10 },
    calm: { rate: 0.82, pitch: 0.92 },
    neutral: { rate: 1, pitch: 1 },
    warm: { rate: 0.90, pitch: 1.05 },
    narrative: { rate: 0.88, pitch: 1.02 },
    sad: { rate: 0.78, pitch: 0.88 },
    cheerful: { rate: 1.12, pitch: 1.12 },
    serious: { rate: 0.92, pitch: 0.96 },
    dramatic: { rate: 1.05, pitch: 1.08 },
    gentle: { rate: 0.75, pitch: 0.95 },
    excited: { rate: 1.22, pitch: 1.14 },
    storytelling: { rate: 0.90, pitch: 1.04 },
    suspenseful: { rate: 0.85, pitch: 0.94 },
    lyrical: { rate: 0.86, pitch: 1.06 },
  };
  return m[id] ?? m.neutral;
}
