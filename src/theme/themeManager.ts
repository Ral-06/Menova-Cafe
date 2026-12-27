import type { AppearanceState, ResolvedTheme, ThemePreference } from '@/types/models';

export const THEME_PREF_STORAGE_KEY = 'menova.appearance.preference';
export const THEME_RESOLVED_STORAGE_KEY = 'menova.appearance.resolved';

export function getSystemPrefersDark(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-color-scheme: dark)').matches;
}

export function resolveTheme(preference: ThemePreference, systemPrefersDark: boolean): ResolvedTheme {
  if (preference === 'dark') return 'dark';
  if (preference === 'light') return 'light';
  return systemPrefersDark ? 'dark' : 'light';
}

export function readCachedPreference(): ThemePreference {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = window.localStorage.getItem(THEME_PREF_STORAGE_KEY);
      if (raw === 'light' || raw === 'dark' || raw === 'system') {
        return raw;
      }
    }
  } catch {
    // Ignore storage access failures
  }
  return 'system';
}

export function applyResolvedThemeToDom(
  resolvedTheme: ResolvedTheme,
  preference: ThemePreference = readCachedPreference()
): void {
  if (typeof document === 'undefined') {
    return;
  }
  const root = document.documentElement;
  const isDark = resolvedTheme === 'dark';
  root.classList.toggle('dark', isDark);
  root.dataset.theme = resolvedTheme;
  root.dataset.themePreference = preference;
  root.style.colorScheme = resolvedTheme;
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(THEME_PREF_STORAGE_KEY, preference);
      window.localStorage.setItem(THEME_RESOLVED_STORAGE_KEY, resolvedTheme);
    }
  } catch {
    // Ignore storage errors in sandboxed/test frames
  }
}

/**
 * Synchronously resolves and applies initial theme class before first React paint
 * using Electron query parameters -> localStorage cache -> OS prefers-color-scheme.
 */
export function applyInitialThemeSync(): AppearanceState {
  let preference = readCachedPreference();
  let systemPrefersDark = getSystemPrefersDark();
  let queryTheme: ResolvedTheme | null = null;

  try {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const qTheme = params.get('menovaTheme');
      if (qTheme === 'dark' || qTheme === 'light') {
        queryTheme = qTheme;
      }
      const qPref = params.get('menovaPref');
      if (qPref === 'light' || qPref === 'dark' || qPref === 'system') {
        preference = qPref;
      }
    }
  } catch {
    // Ignore URL parsing errors
  }

  let resolvedTheme: ResolvedTheme = queryTheme ?? resolveTheme(preference, systemPrefersDark);
  if (!queryTheme) {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        const cachedResolved = window.localStorage.getItem(THEME_RESOLVED_STORAGE_KEY);
        if (cachedResolved === 'dark' || cachedResolved === 'light') {
          resolvedTheme =
            preference === 'system'
              ? resolveTheme('system', systemPrefersDark)
              : resolveTheme(preference, systemPrefersDark);
        }
      }
    } catch {
      // Ignore storage errors
    }
  }

  if (preference === 'system' && queryTheme) {
    systemPrefersDark = queryTheme === 'dark';
  }

  applyResolvedThemeToDom(resolvedTheme, preference);
  return { preference, resolvedTheme, systemPrefersDark };
}
