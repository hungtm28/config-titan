'use client';

import * as React from 'react';

export type ThemePreference = 'dark' | 'light' | 'system';

type ThemeContextValue = {
  theme: ThemePreference;
  setTheme: (theme: ThemePreference) => void;
};

const ThemeContext = React.createContext<ThemeContextValue | null>(null);

function applyTheme(theme: ThemePreference) {
  const root = document.documentElement;
  const systemPrefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
  const isDark = theme === 'dark' || (theme === 'system' && systemPrefersDark);

  root.dataset.theme = theme;
  root.classList.toggle('dark', isDark);
}

export function ThemeProvider({
  initialTheme,
  children,
}: {
  initialTheme: ThemePreference;
  children: React.ReactNode;
}) {
  const [theme, setThemeState] = React.useState(initialTheme);

  const setTheme = React.useCallback((nextTheme: ThemePreference) => {
    document.cookie = `theme=${nextTheme}; path=/; max-age=31536000; samesite=lax`;
    applyTheme(nextTheme);
    setThemeState(nextTheme);
  }, []);

  React.useEffect(() => {
    const colorScheme = window.matchMedia('(prefers-color-scheme: dark)');
    const synchronizeTheme = () => applyTheme(theme);

    synchronizeTheme();
    if (theme !== 'system') return;

    colorScheme.addEventListener('change', synchronizeTheme);
    return () => colorScheme.removeEventListener('change', synchronizeTheme);
  }, [theme]);

  const contextValue = React.useMemo(() => ({ theme, setTheme }), [theme, setTheme]);

  return <ThemeContext.Provider value={contextValue}>{children}</ThemeContext.Provider>;
}

export function useThemePreference() {
  const context = React.useContext(ThemeContext);
  if (!context) {
    throw new Error('useThemePreference must be used within ThemeProvider.');
  }
  return context;
}
