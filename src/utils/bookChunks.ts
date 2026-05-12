/**
 * Build and store pre-chunked TTS text per section at upload time.
 * Smaller chunks = faster synthesis and gapless playback (same as useIndicTTS).
 */

import ePub from 'epubjs';
import { db } from '../stores/db';
import { splitSentences } from './sentenceSplit';
import { translateBatch } from '../services/ttsApi';

const TTS_CHUNK_CHARS = 80;
/** Max chunks per server batch to avoid MyMemory 429 when translating (e.g. Tamil). */
const MAX_CHUNKS_PER_TRANSLATE_BATCH = 20;

/**
 * Normalize section href to base path (no fragment) for consistent lookup.
 */
export function normalizeSectionHref(href: string): string {
  return (href || '').split('#')[0].trim() || href;
}

/**
 * Extract text from an EPUB section (loaded via book.load(href)).
 * Handles Document, string, or Section-like { document }.
 */
function getTextFromSection(result: unknown): string {
  let doc: Document | null = null;
  if (result instanceof Document) {
    doc = result;
  } else if (typeof result === 'string') {
    doc = new DOMParser().parseFromString(result, 'text/html');
  } else if (result && typeof result === 'object' && 'document' in result) {
    const d = (result as { document: Document }).document;
    doc = d instanceof Document ? d : null;
  }
  return (doc?.body?.innerText || '').trim().replace(/\s+/g, ' ');
}

export interface BuildBookChunksOptions {
  /** When set with sourceLang, translate each section right after chunking (avoids delay between chunking and pre-translate). */
  targetLang?: string;
  sourceLang?: string;
}

/**
 * Build and store chunks for an EPUB: one row per spine item.
 * If options.targetLang and options.sourceLang are set and different, each section is translated immediately after chunking (no separate pre-translate delay).
 * Run after addBook so we have bookId. Does not block; call fire-and-forget or await.
 */
export async function buildBookChunksEpub(
  bookId: string,
  fileBlob: Blob,
  options?: BuildBookChunksOptions
): Promise<void> {
  const arrayBuffer = await fileBlob.arrayBuffer();
  const book = ePub(arrayBuffer);
  await book.ready;

  const spine = (book as any).spine;
  if (!spine?.items?.length) {
    console.warn('[bookChunks] No spine items in EPUB');
    book.destroy();
    return;
  }

  const targetLang = (options?.targetLang || '').split('-')[0].toLowerCase();
  const sourceLang = (options?.sourceLang || 'en').split('-')[0].toLowerCase();
  const translateAsWeGo = targetLang && sourceLang && targetLang !== sourceLang;
  const totalSections = spine.items.length;
  console.log('[bookChunks] Starting:', totalSections, 'sections', translateAsWeGo ? `, translate ${sourceLang} → ${targetLang}` : '(chunk only)');

  const items = spine.items as Array<{ href: string }>;
  let sectionsChunked = 0;
  let sectionsTranslated = 0;
  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    try {
      const result = await book.load(item.href);
      const text = getTextFromSection(result);
      if (!text) continue;

      const chunks = splitSentences(text, TTS_CHUNK_CHARS);
      if (chunks.length === 0) continue;

      const sectionHref = normalizeSectionHref(item.href);
      await db.bookChunks.put({
        bookId,
        sectionHref,
        chunks,
      });
      sectionsChunked++;

      if (translateAsWeGo) {
        try {
          const allTranslated: string[] = [];
          for (let s = 0; s < chunks.length; s += MAX_CHUNKS_PER_TRANSLATE_BATCH) {
            const slice = chunks.slice(s, s + MAX_CHUNKS_PER_TRANSLATE_BATCH);
            const part = await translateBatch(slice, sourceLang, targetLang);
            allTranslated.push(...part);
          }
          if (allTranslated.length) {
            await putBookChunksTranslated(bookId, sectionHref, targetLang, allTranslated);
            sectionsTranslated++;
          }
        } catch (e) {
          console.warn(`[bookChunks] Translate section ${sectionHref} failed:`, e);
        }
      }
    } catch (e) {
      console.warn(`[bookChunks] Failed to chunk section ${item.href}:`, e);
    }
  }

  book.destroy();
  console.log('[bookChunks] Done:', sectionsChunked, 'sections chunked', translateAsWeGo ? `, ${sectionsTranslated} translated to ${targetLang}` : '');
}

/**
 * Get pre-chunked strings for a section. Returns null if not found.
 */
export async function getBookChunks(
  bookId: string,
  sectionHref: string
): Promise<string[] | null> {
  const key = normalizeSectionHref(sectionHref);
  const row = await db.bookChunks.get([bookId, key]);
  return row?.chunks?.length ? row.chunks : null;
}

/**
 * Get pre-translated chunks for a section and target language (for "Read in [language]"). Returns null if not found.
 */
export async function getBookChunksTranslated(
  bookId: string,
  sectionHref: string,
  targetLang: string
): Promise<string[] | null> {
  const key = normalizeSectionHref(sectionHref);
  const lang = (targetLang || '').split('-')[0].toLowerCase();
  if (!lang) return null;
  const row = await db.bookChunksTranslated.get([bookId, key, lang]);
  return row?.chunks?.length ? row.chunks : null;
}

