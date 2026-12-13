'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useSyncExternalStore,
  type ReactNode,
} from 'react';

export type ThemeMode = 'dark' | 'light';

export const THEME_STORAGE_KEY = 'gt_theme';
export const DEFAULT_THEME: ThemeMode = 'dark';

/**
 * Script inline ejecutado en `<head>` antes del primer pintado para aplicar
 * `data-theme` y la clase `.dark`/`.light` sin parpadeos (FOUC) al recargar.
 */
export const THEME_INIT_SCRIPT = `(function(){try{var s=localStorage.getItem('${THEME_STORAGE_KEY}');var t=(s==='light'||s==='dark')?s:'${DEFAULT_THEME}';var d=document.documentElement;d.dataset.theme=t;d.classList.remove('dark','light');d.classList.add(t);}catch(_){document.documentElement.dataset.theme='${DEFAULT_THEME}';document.documentElement.classList.add('${DEFAULT_THEME}');}})();`;

export interface ThemeContextValue {
  theme: ThemeMode;
  isDark: boolean;
  setTheme: (next: ThemeMode) => void;
  toggleTheme: () => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

const listeners = new Set<() => void>();

function emitThemeChange() {
  for (const listener of listeners) listener();
}

function subscribeTheme(listener: () => void): () => void {
  listeners.add(listener);
  if (typeof window === 'undefined') {
    return () => {
      listeners.delete(listener);
    };
  }
  const onStorage = (event: StorageEvent) => {
    if (event.key === THEME_STORAGE_KEY) listener();
  };
  window.addEventListener('storage', onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', onStorage);
  };
}

function applyThemeToDocument(mode: ThemeMode) {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.dataset.theme = mode;
  root.classList.remove('dark', 'light');
  root.classList.add(mode);
}

function readStoredTheme(defaultTheme: ThemeMode): ThemeMode {
  if (typeof window === 'undefined') return defaultTheme;
  try {
    const stored = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (stored === 'dark' || stored === 'light') return stored;
  } catch {
    // Ignorar errores de acceso a storage
  }
  const attr = document.documentElement.dataset.theme;
  if (attr === 'dark' || attr === 'light') return attr;
  return defaultTheme;
}

function persistTheme(next: ThemeMode) {
  applyThemeToDocument(next);
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, next);
  } catch {
    // Ignorar si storage está bloqueado
  }
  emitThemeChange();
}

export function ThemeProvider({
  children,
  defaultTheme = DEFAULT_THEME,
}: {
  children: ReactNode;
  defaultTheme?: ThemeMode;
}) {
  const theme = useSyncExternalStore(
    subscribeTheme,
    () => readStoredTheme(defaultTheme),
    () => defaultTheme,
  );

  useEffect(() => {
    applyThemeToDocument(theme);
  }, [theme]);

  const setTheme = useCallback((next: ThemeMode) => {
    persistTheme(next);
  }, []);

  const toggleTheme = useCallback(() => {
    const current = readStoredTheme(defaultTheme);
    persistTheme(current === 'dark' ? 'light' : 'dark');
  }, [defaultTheme]);

  const value = useMemo<ThemeContextValue>(
    () => ({
      theme,
      isDark: theme === 'dark',
      setTheme,
      toggleTheme,
    }),
    [theme, setTheme, toggleTheme],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    throw new Error('useTheme debe utilizarse dentro de un <ThemeProvider>');
  }
  return ctx;
}
