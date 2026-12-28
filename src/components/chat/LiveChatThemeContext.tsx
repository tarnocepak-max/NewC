import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import {
  useOptionalThemePreference,
  type ThemePreference,
} from '../../context/ThemePreferenceCore';

export type LiveChatTheme = ThemePreference;

interface LiveChatThemeContextValue {
  theme: LiveChatTheme;
  isDark: boolean;
  setTheme: (next: LiveChatTheme) => void;
  toggleTheme: () => void;
}

const LiveChatThemeContext = createContext<LiveChatThemeContextValue | null>(null);

function normalizeTheme(value: unknown): LiveChatTheme {
  return value === 'dark' ? 'dark' : 'light';
}

/**
 * Bridge ke ThemePreferenceProvider global agar LiveChat, Pengaturan -> Tampilan,
 * Profil Saya -> Tampilan, dan Loading Screen selalu memakai satu preferensi per-user.
 * Jika dirender terisolasi di luar provider (mis. pengujian unit), fallback aman ke state lokal 'light'.
 */
function useBridgedLiveChatThemeState(): LiveChatThemeContextValue {
  const globalTheme = useOptionalThemePreference();
  const [localTheme, setLocalTheme] = useState<LiveChatTheme>('light');

  const setFallbackTheme = useCallback((next: LiveChatTheme) => {
    setLocalTheme(normalizeTheme(next));
  }, []);

  const toggleFallbackTheme = useCallback(() => {
    setLocalTheme((prev) => (prev === 'light' ? 'dark' : 'light'));
  }, []);

  return useMemo(() => {
    if (globalTheme) {
      return {
        theme: globalTheme.theme,
        isDark: globalTheme.isDark,
        setTheme: globalTheme.setTheme,
        toggleTheme: globalTheme.toggleTheme,
      };
    }
    return {
      theme: localTheme,
      isDark: localTheme === 'dark',
      setTheme: setFallbackTheme,
      toggleTheme: toggleFallbackTheme,
    };
  }, [globalTheme, localTheme, setFallbackTheme, toggleFallbackTheme]);
}

export function LiveChatThemeProvider({ children }: { children: ReactNode }) {
  const value = useBridgedLiveChatThemeState();
  return (
    <LiveChatThemeContext.Provider value={value}>
      {children}
    </LiveChatThemeContext.Provider>
  );
}

export function useLiveChatTheme(): LiveChatThemeContextValue {
  const ctx = useContext(LiveChatThemeContext);
  const fallback = useBridgedLiveChatThemeState();
  return ctx ?? fallback;
}
