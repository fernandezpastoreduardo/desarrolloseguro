import type { Browser, BrowserContext, Page, Request } from "playwright";
import { installRequestGate, type PrivacyBrowserRequestLedger } from "./privacy-browser-request-recorder.js";
import type { PrivacyBrowserRequestGate } from "./privacy-browser-request-gate.js";
import { visibleUserAgentFor } from "./public-audit-v2-browser-user-agent.js";
import type { PrivacyBrowserRequestDecision } from "./privacy-browser-request-gate.js";

/** Contexto sin descargas ni service workers: la observación no persiste ni ejecuta código de fondo. */
export const OBSERVATION_CONTEXT_OPTIONS = { acceptDownloads: false, serviceWorkers: "block" } as const;

/** Viewport de las cargas de la etapa de consentimiento (spec T2b, sección 7): escritorio 1350×940. */
export const CONSENT_STAGE_LOAD_VIEWPORT = { width: 1350, height: 940 } as const;

export type GatedContextOptions = {
  /** Viewport fijo del contexto. Ausente = el de Playwright (la observación principal no lo fija). */
  viewport?: { width: number; height: number };
  gate: PrivacyBrowserRequestGate;
  ledger: PrivacyBrowserRequestLedger;
  /** Aviso de cada petición bloqueada por la puerta (lo usa la observación para contar y cortar por presupuesto). */
  onBlocked: (request: Request, reason: PrivacyBrowserRequestDecision["reason"]) => void;
  /** Aviso con el contexto recién creado, antes de instalar la puerta: permite registrarlo para cerrarlo siempre. */
  onCreated?: (context: BrowserContext) => void;
};

/**
 * Fábrica única de contextos de observación: mismas opciones de seguridad, red y bloqueos que el contexto principal.
 * Si la puerta no se puede instalar, el contexto se cierra antes de propagar el error.
 */
export async function createGatedObservationContext(browser: Browser, options: GatedContextOptions): Promise<BrowserContext> {
  const userAgent = visibleUserAgentFor(browser);
  const context = await browser.newContext({
    ...OBSERVATION_CONTEXT_OPTIONS,
    ...(userAgent === undefined ? {} : { userAgent }),
    ...(options.viewport === undefined ? {} : { viewport: options.viewport }),
  });
  options.onCreated?.(context);
  try {
    await installRequestGate(context, options.gate, options.ledger, options.onBlocked);
  } catch (error) {
    await context.close().catch(() => undefined);
    throw error;
  }
  return context;
}

/** Cierra cualquier página del contexto que no sea la auditada (popups y ventanas abiertas por la portada). */
export function closeNewPagesExcept(context: Pick<BrowserContext, "on">, auditedPage: Page): void {
  context.on("page", (popup) => {
    if (popup !== auditedPage) void popup.close().catch(() => undefined);
  });
}
