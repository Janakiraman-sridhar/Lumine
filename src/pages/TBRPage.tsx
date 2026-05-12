import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  Bookmark, BookOpen, ArrowUp, ArrowDown, Minus,
  Trash2, Play, Sun, Moon, User as UserIcon,
  Grid3X3, List,
} from 'lucide-react';
import { useBooks, useTBRItems, removeFromTBR, updateTBRItem } from '../hooks/useBooks';
import { useAuth } from '../hooks/useAuth';
import { useTheme } from '../hooks/useTheme';
import BookCard from '../components/common/BookCard';
import CoverImage from '../components/common/CoverImage';
import styles from './TBRPage.module.css';

type FilterPriority = 'all' | 'high' | 'medium' | 'low';
type ViewMode = 'grid' | 'list';

export default function TBRPage() {
  const navigate = useNavigate();
  const books = useBooks();
  const tbrItems = useTBRItems();
  const { user, isAuthenticated } = useAuth();
  const { isDark, toggleTheme } = useTheme();
  const [filterPriority, setFilterPriority] = useState<FilterPriority>('all');
  const [viewMode, setViewMode] = useState<ViewMode>('grid');

  const filteredItems = tbrItems
    .filter(item => filterPriority === 'all' || item.priority === filterPriority)
    .sort((a, b) => {
      const priorityOrder = { high: 0, medium: 1, low: 2 };
      return priorityOrder[a.priority] - priorityOrder[b.priority];
    });

  const getBook = (bookId: string) => books.find(b => b.id === bookId);

  const handleRemove = async (id: string) => {
    await removeFromTBR(id);
  };

  const cyclePriority = async (item: typeof tbrItems[0]) => {
    const next = {
      high: 'medium' as const,
      medium: 'low' as const,
      low: 'high' as const,
    };
    await updateTBRItem(item.id, { priority: next[item.priority] });
  };

  const priorityIcon = (p: string) => {
    switch (p) {
      case 'high': return <ArrowUp size={14} />;
      case 'medium': return <Minus size={14} />;
      case 'low': return <ArrowDown size={14} />;
      default: return null;
    }
  };

  const priorityColor = (p: string) => {
    switch (p) {
      case 'high': return '#C44A3F';
      case 'medium': return '#D4963A';
      case 'low': return '#4A9D5B';
      default: return '#999';
    }
  };

  return (
    <div className={styles.page}>
      {/* Header — matches Library */}
      <header className={styles.header}>
        <div className={styles.headerTop}>
          <div>
            <p className={styles.greeting}>Books to read next</p>
            <h1 className={styles.pageTitle}>Reading List</h1>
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
      </header>

      {/* Section: view toggle + filters */}
      {tbrItems.length > 0 && (
        <section className={styles.section}>
          <div className={styles.sectionHeader}>
            <h2 className={styles.sectionTitle}>
              Reading List
              <span className={styles.bookCount}>{filteredItems.length}</span>
            </h2>
            <div className={styles.viewControls}>
              <button
                className={`${styles.viewBtn} ${viewMode === 'grid' ? styles.viewBtnActive : ''}`}
                onClick={() => setViewMode('grid')}
                aria-label="Grid view"
              >
                <Grid3X3 size={18} />
              </button>
              <button
                className={`${styles.viewBtn} ${viewMode === 'list' ? styles.viewBtnActive : ''}`}
                onClick={() => setViewMode('list')}
                aria-label="List view"
              >
                <List size={18} />
              </button>
            </div>
          </div>
          <div className={styles.filters}>
            {(['all', 'high', 'medium', 'low'] as FilterPriority[]).map(p => (
              <button
                key={p}
                className={`${styles.filterBtn} ${filterPriority === p ? styles.filterBtnActive : ''}`}
                onClick={() => setFilterPriority(p)}
              >
                {p === 'all' ? 'All' : p.charAt(0).toUpperCase() + p.slice(1)}
              </button>
            ))}
          </div>
        </section>
      )}

      {filteredItems.length === 0 ? (
        <div className={styles.emptyState}>
          <div className={styles.emptyIcon}>
            <Bookmark size={48} strokeWidth={1.2} />
          </div>
          <h3>{tbrItems.length === 0 ? 'Your reading list is empty' : 'No items match the filter'}</h3>
          <p>
            {tbrItems.length === 0
              ? 'Add books to your reading list from the book detail page'
              : 'Try a different filter'
            }
          </p>
        </div>
      ) : viewMode === 'grid' ? (
        <div className={styles.bookGrid}>
          {filteredItems.map((item, i) => {
            const book = getBook(item.bookId);
            if (!book) return null;
            return (
              <motion.div
                key={item.id}
                className={styles.gridCardWrap}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: i * 0.04 }}
              >
                <BookCard
                  book={book}
                  size="medium"
                  showProgress
                  index={i}
                  onClick={() => navigate(`/book/${book.id}`)}
                  onRead={() => navigate(`/read/${book.id}`)}
                />
                <div className={styles.gridCardActions}>
                  <button
                    className={styles.priorityBadge}
                    style={{ color: priorityColor(item.priority), background: `${priorityColor(item.priority)}15` }}
                    onClick={(e) => { e.stopPropagation(); cyclePriority(item); }}
                  >
                    {priorityIcon(item.priority)}
                    {item.priority}
                  </button>
                  <button className={styles.readBtn} onClick={(e) => { e.stopPropagation(); navigate(`/read/${book.id}`); }}>
                    <Play size={14} fill="white" />
                    Read
                  </button>
                  <button className={styles.removeBtn} onClick={(e) => { e.stopPropagation(); handleRemove(item.id); }} title="Remove from list">
                    <Trash2 size={16} />
                  </button>
                </div>
              </motion.div>
            );
          })}
        </div>
      ) : (
        <div className={styles.list}>
          {filteredItems.map((item, i) => {
            const book = getBook(item.bookId);
            if (!book) return null;
            return (
              <motion.div
                key={item.id}
                className={styles.listItem}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: i * 0.04 }}
                layout
              >
                <div className={styles.itemMain} onClick={() => navigate(`/book/${book.id}`)}>
                  <div className={styles.itemCover}>
                    <CoverImage
                      coverBlob={book.coverBlob}
                      coverUrl={book.coverUrl}
                      alt={book.title}
                      placeholderClassName={styles.itemPlaceholder}
                    />
                  </div>
                  <div className={styles.itemInfo}>
                    <h3>{book.title}</h3>
                    <p>{book.author}</p>
                    {item.notes && <p className={styles.itemNotes}>{item.notes}</p>}
                  </div>
                </div>
                <div className={styles.itemActions}>
                  <button
                    className={styles.priorityBadge}
                    style={{ color: priorityColor(item.priority), background: `${priorityColor(item.priority)}15` }}
                    onClick={() => cyclePriority(item)}
                  >
                    {priorityIcon(item.priority)}
                    {item.priority}
                  </button>
                  <button className={styles.readBtn} onClick={() => navigate(`/read/${book.id}`)}>
                    <Play size={14} fill="white" />
                    Read
                  </button>
                  <button className={styles.removeBtn} onClick={() => handleRemove(item.id)}>
                    <Trash2 size={16} />
                  </button>
                </div>
              </motion.div>
            );
          })}
        </div>
      )}
    </div>
  );
}
