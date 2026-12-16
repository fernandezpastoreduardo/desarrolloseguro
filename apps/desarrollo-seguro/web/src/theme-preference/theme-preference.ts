import {
  buildThemeCookieWrites,
  readSavedTheme,
  type ThemeName,
} from "./theme-cookie.js";

// Puerto de entrada/salida del tema. Permite probar la lógica sin navegador.
export interface ThemeEnvironment {
  readonly cookieHeader: string;
  readonly protocol: string;
  readonly systemPrefersLight: boolean;
  readonly root: ThemeRoot;
  writeCookie(cookie: string): void;
}

// Subconjunto de HTMLElement que usa la preferencia: el atributo data-theme de <html>.
export interface ThemeRoot {
  dataset: { theme?: string };
}

// Sin cookie válida se sigue prefers-color-scheme (D8). Una elección explícita prevalece.
export function resolveInitialTheme(environment: Pick<ThemeEnvironment, "cookieHeader" | "systemPrefersLight">): ThemeName {
  return readSavedTheme(environment.cookieHeader) ?? (environment.systemPrefersLight ? "light" : "dark");
}

// El oscuro es el defecto de :root; el claro se marca explícitamente con data-theme="light".
export function applyThemeToRoot(root: ThemeRoot, theme: ThemeName): void {
  if (theme === "light") root.dataset.theme = "light";
  else delete root.dataset.theme;
}

export function readAppliedTheme(root: ThemeRoot): ThemeName {
  return root.dataset.theme === "light" ? "light" : "dark";
}

export function nextTheme(theme: ThemeName): ThemeName {
  return theme === "light" ? "dark" : "light";
}

// Aplica el tema resuelto al cargar. No escribe cookie: solo el botón la escribe.
export function initializeTheme(environment: ThemeEnvironment): ThemeName {
  const theme = resolveInitialTheme(environment);
  applyThemeToRoot(environment.root, theme);
  return theme;
}

// Acción explícita de la persona: aplica el tema y guarda la preferencia.
export function chooseTheme(environment: ThemeEnvironment, theme: ThemeName): void {
  applyThemeToRoot(environment.root, theme);
  for (const cookie of buildThemeCookieWrites(theme, environment.protocol)) {
    environment.writeCookie(cookie);
  }
}
