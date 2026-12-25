/**
 * Reduce los textos de los controles de un aviso a opciones cerradas (aceptar, rechazar, configurar, pagar). Función pura:
 * usa el detector de controles existente con contexto de consentimiento dado (el aviso ya se localizó como contenedor).
 * Los textos nunca salen de aquí.
 */
import {
  ACCEPT_FUNCTIONAL_NAMES,
  ACCEPT_NECESSARY_NAMES,
  ACCEPT_TECHNICAL_NAMES,
  ONLY_FUNCTIONAL_NAMES,
  ONLY_TECHNICAL_NAMES,
} from "./public-audit-v2-consent-only-necessary.js";
import { analyzePublicAuditV2ConsentControls } from "./public-audit-v2-consent-control-detector.js";
import { PUBLIC_AUDIT_V2_INFORMATIONAL_CONTROL_NAMES } from "./public-audit-v2-consent-control-vocabulary.js";
import { normalizePublicAuditV2ConsentControlName as normalized } from "./public-audit-v2-consent-control-normalize.js";
import type { NoticeProbeFirstLayer, NoticeProbeOption } from "./public-audit-v2-notice-probe-types.js";
import { NOTICE_PROBE_OPTIONS } from "./public-audit-v2-notice-probe-types.js";

/** Controles de pago o suscripción en un aviso de «paga o acepta». Lista provisional. */
const PAY_CONTROL = /\b(suscr[ií]b\w*|pagar|pago|hazte (socio|premium)|sin (anuncios|publicidad)|subscribe|pay)\b/iu;

const namesOf = (names: readonly string[]): ReadonlySet<string> => new Set(names.map(normalized));
/** Rechazos claros que la central da por válidos y que el pulsador de rechazo no tiene en su lista. */
const CLEAR_REJECTION = namesOf([
  "Solo esenciales", "Solo las esenciales", "Aceptar solo necesarias", "Aceptar solo las necesarias",
  "Aceptar solo cookies necesarias", "Aceptar solo esenciales",
]);
/** Sustitutos que no cuentan como rechazo: se nombran y se prueban pulsándolos. */
const FUNCTIONAL_ONLY = namesOf([
  "Solo funcionales", "Solo las funcionales", "Solo cookies funcionales", "Aceptar solo funcionales",
  "Aceptar solo cookies funcionales", ...ONLY_FUNCTIONAL_NAMES, ...ACCEPT_FUNCTIONAL_NAMES,
]);
const TECHNICAL_ONLY = namesOf([
  "Solo técnicas", "Solo las técnicas", "Solo cookies técnicas", "Aceptar solo técnicas", "Aceptar solo cookies técnicas",
  ...ONLY_TECHNICAL_NAMES, ...ACCEPT_TECHNICAL_NAMES,
]);
const NECESSARY_ONLY = namesOf(ACCEPT_NECESSARY_NAMES);
const INFORMATIONAL = namesOf(PUBLIC_AUDIT_V2_INFORMATIONAL_CONTROL_NAMES);
/** Textos que parecen un rechazo sin estar en las listas: dudosos, nunca un fallo. */
const REJECTION_LIKE = /(rechaz|deneg|reject|declin|refus|\bdeny\b|sin aceptar|without accept|no acept|\bsolo\b|\bonly\b)/u;

/** «Aceptar necesarias», «Permitir esenciales»: un aceptar acotado a lo imprescindible hace de rechazo sin estar en las listas. */
const LIMITED_ACCEPT = /^(aceptar|permitir|usar|accept|allow|use)\b.*\b(necesari|esencial|funcional|tecnic|necessary|essential|functional|required)/u;

export function noticeFirstLayerOf(
  controlTexts: readonly string[],
  reading: { readonly readComplete: boolean; readonly rejectDomId: boolean },
): NoticeProbeFirstLayer {
  const names = controlTexts.map(normalized);
  const options = noticeProbeOptionsOf(controlTexts);
  const rejection = reading.rejectDomId || options.includes("reject") ? "clear" as const
    // Mismo orden que el localizador del sustituto: se nombra el botón que se va a pulsar.
    : names.some((name) => NECESSARY_ONLY.has(name)) ? "necessary_only" as const
      : names.some((name) => TECHNICAL_ONLY.has(name)) ? "technical_only" as const
        : names.some((name) => FUNCTIONAL_ONLY.has(name)) ? "functional_only" as const
          : names.some((name) => REJECTION_LIKE.test(name) || LIMITED_ACCEPT.test(name)) ? "unclear" as const
            : "none" as const;
  return {
    readComplete: reading.readComplete,
    rejection,
    acknowledgeOnly: !options.includes("accept") && names.some((name) => INFORMATIONAL.has(name)),
  };
}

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
  if (controlTexts.some((text) => CLEAR_REJECTION.has(normalized(text)))) found.add("reject");
  if (controlTexts.some((text) => PAY_CONTROL.test(text))) found.add("pay");
  return NOTICE_PROBE_OPTIONS.filter((option) => found.has(option));
}
