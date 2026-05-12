/**
 * Piper TTS server: Mode 1 (read as written + lang detect) and Mode 2 (read in selected language + translate).
 * Calls backend API, queues WAV chunks, plays via AudioContext.
 */

import { useState, useCallback, useRef } from 'react';
import { detectLanguage, synthesizeChunk, synthesizeBatch } from '../services/ttsApi';
import { splitSentences } from '../utils/sentenceSplit';
import { segmentByLanguage, detectLanguage as detectLanguageScript } from '../utils/detectLanguage';
import { translateText } from '../utils/translate';
import { getBookChunks, getBookChunksTranslated, preTranslateSectionToLanguage } from '../utils/bookChunks';
import { TTS_DEFAULT_DESCRIPTION } from '../config/tts';

/** Chunks per batch request; prefetch next batch while playing. Server does batch inference (faster). */
const TTS_BATCH_SIZE = 6;

/** Max section caches to keep (LRU); each section = one chapter's worth of WAVs. */
const SECTION_CACHE_MAX = 2;

export type TTSMode = 'read_as_written' | 'read_in_lang';

export interface PlayOptions {
  mode: TTSMode;
  targetLang?: string;
  bookLanguage?: string;
  skipTranslation?: boolean;
  description?: string;
  /** Piper/server: speaker ID (optional). */
  speakerId?: string;
  /** Piper/server: style/emotion (expressive, calm, neutral, warm, narrative) – applied as gain when rate is set. */
  style?: string;
  /** Playback speed 0.5–2. Same for all languages when set. */
  rate?: number;
  /** When set, use pre-chunked section from DB (built at upload) if available. */
  bookId?: string;
  sectionHref?: string;
  /** Called when "Read in" translation failed (e.g. rate limit); we play in original language. */
  onTranslationUnavailable?: () => void;
  /** Called when pre-translating current section so playback uses exact text (e.g. show "Preparing Malayalam…"). */
  onPreTranslating?: (active: boolean) => void;
  /** Called when this section finishes playing naturally (not on stop/pause). Use to auto-advance to next chapter. */
  onSectionComplete?: () => void;
}

/** Per-section limit so long chapters are not truncated; ~80 chars per chunk → 500 ≈ 40k chars per section */
const MAX_CHUNKS_PER_PLAY = 500;

/** Chunk with optional per-segment language (for Read as written). */
export interface TTSChunk {
  text: string;
  lang?: string;
}

interface CachedChunk {
  firstChunkText: string;
  description: string;
  speakerId?: string;
  lang?: string;
  style?: string;
  rate?: number;
  buffer: ArrayBuffer;
}

function simpleHash(str: string): string {
  let h = 0;
  const s = (str || '').slice(0, 500);
  for (let i = 0; i < s.length; i++) h = ((h << 5) - h + s.charCodeAt(i)) | 0;
  return String(h);
}

function getSectionKey(options: PlayOptions, rawText: string): string {
  if (options.bookId && options.sectionHref) return `${options.bookId}|${options.sectionHref}`;
  return `raw|${simpleHash(rawText)}`;
}

function cacheKey(sectionKey: string, speakerId: string, lang: string, style: string, rate?: number): string {
  const r = rate != null && rate > 0 ? String(rate) : '1';
  return `${sectionKey}|${speakerId ?? ''}|${lang ?? ''}|${style ?? ''}|${r}`;
}

/** Section cache: key = sectionKey|speakerId|lang -> chunkMap, LRU. */
const sectionCache = new Map<string, { chunkMap: Map<number, ArrayBuffer>; lastUsed: number }>();

function evictSectionCacheIfNeeded(): void {
  if (sectionCache.size < SECTION_CACHE_MAX) return;
  let oldestKey: string | null = null;
  let oldest = Infinity;
  for (const [k, v] of sectionCache) {
    if (v.lastUsed < oldest) {
      oldest = v.lastUsed;
      oldestKey = k;
    }
  }
  if (oldestKey != null) sectionCache.delete(oldestKey);
}

function getFromSectionCache(sectionKey: string, speakerId: string, lang: string, style: string, chunkIndex: number, rate?: number): ArrayBuffer | null {
  const key = cacheKey(sectionKey, speakerId, lang, style, rate);
  const entry = sectionCache.get(key);
  if (!entry) return null;
  entry.lastUsed = Date.now();
  return entry.chunkMap.get(chunkIndex) ?? null;
}

