import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { Plus, ChevronRight, Sparkles, FolderOpen, BookOpen, Sun, Moon, User as UserIcon } from 'lucide-react';
import { useBooks, useBookStatuses, useCollections, createCollection, updateCollection } from '../hooks/useBooks';
import { useTheme } from '../hooks/useTheme';
import { useAuth } from '../hooks/useAuth';
import CoverImage from '../components/common/CoverImage';
import styles from './CollectionsPage.module.css';

type SmartKey = 'reading' | 'completed' | 'dnf';

const SMART_SECTIONS: { id: SmartKey; label: string }[] = [
  { id: 'reading', label: 'Currently Reading' },
  { id: 'completed', label: 'Completed' },
  { id: 'dnf', label: 'Did Not Finish' },
];
const SMART_SHELF_COLORS_KEY = 'lumine_smart_shelf_colors';
const DEFAULT_SHELF_COLOR = '#7FC8FF';
const SHELF_COLORS = [
  '#2563EB', '#1D4ED8', '#0EA5E9',
  '#7C3AED', '#5B21B6', '#C026D3',
  '#DB2777', '#DC2626', '#EA580C',
  '#CA8A04', '#059669', '#0F766E',
];

function getStoredSmartShelfColors(): Record<SmartKey, string> {
  try {
    const raw = localStorage.getItem(SMART_SHELF_COLORS_KEY);
    if (!raw) {
      return { reading: DEFAULT_SHELF_COLOR, completed: DEFAULT_SHELF_COLOR, dnf: DEFAULT_SHELF_COLOR };
    }
    const parsed = JSON.parse(raw) as Partial<Record<SmartKey, string>>;
    return {
      reading: parsed.reading || DEFAULT_SHELF_COLOR,
      completed: parsed.completed || DEFAULT_SHELF_COLOR,
      dnf: parsed.dnf || DEFAULT_SHELF_COLOR,
    };
  } catch {
    return { reading: DEFAULT_SHELF_COLOR, completed: DEFAULT_SHELF_COLOR, dnf: DEFAULT_SHELF_COLOR };
  }
}

function hexToRgb(color: string): { r: number; g: number; b: number } {
  const normalized = color.replace('#', '');
  const full = normalized.length === 3
    ? normalized.split('').map((c) => c + c).join('')
    : normalized;
  const value = parseInt(full, 16);
  return {
    r: (value >> 16) & 255,
    g: (value >> 8) & 255,
    b: value & 255,
  };
}

