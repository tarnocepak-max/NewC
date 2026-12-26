import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';

export type LiveChatTheme = 'light' | 'dark';

export const LIVECHAT_THEME_STORAGE_KEY = 'mj-livechat-theme';
const LIVECHAT_THEME_EVENT = 'mj-livechat-theme-change';

function normalizeLiveChatTheme(value: unknown): LiveChatTheme {
  return value === 'dark' ? 'dark' : 'light';
}

export function readStoredLiveChatTheme(): LiveChatTheme {
  if (typeof window === 'undefined') return 'light';
  try {
    return normalizeLiveChatTheme(window.localStorage.getItem(LIVECHAT_THEME_STORAGE_KEY));
  } catch {
    return 'light';
  }
}

export function writeStoredLiveChatTheme(theme: LiveChatTheme): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(LIVECHAT_THEME_STORAGE_KEY, theme);
  } catch {
    // Abaikan jika penyimpanan lokal diblokir (mode privat/kuota penuh)
  }
  try {
    window.dispatchEvent(
      new CustomEvent<LiveChatTheme>(LIVECHAT_THEME_EVENT, { detail: theme }),
    );
  } catch {
    // Abaikan bila CustomEvent tidak tersedia
  }
}

interface LiveChatThemeContextValue {
  theme: LiveChatTheme;
  isDark: boolean;
  setTheme: (next: LiveChatTheme) => void;
  toggleTheme: () => void;
}

const LiveChatThemeContext = createContext<LiveChatThemeContextValue | null>(null);

function useSyncedLiveChatThemeState(enabled: boolean): LiveChatThemeContextValue {
  const [theme, setThemeState] = useState<LiveChatTheme>(() => readStoredLiveChatTheme());

  useEffect(() => {
    if (!enabled || typeof window === 'undefined') return;

    const handleStorage = (e: StorageEvent) => {
      if (e.key === LIVECHAT_THEME_STORAGE_KEY) {
        setThemeState(normalizeLiveChatTheme(e.newValue));
      }
    };

    const handleCustom = (e: Event) => {
      const custom = e as CustomEvent<LiveChatTheme>;
      setThemeState(normalizeLiveChatTheme(custom.detail));
    };

    window.addEventListener('storage', handleStorage);
    window.addEventListener(LIVECHAT_THEME_EVENT, handleCustom);
    return () => {
      window.removeEventListener('storage', handleStorage);
      window.removeEventListener(LIVECHAT_THEME_EVENT, handleCustom);
    };
  }, [enabled]);

  const setTheme = useCallback((next: LiveChatTheme) => {
    const normalized = normalizeLiveChatTheme(next);
    setThemeState(normalized);
    writeStoredLiveChatTheme(normalized);
  }, []);

  const toggleTheme = useCallback(() => {
    setThemeState((prev) => {
      const next: LiveChatTheme = prev === 'light' ? 'dark' : 'light';
      writeStoredLiveChatTheme(next);
      return next;
    });
  }, []);

  return useMemo(
    () => ({
      theme,
      isDark: theme === 'dark',
      setTheme,
      toggleTheme,
    }),
    [theme, setTheme, toggleTheme],
  );
}

export function LiveChatThemeProvider({ children }: { children: ReactNode }) {
  const value = useSyncedLiveChatThemeState(true);
  return (
    <LiveChatThemeContext.Provider value={value}>
      {children}
    </LiveChatThemeContext.Provider>
  );
}

export function useLiveChatTheme(): LiveChatThemeContextValue {
  const ctx = useContext(LiveChatThemeContext);
  const fallback = useSyncedLiveChatThemeState(!ctx);
  return ctx ?? fallback;
}
