import type { PublicAuditV2AbsenceEvidenceFactsV2 } from "./public-audit-v2-absence-evidence.js";
import type { NonExemptCookieCount } from "./public-audit-non-exempt-cookies-classifier.js";
import type { PublicAuditV2BrowserFailureCode } from "./public-audit-v2-browser-observation-types.js";
import type { PublicAuditV2NoticeState } from "./public-audit-v2-notice-result.js";
import type { PublicAuditV2NoticeTruncationReason } from "./public-audit-v2-notice-snapshot.js";

/**
 * Comparación pura de dos cargas independientes de la página (V2, T2b; spec `public-audit-v2-no-notice-cookies.md`,
 * secciones 3 y 6). Recibe la lectura ya reducida de cada carga y produce los hechos E1 a E7 que consume el combinador
 * LV4, sin tocar el navegador ni la puntuación. Una medida que no existe queda en `null` («no medido»); nunca se
 * sustituye por un valor por defecto.
 */

/** Ubicación de la captura declarada como hecho (decisión del desarrollador, 2026-12-21, Q7; E6). */
export const PUBLIC_AUDIT_V2_CAPTURE_LOCATION = "EU" as const;

/** Medida de una carga observada: solo estados cerrados, recuentos y categorías; nunca nombres ni valores. */
export type NoticeLoadMeasurement = {
  pageLoad: "complete" | "incomplete";
  truncation: PublicAuditV2NoticeTruncationReason | null;
  noticeState: PublicAuditV2NoticeState;
  nonExempt: NonExemptCookieCount;
};

/** Causa cerrada por la que una carga no produjo medida: fallo de observación o snapshot no entregado. */
export type NoticeLoadNotMeasuredCause = PublicAuditV2BrowserFailureCode | "snapshot_missing";

export type NoticeLoadReading =
  | { measured: true; measurement: NoticeLoadMeasurement }
  | { measured: false; cause: NoticeLoadNotMeasuredCause };

export type NoticeTwoLoadsStatus = "not_run" | "measured" | "discordant_loads" | "not_measured";

/**
 * Hechos de la evidencia. `null` = no medido. En `not_run` todos son `null`. `loadsConcordant` (E5) exige E3 y E4.
 * `nonExemptCookiesBeforeChoice` (E4, recuento) es el de la primera carga; con cargas concordantes es el de ambas.
 */
export type NoticeTwoLoadsFacts = {
  /** E1: navegador nuevo por carga y observación pasiva (sin interacción). */
  cleanProfile: boolean | null;
  /** E2: carga completa y sin topes truncados en ninguna de las dos cargas. */
  completeObservation: boolean | null;
  /** E3 (interno a E5): mismo estado determinista de aviso en ambas cargas. */
  noticeConcordant: boolean | null;
  /** E4 (interno a E5): mismos recuentos de cookies no exentas por categoría en ambas cargas. */
  nonExemptConcordant: boolean | null;
  /** E5: las dos cargas concuerdan en E3 y E4. */
  loadsConcordant: boolean | null;
  /** E6: ubicación declarada (UE). */
  declaredLocation: boolean | null;
  /** E7: la salida solo contiene estados, recuentos y categorías cerradas. */
  publishableEvidence: boolean | null;
  /** E4: recuento de cookies y claves no exentas instaladas antes de elegir. */
  nonExemptCookiesBeforeChoice: number | null;
};

export type NoticeTwoLoadsResult = {
  status: NoticeTwoLoadsStatus;
  /**
   * Estado determinista concordante (`PublicAuditV2NoticeState`), `discordant_loads` si las cargas discrepan (incompleto)
   * o `null` si no hay medida. Con `discordant_loads` el combinador LV4 no debe recibir un estado determinista.
   */
  deterministic: PublicAuditV2NoticeState | "discordant_loads" | null;
  captureLocation: typeof PUBLIC_AUDIT_V2_CAPTURE_LOCATION | null;
  facts: NoticeTwoLoadsFacts;
  /** Lecturas de cada carga en orden de ejecución. Vacío en `not_run`. */
  loads: readonly NoticeLoadReading[];
};

