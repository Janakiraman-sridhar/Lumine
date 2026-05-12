/**
 * Hybrid TTS: browser Web Speech API + Piper server fallback per segment.
 * Segments text by script (segmentByLanguage); uses browser voice when available,
 * otherwise calls server /tts/chunk. Sequential playback with rate/pitch/volume.
 */

import { useState, useCallback, useRef, useEffect } from 'react';
import { translateText } from '../utils/translate';
import { splitSentences } from '../utils/sentenceSplit';
import { segmentByLanguage, detectLanguage as detectLanguageScript } from '../utils/detectLanguage';
import { hasVoice, ensureVoicesLoaded } from '../utils/voiceSupport';
import { synthesizeChunk } from '../services/ttsApi';
import { TTS_DEFAULT_DESCRIPTION } from '../config/tts';

export type TTSMode = 'read_as_written' | 'read_in_lang';

export interface BrowserPlayOptions {
  mode: TTSMode;
  targetLang?: string;
  bookLanguage?: string;
  skipTranslation?: boolean;
  /** For server fallback when browser has no voice for segment lang */
  description?: string;
  speakerId?: string;
  rate?: number;
  pitch?: number;
  volume?: number;
  /** Preferred voice URI or name (from speechSynthesis.getVoices()); applied when segment uses browser. */
  voiceURI?: string | null;
  /** When set, server fallback is only used for these languages (e.g. from GET /tts/languages). Avoids English voice when "Read in Tamil" and server has no Tamil. */
  serverSupportedLangs?: string[];
  /** Called when this section finishes playing naturally (not on stop/pause). Use to auto-advance to next chapter. */
  onSectionComplete?: () => void;
}

/** Map ISO 639-1 to BCP-47 for SpeechSynthesisUtterance.lang */
function toBCP47(code: string): string {
  const c = (code || '').trim().toLowerCase().split('-')[0];
  const map: Record<string, string> = {
    en: 'en-US', hi: 'hi-IN', ta: 'ta-IN', te: 'te-IN', ml: 'ml-IN', kn: 'kn-IN',
    bn: 'bn-IN', mr: 'mr-IN', gu: 'gu-IN', pa: 'pa-IN', or: 'or-IN', as: 'as-IN',
    ne: 'ne-NP', ar: 'ar-EG', de: 'de-DE', fr: 'fr-FR', es: 'es-ES', it: 'it-IT',
    pt: 'pt-BR', ru: 'ru-RU', zh: 'zh-CN', ja: 'ja-JP', ko: 'ko-KR',
  };
  return map[c] || (c ? `${c}-${c.toUpperCase()}` : 'en-US');
}

function findVoice(voiceURI: string | null | undefined): SpeechSynthesisVoice | null {
  if (!voiceURI || typeof window === 'undefined' || !window.speechSynthesis) return null;
  const voices = window.speechSynthesis.getVoices();
  return voices.find((v) => v.voiceURI === voiceURI || v.name === voiceURI) ?? null;
}

const MAX_SENTENCES = 50;
const SENTENCE_CHARS = 200;

interface PlayItem {
  text: string;
  lang: string;
  useBrowser: boolean;
}

