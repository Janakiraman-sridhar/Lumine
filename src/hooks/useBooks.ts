import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../stores/db';
import type { Book, Collection, TBRItem, BookStatus, ReadingSession } from '../types';
import { parseBook } from '../utils/bookParser';
import { buildBookChunksEpub, preTranslateBookToAllLanguages } from '../utils/bookChunks';
import { getStoredTtsLanguage } from '../constants/ttsLanguages';
import { fetchTtsLanguages } from '../services/ttsApi';

export function useBooks() {
  const books = useLiveQuery(() => db.books.orderBy('addedAt').reverse().toArray()) ?? [];
  return books;
}

export function useBook(id: string | undefined) {
  return useLiveQuery(() => (id ? db.books.get(id) : undefined), [id]);
}

export function useRecentBooks(limit = 5) {
  return useLiveQuery(
    () => db.books.orderBy('lastReadAt').reverse().limit(limit).toArray()
  ) ?? [];
}

export function useFavoriteBooks() {
  return useLiveQuery(
    () => db.books.where('isFavorite').equals(1).toArray()
  ) ?? [];
}

export function useCollections() {
  return useLiveQuery(() => db.collections.orderBy('updatedAt').reverse().toArray()) ?? [];
}

export function useCollection(id: string | undefined) {
  return useLiveQuery(() => (id ? db.collections.get(id) : undefined), [id]);
}

export function useTBRItems() {
  return useLiveQuery(() => db.tbrItems.orderBy('addedAt').reverse().toArray()) ?? [];
}

export function useBookStatuses() {
  return useLiveQuery(() => db.bookStatuses.toArray()) ?? [];
}

export function useBookStatus(bookId: string | undefined) {
  return useLiveQuery(
    () => (bookId ? db.bookStatuses.get(bookId) : undefined),
    [bookId]
  );
}

export function useReadingSessions(bookId?: string) {
  return useLiveQuery(
    () =>
      bookId
        ? db.readingSessions.where('bookId').equals(bookId).toArray()
        : db.readingSessions.toArray(),
    [bookId]
  ) ?? [];
}

// Mutations
export async function addBook(file: File): Promise<Book> {
  const parsed = await parseBook(file);

  const book: Book = {
    id: crypto.randomUUID(),
    title: parsed.title || 'Untitled',
    author: parsed.author || 'Unknown',
    coverUrl: parsed.coverUrl,
    coverBlob: parsed.coverBlob,
    fileType: parsed.fileType!,
    fileBlob: parsed.fileBlob!,
    fileSize: parsed.fileSize || file.size,
    addedAt: Date.now(),
    progress: 0,
    totalPages: parsed.totalPages,
    description: parsed.description,
    publisher: parsed.publisher,
    language: parsed.language,
    tags: [],
    isFavorite: false,
  };

  await db.books.add(book);

  // Auto-set status as want-to-read
  await db.bookStatuses.put({
    bookId: book.id,
    status: 'want-to-read',
  });

  // Chunk and pre-translate to all Read-in languages while uploading
  if (book.fileType === 'epub' && book.fileBlob) {
    const storedLang = (getStoredTtsLanguage() || '').split('-')[0].toLowerCase();
    const sourceLang = (book.language || 'en').split('-')[0].toLowerCase();
    const opts =
      storedLang && storedLang !== sourceLang ? { targetLang: storedLang, sourceLang } : undefined;
    if (opts) {
      console.log('[addBook] Chunking + pre-translating to', opts.targetLang, 'then all other languages; uploading', book.title);
    } else {
      console.log('[addBook] Chunking then pre-translating to all languages; uploading', book.title);
    }
    buildBookChunksEpub(book.id, book.fileBlob, opts)
      .then(async () => {
        // Only pre-translate to languages Piper can speak (avoids MyMemory 429 from 60+ languages)
        const ttsLangs = await fetchTtsLanguages().catch(() => []);
        const listToUse = Array.isArray(ttsLangs) && ttsLangs.length > 0 ? ttsLangs : (opts?.targetLang ? [opts.targetLang] : []);
        if (listToUse.length === 0) {
          console.log('[addBook] No TTS languages from server; skipping extra pre-translate');
          return {};
        }
        console.log('[addBook] Pre-translating to', listToUse.length, 'TTS languages (excluding', sourceLang, ')');
        return preTranslateBookToAllLanguages(book.id, sourceLang, listToUse, {
          skipLang: opts?.targetLang,
          delayBetweenLanguagesMs: 8000,
          onProgress: (target, i, total) =>
            console.log('[addBook] Pre-translate', target, `(${i + 1}/${total})`),
        });
      })
      .then((results) => {
        const done = Object.entries(results).filter(([, n]) => n > 0);
        console.log('[addBook] Pre-translate done:', done.length, 'languages', done.map(([l, n]) => `${l}:${n}`).join(', '));
      })
      .catch((err) => console.warn('[addBook] Chunk/translate failed:', err));
  }

  return book;
}

