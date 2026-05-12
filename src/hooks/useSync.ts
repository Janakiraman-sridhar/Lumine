import { useState, useCallback } from 'react';
import { googleDriveSync } from '../services/googleDriveSync';
import { dropboxSync } from '../services/dropboxSync';
import { db } from '../stores/db';
import type { Book } from '../types';

export type SyncProvider = 'google-drive' | 'dropbox';

interface SyncState {
  isSyncing: boolean;
  lastSync: number | null;
  error: string | null;
}

export function useSync(provider: SyncProvider) {
  const [state, setState] = useState<SyncState>({
    isSyncing: false,
    lastSync: null,
    error: null,
  });

  const syncService = provider === 'google-drive' ? googleDriveSync : dropboxSync;

  const isAuthenticated = syncService.isAuthenticated();

  const authenticate = useCallback(async () => {
    try {
      setState(prev => ({ ...prev, error: null }));
      await syncService.authenticate();
    } catch (err: any) {
      setState(prev => ({ ...prev, error: err.message || 'Authentication failed' }));
      throw err;
    }
  }, [syncService]);

  const disconnect = useCallback(() => {
    syncService.disconnect();
    setState({
      isSyncing: false,
      lastSync: null,
      error: null,
    });
  }, [syncService]);

  const sync = useCallback(async () => {
    if (!isAuthenticated) {
      throw new Error('Not authenticated');
    }

    setState(prev => ({ ...prev, isSyncing: true, error: null }));

    try {
      // Get all books from local database
      const books = await db.books.toArray();

      // Create metadata
      const metadata = {
        version: 1,
        lastSync: Date.now(),
        books: books.map(book => ({
          id: book.id,
          title: book.title,
          author: book.author,
          progress: book.progress,
          currentPage: book.currentPage,
          currentCfi: book.currentCfi,
          currentChapter: book.currentChapter,
          lastReadAt: book.lastReadAt,
        })),
      };

      // Upload metadata
      await syncService.uploadMetadata(metadata);

      // Upload book files (in background, don't wait for all)
      const uploadPromises = books.map(async (book) => {
        try {
          const fileName = `${book.id}.${book.fileType}`;
          await syncService.uploadBookFile(book.id, book.fileBlob, fileName);
        } catch (err) {
          console.error(`Failed to upload book ${book.id}:`, err);
          // Continue with other books
        }
      });

      // Wait for all uploads (but don't fail if some fail)
      await Promise.allSettled(uploadPromises);

      setState({
        isSyncing: false,
        lastSync: Date.now(),
        error: null,
      });
    } catch (err: any) {
      setState(prev => ({
        ...prev,
        isSyncing: false,
        error: err.message || 'Sync failed',
      }));
      throw err;
    }
  }, [isAuthenticated, syncService]);

  const restore = useCallback(async () => {
    if (!isAuthenticated) {
      throw new Error('Not authenticated');
    }

    setState(prev => ({ ...prev, isSyncing: true, error: null }));

    try {
      // Download metadata
      const metadata = await syncService.downloadMetadata();

      if (!metadata) {
        throw new Error('No sync data found');
      }

      // Restore reading progress for existing books
      for (const bookData of metadata.books) {
        const localBook = await db.books.get(bookData.id);
        if (localBook) {
          // Update progress if remote is newer
          if (!localBook.lastReadAt || (bookData.lastReadAt && bookData.lastReadAt > localBook.lastReadAt)) {
            await db.books.update(bookData.id, {
              progress: bookData.progress,
              currentPage: bookData.currentPage,
              currentCfi: bookData.currentCfi,
              currentChapter: bookData.currentChapter,
              lastReadAt: bookData.lastReadAt,
            });
          }
        }
      }

      setState({
        isSyncing: false,
        lastSync: Date.now(),
        error: null,
      });
    } catch (err: any) {
      setState(prev => ({
        ...prev,
        isSyncing: false,
        error: err.message || 'Restore failed',
      }));
      throw err;
    }
  }, [isAuthenticated, syncService]);

  return {
    isAuthenticated,
    authenticate,
    disconnect,
    sync,
    restore,
    ...state,
  };
}
