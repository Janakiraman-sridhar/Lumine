import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './styles/globals.css';

// Filter out browser extension errors that clutter the console
window.addEventListener('error', (event) => {
  const message = event.message || '';
  // Suppress common browser extension errors
  if (
    message.includes('message channel closed') ||
    message.includes('Extension context invalidated') ||
    message.includes('Receiving end does not exist')
  ) {
    event.preventDefault();
    return false;
  }
});

window.addEventListener('unhandledrejection', (event) => {
  const reason = event.reason?.message || event.reason || '';
  const reasonStr = String(reason);
  // Suppress common browser extension promise rejection errors
  if (
    reasonStr.includes('message channel closed') ||
    reasonStr.includes('Extension context invalidated') ||
    reasonStr.includes('Receiving end does not exist')
  ) {
    event.preventDefault();
    return false;
  }
});

// Dev helper: expose seed function on window for testing
if (import.meta.env.DEV) {
  import('./utils/seedTestData').then(m => {
    (window as any).seedTestBook = m.seedTestBook;
  });
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