export default function CollectionsPage() {
  const navigate = useNavigate();
  const books = useBooks();
  const statuses = useBookStatuses();
  const collections = useCollections();
  const { isDark, toggleTheme } = useTheme();
  const { user, isAuthenticated } = useAuth();

  const [showCreate, setShowCreate] = useState(false);
  const [newName, setNewName] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [selectedColor, setSelectedColor] = useState('#6B7280');
  const [activeShelfColorFor, setActiveShelfColorFor] = useState<string | null>(null);
  const [smartShelfColors, setSmartShelfColors] = useState<Record<SmartKey, string>>(getStoredSmartShelfColors);
  const [draggingBookId, setDraggingBookId] = useState<string | null>(null);
  const [dragSourceCollectionId, setDragSourceCollectionId] = useState<string | null>(null);
  const [dropTargetCollectionId, setDropTargetCollectionId] = useState<string | null>(null);
  const [recentDropCollectionId, setRecentDropCollectionId] = useState<string | null>(null);

  const colors = ['#6B7280', '#3B82F6', '#22C55E', '#F59E0B', '#8B5CF6', '#EC4899'];

  const smartBooks = useMemo(() => {
    const statusMap = new Map(statuses.map(s => [s.bookId, s.status]));
    return {
      reading: books.filter(b => statusMap.get(b.id) === 'reading'),
      completed: books.filter(b => statusMap.get(b.id) === 'completed'),
      dnf: books.filter(b => statusMap.get(b.id) === 'dnf'),
    };
  }, [books, statuses]);

  const sectionRows = useMemo(() => {
    const smart = SMART_SECTIONS.map(section => ({
      id: section.id,
      label: section.label,
      books: smartBooks[section.id],
      kind: 'smart' as const,
      shelfColor: smartShelfColors[section.id] || DEFAULT_SHELF_COLOR,
    }));

    const custom = collections.map(col => ({
      id: col.id,
      label: col.name,
      books: books.filter(b => col.bookIds.includes(b.id)),
      kind: 'custom' as const,
      shelfColor: col.coverColor || DEFAULT_SHELF_COLOR,
    }));

    return { smart, custom };
  }, [books, collections, smartBooks, smartShelfColors]);

  const handleCreate = async () => {
    const trimmed = newName.trim();
    if (!trimmed) return;
    await createCollection(trimmed, newDesc.trim() || undefined, selectedColor);
    setNewName('');
    setNewDesc('');
    setSelectedColor('#6B7280');
    setShowCreate(false);
  };

  const handleShelfColorChange = async (
    row: { id: string; kind: 'smart' | 'custom' },
    color: string
  ) => {
    if (row.kind === 'smart') {
      const next = { ...smartShelfColors, [row.id]: color } as Record<SmartKey, string>;
      setSmartShelfColors(next);
      localStorage.setItem(SMART_SHELF_COLORS_KEY, JSON.stringify(next));
    } else {
      await updateCollection(row.id, { coverColor: color });
    }
    setActiveShelfColorFor(null);
  };

  const moveBookBetweenCollections = async (
    bookId: string,
    sourceCollectionId: string,
    targetCollectionId: string
  ) => {
    if (sourceCollectionId === targetCollectionId) return;
    const source = collections.find(c => c.id === sourceCollectionId);
    const target = collections.find(c => c.id === targetCollectionId);
    if (!source || !target) return;
    if (!source.bookIds.includes(bookId)) return;
    if (target.bookIds.includes(bookId)) {
      await updateCollection(sourceCollectionId, {
        bookIds: source.bookIds.filter(id => id !== bookId),
      });
      return;
    }

    await updateCollection(sourceCollectionId, {
      bookIds: source.bookIds.filter(id => id !== bookId),
    });
    await updateCollection(targetCollectionId, {
      bookIds: [bookId, ...target.bookIds],
    });
    setRecentDropCollectionId(targetCollectionId);
    window.setTimeout(() => setRecentDropCollectionId(null), 650);
  };

  const handleBookDragStart = (bookId: string, collectionId: string) => {
    setDraggingBookId(bookId);
    setDragSourceCollectionId(collectionId);
  };

  const resetDragState = () => {
    setDraggingBookId(null);
    setDragSourceCollectionId(null);
    setDropTargetCollectionId(null);
  };

  const renderShelf = (
    row: { id: string; label: string; books: typeof books; kind: 'smart' | 'custom'; shelfColor: string },
    index: number
  ) => {
    const { r, g, b } = hexToRgb(row.shelfColor || DEFAULT_SHELF_COLOR);
    const glassStyle = {
      background: `rgba(${r}, ${g}, ${b}, 0.34)`,
      boxShadow: `inset 0 1px 0 rgba(255, 255, 255, 0.75), 0 2px 10px rgba(0, 0, 0, 0.08)`,
      borderColor: `rgba(255, 255, 255, 0.66)`,
    } as const;
    const glowStyle = {
      background: `rgba(${r}, ${g}, ${b}, 0.45)`,
      opacity: 0.28,
    } as const;

    return (
    <motion.article
      key={row.id}
      className={styles.shelfSection}
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.24, delay: index * 0.04 }}
    >
      <div className={styles.shelfHeader}>
        <h3 className={styles.shelfTitle}>{row.label}</h3>
        <div className={styles.shelfHeaderRight}>
          <button
            className={styles.shelfColorBtn}
            onClick={() => setActiveShelfColorFor(activeShelfColorFor === row.id ? null : row.id)}
            aria-label={`Set shelf color for ${row.label}`}
          >
            <span className={styles.shelfColorDot} style={{ background: row.shelfColor }} />
          </button>
          <button className={styles.shelfMetaBtn} onClick={() => navigate(`/collections/${row.id}`)}>
            <span>{row.books.length} books</span>
            <ChevronRight size={14} />
          </button>
        </div>
      </div>

      <div className={styles.shelfStack}>
        {activeShelfColorFor === row.id && (
          <div className={styles.shelfColorPicker}>
            {SHELF_COLORS.map((color) => (
              <button
                key={color}
                className={`${styles.shelfColorOption} ${row.shelfColor === color ? styles.shelfColorOptionActive : ''}`}
                style={{ background: color }}
                onClick={() => handleShelfColorChange({ id: row.id, kind: row.kind }, color)}
              />
            ))}
          </div>
        )}
        <div
          className={`${styles.coversScroll} ${dropTargetCollectionId === row.id ? styles.coversScrollDropTarget : ''} ${recentDropCollectionId === row.id ? styles.coversScrollDropSuccess : ''}`}
          onDragOver={(e) => {
            if (row.kind !== 'custom') return;
            if (!draggingBookId || !dragSourceCollectionId) return;
            e.preventDefault();
            if (dragSourceCollectionId !== row.id) {
              setDropTargetCollectionId(row.id);
            }
          }}
          onDragLeave={() => {
            if (dropTargetCollectionId === row.id) setDropTargetCollectionId(null);
          }}
          onDrop={async (e) => {
            e.preventDefault();
            if (row.kind !== 'custom') return;
            let bookId = draggingBookId;
            let sourceCollectionId = dragSourceCollectionId;
            if (!bookId || !sourceCollectionId) {
              try {
                const raw = e.dataTransfer.getData('text/plain');
                const payload = JSON.parse(raw) as { bookId?: string; sourceCollectionId?: string };
                bookId = payload.bookId || null;
                sourceCollectionId = payload.sourceCollectionId || null;
              } catch {}
            }
            if (!bookId || !sourceCollectionId) return;
            await moveBookBetweenCollections(bookId, sourceCollectionId, row.id);
            resetDragState();
          }}
        >
          {row.books.length > 0 ? (
            row.books.map((book) => (
              <motion.button
                key={book.id}
                className={styles.coverCard}
                layout
                transition={{ type: 'spring', stiffness: 300, damping: 26 }}
                onClick={() => navigate(`/book/${book.id}`)}
                aria-label={`Open ${book.title}`}
                draggable={row.kind === 'custom'}
                onDragStart={(e) => {
                  if (row.kind !== 'custom') return;
                  e.dataTransfer.effectAllowed = 'move';
                  e.dataTransfer.setData('text/plain', JSON.stringify({ bookId: book.id, sourceCollectionId: row.id }));
                  handleBookDragStart(book.id, row.id);
                }}
                onDragEnd={resetDragState}
                style={{ opacity: draggingBookId === book.id ? 0.55 : 1 }}
              >
                {(book.coverBlob || book.coverUrl) ? (
                  <CoverImage coverBlob={book.coverBlob} coverUrl={book.coverUrl} alt={book.title} />
                ) : (
                  <div className={styles.coverPlaceholder}>
                    <BookOpen size={18} />
                  </div>
                )}
              </motion.button>
            ))
          ) : (
            <div className={styles.emptyShelf}>No books yet</div>
          )}
        </div>

        <div className={styles.glassShelf} style={glassStyle} aria-hidden />
        <div className={styles.glassShelfGlow} style={glowStyle} aria-hidden />
      </div>
    </motion.article>
    );
  };

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div className={styles.headerTop}>
          <div>
            <p className={styles.greeting}>Organize your library</p>
            <h1 className={styles.pageTitle}>Collections</h1>
          </div>
          <div className={styles.headerActions}>
            <button className={styles.themeBtn} onClick={toggleTheme} aria-label="Toggle theme">
              {isDark ? <Sun size={20} /> : <Moon size={20} />}
            </button>
            <button className={styles.profileBtn} onClick={() => navigate('/profile')} aria-label="Profile">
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

      <section className={styles.group}>
        <div className={styles.groupLabel}>
          <Sparkles size={14} />
          <span>Smart Collections</span>
        </div>
        {sectionRows.smart.map((row, i) => renderShelf(row, i))}
      </section>

      <section className={styles.group}>
        <div className={styles.groupLabel}>
          <FolderOpen size={14} />
          <span>My Collections</span>
        </div>
        {sectionRows.custom.length > 0 ? (
          sectionRows.custom.map((row, i) => renderShelf(row, i + sectionRows.smart.length))
        ) : null}
      </section>

      <button
        className={styles.fabCreateBtn}
        onClick={() => setShowCreate(true)}
        aria-label="Create collection"
      >
        <Plus size={22} />
      </button>

      <AnimatePresence>
        {showCreate && (
          <motion.div
            className={styles.overlay}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setShowCreate(false)}
          >
            <motion.div
              className={styles.modal}
              initial={{ y: '100%' }}
              animate={{ y: 0 }}
              exit={{ y: '100%' }}
              transition={{ type: 'spring', damping: 30 }}
              onClick={(e) => e.stopPropagation()}
            >
              <div className={styles.modalHandle} />
              <h3>New Collection</h3>
              <div className={styles.formField}>
                <label>Name</label>
                <input
                  type="text"
                  placeholder="e.g., Design"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  autoFocus
                />
              </div>
              <div className={styles.formField}>
                <label>Description (optional)</label>
                <input
                  type="text"
                  placeholder="A short description..."
                  value={newDesc}
                  onChange={(e) => setNewDesc(e.target.value)}
                />
              </div>
              <div className={styles.formField}>
                <label>Color</label>
                <div className={styles.colorPicker}>
                  {colors.map((color) => (
                    <button
                      key={color}
                      className={`${styles.colorDot} ${selectedColor === color ? styles.colorDotActive : ''}`}
                      style={{ background: color }}
                      onClick={() => setSelectedColor(color)}
                    />
                  ))}
                </div>
              </div>
              <div className={styles.modalActions}>
                <button className={styles.cancelBtn} onClick={() => setShowCreate(false)}>Cancel</button>
                <button className={styles.createBtn} onClick={handleCreate} disabled={!newName.trim()}>Create</button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
