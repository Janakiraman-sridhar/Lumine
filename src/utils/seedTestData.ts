import { db } from '../stores/db';
import type { Book } from '../types';

/**
 * Seeds a dummy test book into the database for testing.
 * Call this from the browser console: import('/src/utils/seedTestData.ts').then(m => m.seedTestBook())
 */
export async function seedTestBook() {
  // Create a minimal valid EPUB-like blob (just enough to have something in DB)
  const dummyContent = new Blob(['dummy epub content'], { type: 'application/epub+zip' });

  const book: Book = {
    id: 'test-book-1',
    title: 'Alice in Wonderland',
    author: 'Lewis Carroll',
    fileType: 'epub',
    fileBlob: dummyContent,
    fileSize: 150000,
    addedAt: Date.now(),
    progress: 35,
    currentPage: 42,
    totalPages: 120,
    description: 'Alice\'s Adventures in Wonderland is an 1865 English novel by Lewis Carroll. It details the story of a girl named Alice who falls through a rabbit hole into a fantasy world of anthropomorphic creatures.',
    publisher: 'Macmillan',
    language: 'English',
    tags: ['Fantasy', 'Classic', 'Fiction'],
    isFavorite: false,
  };

  await db.books.put(book);
  await db.bookStatuses.put({ bookId: book.id, status: 'reading', startDate: Date.now() - 86400000 });
  
  console.log('Test book seeded!');
  return book;
}
