/**
 * Vocabulario cerrado de omisiones informativas sobre cookies (dictamen #13, 1.a) y selección del texto
 * «Información insuficiente…» con la lista de omisiones acreditadas.
 *
 * Las omisiones `international_transfers` y `automated_decisions` figuran en el vocabulario, pero están desactivadas:
 * el dictamen exige mantenerlas fuera hasta que el motor pueda acreditar sus presupuestos. Por eso
 * `insufficientInformationCopy` rechaza cualquier identificador desactivado en lugar de omitirlo en silencio.
 */
import {
  INSUFFICIENT_INFORMATION_COPY,
} from "./public-audit-v2-cookie-policy-copy-texts.js";
import type { CookiePolicyCopy } from "./public-audit-v2-cookie-policy-copy-types.js";

/** Texto literal publicable de cada omisión del vocabulario cerrado. */
export const COOKIE_OMISSION_TEXTS = Object.freeze({
  purpose: "La finalidad de las tecnologías utilizadas.",
  duration: "El periodo durante el cual permanecen activas las cookies.",
  publisher_identity: "La identidad del editor del sitio web responsable de la utilización de las tecnologías.",
  third_party_identity: "La identidad de los terceros que utilizan las tecnologías, cuando corresponda.",
  third_party_use: "La información sobre si las tecnologías son utilizadas por el editor o por terceros.",
  reject_mechanism: "La información sobre cómo rechazar las tecnologías sujetas a consentimiento.",
  withdraw_mechanism: "La información sobre cómo retirar el consentimiento previamente otorgado.",
  manage_mechanism: "La información sobre cómo gestionar las preferencias de consentimiento.",
  international_transfers:
    "La información exigible sobre las transferencias internacionales de datos personales asociadas a su utilización.",
  automated_decisions:
    "La información exigible sobre decisiones automatizadas, incluida la elaboración de perfiles, cuando concurran los requisitos legales correspondientes.",
} as const);

export type CookieOmissionId = keyof typeof COOKIE_OMISSION_TEXTS;

/** Omisiones del vocabulario que el motor no puede usar todavía (dictamen #13, 1.a). */
export const DISABLED_COOKIE_OMISSIONS = Object.freeze(["international_transfers", "automated_decisions"] as const);

export type DisabledCookieOmissionId = (typeof DISABLED_COOKIE_OMISSIONS)[number];
export type EnabledCookieOmissionId = Exclude<CookieOmissionId, DisabledCookieOmissionId>;

const OMISSION_ORDER = Object.keys(COOKIE_OMISSION_TEXTS) as CookieOmissionId[];

/**
 * Texto «Información insuficiente…» con una viñeta por omisión acreditada (dictamen #14, 1.d), en el orden del
 * vocabulario y sin duplicados. Devuelve `null` si no hay omisiones. Lanza error ante un identificador desactivado o
 * desconocido.
 */
export function insufficientInformationCopy(omissions: readonly EnabledCookieOmissionId[]): CookiePolicyCopy | null {
  const requested = new Set<string>(omissions);
  const disabled = DISABLED_COOKIE_OMISSIONS.filter((id) => requested.has(id));
  if (disabled.length > 0) {
    throw new RangeError(`Omisiones desactivadas por el dictamen n.º 13: ${disabled.join(", ")}`);
  }
  const unknown = [...requested].filter((id) => !OMISSION_ORDER.includes(id as CookieOmissionId));
  if (unknown.length > 0) {
    throw new RangeError(`Omisiones fuera del vocabulario cerrado: ${unknown.join(", ")}`);
  }
  const accredited = OMISSION_ORDER.filter((id) => requested.has(id));
  if (accredited.length === 0) {
    return null;
  }
  return Object.freeze({
    title: INSUFFICIENT_INFORMATION_COPY.title,
    blocks: Object.freeze([
      ...INSUFFICIENT_INFORMATION_COPY.before.map((text) => Object.freeze({ kind: "paragraph" as const, text })),
      Object.freeze({
        kind: "bullets" as const,
        items: Object.freeze(accredited.map((id) => COOKIE_OMISSION_TEXTS[id])),
      }),
      ...INSUFFICIENT_INFORMATION_COPY.after.map((text) => Object.freeze({ kind: "paragraph" as const, text })),
    ]),
  });
}
