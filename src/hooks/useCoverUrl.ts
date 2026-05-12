import { useMemo } from 'react';
import type { Book } from '../types';

/**
 * Returns a stable object URL for the book cover.
 * Falls back to coverBlob if coverUrl is stale/revoked.
 * Callers should NOT revoke this URL - it's tied to the blob lifetime.
 */
export function useCoverUrl(book: Book | undefined): string | null {
  return useMemo(() => {
    if (!book) return null;
    // Try coverBlob first since coverUrl (a blob URL) may be stale after page reload
    if (book.coverBlob) {
      try {
        return URL.createObjectURL(book.coverBlob);
      } catch {
        // Blob may be detached
      }
    }
    return book.coverUrl || null;
  }, [book?.id, book?.coverBlob, book?.coverUrl]);
}
