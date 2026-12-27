import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { applyInitialThemeSync } from '@/theme/themeManager';
import { ThemeProvider } from '@/theme/ThemeProvider';
import './index.css';
import { App } from './App';

applyInitialThemeSync();

window.addEventListener('error', (event) => {
  void window.menova?.logs.reportRendererError({
    scope: 'window.onerror',
    message: event.message || 'Unhandled renderer error',
    stack: event.error instanceof Error ? event.error.stack : undefined
  });
});

window.addEventListener('unhandledrejection', (event) => {
  const reason = event.reason;
  void window.menova?.logs.reportRendererError({
    scope: 'window.unhandledrejection',
    message: reason instanceof Error ? reason.message : String(reason),
    stack: reason instanceof Error ? reason.stack : undefined
  });
});

const rootEl = document.getElementById('root');
if (!rootEl) {
  throw new Error('Root element #root not found in document.');
}

createRoot(rootEl).render(
  <StrictMode>
    <ThemeProvider>
      <App />
    </ThemeProvider>
  </StrictMode>
);