export async function updateBook(id: string, updates: Partial<Book>) {
  await db.books.update(id, updates);
}

export async function deleteBook(id: string) {
  await db.books.delete(id);
  await db.bookStatuses.delete(id);
  await db.tbrItems.where('bookId').equals(id).delete();
  await db.highlights.where('bookId').equals(id).delete();
  await db.readingSessions.where('bookId').equals(id).delete();
  await db.bookChunks.where('bookId').equals(id).delete();
}

export async function toggleFavorite(id: string) {
  const book = await db.books.get(id);
  if (book) {
    await db.books.update(id, { isFavorite: !book.isFavorite });
  }
}

export async function updateReadingProgress(
  bookId: string,
  progress: number,
  currentPage?: number,
  currentCfi?: string,
  currentChapter?: string
) {
  await db.books.update(bookId, {
    progress: Math.min(100, Math.max(0, progress)),
    currentPage,
    currentCfi,
    currentChapter,
    lastReadAt: Date.now(),
  });

  if (progress >= 100) {
    await db.bookStatuses.put({
      bookId,
      status: 'completed',
      finishDate: Date.now(),
    });
  } else if (progress > 0) {
    const existing = await db.bookStatuses.get(bookId);
    if (!existing || existing.status === 'want-to-read') {
      await db.bookStatuses.put({
        bookId,
        status: 'reading',
        startDate: existing?.startDate || Date.now(),
      });
    }
  }
}

// Collections
export async function createCollection(name: string, description?: string, coverColor?: string): Promise<Collection> {
  const collection: Collection = {
    id: crypto.randomUUID(),
    name,
    description,
    coverColor: coverColor || getRandomColor(),
    bookIds: [],
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };
  await db.collections.add(collection);
  return collection;
}

export async function updateCollection(id: string, updates: Partial<Collection>) {
  await db.collections.update(id, { ...updates, updatedAt: Date.now() });
}

export async function deleteCollection(id: string) {
  await db.collections.delete(id);
}

export async function addBookToCollection(collectionId: string, bookId: string) {
  const collection = await db.collections.get(collectionId);
  if (collection && !collection.bookIds.includes(bookId)) {
    await db.collections.update(collectionId, {
      bookIds: [...collection.bookIds, bookId],
      updatedAt: Date.now(),
    });
  }
}

export async function removeBookFromCollection(collectionId: string, bookId: string) {
  const collection = await db.collections.get(collectionId);
  if (collection) {
    await db.collections.update(collectionId, {
      bookIds: collection.bookIds.filter(id => id !== bookId),
      updatedAt: Date.now(),
    });
  }
}

// TBR
export async function addToTBR(bookId: string, priority: 'high' | 'medium' | 'low' = 'medium', notes?: string) {
  const existing = await db.tbrItems.where('bookId').equals(bookId).first();
  if (existing) return existing;

  const item: TBRItem = {
    id: crypto.randomUUID(),
    bookId,
    priority,
    addedAt: Date.now(),
    notes,
  };
  await db.tbrItems.add(item);
  return item;
}

export async function removeFromTBR(id: string) {
  await db.tbrItems.delete(id);
}

export async function updateTBRItem(id: string, updates: Partial<TBRItem>) {
  await db.tbrItems.update(id, updates);
}

// Book Status
export async function updateBookStatus(bookId: string, status: BookStatus) {
  await db.bookStatuses.put(status);
}

export async function markBookAs(bookId: string, newStatus: 'completed' | 'dnf' | 'reading' | 'want-to-read') {
  const existing = await db.bookStatuses.get(bookId);
  const now = Date.now();
  await db.bookStatuses.put({
    bookId,
    status: newStatus,
    startDate: existing?.startDate || (newStatus === 'reading' ? now : undefined),
    finishDate: (newStatus === 'completed' || newStatus === 'dnf') ? now : undefined,
    rating: existing?.rating,
  });
  if (newStatus === 'completed') {
    await db.books.update(bookId, { progress: 100 });
  }
}

// Reading Sessions
export async function startReadingSession(bookId: string, startProgress: number): Promise<string> {
  const session: ReadingSession = {
    id: crypto.randomUUID(),
    bookId,
    startTime: Date.now(),
    pagesRead: 0,
    startProgress,
    endProgress: startProgress,
  };
  await db.readingSessions.add(session);
  return session.id;
}

export async function endReadingSession(sessionId: string, pagesRead: number, endProgress: number) {
  await db.readingSessions.update(sessionId, {
    endTime: Date.now(),
    pagesRead,
    endProgress,
  });
}

function getRandomColor(): string {
  const colors = [
    '#E8D5B7', '#B7C9E8', '#E8B7B7', '#B7E8C9', '#D5B7E8',
    '#E8E0B7', '#B7D5E8', '#E8C4B7', '#C4E8B7', '#B7B7E8',
  ];
  return colors[Math.floor(Math.random() * colors.length)];
}