const NOT_MEASURED_FACTS: NoticeTwoLoadsFacts = Object.freeze({
  cleanProfile: null,
  completeObservation: null,
  noticeConcordant: null,
  nonExemptConcordant: null,
  loadsConcordant: null,
  declaredLocation: null,
  publishableEvidence: null,
  nonExemptCookiesBeforeChoice: null,
});

/** Resultado con la opción apagada: no se ha ejecutado ninguna carga. */
export function notRunNoticeTwoLoads(): NoticeTwoLoadsResult {
  return Object.freeze({
    status: "not_run",
    deterministic: null,
    captureLocation: null,
    facts: NOT_MEASURED_FACTS,
    loads: Object.freeze([]),
  });
}

/** Compara las dos cargas. Si alguna no tiene medida, el resultado es `not_measured` y los hechos medidos son `null`. */
export function compareNoticeLoads(readings: readonly [NoticeLoadReading, NoticeLoadReading]): NoticeTwoLoadsResult {
  const [first, second] = readings;
  // E6 y E7 describen la salida y la ubicación declarada: se declaran siempre que la comparación se ejecuta.
  const declared = { declaredLocation: true, publishableEvidence: true } as const;
  if (!first.measured || !second.measured) {
    return {
      status: "not_measured",
      deterministic: null,
      captureLocation: PUBLIC_AUDIT_V2_CAPTURE_LOCATION,
      facts: { ...NOT_MEASURED_FACTS, ...declared },
      loads: Object.freeze([first, second]),
    };
  }

  const a = first.measurement;
  const b = second.measurement;
  const noticeConcordant = a.noticeState === b.noticeState;
  const nonExemptConcordant = sameNonExemptCount(a.nonExempt, b.nonExempt);
  const loadsConcordant = noticeConcordant && nonExemptConcordant;
  const facts: NoticeTwoLoadsFacts = {
    cleanProfile: true,
    completeObservation: [a, b].every((measurement) => measurement.pageLoad === "complete" && measurement.truncation === null),
    noticeConcordant,
    nonExemptConcordant,
    loadsConcordant,
    ...declared,
    nonExemptCookiesBeforeChoice: a.nonExempt.total,
  };
  return {
    status: loadsConcordant ? "measured" : "discordant_loads",
    deterministic: loadsConcordant ? a.noticeState : "discordant_loads",
    captureLocation: PUBLIC_AUDIT_V2_CAPTURE_LOCATION,
    facts,
    loads: Object.freeze([first, second]),
  };
}

/**
 * Hechos en el formato de `PublicAuditV2AbsenceEvidenceFactsV2` (combinador LV4). Devuelve `null` si algún hecho no está
 * medido: el consumidor no debe inferir valores ausentes.
 */
export function toAbsenceEvidenceFacts(result: NoticeTwoLoadsResult): PublicAuditV2AbsenceEvidenceFactsV2 | null {
  const f = result.facts;
  if (
    f.cleanProfile === null || f.completeObservation === null || f.loadsConcordant === null ||
    f.declaredLocation === null || f.publishableEvidence === null || f.nonExemptCookiesBeforeChoice === null
  ) {
    return null;
  }
  return {
    cleanProfile: f.cleanProfile,
    completeObservation: f.completeObservation,
    loadsConcordant: f.loadsConcordant,
    declaredLocation: f.declaredLocation,
    publishableEvidence: f.publishableEvidence,
    nonExemptCookiesBeforeChoice: f.nonExemptCookiesBeforeChoice,
  };
}

function sameNonExemptCount(a: NonExemptCookieCount, b: NonExemptCookieCount): boolean {
  if (a.total !== b.total) return false;
  return (Object.keys(a.byCategory) as (keyof typeof a.byCategory)[]).every((category) => a.byCategory[category] === b.byCategory[category]);
}
