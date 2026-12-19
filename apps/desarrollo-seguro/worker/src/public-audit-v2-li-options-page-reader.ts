import type { Page } from "playwright";
import { collectPublicAuditV2LiPanelControls } from "./public-audit-v2-li-options-panel-collector.js";
import {
  readPublicAuditV2LiPanel,
  type PublicAuditV2LiPanelPage,
} from "./public-audit-v2-li-options-panel-reader.js";
import type { PublicAuditV2LiPanelReading } from "./public-audit-v2-li-options-types.js";

/**
 * Lectura del panel de opciones LI sobre una página de Playwright (pieza A, cableada en la observación). Es solo lectura:
 * no pulsa, no navega y no genera peticiones de red. Su tiempo está acotado por un plazo propio; cualquier fallo o
 * agotamiento devuelve «no evaluable» con motivo `panel_read_failed`, nunca lanza, para que no haga fallar la observación.
 */

/** Plazo propio de cada lectura del panel (F0 y F1). Independiente de los cupos auxiliares de cookies. */
export const PUBLIC_AUDIT_V2_LI_READ_TIMEOUT_MS = 5_000;

export async function readPublicAuditV2LiOptions(
  page: Page,
  timeoutMs: number = PUBLIC_AUDIT_V2_LI_READ_TIMEOUT_MS,
): Promise<PublicAuditV2LiPanelReading> {
  const port: PublicAuditV2LiPanelPage = {
    frames: () =>
      page.frames().map((frame) => ({
        url: () => frame.url(),
        evaluate: (pageFunction) => frame.evaluate(pageFunction),
      })),
  };
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timedOut = new Promise<PublicAuditV2LiPanelReading>((resolve) => {
    timer = setTimeout(() => resolve(PANEL_READ_FAILED), timeoutMs);
  });
  try {
    return await Promise.race([readPublicAuditV2LiPanel(port, collectPublicAuditV2LiPanelControls), timedOut]);
  } catch {
    return PANEL_READ_FAILED;
  } finally {
    clearTimeout(timer);
  }
}

const PANEL_READ_FAILED: PublicAuditV2LiPanelReading = { status: "not_evaluable", reason: "panel_read_failed" };
