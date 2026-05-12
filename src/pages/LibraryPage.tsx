import { useState, useRef, useCallback, useMemo, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import type { PanInfo } from 'framer-motion';
import {
  Search, Plus, BookOpen, Upload, X,
  Grid3X3, List, TrendingUp, Play, User as UserIcon,
  Sun, Moon, SlidersHorizontal, Check, MoreVertical, ListTodo, CheckCircle2, Target,
} from 'lucide-react';
import { useBooks, useRecentBooks, addBook, markBookAs, addToTBR, useReadingSessions } from '../hooks/useBooks';
import { useAuth } from '../hooks/useAuth';
import { useTheme } from '../hooks/useTheme';
import BookCard from '../components/common/BookCard';
import CoverImage from '../components/common/CoverImage';
import CongratsModal from '../components/common/CongratsModal';
import ReadingGoalProgress from '../components/common/ReadingGoalProgress';
import type { Book } from '../types';
import styles from './LibraryPage.module.css';

type ViewMode = 'grid' | 'list';
type SortMode = 'added' | 'recent' | 'title' | 'author' | 'progress';
type FilterMode = 'all' | 'reading' | 'completed' | 'unread' | 'epub' | 'pdf';

const SORT_OPTIONS: { value: SortMode; label: string }[] = [
  { value: 'added', label: 'Recently Added' },
  { value: 'recent', label: 'Last Read' },
  { value: 'title', label: 'Title A-Z' },
  { value: 'author', label: 'Author A-Z' },
  { value: 'progress', label: 'Progress' },
];

const FILTER_OPTIONS: { value: FilterMode; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'reading', label: 'In Progress' },
  { value: 'completed', label: 'Completed' },
  { value: 'unread', label: 'Unread' },
  { value: 'epub', label: 'EPUB' },
  { value: 'pdf', label: 'PDF' },
];

// Reading goal storage keys
const READING_GOAL_KEY = 'lumine_reading_goal_minutes';
const READING_GOAL_PERIOD_KEY = 'lumine_reading_goal_period';

type GoalPeriod = 'day' | 'week' | 'month' | 'year';

function getStoredReadingGoal(): number {
  try {
    const stored = localStorage.getItem(READING_GOAL_KEY);
    if (stored) {
      const goal = parseInt(stored, 10);
      if (goal > 0 && goal <= 10080) return goal; // Max 10080 minutes (7 days * 24 hours)
    }
  } catch {}
  return 0; // 0 means no goal set
}

function getStoredReadingGoalPeriod(): GoalPeriod {
  try {
    const stored = localStorage.getItem(READING_GOAL_PERIOD_KEY);
    if (stored === 'day' || stored === 'week' || stored === 'month' || stored === 'year') {
      return stored;
    }
  } catch {}
  return 'day'; // Default to daily goal
}

