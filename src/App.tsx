import { lazy, Suspense, useEffect } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { AuthProvider, useAuth } from './hooks/useAuth';
import { ThemeProvider } from './hooks/useTheme';
import ErrorBoundary from './components/common/ErrorBoundary';
import AppLayout from './components/layout/AppLayout';

// Lazy load pages for code splitting
const AuthPage = lazy(() => import('./pages/AuthPage'));
const LibraryPage = lazy(() => import('./pages/LibraryPage'));
const BookDetailPage = lazy(() => import('./pages/BookDetailPage'));
const ReaderPage = lazy(() => import('./pages/ReaderPage'));
const CollectionsPage = lazy(() => import('./pages/CollectionsPage'));
const CollectionDetailPage = lazy(() => import('./pages/CollectionDetailPage'));
const FavoritesPage = lazy(() => import('./pages/FavoritesPage'));
const TBRPage = lazy(() => import('./pages/TBRPage'));
const ProfilePage = lazy(() => import('./pages/ProfilePage'));
const ReadingStatsPage = lazy(() => import('./pages/ReadingStatsPage'));
const OAuthCallbackPage = lazy(() => import('./pages/OAuthCallbackPage'));

// Preload all pages in the background for instant navigation
function preloadPages() {
  // Use requestIdleCallback if available, otherwise setTimeout
  const schedulePreload = (callback: () => void) => {
    if ('requestIdleCallback' in window) {
      (window as any).requestIdleCallback(callback, { timeout: 2000 });
    } else {
      setTimeout(callback, 1000);
    }
  };

  schedulePreload(() => {
    // Preload all page modules in the background
    // Split into batches to avoid blocking
    const batch1 = [
      import('./pages/LibraryPage'),
      import('./pages/CollectionsPage'),
      import('./pages/FavoritesPage'),
    ];
    const batch2 = [
      import('./pages/BookDetailPage'),
      import('./pages/TBRPage'),
      import('./pages/ProfilePage'),
    ];
    const batch3 = [
      import('./pages/AuthPage'),
      import('./pages/CollectionDetailPage'),
      import('./pages/ReaderPage'),
      import('./pages/ReadingStatsPage'),
    ];

    // Load batches with small delays between them
    Promise.all(batch1).catch(() => {});
    setTimeout(() => Promise.all(batch2).catch(() => {}), 100);
    setTimeout(() => Promise.all(batch3).catch(() => {}), 200);
  });
}

function PageLoader() {
  return (
    <div style={{
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      minHeight: '60vh',
      contain: 'layout style paint',
    }}>
      <div style={{
        width: 32,
        height: 32,
        border: '3px solid var(--color-border)',
        borderTopColor: 'var(--color-primary)',
        borderRadius: '50%',
        animation: 'spin 0.8s linear infinite',
        willChange: 'transform',
      }} />
    </div>
  );
}

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, isSkipped } = useAuth();
  if (!isAuthenticated && !isSkipped) {
    return <Navigate to="/auth" replace />;
  }
  return <>{children}</>;
}

function AuthRoute({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, isSkipped } = useAuth();
  if (isAuthenticated || isSkipped) {
    return <Navigate to="/library" replace />;
  }
  return <>{children}</>;
}

function AppRoutes() {
  return (
    <Suspense fallback={<PageLoader />}>
      <Routes>
        <Route
          path="/auth"
          element={
            <AuthRoute>
              <AuthPage />
            </AuthRoute>
          }
        />
        <Route
          path="/auth/google/callback"
          element={<OAuthCallbackPage />}
        />
        <Route
          path="/auth/dropbox/callback"
          element={<OAuthCallbackPage />}
        />
        <Route
          element={
            <ProtectedRoute>
              <AppLayout />
            </ProtectedRoute>
          }
        >
          <Route path="/library" element={<LibraryPage />} />
          <Route path="/book/:id" element={<BookDetailPage />} />
          <Route path="/collections" element={<CollectionsPage />} />
          <Route path="/collections/:id" element={<CollectionDetailPage />} />
          <Route path="/favorites" element={<FavoritesPage />} />
            <Route path="/tbr" element={<TBRPage />} />
            <Route path="/profile" element={<ProfilePage />} />
            <Route path="/reading-stats" element={<ReadingStatsPage />} />
          <Route path="/read/:id" element={<ReaderPage />} />
        </Route>
        <Route path="*" element={<Navigate to="/auth" replace />} />
      </Routes>
    </Suspense>
  );
}

function AppContent() {
  useEffect(() => {
    preloadPages();
  }, []);

  return <AppRoutes />;
}

export default function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider>
        <BrowserRouter>
          <AuthProvider>
            <AppContent />
          </AuthProvider>
        </BrowserRouter>
      </ThemeProvider>
    </ErrorBoundary>
  );
}
