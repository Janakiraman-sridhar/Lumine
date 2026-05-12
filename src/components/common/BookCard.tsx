import { useMemo, useState, useRef, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { BookOpen, Play, MoreVertical, ListTodo, CheckCircle2 } from 'lucide-react';
import type { Book } from '../../types';
import styles from './BookCard.module.css';

interface BookCardProps {
  book: Book;
  size?: 'small' | 'medium' | 'large';
  showProgress?: boolean;
  showAuthor?: boolean;
  onClick?: () => void;
  onRead?: () => void;
  onMarkTBR?: (book: Book) => void;
  onMarkCompleted?: (book: Book) => void;
  index?: number;
}

export default function BookCard({
  book,
  size = 'medium',
  showProgress = false,
  showAuthor = true,
  onClick,
  onRead,
  onMarkTBR,
  onMarkCompleted,
  index = 0,
}: BookCardProps) {
  const [showStatusMenu, setShowStatusMenu] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!showStatusMenu) return;
    const close = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setShowStatusMenu(false);
      }
    };
    document.addEventListener('click', close);
    return () => document.removeEventListener('click', close);
  }, [showStatusMenu]);

  const showStatusActions = Boolean(onMarkTBR || onMarkCompleted);

  // Generate cover URL from blob - depend on book.id so we don't recreate URL when only reference changes after status update
  const coverSrc = useMemo(() => {
    if (book.coverBlob) {
      try { return URL.createObjectURL(book.coverBlob); } catch { /* blob detached */ }
    }
    return book.coverUrl || null;
  }, [book.id, book.coverBlob, book.coverUrl]);

  const [coverError, setCoverError] = useState(false);
  useEffect(() => {
    setCoverError(false);
  }, [coverSrc]);

  const showCover = coverSrc && !coverError;

  return (
    <motion.div
      className={`${styles.card} ${styles[size]}`}
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: index * 0.05, duration: 0.3 }}
      whileTap={{ scale: 0.97 }}
    >
      <div className={styles.coverWrap} onClick={onClick}>
        {showCover ? (
          <img
            src={coverSrc}
            alt={book.title}
            className={styles.cover}
            loading="lazy"
            onError={() => setCoverError(true)}
          />
        ) : (
          <div className={styles.placeholderCover}>
            <BookOpen size={size === 'small' ? 20 : 28} strokeWidth={1.5} />
            <span className={styles.placeholderTitle}>{book.title}</span>
          </div>
        )}

        {showProgress && book.progress > 0 && (
          <div className={styles.progressBar}>
            <div
              className={styles.progressFill}
              style={{ width: `${book.progress}%` }}
            />
          </div>
        )}

        {book.fileType === 'pdf' && (
          <span className={styles.typeBadge}>PDF</span>
        )}

        {/* Status actions menu (TBR / Completed) */}
        {showStatusActions && size !== 'small' && (
          <div className={styles.statusMenuWrap} ref={menuRef}>
            <button
              type="button"
              className={styles.statusMenuBtn}
              onClick={(e) => {
                e.stopPropagation();
                setShowStatusMenu((v) => !v);
              }}
              aria-label="Book actions"
            >
              <MoreVertical size={18} />
            </button>
            <AnimatePresence>
              {showStatusMenu && (
                <motion.div
                  className={styles.statusDropdown}
                  initial={{ opacity: 0, y: -4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  onClick={(e) => e.stopPropagation()}
                >
                  {onMarkTBR && (
                    <button
                      type="button"
                      className={styles.statusDropdownItem}
                      onClick={() => { onMarkTBR(book); setShowStatusMenu(false); }}
                    >
                      <ListTodo size={16} />
                      Mark as TBR
                    </button>
                  )}
                  {onMarkCompleted && (
                    <button
                      type="button"
                      className={styles.statusDropdownItem}
                      onClick={() => { onMarkCompleted(book); setShowStatusMenu(false); }}
                    >
                      <CheckCircle2 size={16} />
                      Mark as completed
                    </button>
                  )}
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        )}

        {/* Read button overlay */}
        {onRead && size !== 'small' && (
          <button
            className={styles.readOverlay}
            onClick={(e) => {
              e.stopPropagation();
              onRead();
            }}
          >
            <Play size={16} fill="white" />
            <span>{book.progress > 0 ? 'Continue' : 'Read'}</span>
          </button>
        )}
      </div>

      <div className={styles.info} onClick={onClick}>
        <h3 className={styles.title}>{book.title}</h3>
        {showAuthor && (
          <p className={styles.author}>{book.author}</p>
        )}
        {showProgress && book.progress > 0 && size !== 'small' && (
          <p className={styles.progressText}>{Math.round(book.progress)}%</p>
        )}
      </div>
    </motion.div>
  );
}
