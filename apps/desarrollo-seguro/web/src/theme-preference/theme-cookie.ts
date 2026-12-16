// Cookie `ds-theme` compartida por las páginas estáticas (theme.js) y por /app/.
// Mismas reglas que desarrollo-seguro/theme.js (SPEC T3a/T3b): path "/", expiración
// de la cookie antigua con path "/desarrollo-seguro", y valores contradictorios = sin preferencia.

export const THEME_VALUES = ["light", "dark"] as const;
export type ThemeName = (typeof THEME_VALUES)[number];

export const THEME_COOKIE_NAME = "ds-theme";
const THEME_COOKIE_PATH = "/";
const LEGACY_THEME_COOKIE_PATH = "/desarrollo-seguro";
const ONE_YEAR_IN_SECONDS = 60 * 60 * 24 * 365;

export function isThemeName(value: string): value is ThemeName {
  return (THEME_VALUES as readonly string[]).includes(value);
}

// Devuelve los valores válidos de todas las apariciones de la cookie. document.cookie
// no expone el path, así que no se puede atribuir cada aparición a su ruta.
export function readThemeCookieValues(cookieHeader: string): ThemeName[] {
  const prefix = `${THEME_COOKIE_NAME}=`;
  const values: ThemeName[] = [];
  for (const part of cookieHeader.split(";")) {
    const pair = part.trim();
    if (!pair.startsWith(prefix)) continue;
    const decoded = decodeCookieValue(pair.slice(prefix.length));
    if (decoded !== null && isThemeName(decoded)) values.push(decoded);
  }
  return values;
}

// Una preferencia solo se aplica si todas las apariciones válidas coinciden.
// Con valores contradictorios no se puede atribuir el path: se usa el sistema.
export function readSavedTheme(cookieHeader: string): ThemeName | null {
  const distinct = new Set(readThemeCookieValues(cookieHeader));
  if (distinct.size !== 1) return null;
  return [...distinct][0] ?? null;
}

// Cookies que hay que escribir para guardar una elección explícita del botón.
export function buildThemeCookieWrites(theme: ThemeName, protocol: string): string[] {
  const secure = protocol === "https:" ? "; Secure" : "";
  const attributes = `SameSite=Lax${secure}`;
  return [
    `${THEME_COOKIE_NAME}=${theme}; Path=${THEME_COOKIE_PATH}; Max-Age=${ONE_YEAR_IN_SECONDS}; ${attributes}`,
    // Expira la cookie creada por versiones anteriores con path /desarrollo-seguro.
    `${THEME_COOKIE_NAME}=; Path=${LEGACY_THEME_COOKIE_PATH}; Max-Age=0; ${attributes}`,
  ];
}

function decodeCookieValue(raw: string): string | null {
  try {
    return decodeURIComponent(raw);
  } catch {
    // Un valor mal codificado no puede ser un tema válido: se ignora.
    return null;
  }
}
