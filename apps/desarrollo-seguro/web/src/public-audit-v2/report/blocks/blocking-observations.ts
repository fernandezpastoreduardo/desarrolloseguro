import { BLOCKING_CAUSE_PLAIN, BLOCKING_CONTROL_LABELS, BLOCKING_OBSERVATION_COPY } from "../../copy/blocking-observation-copy.js";
import { getCauseLabel, getStageLabel } from "../public-audit-report-copy.js";
import type { PublicAuditReport } from "../report-block.js";

export type BlockingObservation = {
  readonly key: string;
  readonly control: string;
  /** Causa en lenguaje llano; nunca el código crudo. */
  readonly plain: string;
  /** Rótulo técnico para el plegable; `null` si el código no tiene rótulo. */
  readonly technical: string | null;
};

const CONTROL_ORDER = ["DS-CONSENT-01", "DS-HDR-01"] as const;

function describe(controlId: string, causeCode: string | null, stage: string | null): BlockingObservation {
  const known = causeCode !== null && BLOCKING_CAUSE_PLAIN[causeCode] !== undefined;
  const technical = causeCode === null ? null : getCauseLabel(causeCode);
  return {
    key: controlId,
    control: BLOCKING_CONTROL_LABELS[controlId] ?? (stage ?? BLOCKING_OBSERVATION_COPY.genericControlLabel),
    plain: known ? BLOCKING_CAUSE_PLAIN[causeCode] ?? BLOCKING_OBSERVATION_COPY.unknownPlain : BLOCKING_OBSERVATION_COPY.unknownPlain,
    technical: technical !== null && technical !== "" && technical !== "Causa técnica registrada." ? technical : null,
  };
}

/**
 * Observaciones esenciales no completadas que bloquean la nota. Se derivan de la cobertura (`unobserved`) y de la medición
 * de cabeceras `DS-HDR-01` cuando no se completó; no se toca la cobertura ni la nota. Orden: consentimiento, cabeceras, resto.
 */
export function selectBlockingObservations(report: PublicAuditReport): readonly BlockingObservation[] {
  const items = new Map<string, BlockingObservation>();
  // Con la observación esencial completa la nota ya está calculada: las lagunas informativas (p. ej. la captura de
  // aceptación y retirada) se declaran en la cobertura pero no bloquean nada, así que no aparecen aquí.
  const essentialComplete = report.coverage.essentialObservationStatus === "complete";
  for (const gap of essentialComplete ? [] : report.coverage.unobserved) {
    if (!items.has(gap.controlId)) items.set(gap.controlId, describe(gap.controlId, gap.causeCode, getStageLabel(gap.stage)));
  }
  if ("deterministicMeasurements" in report) {
    const headers = report.deterministicMeasurements.observations.find(({ controlId }) => controlId === "DS-HDR-01");
    if (headers !== undefined && headers.status !== "observed" && headers.causeCode !== null && !items.has("DS-HDR-01")) {
      items.set("DS-HDR-01", describe("DS-HDR-01", headers.causeCode, null));
    }
  }
  const rank = (key: string): number => {
    const index = (CONTROL_ORDER as readonly string[]).indexOf(key);
    return index === -1 ? CONTROL_ORDER.length : index;
  };
  return [...items.values()].sort((a, b) => rank(a.key) - rank(b.key));
}