/**
 * Save pre-translated chunks for a section and target language.
 */
export async function putBookChunksTranslated(
  bookId: string,
  sectionHref: string,
  targetLang: string,
  chunks: string[]
): Promise<void> {
  const key = normalizeSectionHref(sectionHref);
  const lang = (targetLang || '').split('-')[0].toLowerCase();
  if (!lang || !chunks.length) return;
  await db.bookChunksTranslated.put({ bookId, sectionHref: key, targetLang: lang, chunks });
}

/**
 * Pre-translate a single section to a target language so playback uses exact pre-translated text (no live translation).
 * Use when user selects "Read in [language]" and this section is not yet translated – ensures correct speed and all words.
 */
export async function preTranslateSectionToLanguage(
  bookId: string,
  sectionHref: string,
  targetLang: string,
  sourceLang: string = 'en'
): Promise<boolean> {
  const key = normalizeSectionHref(sectionHref);
  const row = await db.bookChunks.get([bookId, key]);
  if (!row?.chunks?.length) return false;
  const t = (targetLang || '').split('-')[0].toLowerCase();
  const s = (sourceLang || 'en').split('-')[0].toLowerCase();
  if (t === s) return false;
  const allTranslated: string[] = [];
  for (let i = 0; i < row.chunks.length; i += MAX_CHUNKS_PER_TRANSLATE_BATCH) {
    const slice = row.chunks.slice(i, i + MAX_CHUNKS_PER_TRANSLATE_BATCH);
    const part = await translateBatch(slice, s, t);
    allTranslated.push(...part);
  }
  if (allTranslated.length) {
    await putBookChunksTranslated(bookId, key, t, allTranslated);
    return true;
  }
  return false;
}

/**
 * Pre-translate all sections of a book to a target language and store in DB.
 * Call this at upload time or on demand ("Pre-translate to Tamil"). Uses TTS server batch translate.
 * @param onProgress (sectionIndex, totalSections) => void
 */
export async function preTranslateBookToLanguage(
  bookId: string,
  targetLang: string,
  sourceLang: string = 'en',
  onProgress?: (sectionIndex: number, totalSections: number) => void
): Promise<{ sectionsTranslated: number }> {
  const rows = await db.bookChunks.where('bookId').equals(bookId).toArray();
  let done = 0;
  for (let i = 0; i < rows.length; i++) {
    onProgress?.(i, rows.length);
    const row = rows[i];
    if (!row?.chunks?.length) continue;
    try {
      const allTranslated: string[] = [];
      for (let s = 0; s < row.chunks.length; s += MAX_CHUNKS_PER_TRANSLATE_BATCH) {
        const slice = row.chunks.slice(s, s + MAX_CHUNKS_PER_TRANSLATE_BATCH);
        const part = await translateBatch(slice, sourceLang, targetLang);
        allTranslated.push(...part);
      }
      if (allTranslated.length) {
        await putBookChunksTranslated(bookId, row.sectionHref, targetLang, allTranslated);
        done++;
      }
    } catch (e) {
      console.warn(`[preTranslate] Section ${row.sectionHref} failed:`, e);
    }
  }
  onProgress?.(rows.length, rows.length);
  return { sectionsTranslated: done };
}

/** Delay between starting each language to avoid translation API rate limits. */
const DEFAULT_DELAY_BETWEEN_LANGUAGES_MS = 5000;

/**
 * Pre-translate the book to all given languages (except source and already-done).
 * Call after buildBookChunksEpub so chunks exist. Runs sequentially with optional delay to avoid rate limits.
 */
export async function preTranslateBookToAllLanguages(
  bookId: string,
  sourceLang: string,
  translateLanguages: string[],
  options?: {
    skipLang?: string;
    delayBetweenLanguagesMs?: number;
    onProgress?: (targetLang: string, index: number, total: number) => void;
  }
): Promise<{ [targetLang: string]: number }> {
  const source = (sourceLang || 'en').split('-')[0].toLowerCase();
  const targets = translateLanguages
    .map((c) => (c || '').split('-')[0].toLowerCase())
    .filter((t) => t && t !== 'default' && t !== source && t !== (options?.skipLang || '').split('-')[0].toLowerCase());
  const delayMs = options?.delayBetweenLanguagesMs ?? DEFAULT_DELAY_BETWEEN_LANGUAGES_MS;
  const results: { [targetLang: string]: number } = {};
  for (let i = 0; i < targets.length; i++) {
    if (i > 0 && delayMs > 0) {
      await new Promise((r) => setTimeout(r, delayMs));
    }
    const target = targets[i];
    options?.onProgress?.(target, i, targets.length);
    try {
      const { sectionsTranslated } = await preTranslateBookToLanguage(bookId, target, source);
      results[target] = sectionsTranslated;
    } catch (e) {
      console.warn(`[bookChunks] Pre-translate to ${target} failed:`, e);
      results[target] = 0;
    }
  }
  return results;
}
