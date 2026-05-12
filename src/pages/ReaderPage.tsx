import { useEffect, useRef, useState, useCallback, type CSSProperties } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  ChevronLeft, List, Settings, Sun, Type,
  Minus, Plus, ChevronRight, X, AlertCircle,
  BookOpen, Columns2, AlignJustify, ScrollText,
  BookMarked, Pause, Play, Headphones,
} from 'lucide-react';
import ePub, { type Book as EpubBook, type Rendition, type NavItem } from 'epubjs';
import AudioBookPlayer from '../components/AudioBookPlayer';
import * as pdfjsLib from 'pdfjs-dist';
import { useBook, updateReadingProgress } from '../hooks/useBooks';
import { useTheme } from '../hooks/useTheme';
import { normalizeSectionHref } from '../utils/bookChunks';
import styles from './ReaderPage.module.css';

pdfjsLib.GlobalWorkerOptions.workerSrc = `https://cdnjs.cloudflare.com/ajax/libs/pdf.js/4.9.155/pdf.worker.min.mjs`;

type Theme = 'light' | 'sepia' | 'dark';
type ViewMode = 'single' | 'double' | 'scroll';

interface TocItem {
  label: string;
  href: string;
  level: number;
  index: number; // chapter number (1-based, top-level only counter)
}

// Detect tablet (width >= 768px)
const isTablet = () => typeof window !== 'undefined' && window.innerWidth >= 768;

// Reader preferences storage keys
const READER_VIEW_MODE_KEY = 'lumine_reader_view_mode';
const READER_FONT_SIZE_KEY = 'lumine_reader_font_size';
const READER_FONT_FAMILY_KEY = 'lumine_reader_font_family';
const READER_GUIDED_PACING_KEY = 'lumine_reader_guided_pacing';
const READER_GUIDED_PACING_WPM_KEY = 'lumine_reader_guided_pacing_wpm';
const READER_FOCUS_TUNNEL_KEY = 'lumine_reader_focus_tunnel';
const READER_FOCUS_TUNNEL_LINES_KEY = 'lumine_reader_focus_tunnel_lines';
const READER_AUDIOBOOK_KEY = 'lumine_reader_audiobook';
const READER_AUDIOBOOK_SKIP_TRANSLATE_KEY = 'lumine_reader_audiobook_skip_translate';

// Available fonts
const FONT_OPTIONS = [
  { value: 'default', label: 'Book Default' },
  { value: 'Georgia, serif', label: 'Georgia' },
  { value: 'Times New Roman, serif', label: 'Times New Roman' },
  { value: 'Palatino, Palatino Linotype, serif', label: 'Palatino' },
  { value: 'Garamond, serif', label: 'Garamond' },
  { value: 'Merriweather, serif', label: 'Merriweather' },
  { value: 'Lora, serif', label: 'Lora' },
  { value: 'system-ui, -apple-system, sans-serif', label: 'System' },
  { value: 'Helvetica Neue, Arial, sans-serif', label: 'Helvetica' },
  { value: 'Roboto, sans-serif', label: 'Roboto' },
  { value: 'Open Sans, sans-serif', label: 'Open Sans' },
  { value: 'Lato, sans-serif', label: 'Lato' },
  { value: 'Courier New, monospace', label: 'Courier New' },
  { value: 'Monaco, monospace', label: 'Monaco' },
];

function getStoredViewMode(): ViewMode {
  try {
    const stored = localStorage.getItem(READER_VIEW_MODE_KEY);
    if (stored === 'single' || stored === 'double' || stored === 'scroll') {
      return stored;
    }
  } catch {}
  return isTablet() ? 'double' : 'single';
}

function getStoredFontSize(): number {
  try {
    const stored = localStorage.getItem(READER_FONT_SIZE_KEY);
    if (stored) {
      const size = parseInt(stored, 10);
      if (size >= 70 && size <= 150) return size;
    }
  } catch {}
  return 100;
}

function getStoredFontFamily(): string {
  try {
    const stored = localStorage.getItem(READER_FONT_FAMILY_KEY);
    if (stored) return stored;
  } catch {}
  return 'default';
}

function getStoredGuidedPacingEnabled(): boolean {
  try {
    return localStorage.getItem(READER_GUIDED_PACING_KEY) === 'true';
  } catch {}
  return false;
}

function getStoredGuidedPacingWpm(): number {
  try {
    const stored = localStorage.getItem(READER_GUIDED_PACING_WPM_KEY);
    if (stored) {
      const value = parseInt(stored, 10);
      if (value >= 80 && value <= 800) return value;
    }
  } catch {}
  return 220;
}

function getStoredFocusTunnelEnabled(): boolean {
  try {
    return localStorage.getItem(READER_FOCUS_TUNNEL_KEY) === 'true';
  } catch {}
  return false;
}

function getStoredFocusTunnelLines(): number {
  try {
    const stored = localStorage.getItem(READER_FOCUS_TUNNEL_LINES_KEY);
    if (stored) {
      const value = parseInt(stored, 10);
      if (value >= 3 && value <= 5) return value;
    }
  } catch {}
  return 4;
}

function getStoredAudiobookEnabled(): boolean {
  try {
    return localStorage.getItem(READER_AUDIOBOOK_KEY) === 'true';
  } catch {}
  return false;
}

function getStoredAudiobookSkipTranslate(): boolean {
  try {
    return localStorage.getItem(READER_AUDIOBOOK_SKIP_TRANSLATE_KEY) === 'true';
  } catch {}
  return false;
}

/** Guard epub.js Rendition.injectIdentifier when book.packaging is undefined (avoids TypeError in spine hooks) */
function patchRenditionInjectIdentifier(rendition: Rendition) {
  const r = rendition as any;
  if (typeof r?.injectIdentifier !== 'function') return;
  const original = r.injectIdentifier.bind(r);
  r.injectIdentifier = function (doc: Document, section: unknown) {
    if (!r.book?.packaging?.metadata) return;
    try {
      original(doc, section);
    } catch (_) {
      // no-op if inject fails
    }
  };
}

