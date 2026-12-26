import type { PublicAuditSingleScoreControlV1 } from "./public-audit-single-score-v1.js";
import type { PublicAuditTransparencySignalV1 } from "./public-audit-transparency-v1.js";

/**
 * Topes por Transparencia que se pueden aplicar con lo que hoy se mide en dos cargas (§5 de
 * public-audit-v5-weights-accessibility-transparency.md). Cálculo puro: la política vigente todavía no los usa (U4).
 */
export const PUBLIC_AUDIT_TRANSPARENCY_CAP_MAXIMUM_V1 = 50;

export type PublicAuditTransparencyCapV1 = {
  readonly reason: "privacy_policy_not_located" | "reject_not_on_first_layer" | "reject_less_visible";
  readonly maximum: typeof PUBLIC_AUDIT_TRANSPARENCY_CAP_MAXIMUM_V1;
  /** Código de la señal o del control que acredita el hecho; un tope de Transparencia no crea hallazgo. */
  readonly findingRef: "TR-A1" | "L4" | "TR-B3";
};

export function publicAuditTransparencyCapsV1(input: {
  readonly signals: readonly PublicAuditTransparencySignalV1[];
  readonly controls: readonly PublicAuditSingleScoreControlV1[];
  /** El aviso ofrece pagar y no rechazar: entonces no topa nada relativo al botón de rechazo. */
  readonly rejectionRequiresPayment: boolean;
}): PublicAuditTransparencyCapV1[] {
  const detected = (code: "TR-A1" | "TR-B3") =>
    input.signals.some((signal) => signal.code === code && signal.state === "detected");
  // Un L4 fallado por un botón sustituto («Solo necesarias») no es «no hay rechazo en la primera capa».
  const noRejectOnFirstLayer = input.controls.some((control) => control.controlId === "L4" && control.status === "failed" &&
    (control.observation === undefined || control.observation === "reject_only_behind_configure"));
  const caps: PublicAuditTransparencyCapV1[] = [];
  const add = (reason: PublicAuditTransparencyCapV1["reason"], findingRef: PublicAuditTransparencyCapV1["findingRef"]) =>
    caps.push({ reason, maximum: PUBLIC_AUDIT_TRANSPARENCY_CAP_MAXIMUM_V1, findingRef });
  if (detected("TR-A1")) add("privacy_policy_not_located", "TR-A1");
  if (!input.rejectionRequiresPayment) {
    if (noRejectOnFirstLayer) add("reject_not_on_first_layer", "L4");
    if (detected("TR-B3")) add("reject_less_visible", "TR-B3");
  }
  return caps;
}
