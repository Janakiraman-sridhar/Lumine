/**
 * Audiobook bar: Fast (browser) or Piper TTS server.
 * Fast = Web Speech API, starts immediately. Piper = lightweight server, Hindi + English.
 */

import { useState, useCallback, useEffect, useMemo, useRef } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Play, Pause, Square, SkipForward, X } from 'lucide-react';
import { useIndicTTS } from '../hooks/useIndicTTS';
import { db } from '../stores/db';
import { useBrowserTTS } from '../hooks/useBrowserTTS';
import {
  TTS_ENGINES,
  getStoredTtsEngine,
  setStoredTtsEngine,
  type TTSEngineId,
} from '../constants/ttsEngine';
import {
  TTS_LANGUAGE_LABELS,
  getStoredTtsLanguage,
  setStoredTtsLanguage,
  getStoredTtsMode,
  setStoredTtsMode,
} from '../constants/ttsLanguages';
import {
  TTS_EMOTION_PRESETS,
  getStoredTtsEmotionId,
  setStoredTtsEmotionId,
  getDescriptionForEmotionId,
  getSpeakerIdForEmotionId,
  getRatePitchForEmotionId,
} from '../constants/ttsEmotion';
import { ensureVoicesLoaded } from '../utils/voiceSupport';
import { ttsHealth, fetchTtsLanguages, fetchTranslateLanguages, TRANSLATE_LANGUAGES_FALLBACK, synthesizeChunk } from '../services/ttsApi';
import { preTranslateBookToLanguage } from '../utils/bookChunks';
import styles from './AudioBookPlayer.module.css';

const TTS_SPEED_KEY = 'lumine_reader_tts_speed';
const TTS_VOICE_KEY = 'lumine_reader_tts_voice';

function getStoredTtsSpeed(): number {
  try {
    const v = localStorage.getItem(TTS_SPEED_KEY);
    const n = Number(v);
    if (Number.isFinite(n) && n >= 0.5 && n <= 2) return n;
  } catch {}
  return 1;
}

function setStoredTtsSpeed(rate: number): void {
  try {
    localStorage.setItem(TTS_SPEED_KEY, String(rate));
  } catch {}
}

function getStoredTtsVoice(): string {
  try {
    return localStorage.getItem(TTS_VOICE_KEY) ?? '';
  } catch {}
  return '';
}

function setStoredTtsVoice(voiceURI: string): void {
  try {
    localStorage.setItem(TTS_VOICE_KEY, voiceURI);
  } catch {}
}

interface TocItem {
  label: string;
  href: string;
}

interface AudioBookPlayerProps {
  variant?: 'bar' | 'panel';
  text: string;
  bookId?: string;
  sectionHref?: string;
  chapterTitle?: string;
  barBg?: string;
  chapters?: TocItem[];
  currentChapterLabel?: string;
  onChapterChange?: (href: string) => void;
  onNextChapter?: () => void;
  bookLanguage?: string;
  skipTranslation?: boolean;
  getTextToSpeak?: () => string;
  /** Panel only: audiobook on/off and callbacks */
  audiobookEnabled?: boolean;
  onAudiobookToggle?: (enabled: boolean) => void;
  onSkipTranslateToggle?: (enabled: boolean) => void;
  onClosePanel?: () => void;
}

export const TTS_SPEEDS = [0.75, 1, 1.25, 1.5, 2] as const;

