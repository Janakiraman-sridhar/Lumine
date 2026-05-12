import { useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  ChevronLeft, Heart, MoreVertical, BookOpen, Play, Star,
  Clock, FileText, Bookmark, Trash2, FolderPlus, CheckCircle2, ListTodo, Check
} from 'lucide-react';
import { useBook, useBookStatus, useCollections, toggleFavorite, deleteBook, addBookToCollection, addToTBR, markBookAs } from '../hooks/useBooks';
import { useCoverUrl } from '../hooks/useCoverUrl';
import CongratsModal from '../components/common/CongratsModal';
import styles from './BookDetailPage.module.css';

export default function BookDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const book = useBook(id);
  const status = useBookStatus(id);
  const collections = useCollections();
  const coverSrc = useCoverUrl(book);
  const [showMenu, setShowMenu] = useState(false);
  const [showCollectionPicker, setShowCollectionPicker] = useState(false);
  const [showCongrats, setShowCongrats] = useState(false);
  const [showTBRSuccess, setShowTBRSuccess] = useState(false);
  const [showFullDescription, setShowFullDescription] = useState(false);

  if (!book) {
    return (
      <div className={styles.loading}>
        <div className={styles.spinner} />
      </div>
    );
  }

  const handleDelete = async () => {
    if (confirm('Delete this book? This action cannot be undone.')) {
      await deleteBook(book.id);
      navigate('/library');
    }
  };

  const handleToggleFavorite = async () => {
    await toggleFavorite(book.id);
  };

  const handleAddToTBR = async () => {
    await addToTBR(book.id);
    await markBookAs(book.id, 'want-to-read');
    setShowMenu(false);
    setShowTBRSuccess(true);
    window.setTimeout(() => setShowTBRSuccess(false), 2500);
  };

  const handleMarkCompleted = async () => {
    setShowMenu(false);
    await markBookAs(book.id, 'completed');
    setShowCongrats(true);
  };

  const handleMarkTBR = async () => {
    setShowMenu(false);
    await markBookAs(book.id, 'want-to-read');
    await addToTBR(book.id);
    setShowTBRSuccess(true);
    window.setTimeout(() => setShowTBRSuccess(false), 2500);
  };

  const handleAddToCollection = async (collectionId: string) => {
    await addBookToCollection(collectionId, book.id);
    setShowCollectionPicker(false);
  };

  const formatSize = (bytes: number) => {
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  };

  const cleanDescription = (text: string | undefined): string => {
    if (!text) return '';
    // Create a temporary div element to decode HTML entities and strip tags
    const tempDiv = document.createElement('div');
    tempDiv.innerHTML = text;
    // Get text content (strips all HTML tags)
    let cleaned = tempDiv.textContent || tempDiv.innerText || '';
    // Clean up extra whitespace
    cleaned = cleaned.replace(/\s+/g, ' ').trim();
    return cleaned;
  };

  const MAX_DESCRIPTION_LENGTH = 200;
  const description = book.description ? cleanDescription(book.description) : '';
  const isDescriptionLong = description.length > MAX_DESCRIPTION_LENGTH;
  const truncatedDescription = isDescriptionLong 
    ? description.slice(0, MAX_DESCRIPTION_LENGTH) + '...'
    : description;

  const statusLabel = () => {
    if (!status) return 'Not started';
    switch (status.status) {
      case 'reading': return 'Currently reading';
      case 'completed': return 'Completed';
      case 'want-to-read': return 'Want to read';
      case 'on-hold': return 'On hold';
      case 'dropped': return 'Dropped';
      default: return 'Not started';
    }
  };

  return (
    <div className={styles.page}>
      {/* Hero */}
      <div className={styles.hero}>
        <div className={styles.heroBg}>
          {coverSrc && <img src={coverSrc} alt="" className={styles.heroBgImg} />}
          <div className={styles.heroBgOverlay} />
        </div>

        <div className={styles.heroNav}>
          <button className={styles.navBtn} onClick={() => navigate(-1)}>
            <ChevronLeft size={24} />
          </button>
          <div className={styles.heroNavRight}>
            <button className={styles.navBtn} onClick={handleToggleFavorite}>
              <Heart
                size={22}
                fill={book.isFavorite ? 'currentColor' : 'none'}
                className={book.isFavorite ? styles.favorited : ''}
              />
            </button>
            <button className={styles.navBtn} onClick={() => setShowMenu(!showMenu)}>
              <MoreVertical size={22} />
            </button>
          </div>
        </div>

        <motion.div
          className={styles.coverSection}
          initial={{ y: 30, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          transition={{ duration: 0.5 }}
        >
          <div className={styles.coverWrap}>
            {coverSrc ? (
              <img src={coverSrc} alt={book.title} className={styles.cover} />
            ) : (
              <div className={styles.placeholderCover}>
                <BookOpen size={40} strokeWidth={1.2} />
              </div>
            )}
          </div>
        </motion.div>
      </div>

      {/* Info */}
      <motion.div
        className={styles.info}
        initial={{ y: 20, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ delay: 0.2, duration: 0.4 }}
      >
        <h1 className={styles.title}>{book.title}</h1>
        <p className={styles.author}>by {book.author}</p>

        {/* Rating stars placeholder */}
        <div className={styles.stars}>
          {[1, 2, 3, 4, 5].map(i => (
            <Star
              key={i}
              size={18}
              fill={i <= (status?.rating || 0) ? 'var(--color-star)' : 'none'}
              stroke={i <= (status?.rating || 0) ? 'var(--color-star)' : 'var(--color-border)'}
            />
          ))}
        </div>

        {/* Stats */}
        <div className={styles.stats}>
          <div className={styles.stat}>
            <Clock size={16} />
            <div>
              <span className={styles.statValue}>{statusLabel()}</span>
              <span className={styles.statLabel}>Status</span>
            </div>
          </div>
          <div className={styles.statDivider} />
          <div className={styles.stat}>
            <FileText size={16} />
            <div>
              <span className={styles.statValue}>{book.totalPages || '—'}</span>
              <span className={styles.statLabel}>Pages</span>
            </div>
          </div>
          <div className={styles.statDivider} />
          <div className={styles.stat}>
            <BookOpen size={16} />
            <div>
              <span className={styles.statValue}>{Math.round(book.progress)}%</span>
              <span className={styles.statLabel}>Progress</span>
            </div>
          </div>
        </div>

        {/* Progress bar */}
        {book.progress > 0 && (
          <div className={styles.progressSection}>
            <div className={styles.progressBar}>
              <div className={styles.progressFill} style={{ width: `${book.progress}%` }} />
            </div>
          </div>
        )}

        {/* Description */}
        {book.description && (
          <div className={styles.descSection}>
            <h3>Description</h3>
            <p className={showFullDescription ? styles.descFull : ''}>
              {showFullDescription ? description : truncatedDescription}
            </p>
            {isDescriptionLong && (
              <button
                className={styles.readMoreBtn}
                onClick={() => setShowFullDescription(!showFullDescription)}
              >
                {showFullDescription ? 'Show less' : 'Read more'}
              </button>
            )}
          </div>
        )}

        {/* Meta */}
        <div className={styles.metaSection}>
          <div className={styles.metaRow}>
            <span>Format</span>
            <span>{book.fileType.toUpperCase()}</span>
          </div>
          <div className={styles.metaRow}>
            <span>Size</span>
            <span>{formatSize(book.fileSize)}</span>
          </div>
          {book.publisher && (
            <div className={styles.metaRow}>
              <span>Publisher</span>
              <span>{book.publisher}</span>
            </div>
          )}
          {book.language && (
            <div className={styles.metaRow}>
              <span>Language</span>
              <span>{book.language}</span>
            </div>
          )}
          <div className={styles.metaRow}>
            <span>Added</span>
            <span>{new Date(book.addedAt).toLocaleDateString()}</span>
          </div>
        </div>

        {/* Tags */}
        {book.tags.length > 0 && (
          <div className={styles.tags}>
            {book.tags.map(tag => (
              <span key={tag} className={styles.tag}>{tag}</span>
            ))}
          </div>
        )}
      </motion.div>

      {/* Floating read button */}
      <motion.button
        className={styles.readFab}
        onClick={() => navigate(`/read/${book.id}`)}
        initial={{ scale: 0, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ delay: 0.4, type: 'spring', stiffness: 400, damping: 25 }}
        whileTap={{ scale: 0.9 }}
      >
        <Play size={18} fill="currentColor" />
        {book.progress > 0 ? 'Continue' : 'Read'}
      </motion.button>

      {/* Context menu */}
      <AnimatePresence>
        {showMenu && (
          <motion.div
            className={styles.menuOverlay}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setShowMenu(false)}
          >
            <motion.div
              className={styles.menu}
              initial={{ y: '100%' }}
              animate={{ y: 0 }}
              exit={{ y: '100%' }}
              transition={{ type: 'spring', damping: 30 }}
              onClick={(e) => e.stopPropagation()}
            >
              <div className={styles.modalHandle} />
              <button className={styles.menuItem} onClick={handleMarkTBR}>
                <ListTodo size={20} />
                Mark as Want to Read (TBR)
              </button>
              <button className={styles.menuItem} onClick={handleMarkCompleted}>
                <CheckCircle2 size={20} />
                Mark as Completed
              </button>
              <button className={styles.menuItem} onClick={handleAddToTBR}>
                <Bookmark size={20} />
                Add to Reading List
              </button>
              <button className={styles.menuItem} onClick={() => { setShowMenu(false); setShowCollectionPicker(true); }}>
                <FolderPlus size={20} />
                Add to Collection
              </button>
              <button className={styles.menuItem} onClick={handleToggleFavorite}>
                <Heart size={20} fill={book.isFavorite ? 'currentColor' : 'none'} />
                {book.isFavorite ? 'Remove from Favorites' : 'Add to Favorites'}
              </button>
              <div className={styles.menuDivider} />
              <button className={`${styles.menuItem} ${styles.menuItemDanger}`} onClick={handleDelete}>
                <Trash2 size={20} />
                Delete Book
              </button>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* TBR success toast */}
      <AnimatePresence>
        {showTBRSuccess && (
          <motion.div
            className={styles.toast}
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 10 }}
          >
            <Check size={18} />
            Added to Reading List
          </motion.div>
        )}
      </AnimatePresence>

      {/* Congrats modal when just completed */}
      <AnimatePresence>
        {showCongrats && (
          <CongratsModal
            book={{ id: book.id, title: book.title, author: book.author }}
            onClose={() => setShowCongrats(false)}
          />
        )}
      </AnimatePresence>

      {/* Collection picker */}
      <AnimatePresence>
        {showCollectionPicker && (
          <motion.div
            className={styles.menuOverlay}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setShowCollectionPicker(false)}
          >
            <motion.div
              className={styles.menu}
              initial={{ y: '100%' }}
              animate={{ y: 0 }}
              exit={{ y: '100%' }}
              transition={{ type: 'spring', damping: 30 }}
              onClick={(e) => e.stopPropagation()}
            >
              <div className={styles.modalHandle} />
              <h3 className={styles.menuTitle}>Add to Collection</h3>
              {collections.length === 0 ? (
                <p className={styles.menuEmpty}>No collections yet. Create one first!</p>
              ) : (
                collections.map(col => (
                  <button
                    key={col.id}
                    className={styles.menuItem}
                    onClick={() => handleAddToCollection(col.id)}
                  >
                    <div className={styles.collectionDot} style={{ background: col.coverColor }} />
                    {col.name}
                    {col.bookIds.includes(book.id) && <span className={styles.addedBadge}>Added</span>}
                  </button>
                ))
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
