import Dexie, { type Table } from 'dexie';
import type {
  Book, Collection, TBRItem, ReadingSession, Highlight, BookStatus, BookChunksSection, BookChunksTranslatedSection,
} from '../types';
import type { User } from '../types';

/** User as stored in DB (includes passwordHash for email auth). */
export interface StoredUser extends User {
  passwordHash?: string;
}

export class LumineDB extends Dexie {
  books!: Table<Book>;
  collections!: Table<Collection>;
  tbrItems!: Table<TBRItem>;
  readingSessions!: Table<ReadingSession>;
  highlights!: Table<Highlight>;
  bookStatuses!: Table<BookStatus>;
  users!: Table<StoredUser>;
  bookChunks!: Table<BookChunksSection>;
  bookChunksTranslated!: Table<BookChunksTranslatedSection>;

  constructor() {
    super('lumineDB');
    this.version(2).stores({
      books: 'id, title, author, addedAt, lastReadAt, fileType, isFavorite',
      collections: 'id, name, createdAt, updatedAt',
      tbrItems: 'id, bookId, priority, addedAt',
      readingSessions: 'id, bookId, startTime',
      highlights: 'id, bookId, createdAt',
      bookStatuses: 'bookId, status',
    });
    this.version(3).stores({
      books: 'id, title, author, addedAt, lastReadAt, fileType, isFavorite',
      collections: 'id, name, createdAt, updatedAt',
      tbrItems: 'id, bookId, priority, addedAt',
      readingSessions: 'id, bookId, startTime',
      highlights: 'id, bookId, createdAt',
      bookStatuses: 'bookId, status',
      users: 'id, email, displayName, provider, createdAt',
    });
    this.version(4).stores({
      books: 'id, title, author, addedAt, lastReadAt, fileType, isFavorite',
      collections: 'id, name, createdAt, updatedAt',
      tbrItems: 'id, bookId, priority, addedAt',
      readingSessions: 'id, bookId, startTime',
      highlights: 'id, bookId, createdAt',
      bookStatuses: 'bookId, status',
      users: 'id, email, displayName, provider, createdAt',
      bookChunks: '[bookId+sectionHref], bookId',
    });
    this.version(5).stores({
      books: 'id, title, author, addedAt, lastReadAt, fileType, isFavorite',
      collections: 'id, name, createdAt, updatedAt',
      tbrItems: 'id, bookId, priority, addedAt',
      readingSessions: 'id, bookId, startTime',
      highlights: 'id, bookId, createdAt',
      bookStatuses: 'bookId, status',
      users: 'id, email, displayName, provider, createdAt',
      bookChunks: '[bookId+sectionHref], bookId',
      bookChunksTranslated: '[bookId+sectionHref+targetLang], bookId, targetLang',
    });
  }
}

export const db = new LumineDB();
