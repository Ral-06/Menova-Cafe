import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode
} from 'react';
import type { AppearanceState, ThemePreference } from '@/types/models';
import {
  applyInitialThemeSync,
  applyResolvedThemeToDom,
  getSystemPrefersDark,
  resolveTheme
} from './themeManager';

interface ThemeContextValue extends AppearanceState {
  setThemePreference: (preference: ThemePreference) => Promise<void>;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AppearanceState>(() => applyInitialThemeSync());

  const applyState = useCallback((next: AppearanceState) => {
    applyResolvedThemeToDom(next.resolvedTheme, next.preference);
    setState(next);
  }, []);

  useEffect(() => {
    let active = true;

    const loadInitialFromMain = async () => {
      try {
        const res = await window.menova?.appearance?.get();
        if (active && res?.ok) {
          applyState(res.data);
        }
      } catch {
        // Ignore bridge absence inside standalone unit tests
      }
    };
    void loadInitialFromMain();

    const unsubscribeIpc = window.menova?.appearance?.onChange?.((next) => {
      if (active) {
        applyState(next);
      }
    });

    const mediaQuery =
      typeof window !== 'undefined' && typeof window.matchMedia === 'function'
        ? window.matchMedia('(prefers-color-scheme: dark)')
        : null;

    const handleMediaChange = (event: MediaQueryListEvent) => {
      if (!active) return;
      setState((prev) => {
        const systemPrefersDark = event.matches;
        const resolvedTheme = resolveTheme(prev.preference, systemPrefersDark);
        const next: AppearanceState = {
          preference: prev.preference,
          resolvedTheme,
          systemPrefersDark
        };
        applyResolvedThemeToDom(next.resolvedTheme, next.preference);
        return next;
      });
    };

    if (mediaQuery) {
      if (typeof mediaQuery.addEventListener === 'function') {
        mediaQuery.addEventListener('change', handleMediaChange);
      } else if (typeof mediaQuery.addListener === 'function') {
        mediaQuery.addListener(handleMediaChange);
      }
    }

    return () => {
      active = false;
      if (unsubscribeIpc) {
        unsubscribeIpc();
      }
      if (mediaQuery) {
        if (typeof mediaQuery.removeEventListener === 'function') {
          mediaQuery.removeEventListener('change', handleMediaChange);
        } else if (typeof mediaQuery.removeListener === 'function') {
          mediaQuery.removeListener(handleMediaChange);
        }
      }
    };
  }, [applyState]);

  const setThemePreference = useCallback(
    async (preference: ThemePreference) => {
      const systemPrefersDark = getSystemPrefersDark();
      const optimistic: AppearanceState = {
        preference,
        resolvedTheme: resolveTheme(preference, systemPrefersDark),
        systemPrefersDark
      };
      applyState(optimistic);

      try {
        const res = await window.menova?.appearance?.set(preference);
        if (res?.ok) {
          applyState(res.data);
        }
      } catch {
        // Already applied optimistically in local renderer/test environments
      }
    },
    [applyState]
  );

  const value = useMemo<ThemeContextValue>(
    () => ({
      ...state,
      setThemePreference
    }),
    [state, setThemePreference]
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    // Graceful fallback if an isolated component test renders a single view outside ThemeProvider
    return {
      preference: 'light',
      resolvedTheme: 'light',
      systemPrefersDark: false,
      setThemePreference: async () => {}
    };
  }
  return ctx;
}
