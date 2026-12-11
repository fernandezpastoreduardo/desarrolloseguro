const THEME_COOKIE = "ds-theme";
const THEME_COOKIE_PATH = "/desarrollo-seguro";
const ONE_YEAR_IN_SECONDS = 60 * 60 * 24 * 365;

function readCookie(name) {
  const prefix = `${name}=`;
  const cookie = document.cookie
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(prefix));
  return cookie ? decodeURIComponent(cookie.slice(prefix.length)) : null;
}

function writeThemeCookie(theme) {
  const secure = window.location.protocol === "https:" ? "; Secure" : "";
  document.cookie = `${THEME_COOKIE}=${theme}; Path=${THEME_COOKIE_PATH}; Max-Age=${ONE_YEAR_IN_SECONDS}; SameSite=Lax${secure}`;
}

function updateThemeControls(theme) {
  for (const button of document.querySelectorAll("[data-theme-toggle]")) {
    const nextTheme = theme === "dark" ? "light" : "dark";
    const label = nextTheme === "dark" ? "Modo oscuro" : "Modo claro";
    button.setAttribute("aria-label", `Cambiar a ${label.toLowerCase()}`);
    button.textContent = label;
  }
}

function applyTheme(theme) {
  if (theme === "dark") {
    document.documentElement.dataset.theme = "dark";
  } else {
    delete document.documentElement.dataset.theme;
  }
  updateThemeControls(theme);
}

const savedTheme = readCookie(THEME_COOKIE);
const initialTheme = savedTheme === "dark" || savedTheme === "light" ? savedTheme : "light";
applyTheme(initialTheme);

function connectThemeControls() {
  updateThemeControls(document.documentElement.dataset.theme === "dark" ? "dark" : "light");
  for (const button of document.querySelectorAll("[data-theme-toggle]")) {
    button.addEventListener("click", () => {
      const nextTheme = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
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
