/**
 * Reduce los textos de los controles de un aviso a opciones cerradas (aceptar, rechazar, configurar, pagar). Función pura:
 * usa el detector de controles existente con contexto de consentimiento dado (el aviso ya se localizó como contenedor).
 * Los textos nunca salen de aquí.
 */
import { analyzePublicAuditV2ConsentControls } from "./public-audit-v2-consent-control-detector.js";
import { ONLY_NECESSARY_NAMES } from "./public-audit-v2-consent-only-necessary.js";
import {
  PUBLISHED_CONSENT_NOTICE_CLICKABLE_SUBSTITUTES_V2,
  PUBLISHED_CONSENT_NOTICE_SUBSTITUTES_V2,
} from "@desarrolloseguro/core/public-audit-published-consent-notice-v2";
import { PUBLIC_AUDIT_V2_INFORMATIONAL_CONTROL_NAMES } from "./public-audit-v2-consent-control-vocabulary.js";
import { normalizePublicAuditV2ConsentControlName as normalized } from "./public-audit-v2-consent-control-normalize.js";
import { normalizePublicAuditV2ControlName as comparable } from "./public-audit-v2-consent-reject-normalize.js";
import type { NoticeProbeFirstLayer, NoticeProbeOption } from "./public-audit-v2-notice-probe-types.js";
import { NOTICE_PROBE_OPTIONS } from "./public-audit-v2-notice-probe-types.js";

/** Controles de pago o suscripción en un aviso de «paga o acepta». Lista provisional. */
const PAY_CONTROL = /\b(suscr[ií]b\w*|pagar|pago|hazte (socio|premium)|sin (anuncios|publicidad)|subscribe|pay)\b/iu;

const namesOf = (names: readonly string[]): ReadonlySet<string> => new Set(names.map(normalized));
type SubstituteKind = keyof typeof PUBLISHED_CONSENT_NOTICE_SUBSTITUTES_V2;
/** Lista cerrada comparada conservando artículos, para publicar el nombre tal como se ofrecía. */
const SUBSTITUTES = new Map((Object.entries(PUBLISHED_CONSENT_NOTICE_SUBSTITUTES_V2) as [SubstituteKind, readonly string[]][])
  .flatMap(([rejection, names]) => names.map((name) => [comparable(name), { rejection, substitute: name }] as const)));
/** «Solo/Únicamente … necesarias»: rechazo válido por su nombre (criterio de la central por confirmar). */
const ONLY_NECESSARY = new Set(ONLY_NECESSARY_NAMES.map(comparable));
/** Entre varios sustitutos manda el que se va a pulsar; un nombre suelto queda el último. */
const CLICKABLE_ORDER = (["necessary_only", "technical_only", "functional_only"] as const)
  .flatMap((kind) => PUBLISHED_CONSENT_NOTICE_CLICKABLE_SUBSTITUTES_V2[kind].map(comparable));
const rankOf = (name: string): number => {
  const rank = CLICKABLE_ORDER.indexOf(name);
  return rank < 0 ? CLICKABLE_ORDER.length : rank;
};
const INFORMATIONAL = namesOf(PUBLIC_AUDIT_V2_INFORMATIONAL_CONTROL_NAMES);
/** Textos que parecen un rechazo sin estar en las listas: dudosos, nunca un fallo. */
const REJECTION_LIKE = /(rechaz|deneg|reject|declin|refus|\bdeny\b|sin aceptar|without accept|no acept|\bsolo\b|\bonly\b)/u;

/** Parece un sustituto sin estar en la lista (otro idioma u otra redacción): dudoso, nunca un fallo. */
const SUBSTITUTE_LIKE = /^(?:(?:aceptar|permitir|usar|solo|solamente|unicamente|accept|allow|use|only|nur|uniquement|apenas|nomes|so|soilik)\b.*\b(?:necesari|necess|esencia|essencia|essential|funcional|functional|tecnic|technical|notwendig|erforderlich|required|beharrezko|funtsezko)|(?:necessary|essential|required)\b.*\bonly$|(?:beharrezko|funtsezko).*\b(?:soilik|bakarrik)$)/u;

export function noticeFirstLayerOf(
  controlTexts: readonly string[],
  reading: { readonly readComplete: boolean; readonly rejectDomId: boolean; readonly onlyNecessaryContradicted?: boolean },
): NoticeProbeFirstLayer {
  const names = controlTexts.map(normalized);
  const substitute = controlTexts.map(comparable).sort((left, right) => rankOf(left) - rankOf(right))
    .map((name) => SUBSTITUTES.get(name)).find((found) => found !== undefined);
  // Un rechazo por su nombre manda; un sustituto, aunque el CMP le dé identificador de rechazo, no lo es.
  const onlyNecessary = controlTexts.some((text) => ONLY_NECESSARY.has(comparable(text)));
  const otherRejection = noticeProbeOptionsOf(controlTexts.filter((text) => !ONLY_NECESSARY.has(comparable(text)) &&
    !SUBSTITUTES.has(comparable(text)) && !SUBSTITUTE_LIKE.test(normalized(text)))).includes("reject");
  const named = onlyNecessary || otherRejection;
  const rejection = named ? { rejection: "clear" as const }
    : substitute !== undefined ? substitute
      : names.some((name) => SUBSTITUTE_LIKE.test(name)) ? { rejection: "unclear" as const }
        : reading.rejectDomId ? { rejection: "clear" as const }
          : names.some((name) => REJECTION_LIKE.test(name)) ? { rejection: "unclear" as const }
            : { rejection: "none" as const };
  return {
    readComplete: reading.readComplete,
    ...rejection,
    ...(onlyNecessary && !otherRejection && reading.onlyNecessaryContradicted === true
      ? { onlyNecessaryContradicted: true as const } : {}),
    acknowledgeOnly: !noticeProbeOptionsOf(controlTexts).includes("accept") && names.some((name) => INFORMATIONAL.has(name)),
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
  if (controlTexts.some((text) => PAY_CONTROL.test(text))) found.add("pay");
  return NOTICE_PROBE_OPTIONS.filter((option) => found.has(option));
}