function putBatchInSectionCache(sectionKey: string, speakerId: string, lang: string, style: string, startIndex: number, buffers: ArrayBuffer[], rate?: number): void {
  evictSectionCacheIfNeeded();
  const key = cacheKey(sectionKey, speakerId, lang, style, rate);
  let entry = sectionCache.get(key);
  if (!entry) {
    entry = { chunkMap: new Map(), lastUsed: Date.now() };
    sectionCache.set(key, entry);
  }
  buffers.forEach((b, j) => entry!.chunkMap.set(startIndex + j, b));
  entry!.lastUsed = Date.now();
}

/** For "As written": sectionKey -> chunkIndex -> detected lang (so cache lookups use correct lang per chunk). */
function useSectionChunkLangs() {
  const ref = useRef<Map<string, Map<number, string>>>(new Map());
  const get = useCallback((sectionKey: string, chunkIndex: number): string | undefined => {
    return ref.current.get(sectionKey)?.get(chunkIndex);
  }, []);
  const setBatch = useCallback((sectionKey: string, startIndex: number, lang: string, count: number) => {
    let map = ref.current.get(sectionKey);
    if (!map) {
      map = new Map();
      ref.current.set(sectionKey, map);
    }
    for (let j = 0; j < count; j++) map.set(startIndex + j, lang);
  }, []);
  const ensureSection = useCallback((sectionKey: string) => {
    if (!ref.current.has(sectionKey)) ref.current.set(sectionKey, new Map());
  }, []);
  return { get, setBatch, ensureSection, ref };
}

