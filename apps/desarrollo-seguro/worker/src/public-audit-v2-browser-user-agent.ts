import type { Browser } from "playwright";

/**
 * Agente de usuario de una persona con Chrome de escritorio. El Chromium headless anuncia `HeadlessChrome` y gestores de
 * consentimiento como Didomi lo tratan como robot: no muestran aviso y marcan todos los fines como aceptados (heraldo.es),
 * con lo que la auditoría no vería lo que ve una persona. Solo se sustituye la marca; la versión es la real del navegador.
 */
export function visibleUserAgentFor(browser: Pick<Browser, "version">): string | undefined {
  if (typeof browser.version !== "function") return undefined;
  const major = /^(\d+)\./u.exec(browser.version())?.[1];
  if (major === undefined) return undefined;
  return `Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${major}.0.0.0 Safari/537.36`;
}
