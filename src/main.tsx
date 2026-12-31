import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';

if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  try {
    registerSW({
      immediate: true,
      onRegisterError(error) {
        console.warn('[LocalMind] Service worker registration skipped:', error);
      },
    });
  } catch (err) {
    console.warn('[LocalMind] Service worker unavailable:', err);
  }
}

createRoot(document.getElementById('root')!).render(<App />);
