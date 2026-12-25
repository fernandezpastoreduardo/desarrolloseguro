/**
 * Reduce los textos de los controles de un aviso a opciones cerradas (aceptar, rechazar, configurar, pagar). Función pura:
 * usa el detector de controles existente con contexto de consentimiento dado (el aviso ya se localizó como contenedor).
 * Los textos nunca salen de aquí.
 */
import { analyzePublicAuditV2ConsentControls } from "./public-audit-v2-consent-control-detector.js";
import type { NoticeProbeOption } from "./public-audit-v2-notice-probe-types.js";
import { NOTICE_PROBE_OPTIONS } from "./public-audit-v2-notice-probe-types.js";

/** Controles de pago o suscripción en un aviso de «paga o acepta». Lista provisional. */
const PAY_CONTROL = /\b(suscr[ií]b\w*|pagar|pago|hazte (socio|premium)|sin (anuncios|publicidad)|subscribe|pay)\b/iu;

export function noticeProbeOptionsOf(controlTexts: readonly string[]): NoticeProbeOption[] {
  const found = new Set<NoticeProbeOption>();
  const analysis = analyzePublicAuditV2ConsentControls(
    controlTexts.map((text) => ({ role: "button" as const, text, consentContainer: true })),
  );
  for (const kind of analysis.classes) {
    if (kind === "accept") found.add("accept");
    else if (kind === "reject") found.add("reject");
    else if (kind === "configure" || kind === "save_preferences") found.add("configure");
  }
  if (controlTexts.some((text) => PAY_CONTROL.test(text))) found.add("pay");
  return NOTICE_PROBE_OPTIONS.filter((option) => found.has(option));
}
