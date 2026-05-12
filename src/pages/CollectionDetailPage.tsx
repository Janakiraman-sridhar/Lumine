import { useParams, useNavigate } from 'react-router-dom';
import { ChevronLeft, Sun, Moon, User as UserIcon, BookOpen } from 'lucide-react';
import { useMemo } from 'react';
import { useBooks, useCollections, useBookStatuses } from '../hooks/useBooks';
import { useAuth } from '../hooks/useAuth';
import { useTheme } from '../hooks/useTheme';
import BookCard from '../components/common/BookCard';
import styles from './CollectionDetailPage.module.css';

const SMART_KEYS = ['reading', 'completed', 'dnf'] as const;
const SMART_LABELS: Record<string, string> = {
  reading: 'Currently Reading',
  completed: 'Completed',
  dnf: 'Did Not Finish',
};

export default function CollectionDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const books = useBooks();
  const collections = useCollections();
  const statuses = useBookStatuses();
  const { user, isAuthenticated } = useAuth();
  const { isDark, toggleTheme } = useTheme();

  const { title, collectionBooks } = useMemo(() => {
    if (!id) return { title: 'Collection', collectionBooks: [] };

    if (SMART_KEYS.includes(id as any)) {
      const statusMap = new Map(statuses.map(s => [s.bookId, s.status]));
      const list = books.filter(b => statusMap.get(b.id) === id);
      return { title: SMART_LABELS[id] || id, collectionBooks: list };
    }

    const collection = collections.find(c => c.id === id);
    if (!collection) return { title: 'Collection', collectionBooks: [] };
    const list = books.filter(b => collection.bookIds.includes(b.id));
    return { title: collection.name, collectionBooks: list };
  }, [id, books, collections, statuses]);

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div className={styles.headerTop}>
          <button className={styles.backBtn} onClick={() => navigate('/collections')}>
            <ChevronLeft size={24} />
          </button>
          <h1 className={styles.pageTitle}>{title}</h1>
          <div className={styles.headerActions}>
            <button className={styles.themeBtn} onClick={toggleTheme}>
              {isDark ? <Sun size={20} /> : <Moon size={20} />}
            </button>
            <button className={styles.profileBtn} onClick={() => navigate('/profile')}>
              {isAuthenticated && user?.avatar ? (
                <span className={styles.profileEmoji}>{user.avatar}</span>
              ) : isAuthenticated && user ? (
                <span className={styles.profileInitial}>{user.displayName.charAt(0).toUpperCase()}</span>
              ) : (
                <UserIcon size={20} />
              )}
            </button>
          </div>
        </div>
        <p className={styles.subtitle}>
          {collectionBooks.length} {collectionBooks.length === 1 ? 'book' : 'books'}
        </p>
      </header>

      {collectionBooks.length === 0 ? (
        <div className={styles.emptyState}>
          <div className={styles.emptyIcon}>
            <BookOpen size={48} strokeWidth={1.2} />
          </div>
          <h3>No books in this collection</h3>
          <p>Add books from the book detail page</p>
        </div>
      ) : (
        <div className={styles.grid}>
          {collectionBooks.map((book, i) => (
            <BookCard
              key={book.id}
              book={book}
              size="medium"
              showProgress
              index={i}
              onClick={() => navigate(`/book/${book.id}`)}
              onRead={() => navigate(`/read/${book.id}`)}
            />
          ))}
        </div>
      )}
    </div>
  );
}