export default function LibraryPage() {
  const [searchQuery, setSearchQuery] = useState('');
  const [viewMode, setViewMode] = useState<ViewMode>('grid');
  const [sortMode, setSortMode] = useState<SortMode>('added');
  const [filterMode, setFilterMode] = useState<FilterMode>('all');
  const [showSortSheet, setShowSortSheet] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState('');
  const [showUpload, setShowUpload] = useState(false);
  const [completedBookForModal, setCompletedBookForModal] = useState<Book | null>(null);
  const [listMenuBookId, setListMenuBookId] = useState<string | null>(null);
  const [readingGoal, setReadingGoal] = useState<number>(getStoredReadingGoal);
  const [goalPeriod, setGoalPeriod] = useState<GoalPeriod>(getStoredReadingGoalPeriod);
  const [showGoalModal, setShowGoalModal] = useState(false);
  const [goalInput, setGoalInput] = useState('');
  const [selectedPeriod, setSelectedPeriod] = useState<GoalPeriod>('day');
  const [widgetIndex, setWidgetIndex] = useState(0);
  const [isTablet, setIsTablet] = useState(window.innerWidth >= 768);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const navigate = useNavigate();
  const books = useBooks();

  // Update tablet detection on resize
  useEffect(() => {
    const handleResize = () => {
      setIsTablet(window.innerWidth >= 768);
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);
  const recentBooks = useRecentBooks(6);
  const readingSessions = useReadingSessions();
  const { user, isAuthenticated } = useAuth();
  const { isDark, toggleTheme } = useTheme();

  // Unique authors for info
  const authorCount = useMemo(() => new Set(books.map(b => b.author)).size, [books]);

  // Currently reading books
  const currentlyReading = useMemo(() => 
    books.filter(b => b.progress > 0 && b.progress < 100),
    [books]
  );

  // Reading goal calculations - minutes read for selected period
  const minutesReadForPeriod = useMemo(() => {
    const now = new Date();
    now.setHours(0, 0, 0, 0);
    let periodStart: Date;
    let periodEnd: Date = new Date(now);
    periodEnd.setHours(23, 59, 59, 999);

    switch (goalPeriod) {
      case 'day':
        periodStart = new Date(now);
        break;
      case 'week':
        periodStart = new Date(now);
        const dayOfWeek = periodStart.getDay();
        periodStart.setDate(periodStart.getDate() - dayOfWeek); // Start of week (Sunday)
        break;
      case 'month':
        periodStart = new Date(now.getFullYear(), now.getMonth(), 1);
        break;
      case 'year':
        periodStart = new Date(now.getFullYear(), 0, 1);
        break;
      default:
        periodStart = new Date(now);
    }

    const periodStartTime = periodStart.getTime();
    const periodEndTime = periodEnd.getTime();

    return readingSessions
      .filter(session => {
        if (!session.endTime || !session.startTime) return false;
        const sessionStart = Math.max(session.startTime, periodStartTime);
        const sessionEnd = Math.min(session.endTime, periodEndTime);
        return sessionEnd > sessionStart;
      })
      .reduce((total, session) => {
        const sessionStart = Math.max(session.startTime, periodStartTime);
        const sessionEnd = Math.min(session.endTime || Date.now(), periodEndTime);
        const minutes = Math.floor((sessionEnd - sessionStart) / (1000 * 60));
        return total + minutes;
      }, 0);
  }, [readingSessions, goalPeriod]);

  const goalPercentage = useMemo(() => {
    if (readingGoal === 0) return 0;
    return Math.min(100, (minutesReadForPeriod / readingGoal) * 100);
  }, [minutesReadForPeriod, readingGoal]);

  const handleSetGoal = () => {
    const goal = parseInt(goalInput, 10);
    const maxMinutes = selectedPeriod === 'day' ? 1440 : selectedPeriod === 'week' ? 10080 : selectedPeriod === 'month' ? 43200 : 525600;
    if (goal > 0 && goal <= maxMinutes) {
      setReadingGoal(goal);
      setGoalPeriod(selectedPeriod);
      localStorage.setItem(READING_GOAL_KEY, goal.toString());
      localStorage.setItem(READING_GOAL_PERIOD_KEY, selectedPeriod);
      setShowGoalModal(false);
      setGoalInput('');
    }
  };

  const handleEditGoal = () => {
    setGoalInput(readingGoal > 0 ? readingGoal.toString() : '');
    setSelectedPeriod(goalPeriod);
    setShowGoalModal(true);
  };

  const getPeriodLabel = (period: GoalPeriod): string => {
    switch (period) {
      case 'day': return 'Today';
      case 'week': return 'This Week';
      case 'month': return 'This Month';
      case 'year': return 'This Year';
      default: return 'Today';
    }
  };

  // Widget swipe handling
  const hasReadingGoal = readingGoal > 0;
  const hasContinueReading = currentlyReading.length > 0;
  // Always show Reading Goal widget, optionally show Continue Reading
  const availableWidgets = hasContinueReading ? 2 : 1;

  const handleDragEnd = (_event: MouseEvent | TouchEvent | PointerEvent, info: PanInfo) => {
    const threshold = 50;
    if (availableWidgets <= 1) return;

    // Swipe left (negative offset) = move to next widget (index +1)
    // Swipe right (positive offset) = move to previous widget (index -1)
    if (info.offset.x < -threshold && widgetIndex < availableWidgets - 1) {
      setWidgetIndex(prev => prev + 1);
    } else if (info.offset.x > threshold && widgetIndex > 0) {
      setWidgetIndex(prev => prev - 1);
    }
  };

  const filteredBooks = useMemo(() => {
    let result = books.filter(book =>
      book.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
      book.author.toLowerCase().includes(searchQuery.toLowerCase())
    );

    // Apply filter
    switch (filterMode) {
      case 'reading':
        result = result.filter(b => b.progress > 0 && b.progress < 100);
        break;
      case 'completed':
        result = result.filter(b => b.progress >= 100);
        break;
      case 'unread':
        result = result.filter(b => b.progress === 0);
        break;
      case 'epub':
        result = result.filter(b => b.fileType === 'epub');
        break;
      case 'pdf':
        result = result.filter(b => b.fileType === 'pdf');
        break;
    }

    // Apply sort
    result.sort((a, b) => {
      switch (sortMode) {
        case 'title': return a.title.localeCompare(b.title);
        case 'author': return a.author.localeCompare(b.author);
        case 'recent': return (b.lastReadAt || 0) - (a.lastReadAt || 0);
        case 'progress': return b.progress - a.progress;
        default: return b.addedAt - a.addedAt;
      }
    });

    return result;
  }, [books, searchQuery, filterMode, sortMode]);

  const [tbrSuccessVisible, setTbrSuccessVisible] = useState(false);

  const handleMarkTBR = async (book: Book) => {
    await markBookAs(book.id, 'want-to-read');
    await addToTBR(book.id);
    setTbrSuccessVisible(true);
    window.setTimeout(() => setTbrSuccessVisible(false), 2500);
  };

  const handleMarkCompleted = async (book: Book) => {
    await markBookAs(book.id, 'completed');
    setCompletedBookForModal(book);
  };

  useEffect(() => {
    if (!listMenuBookId) return;
    const close = () => setListMenuBookId(null);
    document.addEventListener('click', close);
    return () => document.removeEventListener('click', close);
  }, [listMenuBookId]);

  const handleFileUpload = useCallback(async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setUploading(true);

    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      setUploadProgress(`Processing ${file.name}... (${i + 1}/${files.length})`);
      try {
        await addBook(file);
      } catch (err) {
        console.error('Failed to add book:', err);
        setUploadProgress(`Failed to process ${file.name}`);
        await new Promise(r => setTimeout(r, 1500));
      }
    }

    setUploading(false);
    setUploadProgress('');
    setShowUpload(false);
  }, []);

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    handleFileUpload(e.dataTransfer.files);
  }, [handleFileUpload]);

  const greeting = () => {
    const hour = new Date().getHours();
    if (hour < 12) return 'Good morning';
    if (hour < 17) return 'Good afternoon';
    return 'Good evening';
  };

  const activeSortLabel = SORT_OPTIONS.find(o => o.value === sortMode)?.label || 'Sort';

  return (
    <div className={styles.page}>
      {/* Header */}
      <header className={styles.header}>
        <div className={styles.headerTop}>
          <div>
            <p className={styles.greeting}>
              {greeting()}{isAuthenticated && user ? `, ${user.displayName.split(' ')[0]}` : ''}
            </p>
            <h1 className={styles.pageTitle}>My Library</h1>
          </div>
          <div className={styles.headerActions}>
            <button
              className={styles.themeBtn}
              onClick={toggleTheme}
              aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
            >
              {isDark ? <Sun size={20} /> : <Moon size={20} />}
            </button>
            <button
              className={styles.profileBtn}
              onClick={() => navigate('/profile')}
            >
              {isAuthenticated && user?.avatar ? (
                <span className={styles.profileEmoji}>{user.avatar}</span>
              ) : isAuthenticated && user ? (
                <span className={styles.profileInitial}>
                  {user.displayName.charAt(0).toUpperCase()}
                </span>
              ) : (
                <UserIcon size={20} />
              )}
            </button>
          </div>
        </div>

        {/* Search bar */}
        <div className={styles.searchBar}>
          <Search size={18} className={styles.searchIcon} />
          <input
            type="text"
            placeholder="Search by title or author..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className={styles.searchInput}
          />
          {searchQuery && (
            <button className={styles.clearSearch} onClick={() => setSearchQuery('')}>
              <X size={16} />
            </button>
          )}
        </div>
      </header>

      {/* Swipeable Widgets: Reading Goal & Continue Reading */}
      {!searchQuery && filterMode === 'all' && (
        <section className={styles.section}>
          <motion.div
            className={styles.widgetContainer}
            drag={availableWidgets > 1 && !isTablet ? "x" : false}
            dragConstraints={{ left: 0, right: 0 }}
            dragElastic={0.2}
            onDragEnd={handleDragEnd}
            animate={{ 
              x: availableWidgets <= 1 || isTablet
                ? 0 
                : widgetIndex === 0 
                  ? 0 
                  : `-50%`
            }}
            transition={{ type: 'spring', stiffness: 300, damping: 30 }}
            style={{
              cursor: availableWidgets > 1 && !isTablet ? 'grab' : 'default',
            }}
          >
            {/* Continue Reading Widget */}
            {hasContinueReading && (
              <div className={styles.widget}>
                <div className={styles.sectionHeader}>
                  <div className={styles.sectionTitleWrap}>
                    <TrendingUp size={22} />
                    <h2 className={styles.sectionTitle}>Continue Reading</h2>
                  </div>
                </div>
                <div className={styles.horizontalScroll}>
                  {currentlyReading.map((book, i) => (
                    <div key={book.id} className={styles.continueCard} onClick={() => navigate(`/read/${book.id}`)}>
                      <motion.div
                        initial={{ opacity: 0, x: 20 }}
                        animate={{ opacity: 1, x: 0 }}
                        transition={{ delay: i * 0.1 }}
                        className={styles.continueInner}
                      >
                        <div className={styles.continueCover}>
                          {book.coverUrl || book.coverBlob ? (
                            <CoverImage coverBlob={book.coverBlob} coverUrl={book.coverUrl} alt={book.title} />
                          ) : (
                            <div className={styles.continuePlaceholder}>
                              <BookOpen size={20} />
                            </div>
                          )}
                        </div>
                        <div className={styles.continueInfo}>
                          <h3>{book.title}</h3>
                          <p>{book.author}</p>
                          <div className={styles.continueProgress}>
                            <div className={styles.progressTrack}>
                              <div
                                className={styles.progressFill}
                                style={{ width: `${book.progress}%` }}
                              />
                            </div>
                            <span>{Math.round(book.progress)}%</span>
                          </div>
                          <button className={styles.continueBtn}>Continue</button>
                        </div>
                      </motion.div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Reading Goal Widget - Always show */}
            <div className={styles.widget}>
                <div className={styles.sectionHeader}>
                  <div className={styles.sectionTitleWrap}>
                    <Target size={22} />
                    <h2 className={styles.sectionTitle}>Reading Goal</h2>
                  </div>
                </div>
                <div className={styles.goalContainer}>
                  {readingGoal > 0 ? (
                    <ReadingGoalProgress
                      completed={minutesReadForPeriod}
                      goal={readingGoal}
                      percentage={goalPercentage}
                      period={goalPeriod}
                      periodLabel={getPeriodLabel(goalPeriod)}
                      onEdit={handleEditGoal}
                      onViewAll={() => navigate('/reading-stats')}
                    />
                  ) : (
                    <div className={styles.noGoal}>
                      <Target size={32} />
                      <p>Set a daily reading goal to track your progress</p>
                      <button className={styles.setGoalBtn} onClick={() => setShowGoalModal(true)}>
                        Set Goal
                      </button>
                    </div>
                  )}
                </div>
              </div>
          </motion.div>

          {/* Page Indicators - Only show on mobile when swipeable */}
          {availableWidgets > 1 && (
            <div className={styles.widgetIndicators}>
              {Array.from({ length: availableWidgets }).map((_, i) => (
                <button
                  key={i}
                  className={`${styles.indicator} ${widgetIndex === i ? styles.indicatorActive : ''}`}
                  onClick={() => setWidgetIndex(i)}
                  aria-label={`Go to widget ${i + 1}`}
                />
              ))}
            </div>
          )}
        </section>
      )}

      {/* All Books header + filters */}
      <section className={styles.section}>
        <div className={styles.sectionHeader}>
          <h2 className={styles.sectionTitle}>
            {searchQuery ? `Results for "${searchQuery}"` : 'All Books'}
            {filteredBooks.length > 0 && (
              <span className={styles.bookCount}>{filteredBooks.length}</span>
            )}
          </h2>
          <div className={styles.viewControls}>
            <button
              className={styles.sortBtn}
              onClick={() => setShowSortSheet(true)}
              title={activeSortLabel}
            >
              <SlidersHorizontal size={18} />
            </button>
            <button
              className={`${styles.viewBtn} ${viewMode === 'grid' ? styles.viewBtnActive : ''}`}
              onClick={() => setViewMode('grid')}
            >
              <Grid3X3 size={18} />
            </button>
            <button
              className={`${styles.viewBtn} ${viewMode === 'list' ? styles.viewBtnActive : ''}`}
              onClick={() => setViewMode('list')}
            >
              <List size={18} />
            </button>
          </div>
        </div>

        {/* Filter chips row */}
        <div className={styles.filterRow}>
          <div className={styles.filterChips}>
            {FILTER_OPTIONS.map(opt => (
              <button
                key={opt.value}
                className={`${styles.filterChip} ${filterMode === opt.value ? styles.filterChipActive : ''}`}
                onClick={() => setFilterMode(opt.value)}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {filteredBooks.length === 0 ? (
          <div className={styles.emptyState}>
            <div className={styles.emptyIcon}>
              <BookOpen size={48} strokeWidth={1.2} />
            </div>
            <h3>
              {searchQuery ? 'No books found' : filterMode !== 'all' ? 'No matching books' : 'Your library is empty'}
            </h3>
            <p>
              {searchQuery
                ? 'Try a different search term'
                : filterMode !== 'all'
                  ? 'Try a different filter'
                  : 'Upload your first ebook to get started'}
            </p>
            {!searchQuery && filterMode === 'all' && (
              <button className={styles.emptyBtn} onClick={() => setShowUpload(true)}>
                <Upload size={18} />
                Upload Books
              </button>
            )}
          </div>
        ) : viewMode === 'grid' ? (
          <div className={styles.bookGrid}>
            {filteredBooks.map((book, i) => (
              <BookCard
                key={book.id}
                book={book}
                size="medium"
                showProgress
                index={i}
                onClick={() => navigate(`/book/${book.id}`)}
                onRead={() => navigate(`/read/${book.id}`)}
                onMarkTBR={handleMarkTBR}
                onMarkCompleted={handleMarkCompleted}
              />
            ))}
          </div>
        ) : (
          <div className={styles.bookList}>
            {filteredBooks.map((book, i) => (
              <motion.div
                key={book.id}
                className={styles.listItem}
                initial={{ opacity: 0, x: -10 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: i * 0.03 }}
                onClick={() => navigate(`/book/${book.id}`)}
              >
                <div className={styles.listCover}>
                  {(book.coverUrl || book.coverBlob) ? (
                    <CoverImage coverBlob={book.coverBlob} coverUrl={book.coverUrl} alt={book.title} />
                  ) : (
                    <div className={styles.listPlaceholder}>
                      <BookOpen size={16} />
                    </div>
                  )}
                </div>
                <div className={styles.listInfo}>
                  <h3>{book.title}</h3>
                  <p>{book.author}</p>
                  {book.progress > 0 && (
                    <div className={styles.listProgress}>
                      <div className={styles.progressTrack}>
                        <div className={styles.progressFill} style={{ width: `${book.progress}%` }} />
                      </div>
                      <span>{Math.round(book.progress)}%</span>
                    </div>
                  )}
                </div>
                <div className={styles.listActions}>
                  <button
                    type="button"
                    className={styles.listMenuBtn}
                    onClick={(e) => { e.stopPropagation(); setListMenuBookId(listMenuBookId === book.id ? null : book.id); }}
                    aria-label="Book actions"
                  >
                    <MoreVertical size={18} />
                  </button>
                  {listMenuBookId === book.id && (
                    <div className={styles.listDropdown} onClick={(e) => e.stopPropagation()}>
                      <button type="button" className={styles.listDropdownItem} onClick={() => { handleMarkTBR(book); setListMenuBookId(null); }}>
                        <ListTodo size={16} />
                        Mark as TBR
                      </button>
                      <button type="button" className={styles.listDropdownItem} onClick={() => { handleMarkCompleted(book); setListMenuBookId(null); }}>
                        <CheckCircle2 size={16} />
                        Mark as completed
                      </button>
                    </div>
                  )}
                  <button
                    className={styles.listReadBtn}
                    onClick={(e) => { e.stopPropagation(); navigate(`/read/${book.id}`); }}
                  >
                    <Play size={14} fill="currentColor" />
                    {book.progress > 0 ? 'Continue' : 'Read'}
                  </button>
                </div>
              </motion.div>
            ))}
          </div>
        )}
      </section>

      {/* Sort Sheet */}
      <AnimatePresence>
        {showSortSheet && (
          <motion.div
            className={styles.overlay}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setShowSortSheet(false)}
          >
            <motion.div
              className={styles.sortSheet}
              initial={{ y: '100%' }}
              animate={{ y: 0 }}
              exit={{ y: '100%' }}
              transition={{ type: 'spring', damping: 30, stiffness: 400 }}
              onClick={(e) => e.stopPropagation()}
            >
              <div className={styles.modalHandle} />
              <h3 className={styles.sortSheetTitle}>Sort By</h3>
              <div className={styles.sortOptions}>
                {SORT_OPTIONS.map(opt => (
                  <button
                    key={opt.value}
                    className={`${styles.sortOption} ${sortMode === opt.value ? styles.sortOptionActive : ''}`}
                    onClick={() => { setSortMode(opt.value); setShowSortSheet(false); }}
                  >
                    <span>{opt.label}</span>
                    {sortMode === opt.value && <Check size={18} />}
                  </button>
                ))}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Upload Modal */}
      <AnimatePresence>
        {showUpload && (
          <motion.div
            className={styles.overlay}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => !uploading && setShowUpload(false)}
          >
            <motion.div
              className={styles.uploadModal}
              initial={{ y: '100%' }}
              animate={{ y: 0 }}
              exit={{ y: '100%' }}
              transition={{ type: 'spring', damping: 30, stiffness: 400 }}
              onClick={(e) => e.stopPropagation()}
              onDragOver={(e) => e.preventDefault()}
              onDrop={handleDrop}
            >
              <div className={styles.modalHandle} />
              <h3>Upload Books</h3>
              <p className={styles.uploadHint}>Supports EPUB and PDF files</p>

              <div
                className={styles.dropZone}
                onClick={() => fileInputRef.current?.click()}
              >
                <Upload size={32} strokeWidth={1.5} />
                <span>Tap to browse or drag files here</span>
                <span className={styles.dropFormats}>EPUB, PDF</span>
              </div>

              <input
                ref={fileInputRef}
                type="file"
                accept=".epub,.pdf"
                multiple
                onChange={(e) => handleFileUpload(e.target.files)}
                className={styles.fileInput}
              />

              {uploading && (
                <div className={styles.uploadingState}>
                  <div className={styles.uploadSpinner} />
                  <p>{uploadProgress}</p>
                </div>
              )}

              <button
                className={styles.cancelBtn}
                onClick={() => !uploading && setShowUpload(false)}
                disabled={uploading}
              >
                Cancel
              </button>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* TBR success toast */}
      <AnimatePresence>
        {tbrSuccessVisible && (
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

      {/* Congrats modal when marking a book completed from library */}
      <AnimatePresence>
        {completedBookForModal && (
          <CongratsModal
            book={{ id: completedBookForModal.id, title: completedBookForModal.title, author: completedBookForModal.author }}
            onClose={() => setCompletedBookForModal(null)}
          />
        )}
      </AnimatePresence>

      {/* Reading Goal Modal */}
      <AnimatePresence>
        {showGoalModal && (
          <motion.div
            className={styles.overlay}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setShowGoalModal(false)}
          >
            <motion.div
              className={styles.goalModal}
              initial={{ y: '100%' }}
              animate={{ y: 0 }}
              exit={{ y: '100%' }}
              transition={{ type: 'spring', damping: 30, stiffness: 400 }}
              onClick={(e) => e.stopPropagation()}
            >
              <div className={styles.modalHandle} />
              <h3>Set Reading Goal</h3>
              <p className={styles.goalHint}>
                How many minutes would you like to read?
              </p>
              
              {/* Period Selector */}
              <div className={styles.periodSelector}>
                <label className={styles.periodLabel}>Period:</label>
                <div className={styles.periodTabs}>
                  <button
                    type="button"
                    className={`${styles.periodTab} ${selectedPeriod === 'day' ? styles.periodTabActive : ''}`}
                    onClick={() => setSelectedPeriod('day')}
                  >
                    Day
                  </button>
                  <button
                    type="button"
                    className={`${styles.periodTab} ${selectedPeriod === 'week' ? styles.periodTabActive : ''}`}
                    onClick={() => setSelectedPeriod('week')}
                  >
                    Week
                  </button>
                  <button
                    type="button"
                    className={`${styles.periodTab} ${selectedPeriod === 'month' ? styles.periodTabActive : ''}`}
                    onClick={() => setSelectedPeriod('month')}
                  >
                    Month
                  </button>
                  <button
                    type="button"
                    className={`${styles.periodTab} ${selectedPeriod === 'year' ? styles.periodTabActive : ''}`}
                    onClick={() => setSelectedPeriod('year')}
                  >
                    Year
                  </button>
                </div>
              </div>

              <div className={styles.goalInputGroup}>
                <input
                  type="number"
                  min="1"
                  max={selectedPeriod === 'day' ? 1440 : selectedPeriod === 'week' ? 10080 : selectedPeriod === 'month' ? 43200 : 525600}
                  value={goalInput}
                  onChange={(e) => setGoalInput(e.target.value)}
                  placeholder="Enter minutes"
                  className={styles.goalInput}
                  autoFocus
                />
                <span className={styles.goalUnit}>minutes</span>
              </div>
              <div className={styles.goalActions}>
                <button
                  className={styles.goalCancelBtn}
                  onClick={() => {
                    setShowGoalModal(false);
                    setGoalInput('');
                  }}
                >
                  Cancel
                </button>
                <button
                  className={styles.goalSaveBtn}
                  onClick={handleSetGoal}
                  disabled={!goalInput || parseInt(goalInput, 10) <= 0}
                >
                  Save Goal
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* FAB */}
      {!showUpload && (
        <motion.button
          className={styles.fab}
          onClick={() => setShowUpload(true)}
          whileTap={{ scale: 0.9 }}
          initial={{ scale: 0, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ delay: 0.5 }}
        >
          <Plus size={24} />
        </motion.button>
      )}
    </div>
  );
}
