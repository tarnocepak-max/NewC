import { createContext, useContext } from 'react';

export type ThemePreference = 'light' | 'dark';

export interface ThemePreferenceContextValue {
  theme: ThemePreference;
  isDark: boolean;
  loading: boolean;
  saving: boolean;
  error: string | null;
  setTheme: (next: ThemePreference) => void;
  toggleTheme: () => void;
}

export const ThemePreferenceContext = createContext<ThemePreferenceContextValue | null>(null);

export function useOptionalThemePreference(): ThemePreferenceContextValue | null {
  return useContext(ThemePreferenceContext);
}
