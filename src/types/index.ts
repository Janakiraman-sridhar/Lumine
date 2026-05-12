export interface User {
  id: string;
  email: string;
  displayName: string;
  avatar?: string;
  provider?: 'email' | 'google' | 'apple';
  createdAt: number;
}

export interface Book {
  id: string;
  title: string;
  author: string;
  coverUrl?: string;
  coverBlob?: Blob;
  fileType: 'epub' | 'pdf';
  fileBlob: Blob;
  fileSize: number;
  addedAt: number;
  lastReadAt?: number;
  progress: number; // 0-100
  currentPage?: number;
  totalPages?: number;
  currentChapter?: string;
  currentCfi?: string; // For EPUB location
  description?: string;
  publisher?: string;
  language?: string;
  isbn?: string;
  tags: string[];
  isFavorite: boolean;
}

export interface Collection {
  id: string;
  name: string;
  description?: string;
  coverColor: string;
  bookIds: string[];
  createdAt: number;
  updatedAt: number;
}

export interface TBRItem {
  id: string;
  bookId: string;
  priority: 'high' | 'medium' | 'low';
  addedAt: number;
  notes?: string;
}

export interface ReadingSession {
  id: string;
  bookId: string;
  startTime: number;
  endTime?: number;
  pagesRead: number;
  startProgress: number;
  endProgress: number;
}

export interface Highlight {
  id: string;
  bookId: string;
  cfiRange: string;
  text: string;
  color: string;
  note?: string;
  chapter?: string;
  createdAt: number;
}

export type ReadingStatus = 'reading' | 'completed' | 'want-to-read' | 'on-hold' | 'dropped' | 'dnf';

export interface BookStatus {
  bookId: string;
  status: ReadingStatus;
  startDate?: number;
  finishDate?: number;
  rating?: number; // 1-5
}

/** Pre-chunked TTS text per section (built at upload). sectionHref = spine item href for EPUB, or "page_N" for PDF. */
export interface BookChunksSection {
  bookId: string;
  sectionHref: string;
  chunks: string[];
}

/** Pre-translated chunks per section and target language (built at upload or on demand). Used for "Read in [language]" to avoid live translation rate limits. */
export interface BookChunksTranslatedSection {
  bookId: string;
  sectionHref: string;
  targetLang: string;
  chunks: string[];
}

