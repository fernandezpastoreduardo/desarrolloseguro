import { useState } from "react";
import { chooseTheme, nextTheme, readAppliedTheme, type ThemeEnvironment } from "./theme-preference.js";
import type { ThemeName } from "./theme-cookie.js";

export interface ThemePreference {
  readonly theme: ThemeName;
  readonly darkTheme: boolean;
  toggleTheme(): void;
}

// Estado React del tema: lee lo que aplicó initializeTheme y, al cambiar, delega en el módulo.
export function useThemePreference(
  createEnvironment: () => ThemeEnvironment = createBrowserThemeEnvironment,
): ThemePreference {
  const [theme, setTheme] = useState<ThemeName>(() => readAppliedTheme(document.documentElement));

  function toggleTheme(): void {
    const next = nextTheme(theme);
    chooseTheme(createEnvironment(), next);
    setTheme(next);
  }

  return { theme, darkTheme: theme === "dark", toggleTheme };
}

export function createBrowserThemeEnvironment(): ThemeEnvironment {
  return {
    cookieHeader: document.cookie,
    protocol: window.location.protocol,
    systemPrefersLight: typeof window.matchMedia === "function"
      && window.matchMedia("(prefers-color-scheme: light)").matches,
    root: document.documentElement,
    writeCookie(cookie: string): void {
      document.cookie = cookie;
    },
  };
}
