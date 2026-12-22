/**
 * Captura de la etapa de consentimiento en el ejecutor, antes de elegir (T2b, tarea 2). Se ejecuta dentro de la observación
 * solo si la entrada pide `consentStage`.
 *
 * - El snapshot del aviso llega ya capturado por la observación. Aquí se capturan los nodos de control con la misma captura
 *   de accesibilidad que el paso de rechazo (proyección `reject_controls`, con identificadores DOM, sin pantalla).
 * - Cualquier fallo de lectura de esta captura (sin snapshot, captura no completa, excepción del navegador o rol fuera de
 *   la proyección) se devuelve como `{ readFailure: "observation_read_failed" }`. No falla la observación ni publica nodos
 *   parciales: la etapa lo recibe como fallo de lectura y el informe sigue.
 * - La cancelación externa sí se propaga: no es un fallo de lectura de la etapa.
 * - `consentContainer` no se fija aquí. El criterio de contexto (decisión Q13 de la spec MVP) todavía no tiene fuente de
 *   datos en el ejecutor: sin ese campo el detector no clasifica el control.
 */
import type { BrowserContext, Page } from "playwright";
import { capturePublicAuditConsentUiV1, type PublicAuditConsentUiCaptureV1 } from "./public-audit-consent-ui-capture-v1.js";
import { PUBLIC_AUDIT_V2_CONSENT_CONTROL_ROLES, type PublicAuditV2ConsentControlNode } from "./public-audit-v2-consent-control-candidates.js";
import type { PublicAuditV2ConsentStageCapture } from "./public-audit-v2-consent-stage-transport.js";
import type { PublicAuditV2NoticeSnapshot } from "./public-audit-v2-notice-snapshot.js";

export type ConsentStageCaptureInput = {
  page: Page;
  context: BrowserContext;
  /** Snapshot del aviso ya capturado por la observación, o `undefined` si no se pudo capturar. */
  snapshot: PublicAuditV2NoticeSnapshot | undefined;
  signal: AbortSignal;
};

export async function captureConsentStageForLoad(input: ConsentStageCaptureInput): Promise<PublicAuditV2ConsentStageCapture> {
  const readFailure = { readFailure: "observation_read_failed" } as const;
  if (input.snapshot === undefined) return readFailure;
  try {
    const controlNodes = await captureControlNodes(input.page, input.context);
    if (controlNodes === null) return readFailure;
    return { snapshot: input.snapshot, controlNodes };
  } catch (error) {
    if (input.signal.aborted) throw error;
    return readFailure;
  }
}

/** Nodos de control con identificador DOM; `null` si la captura no está completa o trae un rol fuera de la proyección. */
async function captureControlNodes(page: Page, context: BrowserContext): Promise<PublicAuditV2ConsentControlNode[] | null> {
  const session = await context.newCDPSession(page);
  let capture: PublicAuditConsentUiCaptureV1;
  try {
    capture = await capturePublicAuditConsentUiV1({
      page,
      session,
      phase: "before_consent",
      includeDomIds: true,
      includeScreenshot: false,
      projection: "reject_controls",
    });
  } finally {
    await session.detach();
  }
  if (capture.status !== "complete") return null;
  const nodes: PublicAuditV2ConsentControlNode[] = [];
  for (const node of capture.nodes) {
    if (!(PUBLIC_AUDIT_V2_CONSENT_CONTROL_ROLES as readonly string[]).includes(node.role)) return null;
    nodes.push({ role: node.role as PublicAuditV2ConsentControlNode["role"], text: node.text, domId: node.domId ?? null });
  }
  return nodes;
}