export function useIndicTTS() {
  const [speaking, setSpeaking] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef(false);
  const sectionChunkLangs = useSectionChunkLangs();
  const audioContextRef = useRef<AudioContext | null>(null);
  /** Stop current chunk immediately when user clicks Pause/Stop. */
  const currentSourceRef = useRef<AudioBufferSourceNode | null>(null);
  const preloadCacheRef = useRef<CachedChunk | null>(null);
  const preloadInFlightRef = useRef(false);
  /** When preload is in flight, play() can await this to avoid a duplicate request for chunk 0. */
  const preloadPromiseRef = useRef<Promise<CachedChunk | null> | null>(null);

  const stop = useCallback(() => {
    abortRef.current = true;
    try {
      currentSourceRef.current?.stop(0);
    } catch (_) {}
    currentSourceRef.current = null;
    try {
      audioContextRef.current?.close();
    } catch (_) {}
    audioContextRef.current = null;
    setSpeaking(false);
    setProgress(0);
  }, []);

  const pause = useCallback(() => {
    abortRef.current = true;
    try {
      currentSourceRef.current?.stop(0);
    } catch (_) {}
    currentSourceRef.current = null;
    try {
      audioContextRef.current?.close();
    } catch (_) {}
    audioContextRef.current = null;
    setSpeaking(false);
  }, []);

  const getChunksForText = useCallback(async (raw: string, options: PlayOptions): Promise<TTSChunk[]> => {
    // Read in [language]: use pre-translated chunks so speed and words are correct (no live translation skip/speed issues)
    if (options.mode === 'read_in_lang' && options.targetLang && options.bookId && options.sectionHref) {
      let cached = await getBookChunksTranslated(options.bookId, options.sectionHref, options.targetLang);
      if (!cached?.length) {
        // Pre-translate this section first so playback is exact (fixes "very fast / doesn't speak all words")
        const source = (options.bookLanguage || 'en').split('-')[0].toLowerCase();
        const target = options.targetLang.split('-')[0].toLowerCase();
        if (source !== target) {
          options.onPreTranslating?.(true);
          try {
            await preTranslateSectionToLanguage(options.bookId, options.sectionHref, options.targetLang, options.bookLanguage);
            cached = await getBookChunksTranslated(options.bookId, options.sectionHref, options.targetLang);
          } finally {
            options.onPreTranslating?.(false);
          }
        }
      }
      if (cached && cached.length > 0) {
        return cached.slice(0, MAX_CHUNKS_PER_PLAY).map((text) => ({ text }));
      }
    }
    // Read in [language]: fallback only if no chunks in DB (e.g. not an EPUB) – detect, translate, then chunk
    if (options.mode === 'read_in_lang' && options.targetLang && !options.skipTranslation) {
      const detectedFrom = detectLanguageScript(raw).split('-')[0]?.toLowerCase() || 'en';
      const target = options.targetLang.split('-')[0]?.toLowerCase() || options.targetLang;
      let textToSpeak: string;
      if (detectedFrom === target) {
        textToSpeak = raw;
      } else {
        try {
          textToSpeak = await translateText(raw, detectedFrom, options.targetLang);
        } catch {
          // Translation failed (e.g. rate limit); play in original language so audiobook still works
          options.onTranslationUnavailable?.();
          const sentences = splitSentences(raw, 80).slice(0, MAX_CHUNKS_PER_PLAY);
          return sentences.map((text) => ({ text, lang: detectedFrom }));
        }
      }
      const sentences = splitSentences(textToSpeak, 80).slice(0, MAX_CHUNKS_PER_PLAY);
      return sentences.map((text) => ({ text }));
    }
    // Read as written: segment by script/language so each part is read in its own language
    const segments = segmentByLanguage(raw);
    if (segments.length > 0) {
      const chunks: TTSChunk[] = [];
      for (const seg of segments) {
        if (!seg.text.trim()) continue;
        const iso = seg.lang.split('-')[0]?.toLowerCase() || 'en';
        chunks.push({ text: seg.text.trim(), lang: iso });
      }
      if (chunks.length > 0) return chunks.slice(0, MAX_CHUNKS_PER_PLAY);
    }
    // Fallback: sentence split with single detected lang (no stored chunks)
    const sentences = splitSentences(raw, 80).slice(0, MAX_CHUNKS_PER_PLAY);
    return sentences.map((text) => ({ text }));
  }, []);

  const preloadFirstChunk = useCallback((text: string, options: PlayOptions) => {
    const raw = (text || '').trim();
    if (!raw) return;
    if (preloadInFlightRef.current) return;
    preloadInFlightRef.current = true;
    const description = options.description ?? TTS_DEFAULT_DESCRIPTION;
    const speakerId = options.speakerId;
    const style = options.style;
    const promise: Promise<CachedChunk | null> = getChunksForText(raw, options)
      .then((chunks) => {
        if (chunks.length === 0) return null;
        const first = chunks[0];
        const firstText = first.text;
        const lang = first.lang ?? (options.mode === 'read_in_lang' ? options.targetLang : undefined) ?? 'en';
        return synthesizeChunk(firstText, { description, speakerId, lang, style, rate: options.rate }).then((buffer) => ({
          firstChunkText: firstText,
          description,
          speakerId,
          lang,
          style,
          rate: options.rate,
          buffer,
        }));
      })
      .catch(() => null)
      .finally(() => {
        preloadInFlightRef.current = false;
      });
    preloadPromiseRef.current = promise;
    promise.then((cached) => {
      if (cached) preloadCacheRef.current = cached;
    });
  }, [getChunksForText]);

  /** Pre-synthesize the rest of the section in the background and cache. Call after preloadFirstChunk (e.g. 1s delay). */
  const preloadSectionInBackground = useCallback((text: string, options: PlayOptions) => {
    const raw = (text || '').trim();
    if (!raw) return;
    const description = options.description ?? TTS_DEFAULT_DESCRIPTION;
    const speakerId = options.speakerId;
    const sectionKey = getSectionKey(options, raw);
    const style = options.style;
    const defaultLang = options.mode === 'read_in_lang' ? (options.targetLang || 'en') : undefined;
    getChunksForText(raw, options).then((chunks) => {
      if (chunks.length <= 1) return;
      const run = (start: number) => {
        if (start >= chunks.length) return;
        const slice = chunks.slice(start, start + TTS_BATCH_SIZE);
        const sameLang = slice.every((c) => (c.lang ?? defaultLang) === (slice[0].lang ?? defaultLang));
        if (sameLang && slice.length > 0) {
          const lang = slice[0].lang ?? defaultLang ?? 'en';
          synthesizeBatch(slice.map((c) => ({ text: c.text, description, speakerId })), { lang, style, rate: options.rate })
            .then((buffers) => {
              putBatchInSectionCache(sectionKey, speakerId ?? '', lang, style ?? '', start, buffers, options.rate);
              run(start + buffers.length);
            })
            .catch(() => {});
        } else {
          Promise.all(
            slice.map((c, i) =>
              synthesizeChunk(c.text, {
                description,
                speakerId,
                lang: c.lang ?? defaultLang ?? 'en',
                style,
                rate: options.rate,
              }).then((buf) => ({ i: start + i, buf }))
            )
          ).then((results) => {
            results.forEach(({ i, buf }) => {
              const chunk = chunks[i];
              const lang = chunk?.lang ?? defaultLang ?? 'en';
              putBatchInSectionCache(sectionKey, speakerId ?? '', lang, style ?? '', i, [buf], options.rate);
            });
            run(start + slice.length);
          }).catch(() => {});
        }
      };
      run(1);
    }).catch(() => {});
  }, [getChunksForText]);

  const play = useCallback(
    async (text: string, options: PlayOptions) => {
      const raw = (text || '').trim();
      if (!raw) return;
      setError(null);
      setSpeaking(true);
      setProgress(0);
      abortRef.current = false;

      const description = options.description ?? TTS_DEFAULT_DESCRIPTION;
      const speakerId = options.speakerId;
      let chunks: TTSChunk[] = [];
      try {
        chunks = await getChunksForText(raw, options);
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Translation failed');
        setSpeaking(false);
        return;
      }

      if (chunks.length === 0) {
        setSpeaking(false);
        setProgress(100);
        return;
      }

      // Read in: one language for all. Read as written: per-chunk lang from segmentByLanguage.
      const ttsLang =
        options.mode === 'read_in_lang' ? (options.targetLang || 'en') : (chunks[0]?.lang ?? 'en');

      const total = chunks.length;
      const ttsStyle = options.style ?? '';
      const sectionKey = getSectionKey(options, raw);
      sectionChunkLangs.ensureSection(sectionKey);
      const ctx = new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
      audioContextRef.current = ctx;
      if (ctx.state === 'suspended') {
        await ctx.resume();
      }

      const playBuffer = async (buffer: ArrayBuffer, index: number): Promise<void> => {
        if (abortRef.current) return;
        let decoded: AudioBuffer;
        try {
          decoded = await ctx.decodeAudioData(buffer.slice(0));
        } catch (decodeErr) {
          throw new Error(`Audio decode failed: ${decodeErr instanceof Error ? decodeErr.message : 'invalid WAV'}`);
        }
        if (abortRef.current) return;
        if (ctx.state === 'suspended') {
          await ctx.resume();
        }
        if (abortRef.current) return;
        await new Promise<void>((resolve, reject) => {
          const src = ctx.createBufferSource();
          src.buffer = decoded;
          src.connect(ctx.destination);
          currentSourceRef.current = src;
          src.onended = () => {
            currentSourceRef.current = null;
            const pct = total > 0 ? Math.round(((index + 1) / total) * 100) : 100;
            setProgress(pct);
            resolve();
          };
          src.onerror = () => {
            currentSourceRef.current = null;
            reject(new Error('Playback failed'));
          };
          src.start(0);
        });
      };

      const ttsRate = options.rate ?? 1;
      const sameCache = (c: CachedChunk) =>
        (c.speakerId ?? '') === (speakerId ?? '') && (c.lang ?? '') === (ttsLang ?? '') && (c.style ?? '') === (ttsStyle ?? '') && (c.rate ?? 1) === ttsRate;

      // Read in: always one language. Read as written: per-chunk lang from segmentation.
      const getLangForChunk = (chunkIndex: number): string =>
        options.mode === 'read_in_lang' ? (ttsLang ?? 'en') : (chunks[chunkIndex]?.lang ?? sectionChunkLangs.get(sectionKey, chunkIndex) ?? ttsLang ?? 'en');

      const fetchBatch = async (start: number): Promise<ArrayBuffer[]> => {
        const end = Math.min(start + TTS_BATCH_SIZE, total);
        const slice = chunks.slice(start, end);
        if (slice.length === 0) return [];
        const sameLang = slice.every((c) => (c.lang ?? ttsLang) === (slice[0].lang ?? ttsLang));
        if (sameLang && slice.length > 0) {
          const langForBatch = slice[0].lang ?? ttsLang;
          const fromCache: ArrayBuffer[] = [];
          let allCached = true;
          for (let i = start; i < end; i++) {
            const buf = getFromSectionCache(sectionKey, speakerId ?? '', langForBatch, ttsStyle, i, ttsRate);
            if (buf) fromCache.push(buf);
            else allCached = false;
          }
          if (allCached && fromCache.length === end - start) return fromCache;
          const buffers = await synthesizeBatch(
            slice.map((c) => ({ text: c.text, description, speakerId })),
            { lang: langForBatch, style: options.style, rate: options.rate }
          );
          putBatchInSectionCache(sectionKey, speakerId ?? '', langForBatch, ttsStyle, start, buffers, ttsRate);
          return buffers;
        }
        const buffers: ArrayBuffer[] = [];
        for (let i = start; i < end; i++) {
          const c = chunks[i];
          const lang = c?.lang ?? ttsLang;
          const buf = getFromSectionCache(sectionKey, speakerId ?? '', lang, ttsStyle, i, ttsRate);
          if (buf) {
            buffers.push(buf);
          } else {
            const wav = await synthesizeChunk(c!.text, { description, speakerId, lang, style: options.style, rate: options.rate });
            buffers.push(wav);
            putBatchInSectionCache(sectionKey, speakerId ?? '', lang, ttsStyle, i, [wav], ttsRate);
          }
        }
        return buffers;
      };

      try {
        let batchStart = 0;

        // First chunk: use preload cache when it matches (text, description, speaker, lang).
        if (batchStart < total) {
          const cached = preloadCacheRef.current;
          if (cached && chunks[0].text === cached.firstChunkText && cached.description === description && sameCache(cached)) {
            preloadCacheRef.current = null;
            preloadPromiseRef.current = null;
            if (options.mode === 'read_as_written' && cached.lang) sectionChunkLangs.setBatch(sectionKey, 0, cached.lang, 1);
            await playBuffer(cached.buffer, 0);
            batchStart = 1;
          } else if (preloadPromiseRef.current) {
            const preloadResult = await preloadPromiseRef.current;
            preloadPromiseRef.current = null;
            if (preloadResult && preloadResult.firstChunkText === chunks[0].text && preloadResult.description === description && sameCache(preloadResult)) {
              preloadCacheRef.current = null;
              if (options.mode === 'read_as_written' && preloadResult.lang) sectionChunkLangs.setBatch(sectionKey, 0, preloadResult.lang, 1);
              await playBuffer(preloadResult.buffer, 0);
              batchStart = 1;
            }
          }
        }

        // Play any consecutive cached chunks (instant if pre-synthesized in background).
        while (batchStart < total && !abortRef.current) {
          const chunkLang = getLangForChunk(batchStart);
          if (chunkLang === undefined) break;
          const buf = getFromSectionCache(sectionKey, speakerId ?? '', chunkLang, ttsStyle, batchStart, ttsRate);
          if (!buf) break;
          await playBuffer(buf, batchStart);
          batchStart++;
        }

        // Prefetch next batch while playing current batch for seamless playback.
        let nextBatchPromise: Promise<ArrayBuffer[]> | null = batchStart < total ? fetchBatch(batchStart) : null;
        while (batchStart < chunks.length && !abortRef.current) {
          let buffers: ArrayBuffer[];
          try {
            buffers = nextBatchPromise ? await nextBatchPromise : [];
            nextBatchPromise = null;
          } catch (fetchErr) {
            if (!abortRef.current) setError(fetchErr instanceof Error ? fetchErr.message : 'TTS batch failed');
            break;
          }
          const nextStart = batchStart + buffers.length;
          if (nextStart < total) nextBatchPromise = fetchBatch(nextStart);
          for (let j = 0; j < buffers.length && !abortRef.current; j++) {
            const idx = batchStart + j;
            try {
              await playBuffer(buffers[j], idx);
            } catch (playErr) {
              if (!abortRef.current) setError(playErr instanceof Error ? playErr.message : 'Playback failed');
              setProgress(total > 0 ? Math.round(((idx + 1) / total) * 100) : 100);
            }
          }
          batchStart = nextStart;
        }
      } catch (e) {
        if (!abortRef.current) {
          setError(e instanceof Error ? e.message : 'TTS failed');
        }
      } finally {
        try {
          if (ctx.state !== 'closed') ctx.close();
        } catch (_) {
          // Ignore InvalidStateError if already closed (e.g. after stop())
        }
        audioContextRef.current = null;
        setSpeaking(false);
        setProgress(100);
        if (!abortRef.current) options.onSectionComplete?.();
      }
    },
    [getChunksForText]
  );

  return { play, pause, stop, speaking, progress, error, setError, preloadFirstChunk, preloadSectionInBackground };
}
