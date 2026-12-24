import type { PublicAuditConsentUiInterpretationV1 } from "@desarrolloseguro/core";
import type { PublicAuditConsentUiCaptureV1 } from "./public-audit-consent-ui-capture-v1.js";
import { normalizePublicAuditV2ControlName } from "./public-audit-v2-consent-reject-locator.js";
import { PUBLIC_AUDIT_V2_REJECT_CONTROL_NAMES } from "./public-audit-v2-consent-reject-vocabulary.js";

/*
 * Respaldo con Luna solo para localizar un control de rechazo (spec «Luna como respaldo solo para consentimiento»,
 * 2026-12-24). Este módulo no hace red por sí mismo: recibe el intérprete por inyección. Luna no hace clic ni decide
 * cumplimiento: su propuesta solo se acepta si pasa la validación determinista de este archivo.
 */

/** Variable de entorno de la bandera. Solo el valor exacto `true` la activa. Por defecto está apagada. */
export const PUBLIC_AUDIT_V2_CONSENT_LUNA_FALLBACK_ENV = "DS_PUBLIC_AUDIT_V2_CONSENT_LUNA_FALLBACK_ENABLED";

/** Tiempo límite de una llamada a Luna en el respaldo de consentimiento (ms). */
export const CONSENT_LUNA_FALLBACK_TIMEOUT_MS = 15_000;

export function isConsentLunaFallbackEnabled(env: Readonly<Record<string, string | undefined>>): boolean {
  return env[PUBLIC_AUDIT_V2_CONSENT_LUNA_FALLBACK_ENV] === "true";
}

/** Intérprete inyectado: devuelve la interpretación validable o `null` ante cualquier error, tiempo límite o cancelación. */
export type PublicAuditV2ConsentLunaInterpreter = (
  capture: PublicAuditConsentUiCaptureV1,
  options: { signal: AbortSignal; timeoutMs: number },
) => Promise<PublicAuditConsentUiInterpretationV1 | null>;

/** Forma mínima del cliente V1 de Luna que este módulo necesita (ver `public-audit-luna-consent-ui-responses-client-v1.ts`). */
export type PublicAuditV2ConsentLunaClient = {
  interpret(
    capture: PublicAuditConsentUiCaptureV1,
    options?: { signal?: AbortSignal },
  ): Promise<PublicAuditConsentUiInterpretationV1>;
};

/**
 * Adapta el cliente V1 a `PublicAuditV2ConsentLunaInterpreter`: una sola llamada, con tiempo límite propio y cancelación
 * por la señal de la observación. Cualquier error se convierte en `null` (sin reintentos).
 */
export function createPublicAuditV2ConsentLunaInterpreter(client: PublicAuditV2ConsentLunaClient): PublicAuditV2ConsentLunaInterpreter {
  return async (capture, { signal, timeoutMs }) => {
    const controller = new AbortController();
    const onAbort = () => controller.abort();
    if (signal.aborted) return null;
    signal.addEventListener("abort", onAbort);
    const timer = setTimeout(() => controller.abort(), Math.min(timeoutMs, CONSENT_LUNA_FALLBACK_TIMEOUT_MS));
    try {
      return await client.interpret(capture, { signal: controller.signal });
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
      signal.removeEventListener("abort", onAbort);
    }
  };
}

/** Control de rechazo propuesto y validado contra un nodo de la captura. */
export type PublicAuditV2ConsentLunaRejectProposal = { nodeIndex: number; role: "button" | "link"; label: string };

const REJECT_INTENTS: ReadonlyArray<string> = ["reject_all", "reject_optional"];
const REJECT_NAMES = new Set(PUBLIC_AUDIT_V2_REJECT_CONTROL_NAMES.map(normalizePublicAuditV2ControlName));

/**
 * Valida la interpretación de Luna. Solo se acepta si: banner `visible`; exactamente un control de rechazo con certeza
 * `confirmed`; ningún control `accept_all`; su `nodeIndex` existe y su rol y etiqueta coinciden exactamente con ese nodo;
 * y su nombre normalizado está en la lista cerrada de rechazo. Cualquier otro caso devuelve `null`.
 */
export function validateConsentLunaRejectProposal(
  interpretation: PublicAuditConsentUiInterpretationV1 | null,
  capture: PublicAuditConsentUiCaptureV1,
): PublicAuditV2ConsentLunaRejectProposal | null {
  if (interpretation === null || interpretation.bannerPresence !== "visible") return null;
  if (interpretation.controls.some((control) => control.intent === "accept_all")) return null;
  const rejects = interpretation.controls.filter((control) => REJECT_INTENTS.includes(control.intent));
  if (rejects.length !== 1) return null;
  const [control] = rejects;
  if (control === undefined || control.certainty !== "confirmed") return null;
  if (control.role !== "button" && control.role !== "link") return null;
  const node = capture.nodes[control.nodeIndex];
  if (node === undefined || node.role !== control.role || node.text !== control.label) return null;
  if (!REJECT_NAMES.has(normalizePublicAuditV2ControlName(control.label))) return null;
  return { nodeIndex: control.nodeIndex, role: control.role, label: control.label };
}