export default function AudioBookPlayer({
  variant = 'bar',
  text,
  bookId,
  sectionHref,
  chapters = [],
  currentChapterLabel = '',
  onChapterChange,
  onNextChapter,
  bookLanguage,
  skipTranslation = false,
  getTextToSpeak,
  barBg,
  audiobookEnabled,
  onAudiobookToggle,
  onSkipTranslateToggle,
  onClosePanel,
}: AudioBookPlayerProps) {
  const [engine, setEngine] = useState<TTSEngineId>(getStoredTtsEngine);
  const [mode, setMode] = useState<'read_as_written' | 'read_in_lang'>(getStoredTtsMode);
  const [language, setLanguage] = useState(getStoredTtsLanguage);
  const [serverLanguages, setServerLanguages] = useState<string[]>([]);
  const [translateLanguages, setTranslateLanguages] = useState<string[]>(() => TRANSLATE_LANGUAGES_FALLBACK);
  const [emotionId, setEmotionId] = useState(getStoredTtsEmotionId);
  const [speed, setSpeed] = useState(getStoredTtsSpeed);
  const [voiceURI, setVoiceURI] = useState(getStoredTtsVoice);
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [translationFallbackMessage, setTranslationFallbackMessage] = useState<string | null>(null);
  const [preTranslating, setPreTranslating] = useState(false);
  const [continueToNextChapter, setContinueToNextChapter] = useState(false);
  const autoPlayNextRef = useRef(false);
  const startedPreTranslateRef = useRef<Set<string>>(new Set());
  const indic = useIndicTTS();
  const { setError: setIndicError, preloadSectionInBackground } = indic;
  const browser = useBrowserTTS();

  const speaking = engine === 'browser' ? browser.speaking : indic.speaking;
  const progress = engine === 'browser' ? browser.progress : indic.progress;
  const error = engine === 'browser' ? browser.error : indic.error;
  const play = engine === 'browser' ? browser.play : indic.play;
  const pause = engine === 'browser' ? browser.pause : indic.pause;
  const stop = useCallback(() => {
    indic.stop();
    browser.stop();
  }, [indic, browser]);
  const preloadFirstChunk = engine === 'indic-parler' ? indic.preloadFirstChunk : browser.preloadFirstChunk;

  useEffect(() => {
    setStoredTtsEngine(engine);
  }, [engine]);
  useEffect(() => {
    setStoredTtsMode(mode);
  }, [mode]);

  // As soon as user selects "Read in [language]" for this book, start pre-translating in the background (chunks already built on upload)
  useEffect(() => {
    if (mode !== 'read_in_lang' || !bookId || !language) return;
    const targetLang = language.split('-')[0].toLowerCase();
    const sourceLang = (bookLanguage || 'en').split('-')[0].toLowerCase();
    if (targetLang === sourceLang) return;
    const key = `${bookId}:${targetLang}`;
    if (startedPreTranslateRef.current.has(key)) return;
    startedPreTranslateRef.current.add(key);
    preTranslateBookToLanguage(bookId, targetLang, sourceLang).catch((err) =>
      console.warn('[AudioBookPlayer] Auto pre-translate failed:', err)
    );
  }, [mode, bookId, language, bookLanguage]);
  useEffect(() => {
    setStoredTtsLanguage(language);
  }, [language]);
  useEffect(() => {
    setStoredTtsEmotionId(emotionId);
  }, [emotionId]);
  useEffect(() => {
    setStoredTtsSpeed(speed);
  }, [speed]);
  useEffect(() => {
    setStoredTtsVoice(voiceURI);
  }, [voiceURI]);

  useEffect(() => {
    if (engine !== 'browser') return;
    ensureVoicesLoaded().then(setVoices);
  }, [engine]);

  // Load TTS and translate languages as soon as the player is shown (don't wait for Play or engine switch)
  useEffect(() => {
    let cancelled = false;
    const fetchTts = () =>
      fetchTtsLanguages().then(
        (codes) => {
          if (!cancelled && codes.length > 0) setServerLanguages(codes);
        },
        () => {}
      );
    fetchTranslateLanguages().then(
      (codes) => { if (!cancelled) setTranslateLanguages(codes.length > 0 ? codes : TRANSLATE_LANGUAGES_FALLBACK); },
      () => { if (!cancelled) setTranslateLanguages(TRANSLATE_LANGUAGES_FALLBACK); }
    );
    fetchTts();
    // Retry if server was still loading TTS (first request can trigger voice load and take 30s+)
    const t1 = setTimeout(fetchTts, 3000);
    const t2 = setTimeout(fetchTts, 8000);
    const t3 = setTimeout(fetchTts, 18000);
    return () => {
      cancelled = true;
      clearTimeout(t1);
      clearTimeout(t2);
      clearTimeout(t3);
    };
  }, []);

  useEffect(() => {
    if (engine !== 'indic-parler') return;
    fetchTtsLanguages()
      .then((codes) => setServerLanguages((prev) => (codes.length > 0 ? codes : prev)))
      .catch(() => {});
  }, [engine]);

  // Warm Piper on first use so first Play is faster (server loads TTS on first request)
  const piperWarmedRef = useRef(false);
  useEffect(() => {
    if (engine !== 'indic-parler') return;
    if (piperWarmedRef.current) return;
    const t = setTimeout(() => {
      ttsHealth()
        .then((ok) => {
          if (!ok) return;
          piperWarmedRef.current = true;
          synthesizeChunk('.', { lang: 'en' }).catch(() => {});
        })
        .catch(() => {});
    }, 800);
    return () => clearTimeout(t);
  }, [engine]);

  useEffect(() => {
    if (engine !== 'indic-parler' || serverLanguages.length === 0) return;
    if (!serverLanguages.includes(language)) setLanguage(serverLanguages[0] ?? 'en');
  }, [engine, serverLanguages, language]);

  const playOptions = useMemo(() => {
    const emotionRatePitch = getRatePitchForEmotionId(emotionId);
    // Browser: apply emotion rate so styles change speed; Piper: use only speed slider so 1x is true 1.0 (server often speaks fast)
    const rate =
      engine === 'indic-parler'
        ? Math.max(0.5, Math.min(2, speed))
        : Math.max(0.5, Math.min(2, speed * emotionRatePitch.rate));
    const pitch = engine === 'browser' ? emotionRatePitch.pitch : 1;
    return {
      mode: (mode === 'read_as_written' ? 'read_as_written' : 'read_in_lang') as 'read_as_written' | 'read_in_lang',
      targetLang: mode === 'read_in_lang' ? language : undefined,
      bookLanguage,
      skipTranslation: mode === 'read_in_lang' ? false : true,
      description: getDescriptionForEmotionId(emotionId),
      speakerId: getSpeakerIdForEmotionId(emotionId),
      style: emotionId,
      bookId,
      sectionHref,
      rate,
      pitch,
      voiceURI: voiceURI || undefined,
      serverSupportedLangs: serverLanguages.length > 0 ? serverLanguages : undefined,
      onTranslationUnavailable: () => {
        setTranslationFallbackMessage('Playing in original language (translation unavailable)');
        setTimeout(() => setTranslationFallbackMessage(null), 6000);
      },
      onPreTranslating: (active) => setPreTranslating(active),
      onSectionComplete: () => {
        if (!continueToNextChapter || chapters.length === 0) return;
        const idx = chapters.findIndex((c) => c.label === currentChapterLabel);
        if (idx < 0 || idx >= chapters.length - 1) return;
        const next = chapters[idx + 1];
        if (next) {
          onChapterChange?.(next.href);
          autoPlayNextRef.current = true;
        }
      },
    };
  }, [mode, language, bookLanguage, skipTranslation, emotionId, bookId, sectionHref, speed, voiceURI, engine, serverLanguages, continueToNextChapter, chapters, currentChapterLabel, onChapterChange]);

  // Only show languages we can translate to; Piper additionally restricted to TTS server voices (same source for both)
  const readInLanguageOptions = useMemo(() => {
    const translatable = translateLanguages;
    const codes =
      engine === 'indic-parler' && serverLanguages.length > 0
        ? serverLanguages.filter((code) => translatable.includes(code))
        : translatable;
    return codes.map((code) => ({
      code,
      label: TTS_LANGUAGE_LABELS[code] ?? code,
    }));
  }, [engine, serverLanguages, translateLanguages]);

  useEffect(() => {
    if (engine !== 'indic-parler') return;
    if (mode === 'read_in_lang') return;
    const raw = (getTextToSpeak ? getTextToSpeak() : text)?.trim() || text?.trim();
    if (!raw || !indic.preloadFirstChunk) return;
    const t1 = setTimeout(() => indic.preloadFirstChunk(raw, playOptions), 80);
    const t2 = preloadSectionInBackground
      ? setTimeout(() => preloadSectionInBackground(raw, playOptions), 500)
      : undefined;
    return () => {
      clearTimeout(t1);
      if (t2 != null) clearTimeout(t2);
    };
  }, [engine, mode, text, playOptions, indic.preloadFirstChunk, preloadSectionInBackground]);

  const handlePlay = useCallback(async () => {
    setTranslationFallbackMessage(null);
    const rawText = (getTextToSpeak ? getTextToSpeak() : text)?.trim() || text?.trim();
    if (!rawText) return;
    if (speaking) {
      pause();
      return;
    }
    if (engine === 'indic-parler') {
      const ok = await ttsHealth();
      if (!ok) {
        setIndicError('TTS server not reachable. Start Piper backend on port 8765 (see START-HERE.md).');
        return;
      }
    }
    play(rawText, playOptions);
  }, [text, getTextToSpeak, speaking, pause, play, playOptions, engine, setIndicError]);

  const effectiveText = getTextToSpeak ? getTextToSpeak() : text;
  const canPlay = Boolean((effectiveText || text)?.trim());

  // When section completes with "Continue to next" on, we navigate; when sectionHref/text update, auto-play next section
  useEffect(() => {
    if (!autoPlayNextRef.current) return;
    const raw = (effectiveText || text)?.trim();
    if (!raw) return;
    autoPlayNextRef.current = false;
    const t = setTimeout(() => handlePlay(), 500);
    return () => clearTimeout(t);
  }, [sectionHref, text, currentChapterLabel, effectiveText, handlePlay]);

  const chapterValue =
    chapters.some((t) => t.label === currentChapterLabel) ? currentChapterLabel : chapters[0]?.label ?? '';

  // TTS coverage: how many sections have pre-chunked text (whole-book check)
  const sectionsWithChunks = useLiveQuery(
    () => (bookId ? db.bookChunks.where('bookId').equals(bookId).count() : 0),
    [bookId]
  );
  const totalSections = chapters.length;
  const coverageLabel =
    bookId != null && totalSections > 0 && sectionsWithChunks != null
      ? `${sectionsWithChunks}/${totalSections} sections`
      : null;

  // Panel variant: slick settings-like UI
  if (variant === 'panel') {
    return (
      <div className={styles.panel}>
        <div className={styles.panelHeaderRow}>
          <span className={styles.panelTitle}>Audiobook</span>
          <div className={styles.panelHeaderRight}>
            {typeof audiobookEnabled === 'boolean' && onAudiobookToggle && (
              <button
                type="button"
                className={`${styles.panelToggle} ${audiobookEnabled ? styles.panelToggleActive : ''}`}
                onClick={() => onAudiobookToggle(!audiobookEnabled)}
              >
                {audiobookEnabled ? 'On' : 'Off'}
              </button>
            )}
            {onClosePanel && (
              <button type="button" className={styles.panelClose} onClick={onClosePanel} aria-label="Close">
                <X size={22} />
              </button>
            )}
          </div>
        </div>
        <div className={styles.panelPlayRow}>
          <button type="button" className={styles.panelIconBtn} onClick={stop} disabled={!speaking} title="Stop">
            <Square size={20} />
          </button>
          <button
            type="button"
            className={styles.panelPlayBtn}
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              if (speaking) {
                pause();
              } else {
                handlePlay();
              }
            }}
            onPointerDown={(e) => {
              if (speaking) {
                e.preventDefault();
                pause();
              }
            }}
            disabled={!canPlay && !speaking}
            title={speaking ? 'Pause' : 'Play'}
            aria-label={speaking ? 'Pause' : 'Play'}
          >
            {speaking ? <Pause size={28} /> : <Play size={28} />}
          </button>
          <button type="button" className={styles.panelIconBtn} onClick={onNextChapter} title="Next chapter">
            <SkipForward size={20} />
          </button>
        </div>
        {chapters.length > 0 && (
          <div className={styles.panelChapterRow}>
            <select
              className={styles.panelChapterSelect}
              value={chapterValue}
              onChange={(e) => {
                const item = chapters.find((t) => t.label === e.target.value);
                if (item) onChapterChange?.(item.href);
              }}
              aria-label="Chapter"
            >
              {chapters.map((item, i) => (
                <option key={i} value={item.label}>{item.label}</option>
              ))}
            </select>
            <label className={styles.panelContinueLabel}>
              <input
                type="checkbox"
                checked={continueToNextChapter}
                onChange={(e) => setContinueToNextChapter(e.target.checked)}
                aria-label="Continue to next chapter"
              />
              <span>Next chapter</span>
            </label>
            {coverageLabel != null && (
              <span className={styles.panelMetaInline} title="TTS sections">{coverageLabel}</span>
            )}
          </div>
        )}
        <div className={styles.panelProgressWrap}>
          <div className={styles.panelProgressTrack}>
            <div className={styles.panelProgressFill} style={{ width: `${progress}%` }} />
          </div>
        </div>
        <div className={styles.panelRows}>
          <div className={styles.panelRow}>
            <span>Engine</span>
            <select
              className={styles.panelSelect}
              value={engine}
              onChange={(e) => setEngine(e.target.value as TTSEngineId)}
              aria-label="TTS engine"
            >
              {TTS_ENGINES.map((e) => (
                <option key={e.id} value={e.id}>{e.label}</option>
              ))}
            </select>
          </div>
          <div className={styles.panelRow}>
            <span>Mode</span>
            <select
              className={styles.panelSelect}
              value={mode}
              onChange={(e) => setMode(e.target.value as 'read_as_written' | 'read_in_lang')}
              aria-label="TTS mode"
            >
              <option value="read_as_written">As written</option>
              <option value="read_in_lang">Read in</option>
            </select>
          </div>
          {mode === 'read_in_lang' && (
            <div className={styles.panelRow}>
              <span>Language</span>
              <select
                className={styles.panelSelect}
                value={readInLanguageOptions.some((l) => l.code === language) ? language : readInLanguageOptions[0]?.code ?? 'en'}
                onChange={(e) => setLanguage(e.target.value)}
                aria-label="Read in language"
              >
                {readInLanguageOptions.map((l) => (
                  <option key={l.code} value={l.code}>{l.label}</option>
                ))}
              </select>
            </div>
          )}
          {mode === 'read_in_lang' && onSkipTranslateToggle && (
            <div className={styles.panelRow}>
              <span>Read original (no translate)</span>
              <button
                type="button"
                className={`${styles.panelToggle} ${skipTranslation ? styles.panelToggleActive : ''}`}
                onClick={() => onSkipTranslateToggle(!skipTranslation)}
              >
                {skipTranslation ? 'On' : 'Off'}
              </button>
            </div>
          )}
          <div className={styles.panelRow}>
            <span>Speed</span>
            <select className={styles.panelSelect} value={String(speed)} onChange={(e) => setSpeed(Number(e.target.value))} aria-label="Speed">
              {TTS_SPEEDS.map((r) => (
                <option key={r} value={r}>{r === 1 ? '1×' : `${r}×`}</option>
              ))}
            </select>
          </div>
          <div className={styles.panelRow}>
            <span>Style</span>
            <select
              className={styles.panelSelect}
              value={emotionId}
              onChange={(e) => setEmotionId(e.target.value)}
              aria-label="Voice style"
            >
              {TTS_EMOTION_PRESETS.map((p) => (
                <option key={p.id} value={p.id}>{p.label}</option>
              ))}
            </select>
          </div>
          {engine === 'browser' && voices.length > 0 && (
            <div className={styles.panelRow}>
              <span>Voice</span>
              <select className={styles.panelSelect} value={voiceURI} onChange={(e) => setVoiceURI(e.target.value)} aria-label="Voice">
                <option value="">Default</option>
                {voices.map((v) => (
                  <option key={v.voiceURI + v.name} value={v.voiceURI}>{v.name} ({v.lang})</option>
                ))}
              </select>
            </div>
          )}
        </div>
        {engine === 'indic-parler' && (
          <div className={styles.panelWarning}>Piper: first play may take 1–2 min; then playback is smooth.</div>
        )}
        {engine === 'indic-parler' && speaking && progress === 0 && !error && (
          <div className={styles.panelLoading}>Piper: preparing…</div>
        )}
        {preTranslating && (
          <div className={styles.panelLoading}>Pre-translating to {TTS_LANGUAGE_LABELS[language] ?? language}…</div>
        )}
        {translationFallbackMessage && (
          <div className={styles.panelLoading} style={{ color: 'var(--text-muted, #666)' }}>{translationFallbackMessage}</div>
        )}
        {error && <div className={styles.panelError}>{error}</div>}
      </div>
    );
  }

  // Bar variant: original footer
  return (
    <div className={styles.footer} style={barBg ? { background: barBg } : undefined}>
      <div className={styles.row}>
        <div className={styles.controls}>
          <button
            type="button"
            className={styles.iconBtn}
            onClick={stop}
            disabled={!speaking}
            title="Stop"
          >
            <Square size={16} />
          </button>
          <button
            type="button"
            className={`${styles.iconBtn} ${styles.playBtn}`}
            onClick={handlePlay}
            disabled={!canPlay}
            title={speaking ? 'Pause' : 'Play full section, or select text in the book then Play to hear only the selection'}
          >
            {speaking ? <Pause size={18} /> : <Play size={18} />}
          </button>
        </div>

        <div className={styles.progressWrap}>
          <div className={styles.progressTrack}>
            <div className={styles.progressFill} style={{ width: `${progress}%` }} />
          </div>
        </div>

        <div className={styles.meta}>
          <select
            className={styles.metaSelect}
            value={engine}
            onChange={(e) => setEngine(e.target.value as TTSEngineId)}
            title="Voice engine: Fast (browser) or Piper server (Hindi+English)"
            aria-label="TTS engine"
          >
            {TTS_ENGINES.map((e) => (
              <option key={e.id} value={e.id} title={e.title}>
                {e.label}
              </option>
            ))}
          </select>
          <select
            className={styles.metaSelect}
            value={mode}
            onChange={(e) => setMode(e.target.value as 'read_as_written' | 'read_in_lang')}
            title="As written = each part in its own language (can mix). Read in = one language only."
            aria-label="TTS mode"
          >
            <option value="read_as_written">As written</option>
            <option value="read_in_lang">Read in</option>
          </select>
          {mode === 'read_in_lang' && (
            <>
              <select
                className={styles.metaSelect}
                value={readInLanguageOptions.some((l) => l.code === language) ? language : readInLanguageOptions[0]?.code ?? 'en'}
                onChange={(e) => setLanguage(e.target.value)}
                title={engine === 'indic-parler' ? 'Languages your TTS server can speak' : 'Available TTS languages'}
                aria-label="Read in language"
              >
                {readInLanguageOptions.map((l) => (
                  <option key={l.code} value={l.code}>
                    {l.label}
                  </option>
                ))}
              </select>
            </>
          )}
          <select
            className={styles.metaSelect}
            value={String(speed)}
            onChange={(e) => setSpeed(Number(e.target.value))}
            title="Speech speed"
            aria-label="Speed"
          >
            {TTS_SPEEDS.map((r) => (
              <option key={r} value={r}>
                {r === 1 ? '1×' : `${r}×`}
              </option>
            ))}
          </select>
          <select
            className={styles.metaSelect}
            value={emotionId}
            onChange={(e) => setEmotionId(e.target.value)}
            title={engine === 'browser' ? 'Style (for server fallback when no browser voice)' : 'Voice style / emotion'}
            aria-label="Style"
          >
            {TTS_EMOTION_PRESETS.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </select>
          {engine === 'browser' && voices.length > 0 && (
            <select
              className={styles.metaSelect}
              value={voiceURI}
              onChange={(e) => setVoiceURI(e.target.value)}
              title="Browser voice (optional)"
              aria-label="Voice"
            >
              <option value="">Default</option>
              {voices.map((v) => (
                <option key={v.voiceURI + v.name} value={v.voiceURI}>
                  {v.name} ({v.lang})
                </option>
              ))}
            </select>
          )}
        </div>

        {chapters.length > 0 && (
          <>
            <select
              className={styles.chapterSelect}
              value={chapterValue}
              onChange={(e) => {
                const item = chapters.find((t) => t.label === e.target.value);
                if (item) onChapterChange?.(item.href);
              }}
              title="Chapter"
            >
              {chapters.map((item, i) => (
                <option key={i} value={item.label}>
                  {item.label}
                </option>
              ))}
            </select>
            <button
              type="button"
              className={styles.iconBtn}
              onClick={onNextChapter}
              title="Next chapter"
            >
              <SkipForward size={16} />
            </button>
            <label className={styles.continueLabel} title="When this section finishes, go to next chapter and keep playing (speak whole book)">
              <input
                type="checkbox"
                checked={continueToNextChapter}
                onChange={(e) => setContinueToNextChapter(e.target.checked)}
                aria-label="Continue to next chapter"
              />
              <span>Continue to next</span>
            </label>
            {coverageLabel != null && (
              <span className={styles.coverageLabel} title="Sections that have TTS chunks (from upload). Same number = whole book ready for TTS.">
                {coverageLabel}
              </span>
            )}
          </>
        )}
      </div>

      {engine === 'indic-parler' && (
        <div className={styles.warningMsg} title="Piper: server TTS for all loaded languages">
          Piper: server TTS. First play may take 1–2 min; then playback is smooth.
        </div>
      )}
      {engine === 'indic-parler' && speaking && progress === 0 && !error && (
        <div className={styles.loadingMsg} title="Piper is synthesizing the first chunk">
          Piper: preparing… (first time 1–2 min)
        </div>
      )}
      {preTranslating && (
        <div className={styles.loadingMsg} title="Pre-translating this section for accurate playback">
          Pre-translating to {TTS_LANGUAGE_LABELS[language] ?? language}…
        </div>
      )}
      {translationFallbackMessage && (
        <div className={styles.loadingMsg} title={translationFallbackMessage} style={{ color: 'var(--text-muted, #666)' }}>
          {translationFallbackMessage}
        </div>
      )}
      {error && (
        <div className={styles.errorMsg} title={error}>
          {error}
        </div>
      )}
    </div>
  );
}
