import { memo, useCallback, useMemo } from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import { Home, BookOpen, Heart, Bookmark, Library } from 'lucide-react';
import { motion } from 'framer-motion';
import styles from './AppLayout.module.css';

const navItems = [
  { path: '/library', icon: Home, label: 'Home' },
  { path: '/collections', icon: Library, label: 'Collections' },
  { path: '/favorites', icon: Heart, label: 'Favorites' },
  { path: '/tbr', icon: Bookmark, label: 'TBR' },
];

const NavButton = memo(({ item, isActive, onNavigate }: { item: typeof navItems[0]; isActive: boolean; onNavigate: (path: string) => void }) => {
  const handleClick = useCallback(() => {
    onNavigate(item.path);
  }, [item.path, onNavigate]);

  return (
    <button
      className={`${styles.navItem} ${isActive ? styles.navItemActive : ''}`}
      onClick={handleClick}
    >
      <div className={styles.navIconWrap}>
        {isActive && (
          <motion.div
            className={styles.navIndicator}
            layoutId="navIndicator"
            transition={{ type: 'spring', stiffness: 400, damping: 30 }}
          />
        )}
        <item.icon
          size={21}
          strokeWidth={isActive ? 2.2 : 1.8}
          fill={isActive && item.icon === Heart ? 'currentColor' : 'none'}
        />
      </div>
      <span className={styles.navLabel}>{item.label}</span>
    </button>
  );
});

NavButton.displayName = 'NavButton';

export default function AppLayout() {
  const location = useLocation();
  const navigate = useNavigate();

  // Hide nav in reader
  const isReader = useMemo(() => location.pathname.startsWith('/read/'), [location.pathname]);

  const handleNavigate = useCallback((path: string) => {
    navigate(path);
  }, [navigate]);

  const activePath = useMemo(() => {
    return location.pathname === '/' ? '/library' : location.pathname;
  }, [location.pathname]);

  return (
    <div className={styles.layout}>
      <main className={`${styles.main} ${isReader ? styles.readerMain : ''}`}>
        <Outlet />
      </main>

      {!isReader && (
        <nav className={styles.nav}>
          <div className={styles.navPill}>
            {navItems.map((item) => {
              const isActive = activePath === item.path ||
                (item.path === '/library' && activePath === '/');
              return (
                <NavButton
                  key={item.path}
                  item={item}
                  isActive={isActive}
                  onNavigate={handleNavigate}
                />
              );
            })}
          </div>
        </nav>
      )}
    </div>
  );
}
