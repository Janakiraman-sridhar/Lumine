import { useNavigate } from 'react-router-dom';
import { Heart, Sun, Moon, User as UserIcon } from 'lucide-react';
import { useBooks } from '../hooks/useBooks';
import { useAuth } from '../hooks/useAuth';
import { useTheme } from '../hooks/useTheme';
import BookCard from '../components/common/BookCard';
import styles from './FavoritesPage.module.css';

export default function FavoritesPage() {
  const navigate = useNavigate();
  const allBooks = useBooks();
  const { user, isAuthenticated } = useAuth();
  const { isDark, toggleTheme } = useTheme();
  const favorites = allBooks.filter(b => b.isFavorite);

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div className={styles.headerTop}>
          <div>
            <p className={styles.greeting}>Your saved books</p>
            <h1 className={styles.pageTitle}>Favorites</h1>
          </div>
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
        {favorites.length > 0 && (
          <p className={styles.subtitle}>{favorites.length} {favorites.length === 1 ? 'book' : 'books'}</p>
        )}
      </header>

      {favorites.length === 0 ? (
        <div className={styles.emptyState}>
          <div className={styles.emptyIcon}>
            <Heart size={48} strokeWidth={1.2} />
          </div>
          <h3>No favorites yet</h3>
          <p>Mark books as favorites from the book detail page</p>
        </div>
      ) : (
        <div className={styles.grid}>
          {favorites.map((book, i) => (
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