export default function ReaderPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const book = useBook(id);

  const viewerRef = useRef<HTMLDivElement>(null);
  const renditionRef = useRef<Rendition | null>(null);
  const epubBookRef = useRef<EpubBook | null>(null);
  const observerRef = useRef<MutationObserver | null>(null);
  const initedRef = useRef(false);

  const [showUI, setShowUI] = useState(true);
  const [showToc, setShowToc] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [showAudiobookPanel, setShowAudiobookPanel] = useState(false);
  const [toc, setToc] = useState<TocItem[]>([]);
  const [currentChapter, setCurrentChapter] = useState('');
  const [progress, setProgress] = useState(0);
  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(0);
  const { isDark: appIsDark } = useTheme();
  const [theme, setTheme] = useState<Theme>(appIsDark ? 'dark' : 'light');
  const [fontSize, setFontSize] = useState(getStoredFontSize);
  const [viewMode, setViewMode] = useState<ViewMode>(getStoredViewMode);
  const [fontFamily, setFontFamily] = useState<string>(getStoredFontFamily);
  const [guidedPacingEnabled, setGuidedPacingEnabled] = useState<boolean>(getStoredGuidedPacingEnabled);
  const [guidedPacingWpm, setGuidedPacingWpm] = useState<number>(getStoredGuidedPacingWpm);
  const [guidedPacingPaused, setGuidedPacingPaused] = useState(false);
  const [focusTunnelEnabled, setFocusTunnelEnabled] = useState<boolean>(getStoredFocusTunnelEnabled);
  const [focusTunnelLines, setFocusTunnelLines] = useState<number>(getStoredFocusTunnelLines);
  const [pacerY, setPacerY] = useState(32);
  const [pacerLane, setPacerLane] = useState<'full' | 'left' | 'right'>('full');
  const [bookDefaultFont, setBookDefaultFont] = useState<string>('Georgia, serif');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedText, setSelectedText] = useState<string>('');
  const [selectedTextFull, setSelectedTextFull] = useState<string>('');
  const [showDictionary, setShowDictionary] = useState(false);
  const [dictionaryResult, setDictionaryResult] = useState<any>(null);
  // Audiobook (browser voice, pitch by punctuation)
  const [audiobookEnabled, setAudiobookEnabled] = useState(getStoredAudiobookEnabled);
  const [audiobookSkipTranslate, setAudiobookSkipTranslate] = useState(getStoredAudiobookSkipTranslate);
  const [sectionText, setSectionText] = useState('');
  const [currentSectionHref, setCurrentSectionHref] = useState('');

  // PDF state
  const [pdfDoc, setPdfDoc] = useState<any>(null);
  const pdfCanvasRef = useRef<HTMLCanvasElement>(null);
  const pacingProgressRef = useRef(0); // progress in pixels along pacing path
  const pacingLastTsRef = useRef<number | null>(null);
  const pacingTargetsRef = useRef<{ full: number[]; left: number[]; right: number[] }>({
    full: [],
    left: [],
    right: [],
  });
  const pacingLastRefreshRef = useRef(0);

  // Update section text for audiobook – fetch as soon as rendition is ready and when chapter/location changes
  useEffect(() => {
    if (!audiobookEnabled || book?.fileType !== 'epub') return;
    let cancelled = false;
    const run = async () => {
      const rendition = renditionRef.current;
      if (!rendition) return;
      try {
        const contents = await (rendition as any).getContents?.();
        const c = contents && contents[0];
        const doc = c?.document;
        const text = (doc?.body?.innerText || '').trim();
        if (!cancelled) setSectionText(text);
      } catch {
        if (!cancelled) setSectionText('');
      }
    };
    const t = setTimeout(run, 0);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [audiobookEnabled, book?.fileType, currentChapter, loading]);

  // In scroll mode, keep chapter in sync with scroll position (epub.js may not fire relocated on scroll)
  useEffect(() => {
    if (book?.fileType !== 'epub' || viewMode !== 'scroll' || loading || error) return;
    const viewer = viewerRef.current;
    const rendition = renditionRef.current;
    if (!viewer || !rendition) return;
    let ticking = false;
    const updateChapterFromScroll = () => {
      if (!ticking) {
        window.requestAnimationFrame(() => {
          ticking = false;
          try {
            const loc = (rendition as any).location?.start;
            if (loc?.href) {
              const chapter = toc.find((item) => item.href && loc.href.includes(item.href.split('#')[0]));
              if (chapter) {
                setCurrentChapter(chapter.label);
                setCurrentSectionHref(normalizeSectionHref(loc.href));
              }
            }
          } catch {}
        });
        ticking = true;
      }
    };
    const scrollEl = viewer.querySelector('.epub-view') || viewer.querySelector('.epub-container') || viewer.firstElementChild || viewer;
    scrollEl.addEventListener('scroll', updateChapterFromScroll, { passive: true });
    return () => scrollEl.removeEventListener('scroll', updateChapterFromScroll);
  }, [book?.fileType, viewMode, loading, error, toc]);

  // Clear selection when clicking outside (but not when clicking dictionary or audiobook bar)
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      if (target.closest('.dictionaryPanel') || target.closest('[title*="Look up"]') || target.closest('button[title*="Look up"]')) {
        return;
      }
      // Don't clear when clicking bottom bar / audiobook player so copy-then-play works
      if (target.closest('[class*="bottomBar"]') || target.closest('[class*="footer"]')) {
        return;
      }
      setTimeout(() => {
        if (!showDictionary) {
          setSelectedText('');
          setSelectedTextFull('');
        }
      }, 200);
    };

    document.addEventListener('click', handleClickOutside);
    return () => document.removeEventListener('click', handleClickOutside);
  }, [showDictionary]);

  // Global keyboard navigation (works regardless of iframe focus)
  useEffect(() => {
    if (loading || error) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (showToc || showSettings || showDictionary) return;

      switch (e.key) {
        case 'ArrowRight':
        case 'ArrowDown':
          e.preventDefault();
          goNext();
          break;
        case 'ArrowLeft':
        case 'ArrowUp':
          e.preventDefault();
          goPrev();
          break;
        case ' ':
          e.preventDefault();
          if (e.shiftKey) goPrev();
          else goNext();
          break;
        case 'Escape':
          e.preventDefault();
          if (showDictionary) {
            setShowDictionary(false);
            setDictionaryResult(null);
            setSelectedText('');
          } else {
            setShowUI(prev => !prev);
          }
          break;
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [loading, error, showToc, showSettings, showDictionary]);

  // Rebuild rendition when viewMode changes
  const rebuildRendition = useCallback(async (mode: ViewMode) => {
    if (!epubBookRef.current || !viewerRef.current) return;
    const epubBook = epubBookRef.current;

    // Save current location
    let currentCfi: string | undefined;
    try {
      const loc = renditionRef.current?.location;
      currentCfi = (loc as any)?.start?.cfi;
    } catch {}

    // Destroy old rendition
    if (renditionRef.current) {
      try { renditionRef.current.destroy(); } catch {}
      renditionRef.current = null;
    }

    // Clear viewer container
    if (viewerRef.current) {
      viewerRef.current.innerHTML = '';
    }

    const isDouble = mode === 'double';
    const isScroll = mode === 'scroll';

    const rendition = epubBook.renderTo(viewerRef.current!, {
      width: '100%',
      height: '100%',
      spread: isDouble ? 'always' : 'none',
      flow: isScroll ? 'scrolled-doc' : 'paginated',
      allowScriptedContent: true, // required for epub.js hooks; we strip allow-scripts in rendered callback for copy/paste
    });
    patchRenditionInjectIdentifier(rendition);

    renditionRef.current = rendition;
    const currentFont = fontFamily === 'default' ? bookDefaultFont : fontFamily;
    applyTheme(rendition, theme, fontSize, currentFont);

    // Display at saved location or beginning
    if (currentCfi) {
      await rendition.display(currentCfi);
    } else {
      await rendition.display();
    }

    // Re-attach relocated handler so chapter and section stay in sync with the current page
    rendition.on('relocated', (location: any) => {
      const loc = location.start;
      if (loc) {
        try {
          const prog = epubBook.locations.percentageFromCfi(loc.cfi);
          const pageNum = epubBook.locations.locationFromCfi(loc.cfi);
          setProgress(prog * 100);
          setCurrentPage(pageNum || 1);
          updateReadingProgress(book!.id, prog * 100, pageNum || undefined, loc.cfi, undefined);
        } catch {}
        const chapter = toc.find((item) => loc.href && item.href && loc.href.includes(item.href.split('#')[0]));
        if (chapter) setCurrentChapter(chapter.label);
        setCurrentSectionHref(loc.href ? normalizeSectionHref(loc.href) : '');
      }
    });

    rendition.on('keyup', (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight' || e.key === 'ArrowDown') rendition.next();
      if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') rendition.prev();
    });

    // Enable text selection and handle selection events
    rendition.on('selected', (cfiRange: string, contents: any) => {
      if (contents) {
        const text = contents.toString().trim();
        const cleanText = text.replace(/\s+/g, ' ');
        const word = cleanText.replace(/^[^\w]+|[^\w]+$/g, '').toLowerCase();
        setSelectedTextFull(text);
        setSelectedText(word && word.length > 0 ? word : '');
      } else {
        setSelectedTextFull('');
        setSelectedText('');
      }
    });

    // Listen for text selection changes in the iframe
    const checkSelection = () => {
      try {
        const manager = (rendition as any).manager;
        const views = manager?.views || manager._views || [];
        for (const view of views) {
          try {
            const container = view?.manager?.container || view?.container;
            if (container) {
              const iframe = container.querySelector('iframe');
              if (iframe && iframe.contentWindow && iframe.contentDocument) {
                const selection = iframe.contentWindow.getSelection() || iframe.contentDocument.getSelection();
                if (selection && selection.toString().trim()) {
                  const text = selection.toString().trim();
                  const word = text.replace(/^[^\w]+|[^\w]+$/g, '').toLowerCase();
                  setSelectedTextFull(text);
                  setSelectedText(word && word.length > 0 ? word : '');
                  return;
                }
              }
            }
          } catch (err) {
            // Continue to next view
          }
        }
        const windowSelection = window.getSelection();
        if (windowSelection && windowSelection.toString().trim()) {
          const text = windowSelection.toString().trim();
          const word = text.replace(/^[^\w]+|[^\w]+$/g, '').toLowerCase();
          setSelectedTextFull(text);
          setSelectedText(word && word.length > 0 ? word : '');
          return;
        }
        setSelectedTextFull('');
        setSelectedText('');
      } catch (err) {
        // Ignore errors
      }
    };

    // Add selection listeners
    const addSelectionListeners = () => {
      try {
        const manager = (rendition as any).manager;
        const views = manager?.views;
        if (views && views.length > 0) {
          const view = views[0];
          const iframe = view?.manager?.container?.querySelector('iframe');
          if (iframe && iframe.contentWindow && iframe.contentDocument) {
            iframe.contentWindow.addEventListener('mouseup', checkSelection);
            iframe.contentWindow.addEventListener('touchend', checkSelection);
            iframe.contentDocument.addEventListener('selectionchange', checkSelection);
          }
        }
      } catch (err) {
        // Ignore errors
      }
    };

    // Enable text selection in rendered content and fix copy (strip broken EPUB fonts that cause OTS errors)
    rendition.on('rendered', (section: any, view: any) => {
      const iframe = view?.manager?.container?.querySelector('iframe');
      if (iframe && iframe.contentDocument) {
        const doc = iframe.contentDocument;
        // Force sandbox so copy/paste works and browser doesn't show escape warning (epub.js may set allow-scripts)
        try { iframe.setAttribute('sandbox', 'allow-same-origin'); } catch (_) {}
        // Remove @font-face from inline styles so broken EPUB fonts don't load (OTS/sfntVersion errors)
        try {
          doc.querySelectorAll('style').forEach((el) => {
            const text = (el.textContent || '').replace(/@font-face\s*\{[^}]*\}/gi, '');
            if (text !== (el.textContent || '')) el.textContent = text;
          });
        } catch (_) {}
        // Strip @font-face from linked stylesheets (fonts often in <link>; invalid blobs cause console errors)
        try {
          doc.querySelectorAll('link[rel="stylesheet"]').forEach((link: Element) => {
            const href = (link as HTMLLinkElement).href;
            if (!href || href === '') return;
            fetch(href)
              .then((r) => r.text())
              .then((css) => {
                const stripped = css.replace(/@font-face\s*\{[^}]*\}/gi, '');
                if (stripped === css) return;
                const blob = new Blob([stripped], { type: 'text/css' });
                (link as HTMLLinkElement).href = URL.createObjectURL(blob);
              })
              .catch(() => {});
          });
        } catch (_) {}
        // Add style to enable text selection
        const style = doc.createElement('style');
        style.textContent = `
          * {
            user-select: text !important;
            -webkit-user-select: text !important;
            -moz-user-select: text !important;
            -ms-user-select: text !important;
            cursor: text !important;
            -webkit-touch-callout: default !important;
          }
          body {
            user-select: text !important;
            -webkit-user-select: text !important;
            -moz-user-select: text !important;
            -ms-user-select: text !important;
            cursor: text !important;
            -webkit-touch-callout: default !important;
          }
          p, div, span, h1, h2, h3, h4, h5, h6 {
            cursor: text !important;
            user-select: text !important;
            -webkit-user-select: text !important;
          }
        `;
        iframe.contentDocument.head.appendChild(style);
        
        // Also set on body and all elements directly
        if (iframe.contentDocument.body) {
          iframe.contentDocument.body.style.userSelect = 'text';
          iframe.contentDocument.body.style.webkitUserSelect = 'text';
          iframe.contentDocument.body.style.cursor = 'text';
          iframe.contentDocument.body.style.webkitTouchCallout = 'default';
          
          // Set on all text elements
          const allElements = iframe.contentDocument.body.querySelectorAll('*');
          allElements.forEach((el: any) => {
            if (el.style) {
              el.style.userSelect = 'text';
              el.style.webkitUserSelect = 'text';
              el.style.cursor = 'text';
            }
          });
        }
      }
      
      setTimeout(addSelectionListeners, 300);
    });
    setTimeout(addSelectionListeners, 1000);
  }, [theme, fontSize, fontFamily, bookDefaultFont, book?.id, toc]);

  // Ensure viewMode is appropriate for screen size (prevent double mode on mobile)
  useEffect(() => {
    const handleResize = () => {
      if (!isTablet() && viewMode === 'double') {
        const newMode = 'single';
        setViewMode(newMode);
        localStorage.setItem(READER_VIEW_MODE_KEY, newMode);
        if (book?.fileType === 'epub' && renditionRef.current) {
          rebuildRendition(newMode);
        }
      }
    };
    // Check on mount
    if (!isTablet() && viewMode === 'double') {
      const newMode = 'single';
      setViewMode(newMode);
      localStorage.setItem(READER_VIEW_MODE_KEY, newMode);
    }
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, [viewMode, book?.fileType, rebuildRendition]);

  // Initialize EPUB reader
  useEffect(() => {
    if (!book || book.fileType !== 'epub') return;
    if (!viewerRef.current) return;
    if (initedRef.current) return;
    initedRef.current = true;

    const initEpub = async () => {
      setLoading(true);
      setError(null);

      const timeout = setTimeout(() => {
        setError('Book is taking too long to load. The file may be corrupted or unsupported.');
        setLoading(false);
      }, 30000);

      const iframeObserver = new MutationObserver((mutations) => {
        for (const mutation of mutations) {
          mutation.addedNodes.forEach((node) => {
            if (node instanceof HTMLElement) {
              const iframes = node.tagName === 'IFRAME'
                ? [node as HTMLIFrameElement]
                : Array.from(node.querySelectorAll('iframe'));
              for (const iframe of iframes) {
                // allow-same-origin only: enables copy/paste and selection; omit allow-scripts to avoid sandbox-escape warning
                iframe.setAttribute('sandbox', 'allow-same-origin');
              }
            }
          });
        }
      });
      iframeObserver.observe(viewerRef.current!, { childList: true, subtree: true });
      observerRef.current = iframeObserver;

      try {
        if (!(book.fileBlob instanceof Blob) || book.fileBlob.size === 0) {
          throw new Error('Book file is missing or invalid.');
        }

        const arrayBuffer = await book.fileBlob.arrayBuffer();
        // Use blobUrl to avoid btoa() on Unicode (InvalidCharacterError); base64 would encode asset strings as Latin1.
        const epubBook = ePub(arrayBuffer, { replacements: 'blobUrl' });
        epubBookRef.current = epubBook;

        await Promise.race([
          epubBook.ready,
          new Promise((_, reject) =>
            setTimeout(() => reject(new Error('EPUB parsing timed out')), 15000)
          ),
        ]);

        await epubBook.loaded.resources;

        // Try to extract default font from book's CSS (non-blocking)
        (async () => {
          try {
            const spine = epubBook.spine as any;
            if (spine && spine.items && spine.items.length > 0) {
              const firstItem = spine.items[0];
              const result = await epubBook.load(firstItem.href);
              if (result) {
                const doc =
                  result instanceof Document
                    ? result
                    : new DOMParser().parseFromString(
                        typeof result === 'string' ? result : '',
                        'text/html'
                      );
                const styleTags = doc.querySelectorAll('style');
                for (const style of Array.from(styleTags)) {
                  const cssText = style.textContent || '';
                  const fontMatch = cssText.match(/font-family\s*:\s*([^;!]+)/i);
                  if (fontMatch) {
                    const font = fontMatch[1].trim().replace(/['"]/g, '').split(',')[0].trim();
                    if (font && font !== 'inherit' && font.length > 0) {
                      setBookDefaultFont(font);
                      // Update theme if using default font
                      if (fontFamily === 'default' && renditionRef.current) {
                        applyTheme(renditionRef.current, theme, fontSize, font);
                      }
                      break;
                    }
                  }
                }
              }
            }
          } catch (err) {
            // Keep default font if extraction fails
            console.debug('Could not extract book font:', err);
          }
        })();

        const isDouble = viewMode === 'double';
        const isScroll = viewMode === 'scroll';

        const rendition = epubBook.renderTo(viewerRef.current!, {
          width: '100%',
          height: '100%',
          spread: isDouble ? 'always' : 'none',
          flow: isScroll ? 'scrolled-doc' : 'paginated',
          allowScriptedContent: true, // required for epub.js hooks; we strip allow-scripts in rendered callback for copy/paste
        });
        patchRenditionInjectIdentifier(rendition);

        renditionRef.current = rendition;

        // Get TOC
        const navigation = await epubBook.loaded.navigation;
        const flatToc = flattenToc(navigation.toc);
        setToc(flatToc);

        if (book.currentCfi) {
          try {
            await rendition.display(book.currentCfi);
          } catch (displayErr) {
            // If stored location points to a missing resource/CFI, reset to start.
            console.warn('Stored CFI invalid, falling back to beginning:', displayErr);
            await rendition.display();
          }
        } else {
          await rendition.display();
        }

        // Apply theme after display so rendition and book.resources are ready (avoids replaceCss on undefined)
        const currentFont = fontFamily === 'default' ? bookDefaultFont : fontFamily;
        applyTheme(rendition, theme, fontSize, currentFont);

        clearTimeout(timeout);
        setLoading(false);

        try {
          await epubBook.locations.generate(1600);
          setTotalPages(epubBook.locations.length());
        } catch (locErr) {
          console.warn('Could not generate locations:', locErr);
        }

        rendition.on('relocated', (location: any) => {
          const loc = location.start;
          if (loc) {
            try {
              const prog = epubBook.locations.percentageFromCfi(loc.cfi);
              const pageNum = epubBook.locations.locationFromCfi(loc.cfi);
              setProgress(prog * 100);
              setCurrentPage(pageNum || 1);
              updateReadingProgress(book.id, prog * 100, pageNum || undefined, loc.cfi, undefined);
            } catch {}

            const chapter = flatToc.find((item) => {
              return loc.href.includes(item.href.split('#')[0]);
            });
            if (chapter) setCurrentChapter(chapter.label);
            setCurrentSectionHref(loc.href ? normalizeSectionHref(loc.href) : '');
          }
        });

        rendition.on('keyup', (e: KeyboardEvent) => {
          if (e.key === 'ArrowRight' || e.key === 'ArrowDown') rendition.next();
          if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') rendition.prev();
        });

        // Selection handlers for TTS (full selection) and dictionary (word)
        rendition.on('selected', (cfiRange: string, contents: any) => {
          if (contents) {
            const text = contents.toString().trim();
            const cleanText = text.replace(/\s+/g, ' ');
            const word = cleanText.replace(/^[^\w]+|[^\w]+$/g, '').toLowerCase();
            setSelectedTextFull(text);
            setSelectedText(word && word.length > 0 ? word : '');
          } else {
            setSelectedTextFull('');
            setSelectedText('');
          }
        });
        const initCheckSelection = () => {
          try {
            const manager = (rendition as any).manager;
            const views = manager?.views || manager._views || [];
            for (const view of views) {
              try {
                const container = view?.manager?.container || view?.container;
                if (container) {
                  const iframe = container.querySelector('iframe');
                  if (iframe?.contentWindow?.getSelection?.()) {
                    const sel = iframe.contentWindow.getSelection();
                    if (sel?.toString().trim()) {
                      const text = sel.toString().trim();
                      const word = text.replace(/^[^\w]+|[^\w]+$/g, '').toLowerCase();
                      setSelectedTextFull(text);
                      setSelectedText(word && word.length > 0 ? word : '');
                      return;
                    }
                  }
                }
              } catch {}
            }
            const winSel = window.getSelection();
            if (winSel?.toString().trim()) {
              const text = winSel.toString().trim();
              const word = text.replace(/^[^\w]+|[^\w]+$/g, '').toLowerCase();
              setSelectedTextFull(text);
              setSelectedText(word && word.length > 0 ? word : '');
              return;
            }
            setSelectedTextFull('');
            setSelectedText('');
          } catch {}
        };
        const initAddSelectionListeners = () => {
          try {
            const manager = (rendition as any).manager;
            const views = manager?.views;
            if (views?.length) {
              const view = views[0];
              const iframe = view?.manager?.container?.querySelector('iframe');
              if (iframe?.contentWindow && iframe?.contentDocument) {
                iframe.contentWindow.addEventListener('mouseup', initCheckSelection);
                iframe.contentWindow.addEventListener('touchend', initCheckSelection);
                iframe.contentDocument.addEventListener('selectionchange', initCheckSelection);
              }
            }
          } catch {}
        };
        rendition.on('rendered', () => {
          const view = (rendition as any).manager?.views?.[0];
          const iframe = view?.manager?.container?.querySelector('iframe');
          if (iframe?.contentDocument?.body) {
            const style = iframe.contentDocument.createElement('style');
            style.textContent = '*{user-select:text!important;-webkit-user-select:text!important}body{user-select:text!important;-webkit-user-select:text!important}';
            iframe.contentDocument.head?.appendChild(style);
            const text = (iframe.contentDocument.body.innerText || '').trim();
            setSectionText(text);
          }
          setTimeout(initAddSelectionListeners, 300);
        });
        setTimeout(initAddSelectionListeners, 1000);
      } catch (err) {
        clearTimeout(timeout);
        console.error('Failed to load EPUB:', err);
        initedRef.current = false;
        if (renditionRef.current) {
          try { renditionRef.current.destroy(); } catch {}
          renditionRef.current = null;
        }
        if (epubBookRef.current) {
          try { epubBookRef.current.destroy(); } catch {}
          epubBookRef.current = null;
        }
        setError(err instanceof Error ? err.message : 'Failed to open this book. The file or saved location may be invalid.');
        setLoading(false);
      }
    };

    initEpub();

    return () => {
      initedRef.current = false;
      if (observerRef.current) {
        observerRef.current.disconnect();
        observerRef.current = null;
      }
      if (renditionRef.current) {
        try { renditionRef.current.destroy(); } catch {}
      }
      if (epubBookRef.current) {
        try { epubBookRef.current.destroy(); } catch {}
      }
      };
  }, [book?.id, fontFamily, bookDefaultFont, theme, fontSize]);

  // Update theme when fontFamily or bookDefaultFont changes
  useEffect(() => {
    if (renditionRef.current && book?.fileType === 'epub') {
      const currentFont = fontFamily === 'default' ? bookDefaultFont : fontFamily;
      applyTheme(renditionRef.current, theme, fontSize, currentFont);
    }
  }, [fontFamily, bookDefaultFont, theme, fontSize, book?.fileType]);

  // Initialize PDF reader
  useEffect(() => {
    if (!book || book.fileType !== 'pdf') return;

    const initPdf = async () => {
      setLoading(true);
      setError(null);
      try {
        const arrayBuffer = await book.fileBlob.arrayBuffer();
        const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
        setPdfDoc(pdf);
        setTotalPages(pdf.numPages);
        setCurrentPage(book.currentPage || 1);
        setLoading(false);
        renderPdfPage(pdf, book.currentPage || 1);
      } catch (err) {
        console.error('Failed to load PDF:', err);
        setError('Failed to open this PDF. The file may be corrupted.');
        setLoading(false);
      }
    };

    initPdf();
  }, [book?.id]);

  const renderPdfPage = async (pdf: any, pageNum: number) => {
    if (!pdfCanvasRef.current) return;
    try {
      const page = await pdf.getPage(pageNum);
      const canvas = pdfCanvasRef.current;
      const context = canvas.getContext('2d')!;

      const containerWidth = canvas.parentElement?.clientWidth || window.innerWidth;
      const viewport = page.getViewport({ scale: 1 });
      const scale = containerWidth / viewport.width;
      const scaledViewport = page.getViewport({ scale: scale * (fontSize / 100) });

      canvas.width = scaledViewport.width;
      canvas.height = scaledViewport.height;

      await page.render({
        canvasContext: context,
        viewport: scaledViewport,
      }).promise;

      const prog = (pageNum / pdf.numPages) * 100;
      setProgress(prog);
      updateReadingProgress(book!.id, prog, pageNum);
    } catch (err) {
      console.error('Failed to render PDF page:', err);
    }
  };

  // Apply theme to EPUB (guard against epub.js replaceCss on undefined when rendition/book not ready)
  const applyTheme = (rendition: Rendition, t: Theme, fs: number, font: string = 'Georgia, serif') => {
    const r = rendition as any;
    if (!r?.themes?.default) return;
    // epub.js replaceCss is called on book.resources; avoid when book or resources are missing
    if (!r.book?.resources) return;
    // Don't apply when there's no active view
    if (r.views == null || (Array.isArray(r.views) && r.views.length === 0)) return;
    const themes: Record<Theme, any> = {
      light: { body: { background: '#FFFFFF', color: '#2C2417' } },
      sepia: { body: { background: '#F5EDE0', color: '#5B4636' } },
      dark: { body: { background: '#1C1C1E', color: '#E8E8E8' } },
    };

    try {
      rendition.themes.default({
      body: {
        ...themes[t].body,
        'font-size': `${fs}% !important`,
        'line-height': '1.7 !important',
        'font-family': `${font} !important`,
        padding: '0 8px !important',
        'user-select': 'text !important',
        '-webkit-user-select': 'text !important',
        '-moz-user-select': 'text !important',
        '-ms-user-select': 'text !important',
      },
      'p, div, span': {
        'font-size': 'inherit !important',
        'line-height': 'inherit !important',
        'font-family': 'inherit !important',
        'user-select': 'text !important',
        '-webkit-user-select': 'text !important',
        '-moz-user-select': 'text !important',
        '-ms-user-select': 'text !important',
      },
      img: {
        'max-width': '100% !important',
      },
    });
    } catch (err) {
      console.warn('applyTheme:', err);
    }
  };

  const changeTheme = (t: Theme) => {
    setTheme(t);
    if (renditionRef.current) {
      applyTheme(renditionRef.current, t, fontSize, fontFamily === 'default' ? bookDefaultFont : fontFamily);
    }
  };

  const changeFontSize = (delta: number) => {
    const newSize = Math.max(70, Math.min(150, fontSize + delta));
    setFontSize(newSize);
    localStorage.setItem(READER_FONT_SIZE_KEY, newSize.toString());
    if (renditionRef.current) {
      applyTheme(renditionRef.current, theme, newSize, fontFamily === 'default' ? bookDefaultFont : fontFamily);
    }
    if (pdfDoc) {
      renderPdfPage(pdfDoc, currentPage);
    }
  };

  const changeFontFamily = (font: string) => {
    setFontFamily(font);
    localStorage.setItem(READER_FONT_FAMILY_KEY, font);
    if (renditionRef.current) {
      const actualFont = font === 'default' ? bookDefaultFont : font;
      applyTheme(renditionRef.current, theme, fontSize, actualFont);
    }
    // Also update PDF if applicable (though PDFs don't support font changes easily)
  };

  const toggleGuidedPacing = () => {
    const next = !guidedPacingEnabled;
    setGuidedPacingEnabled(next);
    if (next) setGuidedPacingPaused(false);
    localStorage.setItem(READER_GUIDED_PACING_KEY, String(next));
  };

  const toggleGuidedPacingPaused = () => {
    setGuidedPacingPaused(prev => !prev);
  };

  const updateGuidedPacingWpm = (value: number) => {
    const next = Math.max(80, Math.min(800, value));
    setGuidedPacingWpm(next);
    localStorage.setItem(READER_GUIDED_PACING_WPM_KEY, String(next));
  };

  const toggleFocusTunnel = () => {
    const next = !focusTunnelEnabled;
    setFocusTunnelEnabled(next);
    localStorage.setItem(READER_FOCUS_TUNNEL_KEY, String(next));
  };

  const updateFocusTunnelLines = (value: number) => {
    const next = Math.max(3, Math.min(5, value));
    setFocusTunnelLines(next);
    localStorage.setItem(READER_FOCUS_TUNNEL_LINES_KEY, String(next));
  };

  // Fetch dictionary definition
  const fetchDictionaryDefinition = async (word: string) => {
    if (!word) return;
    
    try {
      setShowDictionary(true);
      setDictionaryResult(null);
      
      // Use Free Dictionary API (no API key required)
      const response = await fetch(`https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(word)}`);
      
      if (response.ok) {
        const data = await response.json();
        setDictionaryResult(data[0] || null);
      } else {
        setDictionaryResult({ error: 'Definition not found' });
      }
    } catch (err) {
      console.error('Dictionary error:', err);
      setDictionaryResult({ error: 'Failed to fetch definition' });
    }
  };

  const checkIfTextSelected = (): boolean => {
    // Check iframe selection first
    try {
      const manager = (renditionRef.current as any)?.manager;
      const views = manager?.views || manager._views || [];
      for (const view of views) {
        try {
          const container = view?.manager?.container || view?.container;
          if (container) {
            const iframe = container.querySelector('iframe');
            if (iframe && iframe.contentWindow && iframe.contentDocument) {
              const selection = iframe.contentWindow.getSelection() || iframe.contentDocument.getSelection();
              if (selection && selection.toString().trim().length > 0) {
                return true;
              }
            }
          }
        } catch (err) {
          // Continue to next view
        }
      }
    } catch (err) {
      // Ignore errors
    }

    // Check window selection
    try {
      const selection = window.getSelection();
      if (selection && selection.toString().trim().length > 0) {
        return true;
      }
    } catch (err) {
      // Ignore errors
    }

    return false;
  };

  const getSelectedText = (): string => {
    // Try to get selection from epubjs rendition first
    try {
      if (renditionRef.current) {
        const manager = (renditionRef.current as any)?.manager;
        if (manager) {
          const views = manager.views || manager._views || [];
          for (const view of views) {
            try {
              const container = view?.manager?.container || view?.container;
              if (container) {
                const iframe = container.querySelector('iframe');
                if (iframe && iframe.contentWindow && iframe.contentDocument) {
                  const selection = iframe.contentWindow.getSelection();
                  if (selection && selection.toString().trim()) {
                    const text = selection.toString().trim();
                    const word = text.replace(/^[^\w]+|[^\w]+$/g, '').toLowerCase();
                    if (word && word.length > 0) {
                      return word;
                    }
                  }
                  
                  // Also check document selection
                  const docSelection = iframe.contentDocument.getSelection();
                  if (docSelection && docSelection.toString().trim()) {
                    const text = docSelection.toString().trim();
                    const word = text.replace(/^[^\w]+|[^\w]+$/g, '').toLowerCase();
                    if (word && word.length > 0) {
                      return word;
                    }
                  }
                }
              }
            } catch (err) {
              // Continue to next view
            }
          }
        }
      }
    } catch (err) {
      console.debug('Error getting iframe selection:', err);
    }

    // Fallback to window selection
    try {
      const selection = window.getSelection();
      if (selection && selection.toString().trim()) {
        const text = selection.toString().trim();
        const word = text.replace(/^[^\w]+|[^\w]+$/g, '').toLowerCase();
        if (word && word.length > 0) {
          return word;
        }
      }
    } catch (err) {
      console.debug('Error getting window selection:', err);
    }

    // Also check iframe directly from viewerRef
    try {
      if (viewerRef.current) {
        const iframes = viewerRef.current.querySelectorAll('iframe');
        for (const iframe of Array.from(iframes)) {
          if (iframe.contentWindow) {
            const selection = iframe.contentWindow.getSelection();
            if (selection && selection.toString().trim()) {
              const text = selection.toString().trim();
              const word = text.replace(/^[^\w]+|[^\w]+$/g, '').toLowerCase();
              if (word && word.length > 0) {
                return word;
              }
            }
          }
        }
      }
    } catch (err) {
      console.debug('Error checking viewerRef iframes:', err);
    }

    return '';
  };

  /** Returns full selected text from iframe (for TTS); empty if none. */
  const getFullSelectionText = useCallback((): string => {
    try {
      if (viewerRef.current) {
        const iframes = viewerRef.current.querySelectorAll('iframe');
        for (const iframe of Array.from(iframes)) {
          if (iframe.contentWindow?.getSelection) {
            const sel = iframe.contentWindow.getSelection();
            if (sel?.toString().trim()) return sel.toString().trim();
          }
        }
      }
      const manager = (renditionRef.current as any)?.manager;
      const views = manager?.views || manager?._views || [];
      for (const view of views) {
        try {
          const container = view?.manager?.container || view?.container;
          const iframe = container?.querySelector('iframe');
          if (iframe?.contentWindow?.getSelection) {
            const sel = iframe.contentWindow.getSelection();
            if (sel?.toString().trim()) return sel.toString().trim();
          }
        } catch {}
      }
      const winSel = window.getSelection();
      if (winSel?.toString().trim()) return winSel.toString().trim();
    } catch {}
    return '';
  }, []);

  useEffect(() => {
    if (!guidedPacingEnabled || book?.fileType !== 'epub' || loading || error) {
      setPacerY(32);
      setPacerLane('full');
      pacingProgressRef.current = 0;
      pacingLastTsRef.current = null;
      pacingTargetsRef.current = { full: [], left: [], right: [] };
      return;
    }

    const refreshPacingTargets = () => {
      const container = viewerRef.current;
      if (!container) return;

      const containerRect = container.getBoundingClientRect();
      const centerX = containerRect.left + containerRect.width / 2;
      const selectors = 'p, li, blockquote, pre, dd';
      const full: number[] = [];
      const left: number[] = [];
      const right: number[] = [];

      const iframes = Array.from(container.querySelectorAll('iframe'));
      for (const iframe of iframes) {
        const doc = iframe.contentDocument;
        if (!doc?.body) continue;
        const elements = Array.from(doc.body.querySelectorAll(selectors));
        for (const el of elements) {
          const text = (el.textContent || '').replace(/\s+/g, ' ').trim();
          // Skip short headings/captions/noise and non-primary blocks.
          if (text.length < 30) continue;
          if ((el as HTMLElement).closest('h1,h2,h3,h4,h5,h6,figure,figcaption,header,nav,aside')) continue;
          if ((el as HTMLElement).querySelector('img,svg,video,canvas,picture,figure')) continue;

          const rect = (el as HTMLElement).getBoundingClientRect();
          if (rect.height < 8 || rect.width < 40) continue;
          if (rect.bottom < containerRect.top || rect.top > containerRect.bottom) continue;

          const y = rect.top - containerRect.top + rect.height * 0.5;
          const x = rect.left + rect.width * 0.5;
          if (y < 10 || y > containerRect.height - 10) continue;

          full.push(y);
          if (x < centerX) left.push(y);
          else right.push(y);
        }
      }

      const sortAndUniq = (arr: number[]) =>
        arr
          .sort((a, b) => a - b)
          .filter((value, index, source) => index === 0 || Math.abs(value - source[index - 1]) > 6);

      pacingTargetsRef.current = {
        full: sortAndUniq(full),
        left: sortAndUniq(left),
        right: sortAndUniq(right),
      };
      pacingLastRefreshRef.current = performance.now();
    };

    refreshPacingTargets();
    let rafId = 0;
    const step = (ts: number) => {
      if (pacingLastTsRef.current == null) pacingLastTsRef.current = ts;
      const deltaSec = Math.max(0, (ts - pacingLastTsRef.current) / 1000);
      pacingLastTsRef.current = ts;

      const container = viewerRef.current;
      const height = container?.clientHeight ?? 0;
      const lineHeightPx = Math.max(22, (16 * (fontSize / 100)) * 1.7);
      const wordsPerLine = 10;
      const linesPerSecond = Math.max(0.2, guidedPacingWpm / wordsPerLine / 60);
      const pxPerSecond = linesPerSecond * lineHeightPx;

      if (!guidedPacingPaused) {
        pacingProgressRef.current += deltaSec * pxPerSecond;
      }

      if (ts - pacingLastRefreshRef.current > 1200) {
        refreshPacingTargets();
      }

      const targets = pacingTargetsRef.current;
      let y = lineHeightPx;
      const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
      const totalDistance = (points: number[]) => {
        if (points.length < 2) return 0;
        let total = 0;
        for (let i = 1; i < points.length; i++) {
          total += Math.abs(points[i] - points[i - 1]);
        }
        return total;
      };
      const yAtDistance = (points: number[], distancePx: number) => {
        if (points.length === 0) return lineHeightPx;
        if (points.length === 1) return points[0];
        const total = totalDistance(points);
        if (total <= 0) return points[0];

        let d = distancePx % total;
        for (let i = 1; i < points.length; i++) {
          const a = points[i - 1];
          const b = points[i];
          const seg = Math.abs(b - a);
          if (seg <= 0) continue;
          if (d <= seg) {
            return lerp(a, b, d / seg);
          }
          d -= seg;
        }
        return points[points.length - 1];
      };

      if (viewMode === 'double' && targets.left.length > 0 && targets.right.length > 0) {
        const leftTotal = totalDistance(targets.left);
        const rightTotal = totalDistance(targets.right);
        const cycleTotal = leftTotal + rightTotal;
        if (cycleTotal > 0 && leftTotal > 0 && rightTotal > 0) {
          const pos = pacingProgressRef.current % cycleTotal;
          if (pos < leftTotal) {
            setPacerLane('left');
            y = yAtDistance(targets.left, pos);
          } else {
            setPacerLane('right');
            y = yAtDistance(targets.right, pos - leftTotal);
          }
        } else {
          setPacerLane('left');
          y = targets.left[0] ?? lineHeightPx;
        }
      } else if (targets.full.length > 0) {
        setPacerLane('full');
        y = yAtDistance(targets.full, pacingProgressRef.current);
      } else {
        // Fallback when content map isn't available yet.
        const travel = Math.max(lineHeightPx, height - lineHeightPx * 2);
        y = (pacingProgressRef.current % travel) + lineHeightPx;
        setPacerLane(viewMode === 'double' ? 'left' : 'full');
      }

      setPacerY(y);
      rafId = window.requestAnimationFrame(step);
    };

    rafId = window.requestAnimationFrame(step);
    return () => window.cancelAnimationFrame(rafId);
  }, [guidedPacingEnabled, guidedPacingPaused, guidedPacingWpm, fontSize, viewMode, book?.fileType, loading, error]);

  const handleDictionaryClick = async () => {
    let word = '';
    
    // First check if we already have selectedText stored
    if (selectedText && selectedText.length > 0) {
      word = selectedText;
    }
    
    // If not, try to get selection from all possible sources
    if (!word) {
      // 1. Try epubjs views and iframe selection
      try {
        if (renditionRef.current) {
          const manager = (renditionRef.current as any).manager;
          if (manager) {
            const views = manager.views || manager._views || [];
            for (const view of views) {
              try {
                const container = view?.manager?.container || view?.container;
                if (container) {
                  const iframe = container.querySelector('iframe');
                  if (iframe && iframe.contentWindow && iframe.contentDocument) {
                    const selection = iframe.contentWindow.getSelection() || iframe.contentDocument.getSelection();
                    if (selection && selection.toString().trim()) {
                      const text = selection.toString().trim();
                      word = text.replace(/^[^\w]+|[^\w]+$/g, '').toLowerCase();
                      if (word) break;
                    }
                  }
                }
              } catch (err) {
                // Continue
              }
            }
          }
        }
      } catch (err) {
        console.debug('epubjs selection error:', err);
      }
    }
    
    // 2. Try getSelectedText helper
    if (!word) {
      word = getSelectedText();
    }
    
    // 3. Try window selection as fallback
    if (!word) {
      try {
        const selection = window.getSelection();
        if (selection && selection.toString().trim()) {
          const text = selection.toString().trim();
          word = text.replace(/^[^\w]+|[^\w]+$/g, '').toLowerCase();
        }
      } catch (err) {
        console.debug('Window selection error:', err);
      }
    }
    
    console.log('Selected word:', word); // Debug log
    
    if (word && word.length > 0) {
      setSelectedText(word);
      fetchDictionaryDefinition(word);
    } else {
      // Show message that no text is selected
      setShowDictionary(true);
      setDictionaryResult({ error: 'Please select a word first' });
    }
  };

  const changeViewMode = (mode: ViewMode) => {
    // Prevent double mode on mobile
    if (mode === 'double' && !isTablet()) {
      return;
    }
    setViewMode(mode);
    localStorage.setItem(READER_VIEW_MODE_KEY, mode);
    if (book?.fileType === 'epub') {
      rebuildRendition(mode);
    }
  };

  const flattenToc = (items: NavItem[], level = 0): TocItem[] => {
    let result: TocItem[] = [];
    let topLevelCounter = result.filter(t => t.level === 0).length;
    for (const item of items) {
      if (level === 0) topLevelCounter++;
      result.push({ label: item.label, href: item.href, level, index: topLevelCounter });
      if (item.subitems) {
        const sub = flattenToc(item.subitems, level + 1);
        // Propagate parent index to children
        sub.forEach(s => { if (s.level > 0 && s.index === 0) s.index = topLevelCounter; });
        result = result.concat(sub);
      }
    }
    return result;
  };

  // Navigation
  const goNextRef = useRef(() => {});
  const goPrevRef = useRef(() => {});

  const goNext = () => goNextRef.current();
  const goPrev = () => goPrevRef.current();

  goNextRef.current = () => {
    if (book?.fileType === 'epub') {
      renditionRef.current?.next();
    } else if (pdfDoc && currentPage < totalPages) {
      const next = currentPage + 1;
      setCurrentPage(next);
      renderPdfPage(pdfDoc, next);
    }
  };

  goPrevRef.current = () => {
    if (book?.fileType === 'epub') {
      renditionRef.current?.prev();
    } else if (pdfDoc && currentPage > 1) {
      const prev = currentPage - 1;
      setCurrentPage(prev);
      renderPdfPage(pdfDoc, prev);
    }
  };

  const goToChapter = async (href: string) => {
    if (book?.fileType === 'epub' && renditionRef.current) {
      try {
        setShowToc(false);
        await renditionRef.current.display(href);
      } catch (err) {
        console.warn('Chapter navigation failed, trying with resolved href:', err);
        try {
          const spine = epubBookRef.current?.spine as any;
          if (spine) {
            const baseHref = href.split('#')[0];
            const spineItem = spine.items?.find((item: any) =>
              item.href === baseHref || item.href.endsWith(baseHref) || baseHref.endsWith(item.href)
            );
            if (spineItem) {
              await renditionRef.current!.display(spineItem.href + (href.includes('#') ? '#' + href.split('#')[1] : ''));
            }
          }
        } catch (err2) {
          console.error('Chapter navigation failed:', err2);
        }
      }
    } else {
      setShowToc(false);
    }
  };

  const [turnIndicator, setTurnIndicator] = useState<'prev' | 'next' | null>(null);
  const showPageTurnIndicator = (dir: 'prev' | 'next') => {
    setTurnIndicator(dir);
    setTimeout(() => setTurnIndicator(null), 300);
  };

  const touchStartX = useRef(0);
  const touchStartY = useRef(0);
  const touchStartTime = useRef(0);

  const tapZoneLeftRef = useRef<HTMLDivElement>(null);
  const tapZoneCenterRef = useRef<HTMLDivElement>(null);
  const tapZoneRightRef = useRef<HTMLDivElement>(null);
  const tapZoneHandlersRef = useRef({
    checkIfTextSelected: () => false as boolean,
    goPrev: () => {},
    goNext: () => {},
    setShowUI: (_: (p: boolean) => boolean) => {},
    showPageTurnIndicator: (_: 'prev' | 'next') => {},
  });
  tapZoneHandlersRef.current = {
    checkIfTextSelected,
    goPrev,
    goNext,
    setShowUI,
    showPageTurnIndicator,
  };

  useEffect(() => {
    if (viewMode === 'scroll') return;
    const left = tapZoneLeftRef.current;
    const center = tapZoneCenterRef.current;
    const right = tapZoneRightRef.current;
    if (!left || !center || !right) return;
    const opts = { passive: false };
    const onLeft = (e: TouchEvent) => {
      if (tapZoneHandlersRef.current.checkIfTextSelected()) return;
      e.preventDefault();
      tapZoneHandlersRef.current.goPrev();
      tapZoneHandlersRef.current.showPageTurnIndicator('prev');
    };
    const onCenter = (e: TouchEvent) => {
      if (tapZoneHandlersRef.current.checkIfTextSelected()) return;
      e.preventDefault();
      tapZoneHandlersRef.current.setShowUI(prev => !prev);
    };
    const onRight = (e: TouchEvent) => {
      if (tapZoneHandlersRef.current.checkIfTextSelected()) return;
      e.preventDefault();
      tapZoneHandlersRef.current.goNext();
      tapZoneHandlersRef.current.showPageTurnIndicator('next');
    };
    left.addEventListener('touchstart', onLeft, opts);
    center.addEventListener('touchstart', onCenter, opts);
    right.addEventListener('touchstart', onRight, opts);
    return () => {
      left.removeEventListener('touchstart', onLeft);
      center.removeEventListener('touchstart', onCenter);
      right.removeEventListener('touchstart', onRight);
    };
  }, [viewMode]);

  const handleTouchStart = (e: React.TouchEvent) => {
    touchStartX.current = e.touches[0].clientX;
    touchStartY.current = e.touches[0].clientY;
    touchStartTime.current = Date.now();
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    const endX = e.changedTouches[0].clientX;
    const endY = e.changedTouches[0].clientY;
    const dx = endX - touchStartX.current;
    const dy = endY - touchStartY.current;
    const elapsed = Date.now() - touchStartTime.current;

    if (Math.abs(dx) > Math.abs(dy) && Math.abs(dx) > 50) {
      if (dx > 0) { goPrev(); showPageTurnIndicator('prev'); }
      else { goNext(); showPageTurnIndicator('next'); }
      return;
    }

    if (Math.abs(dx) < 15 && Math.abs(dy) < 15 && elapsed < 300) {
      const screenWidth = window.innerWidth;
      if (endX < screenWidth * 0.3) { goPrev(); showPageTurnIndicator('prev'); }
      else if (endX > screenWidth * 0.7) { goNext(); showPageTurnIndicator('next'); }
      else { setShowUI(prev => !prev); }
    }
  };

  const handleViewerClick = (e: React.MouseEvent) => {
    const screenWidth = window.innerWidth;
    const x = e.clientX;

    if (x < screenWidth * 0.3) { goPrev(); showPageTurnIndicator('prev'); }
    else if (x > screenWidth * 0.7) { goNext(); showPageTurnIndicator('next'); }
    else { setShowUI(prev => !prev); }
  };

  const themeColors: Record<Theme, string> = {
    light: '#FFFFFF',
    sepia: '#F5EDE0',
    dark: '#1C1C1E',
  };

  const textColor: Record<Theme, string> = {
    light: '#2C2417',
    sepia: '#5B4636',
    dark: '#E8E8E8',
  };

  // Frosted glass backgrounds for panels
  const glassBg = theme === 'dark'
    ? 'rgba(28, 28, 30, 0.78)'
    : theme === 'sepia'
      ? 'rgba(245, 237, 224, 0.82)'
      : 'rgba(255, 255, 255, 0.82)';

  const barBg = theme === 'dark'
    ? 'rgba(28, 28, 30, 0.88)'
    : 'rgba(255, 255, 255, 0.88)';

  const focusTunnelMask = theme === 'dark'
    ? 'rgba(28, 28, 30, 0.78)'
    : theme === 'sepia'
      ? 'rgba(245, 237, 224, 0.78)'
      : 'rgba(255, 255, 255, 0.8)';
  const pacerColor = theme === 'dark' ? 'rgba(220, 220, 220, 0.14)' : 'rgba(150, 150, 150, 0.12)';
  const pacerCoreColor = theme === 'dark' ? 'rgba(220, 220, 220, 0.65)' : 'rgba(155, 155, 155, 0.6)';
  const focusBandHeight = Math.round(Math.max(72, Math.min(220, ((16 * (fontSize / 100)) * 1.7) * focusTunnelLines)));
  const readingAssistStyle: CSSProperties = {
    ['--focus-band-height' as any]: `${focusBandHeight}px`,
    ['--tunnel-mask' as any]: focusTunnelMask,
    ['--pacer-color' as any]: pacerColor,
    ['--pacer-core-color' as any]: pacerCoreColor,
  };

  if (!book) {
    return (
      <div className={styles.loading}>
        <div className={styles.spinner} />
      </div>
    );
  }

  return (
    <div className={styles.reader}>
      <div
        className={styles.readerFrame}
        style={{
          background: themeColors[theme],
          color: textColor[theme],
        }}
      >
        {/* Top bar */}
        <AnimatePresence>
          {showUI && (
            <motion.div
              className={styles.topBar}
              initial={{ y: -60, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: -60, opacity: 0 }}
              transition={{ duration: 0.2 }}
              style={{ background: barBg }}
            >
              <button className={styles.readerBtn} onClick={() => navigate(-1)}>
                <ChevronLeft size={24} />
              </button>
              <div className={styles.topBarCenter}>
                <h3 className={styles.chapterName}>{currentChapter || book.title}</h3>
              </div>
              <div className={styles.topBarRight}>
                {book?.fileType === 'epub' && (
                  <button 
                    className={styles.readerBtn}
                    onClick={handleDictionaryClick}
                    title="Look up selected word"
                  >
                    <BookMarked size={20} />
                  </button>
                )}
                {book?.fileType === 'epub' && (
                  <button
                    className={`${styles.readerBtn} ${audiobookEnabled ? styles.readerBtnActive : ''}`}
                    onClick={() => setShowAudiobookPanel(true)}
                    title="Audiobook / Listen"
                  >
                    <Headphones size={20} />
                  </button>
                )}
                {book?.fileType === 'epub' && guidedPacingEnabled && (
                  <button
                    className={styles.readerBtn}
                    onClick={toggleGuidedPacingPaused}
                    title={guidedPacingPaused ? 'Resume guided pacing' : 'Pause guided pacing'}
                  >
                    {guidedPacingPaused ? <Play size={18} /> : <Pause size={18} />}
                  </button>
                )}
                <button className={styles.readerBtn} onClick={() => setShowToc(true)}>
                  <List size={20} />
                </button>
                <button className={styles.readerBtn} onClick={() => setShowSettings(true)}>
                  <Settings size={20} />
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Loading / error overlay */}
        {(loading || error) && (
          <div className={styles.loadingContent}>
            {error ? (
              <>
                <AlertCircle size={40} style={{ opacity: 0.4 }} />
                <p className={styles.errorText}>{error}</p>
                <button className={styles.retryBtn} onClick={() => navigate(-1)}>
                  Go Back
                </button>
              </>
            ) : (
              <>
                <div className={styles.spinner} />
                <p>Loading book...</p>
              </>
            )}
          </div>
        )}

        {/* Page turn indicator */}
        <AnimatePresence>
          {turnIndicator && (
            <motion.div
              className={`${styles.turnIndicator} ${styles[turnIndicator === 'prev' ? 'turnLeft' : 'turnRight']}`}
              initial={{ opacity: 0.6 }}
              animate={{ opacity: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.3 }}
            >
              {turnIndicator === 'prev' ? <ChevronLeft size={32} /> : <ChevronRight size={32} />}
            </motion.div>
          )}
        </AnimatePresence>

        {/* EPUB viewer */}
        {book.fileType === 'epub' && (
          <div
            className={viewMode === 'scroll' ? styles.viewerWrapScroll : styles.viewerWrap}
            style={{ visibility: loading || error ? 'hidden' : 'visible' }}
          >
            <div
              className={viewMode === 'scroll' ? styles.epubViewerScroll : styles.epubViewer}
              ref={viewerRef}
            />
            {(focusTunnelEnabled || guidedPacingEnabled) && (
              <div className={styles.readingAssistLayer} style={readingAssistStyle} aria-hidden>
                {focusTunnelEnabled && (
                  <>
                    <div className={styles.focusFadeTop} />
                    <div className={styles.focusFadeBottom} />
                  </>
                )}
                {guidedPacingEnabled && (
                  <div
                    className={`${styles.guidedPacer} ${pacerLane === 'left' ? styles.guidedPacerLeft : pacerLane === 'right' ? styles.guidedPacerRight : styles.guidedPacerFull}`}
                    style={{ transform: `translateY(${pacerY}px)` }}
                  />
                )}
              </div>
            )}
            {/* Tap zones only for paginated modes — allow text selection to pass through */}
            {viewMode !== 'scroll' && (
              <>
                <div
                  ref={tapZoneLeftRef}
                  className={styles.tapZoneLeft}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (checkIfTextSelected()) return;
                    goPrev();
                    showPageTurnIndicator('prev');
                  }}
                  onMouseDown={(e) => {
                    if (checkIfTextSelected()) {
                      e.stopPropagation();
                      return;
                    }
                    e.stopPropagation();
                  }}
                />
                <div
                  ref={tapZoneCenterRef}
                  className={styles.tapZoneCenter}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (checkIfTextSelected()) return;
                    setShowUI(prev => !prev);
                  }}
                  onMouseDown={(e) => {
                    if (checkIfTextSelected()) {
                      e.stopPropagation();
                      return;
                    }
                    e.stopPropagation();
                  }}
                />
                <div
                  ref={tapZoneRightRef}
                  className={styles.tapZoneRight}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (checkIfTextSelected()) return;
                    goNext();
                    showPageTurnIndicator('next');
                  }}
                  onMouseDown={(e) => {
                    if (checkIfTextSelected()) {
                      e.stopPropagation();
                      return;
                    }
                    e.stopPropagation();
                  }}
                />
              </>
            )}
          </div>
        )}

        {/* PDF viewer */}
        {book.fileType === 'pdf' && !loading && !error && (
          <div
            className={styles.pdfViewer}
            onClick={handleViewerClick}
            onTouchStart={handleTouchStart}
            onTouchEnd={handleTouchEnd}
          >
            <canvas ref={pdfCanvasRef} className={styles.pdfCanvas} />
          </div>
        )}

        {/* Bottom bar + optional audiobook bar */}
        <AnimatePresence>
          {showUI && (
            <motion.div
              className={styles.bottomBarWrapper}
              initial={{ y: 60, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: 60, opacity: 0 }}
              transition={{ duration: 0.2 }}
            >
              <div className={styles.bottomBar} style={{ background: barBg }}>
                <button className={styles.navArrow} onClick={goPrev}>
                  <ChevronLeft size={20} />
                </button>
                <div className={styles.bottomCenter}>
                  <div className={styles.sliderTrack}>
                    <div className={styles.sliderFill} style={{ width: `${progress}%` }} />
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={progress}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        if (book.fileType === 'epub' && epubBookRef.current) {
                          const cfi = epubBookRef.current.locations.cfiFromPercentage(val / 100);
                          renditionRef.current?.display(cfi);
                        } else if (pdfDoc) {
                          const page = Math.max(1, Math.ceil((val / 100) * totalPages));
                          setCurrentPage(page);
                          renderPdfPage(pdfDoc, page);
                        }
                      }}
                      className={styles.slider}
                    />
                  </div>
                  <div className={styles.pageInfo}>
                    <span>{currentPage} / {totalPages || '?'}</span>
                    <span>{Math.round(progress)}%</span>
                  </div>
                </div>
                <button className={styles.navArrow} onClick={goNext}>
                  <ChevronRight size={20} />
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* TOC Panel — frosted glass */}
        <AnimatePresence>
          {showToc && (
            <motion.div
              className={styles.panelOverlay}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setShowToc(false)}
            >
              <motion.div
                className={styles.panel}
                initial={{ x: '-100%' }}
                animate={{ x: 0 }}
                exit={{ x: '-100%' }}
                transition={{ type: 'spring', damping: 30, stiffness: 400 }}
                onClick={(e) => e.stopPropagation()}
                style={{ background: glassBg, color: textColor[theme] }}
              >
                <div className={styles.panelHeader}>
                  <h3>Table of Contents</h3>
                  <button className={styles.readerBtn} onClick={() => setShowToc(false)}>
                    <X size={20} />
                  </button>
                </div>
                <div className={styles.tocList}>
                  {toc.map((item, i) => (
                    <button
                      key={i}
                      className={`${styles.tocItem} ${currentChapter === item.label ? styles.tocItemActive : ''}`}
                      style={{ paddingLeft: `${16 + item.level * 20}px` }}
                      onClick={() => goToChapter(item.href)}
                    >
                      {item.level === 0 && (
                        <span className={styles.tocNumber}>{item.index}</span>
                      )}
                      <span className={styles.tocLabel}>{item.label}</span>
                    </button>
                  ))}
                  {toc.length === 0 && (
                    <p className={styles.tocEmpty}>No table of contents available</p>
                  )}
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Dictionary Panel */}
        <AnimatePresence>
          {showDictionary && (
            <motion.div
              className={styles.panelOverlay}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => {
                setShowDictionary(false);
                setDictionaryResult(null);
                setSelectedText('');
              }}
            >
              <motion.div
                className={styles.dictionaryPanel}
                initial={{ y: '100%' }}
                animate={{ y: 0 }}
                exit={{ y: '100%' }}
                transition={{ type: 'spring', damping: 30, stiffness: 400 }}
                onClick={(e) => e.stopPropagation()}
                style={{ background: glassBg, color: textColor[theme] }}
              >
                <div className={styles.panelHeader}>
                  <h3>{selectedText ? `Dictionary: "${selectedText}"` : 'Dictionary'}</h3>
                  <button className={styles.readerBtn} onClick={() => {
                    setShowDictionary(false);
                    setDictionaryResult(null);
                    setSelectedText('');
                  }}>
                    <X size={20} />
                  </button>
                </div>
                <div className={styles.dictionaryContent}>
                  {dictionaryResult?.error ? (
                    <p className={styles.dictionaryError}>{dictionaryResult.error}</p>
                  ) : dictionaryResult ? (
                    <div>
                      <div className={styles.dictionaryWord}>
                        <h4>{dictionaryResult.word}</h4>
                        {dictionaryResult.phonetic && (
                          <span className={styles.dictionaryPhonetic}>{dictionaryResult.phonetic}</span>
                        )}
                      </div>
                      {dictionaryResult.meanings?.map((meaning: any, idx: number) => (
                        <div key={idx} className={styles.dictionaryMeaning}>
                          <h5 className={styles.dictionaryPartOfSpeech}>{meaning.partOfSpeech}</h5>
                          <ul className={styles.dictionaryDefinitions}>
                            {meaning.definitions?.slice(0, 3).map((def: any, defIdx: number) => (
                              <li key={defIdx}>
                                <span className={styles.dictionaryDefinition}>{def.definition}</span>
                                {def.example && (
                                  <span className={styles.dictionaryExample}>"{def.example}"</span>
                                )}
                              </li>
                            ))}
                          </ul>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className={styles.dictionaryLoading}>
                      <div className={styles.spinner} />
                      <p>Looking up definition...</p>
                    </div>
                  )}
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Audiobook Panel — keep mounted when audiobook enabled so play/pause state persists when panel is closed */}
        {(audiobookEnabled || showAudiobookPanel) && book?.fileType === 'epub' && (
          <motion.div
            className={styles.panelOverlay}
            initial={false}
            animate={{ opacity: showAudiobookPanel ? 1 : 0 }}
            transition={{ duration: 0.2 }}
            style={{
              visibility: showAudiobookPanel ? 'visible' : 'hidden',
              pointerEvents: showAudiobookPanel ? 'auto' : 'none',
            }}
            onClick={() => setShowAudiobookPanel(false)}
          >
            <motion.div
              className={`${styles.settingsPanel} ${styles.audiobookPanel}`}
              initial={false}
              animate={{ y: showAudiobookPanel ? 0 : '100%' }}
              transition={{ type: 'spring', damping: 30, stiffness: 400 }}
              onClick={(e) => e.stopPropagation()}
              style={{ background: glassBg, color: textColor[theme] }}
            >
              <div className={styles.modalHandle} style={{
                background: theme === 'dark' ? '#3A3A3C' : 'var(--color-border)'
              }} />
              <h3>Audiobook</h3>
              <AudioBookPlayer
                variant="panel"
                text={sectionText}
                bookId={book?.id}
                sectionHref={currentSectionHref}
                getTextToSpeak={() => (selectedTextFull?.trim() || getFullSelectionText() || selectedText?.trim() || sectionText)}
                chapterTitle={currentChapter || toc[0]?.label || 'Chapter'}
                barBg={barBg}
                chapters={toc}
                currentChapterLabel={currentChapter}
                onChapterChange={(href) => goToChapter(href)}
                onNextChapter={() => {
                  const idx = toc.findIndex((t) => t.label === currentChapter);
                  if (idx < toc.length - 1 && toc[idx + 1]) goToChapter(toc[idx + 1].href);
                }}
                bookLanguage={book?.language}
                skipTranslation={audiobookSkipTranslate}
                audiobookEnabled={audiobookEnabled}
                onAudiobookToggle={(next) => {
                  setAudiobookEnabled(next);
                  try { localStorage.setItem(READER_AUDIOBOOK_KEY, String(next)); } catch {}
                }}
                onSkipTranslateToggle={(next) => {
                  setAudiobookSkipTranslate(next);
                  try { localStorage.setItem(READER_AUDIOBOOK_SKIP_TRANSLATE_KEY, String(next)); } catch {}
                }}
                onClosePanel={() => setShowAudiobookPanel(false)}
              />
            </motion.div>
          </motion.div>
        )}

        {/* Settings Panel — frosted glass */}
        <AnimatePresence>
          {showSettings && (
            <motion.div
              className={styles.panelOverlay}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setShowSettings(false)}
            >
              <motion.div
                className={styles.settingsPanel}
                initial={{ y: '100%' }}
                animate={{ y: 0 }}
                exit={{ y: '100%' }}
                transition={{ type: 'spring', damping: 30, stiffness: 400 }}
                onClick={(e) => e.stopPropagation()}
                style={{ background: glassBg, color: textColor[theme] }}
              >
                <div className={styles.modalHandle} style={{
                  background: theme === 'dark' ? '#3A3A3C' : 'var(--color-border)'
                }} />
                <h3>Reading Settings</h3>

                {/* Font size */}
                <div className={styles.settingRow}>
                  <Type size={18} />
                  <span>Font Size</span>
                  <div className={styles.fontSizeControl}>
                    <button onClick={() => changeFontSize(-10)}>
                      <Minus size={16} />
                    </button>
                    <span>{fontSize}%</span>
                    <button onClick={() => changeFontSize(10)}>
                      <Plus size={16} />
                    </button>
                  </div>
                </div>

                {/* Font family */}
                {book?.fileType === 'epub' && (
                  <div className={styles.settingRow}>
                    <Type size={18} />
                    <span>Font</span>
                    <select
                      className={styles.fontSelect}
                      value={fontFamily}
                      onChange={(e) => changeFontFamily(e.target.value)}
                    >
                      <option value="default">
                        Book Default{bookDefaultFont !== 'Georgia, serif' ? ` (${bookDefaultFont.split(',')[0]})` : ''}
                      </option>
                      {FONT_OPTIONS.filter(f => f.value !== 'default').map((font) => (
                        <option key={font.value} value={font.value}>
                          {font.label}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {/* View mode */}
                <div className={styles.settingRow}>
                  <BookOpen size={18} />
                  <span>View</span>
                  <div className={styles.viewModeOptions}>
                    <button
                      className={`${styles.viewModeBtn} ${viewMode === 'single' ? styles.viewModeBtnActive : ''}`}
                      onClick={() => changeViewMode('single')}
                      title="Single page"
                    >
                      <AlignJustify size={16} />
                      <span>Single</span>
                    </button>
                    <button
                      className={`${styles.viewModeBtn} ${viewMode === 'double' ? styles.viewModeBtnActive : ''}`}
                      onClick={() => changeViewMode('double')}
                      title="Two pages"
                    >
                      <Columns2 size={16} />
                      <span>Double</span>
                    </button>
                    <button
                      className={`${styles.viewModeBtn} ${viewMode === 'scroll' ? styles.viewModeBtnActive : ''}`}
                      onClick={() => changeViewMode('scroll')}
                      title="Scroll"
                    >
                      <ScrollText size={16} />
                      <span>Scroll</span>
                    </button>
                  </div>
                </div>

                {/* Theme */}
                <div className={styles.settingRow}>
                  <Sun size={18} />
                  <span>Theme</span>
                  <div className={styles.themeOptions}>
                    <button
                      className={`${styles.themeBtn} ${theme === 'light' ? styles.themeBtnActive : ''}`}
                      onClick={() => changeTheme('light')}
                      style={{ background: '#FFFFFF', border: '2px solid #E8DFD2' }}
                    >
                      <span style={{ color: '#2C2417' }}>A</span>
                    </button>
                    <button
                      className={`${styles.themeBtn} ${theme === 'sepia' ? styles.themeBtnActive : ''}`}
                      onClick={() => changeTheme('sepia')}
                      style={{ background: '#F5EDE0', border: '2px solid #D4C4A8' }}
                    >
                      <span style={{ color: '#5B4636' }}>A</span>
                    </button>
                    <button
                      className={`${styles.themeBtn} ${theme === 'dark' ? styles.themeBtnActive : ''}`}
                      onClick={() => changeTheme('dark')}
                      style={{ background: '#1C1C1E', border: '2px solid #3A3A3C' }}
                    >
                      <span style={{ color: '#E8E8E8' }}>A</span>
                    </button>
                  </div>
                </div>

                <div className={styles.settingRow}>
                  <ScrollText size={18} />
                  <span>Guided Pacing</span>
                  <button
                    className={`${styles.toggleBtn} ${guidedPacingEnabled ? styles.toggleBtnActive : ''}`}
                    onClick={toggleGuidedPacing}
                  >
                    {guidedPacingEnabled ? 'On' : 'Off'}
                  </button>
                </div>
                {guidedPacingEnabled && (
                  <div className={styles.settingRowCompact}>
                    <span>Speed ({guidedPacingWpm} WPM)</span>
                    <input
                      type="range"
                      min={80}
                      max={800}
                      step={10}
                      value={guidedPacingWpm}
                      onChange={(e) => updateGuidedPacingWpm(Number(e.target.value))}
                      className={styles.rangeInput}
                    />
                  </div>
                )}

                <div className={styles.settingRow}>
                  <BookOpen size={18} />
                  <span>Focus Tunnel</span>
                  <button
                    className={`${styles.toggleBtn} ${focusTunnelEnabled ? styles.toggleBtnActive : ''}`}
                    onClick={toggleFocusTunnel}
                  >
                    {focusTunnelEnabled ? 'On' : 'Off'}
                  </button>
                </div>
                {focusTunnelEnabled && (
                  <div className={styles.settingRowCompact}>
                    <span>Center lines ({focusTunnelLines})</span>
                    <input
                      type="range"
                      min={3}
                      max={5}
                      step={1}
                      value={focusTunnelLines}
                      onChange={(e) => updateFocusTunnelLines(Number(e.target.value))}
                      className={styles.rangeInput}
                    />
                  </div>
                )}

                {/* Audiobook / Listen */}
                {book?.fileType === 'epub' && (
                  <>
                    <div className={styles.settingRow}>
                      <Headphones size={18} />
                      <span>Audiobook</span>
                      <button
                        className={`${styles.toggleBtn} ${audiobookEnabled ? styles.toggleBtnActive : ''}`}
                        onClick={() => {
                          const next = !audiobookEnabled;
                          setAudiobookEnabled(next);
                          try {
                            localStorage.setItem(READER_AUDIOBOOK_KEY, String(next));
                          } catch {}
                        }}
                      >
                        {audiobookEnabled ? 'On' : 'Off'}
                      </button>
                    </div>
                    {audiobookEnabled && (
                      <div className={styles.settingRow}>
                        <Headphones size={18} />
                        <span>Read original (no translate)</span>
                        <button
                          className={`${styles.toggleBtn} ${audiobookSkipTranslate ? styles.toggleBtnActive : ''}`}
                          onClick={() => {
                            const next = !audiobookSkipTranslate;
                            setAudiobookSkipTranslate(next);
                            try {
                              localStorage.setItem(READER_AUDIOBOOK_SKIP_TRANSLATE_KEY, String(next));
                            } catch {}
                          }}
                          title="When on, reads book text as-is without translating to speaking language (Mode 2 only)"
                        >
                          {audiobookSkipTranslate ? 'On' : 'Off'}
                        </button>
                      </div>
                    )}
                  </>
                )}
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