export function useBrowserTTS() {
  const [speaking, setSpeaking] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const cancelRequestedRef = useRef(false);
  const abortControllerRef = useRef<AbortController | null>(null);
  const synth = typeof window !== 'undefined' ? window.speechSynthesis : null;
  const audioContextRef = useRef<AudioContext | null>(null);

  const stop = useCallback(() => {
    cancelRequestedRef.current = true;
    try {
      abortControllerRef.current?.abort();
    } catch {}
    abortControllerRef.current = null;
    if (synth) synth.cancel();
    try {
      audioContextRef.current?.close();
    } catch {}
    audioContextRef.current = null;
    setSpeaking(false);
    setProgress(0);
  }, [synth]);

  const pause = useCallback(() => {
    cancelRequestedRef.current = true;
    try {
      abortControllerRef.current?.abort();
    } catch {}
    abortControllerRef.current = null;
    if (synth) synth.cancel();
    try {
      audioContextRef.current?.close();
    } catch {}
    audioContextRef.current = null;
    setSpeaking(false);
  }, [synth]);

  const play = useCallback(
    async (text: string, options: BrowserPlayOptions) => {
      const raw = (text || '').trim();
      if (!raw) {
        setError(null);
        return;
      }
      if (!synth && !options.description) {
        setError('Speech not supported and no Indic fallback');
        return;
      }

      cancelRequestedRef.current = false;
      abortControllerRef.current = new AbortController();
      const userSignal = abortControllerRef.current.signal;
      setError(null);
      setSpeaking(true);
      setProgress(0);

      await ensureVoicesLoaded();

      let sentences: string[];
      try {
        if (options.mode === 'read_in_lang' && options.targetLang && !options.skipTranslation) {
          const detectedFrom = detectLanguageScript(raw).split('-')[0]?.toLowerCase() || 'en';
          const target = options.targetLang.split('-')[0]?.toLowerCase() || options.targetLang;
          const textToSpeak =
            detectedFrom === target
              ? raw
              : await translateText(raw, detectedFrom, options.targetLang);
          sentences = splitSentences(textToSpeak, SENTENCE_CHARS).slice(0, MAX_SENTENCES);
        } else {
          sentences = splitSentences(raw, SENTENCE_CHARS).slice(0, MAX_SENTENCES);
        }
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Translation failed');
        setSpeaking(false);
        return;
      }

      if (sentences.length === 0) {
        setSpeaking(false);
        setProgress(100);
        return;
      }

      const description = options.description ?? TTS_DEFAULT_DESCRIPTION;
      const speakerId = options.speakerId;
      const rate = Math.max(0.5, Math.min(2, options.rate ?? 1));
      const pitch = Math.max(0, Math.min(2, options.pitch ?? 1));
      const volume = Math.max(0, Math.min(1, options.volume ?? 1));
      const preferredVoice = findVoice(options.voiceURI ?? null);

      const items: PlayItem[] = [];
      const readInLang = options.mode === 'read_in_lang' && options.targetLang ? toBCP47(options.targetLang) : null;
      const serverHasLang = (lang: string) => {
        const list = options.serverSupportedLangs;
        if (!list || list.length === 0) return false;
        const primary = (lang || '').split('-')[0].toLowerCase();
        return list.includes(primary);
      };

      for (const sentence of sentences) {
        const segments = segmentByLanguage(sentence);
        for (const seg of segments) {
          if (!seg.text.trim()) continue;
          const lang = readInLang ?? seg.lang;
          const useBrowser = !!synth && hasVoice(lang);
          const useServer = !useBrowser && serverHasLang(lang);
          items.push({
            text: seg.text,
            lang,
            useBrowser: useBrowser || !useServer,
          });
        }
      }

      if (items.length === 0) {
        setSpeaking(false);
        setProgress(100);
        return;
      }

      const total = items.length;
      let done = 0;

      const playBuffer = async (buffer: ArrayBuffer, ctx: AudioContext): Promise<void> => {
        if (cancelRequestedRef.current) return;
        let decoded: AudioBuffer;
        try {
          decoded = await ctx.decodeAudioData(buffer.slice(0));
        } catch (decodeErr) {
          throw new Error(`Audio decode failed: ${decodeErr instanceof Error ? decodeErr.message : 'invalid WAV'}`);
        }
        if (cancelRequestedRef.current) return;
        if (ctx.state === 'suspended') {
          await ctx.resume();
        }
        if (cancelRequestedRef.current) return;
        await new Promise<void>((resolve, reject) => {
          const src = ctx.createBufferSource();
          src.buffer = decoded;
          src.connect(ctx.destination);
          src.onended = () => {
            done++;
            setProgress(total > 0 ? Math.round((done / total) * 100) : 100);
            if (cancelRequestedRef.current) {
              resolve();
              return;
            }
            resolve();
          };
          src.onerror = () => reject(new Error('Playback failed'));
          src.start(0);
        });
      };

      const playNext = async (index: number): Promise<void> => {
        if (cancelRequestedRef.current || index >= total) {
          setProgress(100);
          setSpeaking(false);
          if (index >= total && !cancelRequestedRef.current) options.onSectionComplete?.();
          try {
            audioContextRef.current?.close();
          } catch {}
          audioContextRef.current = null;
          return;
        }

        const item = items[index];

        if (item.useBrowser && synth) {
          const voiceForLang = preferredVoice ?? (() => {
            const voices = window.speechSynthesis.getVoices();
            const primary = item.lang.split('-')[0];
            return voices.find((v) => (v.lang || '').toLowerCase().startsWith(primary)) ?? null;
          })();
          await new Promise<void>((resolve) => {
            const u = new SpeechSynthesisUtterance(item.text);
            u.lang = item.lang;
            u.rate = rate;
            u.pitch = pitch;
            u.volume = volume;
            if (voiceForLang) u.voice = voiceForLang;
            u.onend = () => {
              done++;
              setProgress(total > 0 ? Math.round((done / total) * 100) : 100);
              if (cancelRequestedRef.current) {
                setSpeaking(false);
                resolve();
                return;
              }
              playNext(index + 1).then(resolve);
            };
            u.onerror = () => {
              done++;
              setProgress(total > 0 ? Math.round((done / total) * 100) : 100);
              playNext(index + 1).then(resolve);
            };
            synth.speak(u);
          });
        } else {
          try {
            const wav = await synthesizeChunk(item.text, {
              description,
              speakerId,
              lang: item.lang?.split('-')[0]?.toLowerCase() || undefined,
              signal: userSignal,
            });
            if (cancelRequestedRef.current) {
              setSpeaking(false);
              return;
            }
            const ctx = audioContextRef.current ?? new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
            if (!audioContextRef.current) audioContextRef.current = ctx;
            if (ctx.state === 'suspended') await ctx.resume();
            await playBuffer(wav, ctx);
            if (cancelRequestedRef.current) {
              setSpeaking(false);
              return;
            }
            await playNext(index + 1);
          } catch (e) {
            if (!cancelRequestedRef.current) {
              const msg = e instanceof Error ? e.message : 'Server TTS failed';
              if (String(msg).toLowerCase().includes('abort')) {
                setSpeaking(false);
              } else {
                setError(msg);
              }
            }
            setSpeaking(false);
            setProgress(100);
          }
        }
      };

      try {
        await playNext(0);
      } finally {
        try {
          if (audioContextRef.current?.state !== 'closed') audioContextRef.current?.close();
        } catch {}
        audioContextRef.current = null;
        if (!cancelRequestedRef.current) setSpeaking(false);
      }
    },
    [synth]
  );

  useEffect(() => {
    if (!synth) return;
    const onEnd = () => setSpeaking(false);
    synth.addEventListener('end', onEnd);
    return () => synth.removeEventListener('end', onEnd);
  }, [synth]);

  const preloadFirstChunk = useCallback((_text: string, _options: unknown) => {
    // No-op for hybrid; preload not used for browser-first flow
  }, []);

  return { play, pause, stop, speaking, progress, error, preloadFirstChunk };
}
