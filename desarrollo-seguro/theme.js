const THEME_COOKIE = "ds-theme";
const THEME_COOKIE_PATH = "/";
const LEGACY_THEME_COOKIE_PATH = "/desarrollo-seguro";
const THEME_COOKIE_MAX_AGE_SECONDS = 60 * 60 * 24 * 365;
const THEME_VALUES = ["light", "dark"];

function cookieAttributes(protocol) {
  const secure = protocol === "https:" ? "; Secure" : "";
  return `SameSite=Lax${secure}`;
}

// Devuelve todas las apariciones de la cookie. document.cookie no expone el path,
// así que no se puede saber cuál pertenece a "/" y cuál a la antigua ruta.
function readThemeCookieValues() {
  const prefix = `${THEME_COOKIE}=`;
  return document.cookie
    .split(";")
    .map((part) => part.trim())
    .filter((part) => part.startsWith(prefix))
    .map((part) => decodeURIComponent(part.slice(prefix.length)))
    .filter((value) => THEME_VALUES.includes(value));
}

// Una preferencia válida solo se aplica si no hay valores válidos contradictorios.
// Con valores contradictorios no se puede atribuir el path, así que se usa el sistema.
function readSavedTheme() {
  const values = [...new Set(readThemeCookieValues())];
  return values.length === 1 ? values[0] : null;
}

function systemPrefersLight() {
  return typeof window.matchMedia === "function" && window.matchMedia("(prefers-color-scheme: light)").matches;
}

function writeThemeCookie(theme) {
  const attributes = cookieAttributes(window.location.protocol);
  document.cookie = `${THEME_COOKIE}=${theme}; Path=${THEME_COOKIE_PATH}; Max-Age=${THEME_COOKIE_MAX_AGE_SECONDS}; ${attributes}`;
  // Expira la cookie creada por versiones anteriores con path /desarrollo-seguro.
  document.cookie = `${THEME_COOKIE}=; Path=${LEGACY_THEME_COOKIE_PATH}; Max-Age=0; ${attributes}`;
}

function updateThemeControls(theme) {
  const nextTheme = theme === "light" ? "dark" : "light";
  const label = nextTheme === "light" ? "Modo claro" : "Modo oscuro";
  for (const button of document.querySelectorAll("[data-theme-toggle]")) {
    button.setAttribute("aria-label", `Cambiar a ${label.toLowerCase()}`);
    button.textContent = label;
  }
}

// El oscuro es el defecto de :root; el claro se marca explícitamente.
function applyTheme(theme) {
  if (theme === "light") {
    document.documentElement.dataset.theme = "light";
  } else {
    delete document.documentElement.dataset.theme;
  }
  updateThemeControls(theme);
}

function currentTheme() {
  return document.documentElement.dataset.theme === "light" ? "light" : "dark";
}

const initialTheme = readSavedTheme() ?? (systemPrefersLight() ? "light" : "dark");
applyTheme(initialTheme);

function connectThemeControls() {
  updateThemeControls(currentTheme());
  for (const button of document.querySelectorAll("[data-theme-toggle]")) {
    button.addEventListener("click", () => {
      const nextTheme = currentTheme() === "light" ? "dark" : "light";
      applyTheme(nextTheme);
      writeThemeCookie(nextTheme);
    });
  }
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", connectThemeControls, { once: true });
} else {
  connectThemeControls();
}
