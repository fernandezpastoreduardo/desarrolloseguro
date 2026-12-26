import type { PublicAuditPublishedReportV1 } from "@desarrolloseguro/core/public-audit-published-report-v1";
import type { PublicAuditPublishedReportV2 } from "@desarrolloseguro/core/public-audit-published-report-v2";
import { CONSENT_JOURNEY_COPY } from "../../copy/consent-journey-copy.js";
import { REPORT_STATE_COPY, type ReportStateId } from "../../copy/report-state-copy.js";
import { quoteRejectButton } from "./after-reject-wording.js";
import { resolveReportState } from "../../ui/resolve-report-state.js";
import {
  AUDIT_PHASES,
  getCauseLabel,
  getLimitationLabel,
  getReportLimitationLabel,
  getObservationStatusLabel,
  getOutcomeLabel,
  getPhaseLabel,
} from "../public-audit-report-copy.js";
import { buildBrowserStateModel } from "./browser-state-presenter.js";

type Report = PublicAuditPublishedReportV1 | PublicAuditPublishedReportV2;
type Phase = (typeof AUDIT_PHASES)[number];
type PhaseState = Report["consentStates"][Phase];

export type ConsentJourneyObservation = { readonly id: string; readonly text: string };

export type ConsentJourneyPhase = {
  readonly phase: Phase;
  readonly position: number;
  readonly label: string;
  /** `null` cuando la fase no se ejecuta en esta versión: no se afirma que se pulsó nada. */
  readonly caption: string | null;
  readonly state: ReportStateId;
  /** Frase llana que explica el estado de la fase. */
  readonly note: string;
  readonly observations: readonly ConsentJourneyObservation[];
};

function assertNever(value: never): never {
  throw new Error(`Estado de fase sin correspondencia: ${String(value)}`);
}

const NOT_EXECUTED_LIMITATION = "accept_withdraw_not_executed_in_version";

/** Aceptar y retirar no se ejecutan por diseño cuando el informe lo declara en sus límites. */
function notExecutedByDesign(report: Report, phase: Phase): boolean {
  const limitations: readonly string[] = report.limitations;
  return (phase === "accepted" || phase === "withdrawn") && limitations.includes(NOT_EXECUTED_LIMITATION);
}

/** «unavailable» y «blocked» son fases que no se pudieron observar (decisión del desarrollador, UI-12). */
function phaseState(state: PhaseState): { state: ReportStateId; kind: "observed" | "not-observed" | "failed" } {
  switch (state) {
    case "observed":
      return { state: resolveReportState("observed") ?? "measured", kind: "observed" };
    case "unavailable":
    case "blocked":
      return { state: "not-measured", kind: "not-observed" };
    case "failed":
      return { state: resolveReportState("failed") ?? "stage-failed", kind: "failed" };
    default:
      return assertNever(state);
  }
}

function phaseNote(kind: "observed" | "not-observed" | "failed", count: number): string {
  if (kind === "not-observed") return CONSENT_JOURNEY_COPY.notObserved;
  if (kind === "failed") return REPORT_STATE_COPY["stage-failed"].explanation;
  return count === 0 ? CONSENT_JOURNEY_COPY.observedWithoutResults : REPORT_STATE_COPY.measured.explanation;
}

/** Cookies, almacenamiento y terceros publicados de la fase; solo dos fases admiten evidencia de navegador. */
function browserObservations(report: Report, phase: Phase): ConsentJourneyObservation[] {
  if (phase !== "before_consent" && phase !== "rejected") return [];
  const rows = buildBrowserStateModel(report.evidence, phase)?.rows ?? [];
  return rows.map((row) => ({ id: row.evidenceRef, text: [row.typeLabel, row.name, row.hostname].join(" · ") }));
}

/** INC56: causas publicadas de una búsqueda del control de rechazo concluida sin localizarlo. */
const REJECT_SEARCH_LIMITATIONS = [
  "consent_notice_not_located",
  "consent_reject_option_not_located",
  "consent_reject_control_not_located",
] as const;

function rejectSearchNote(report: Report): string | undefined {
  const limitations: readonly string[] = report.limitations;
  const code = REJECT_SEARCH_LIMITATIONS.find((candidate) => limitations.includes(candidate));
  return code === undefined ? undefined : getReportLimitationLabel(report, code);
}

/** Modelo del recorrido: las cuatro fases con estado llano y sus observaciones (solo lo que trae el informe). */
export function buildConsentJourneyModel(report: Report): readonly ConsentJourneyPhase[] {
  return AUDIT_PHASES.map((phase, index): ConsentJourneyPhase => {
    const controlObservations = report.observations
      .filter((observation) => observation.phase === phase)
      .map((observation) => ({
        id: `${observation.controlId}:${observation.observedAt}`,
        text: [
          getOutcomeLabel(observation.outcome),
          getObservationStatusLabel(observation.status),
          ...(observation.causeCode ? [getCauseLabel(observation.causeCode)] : []),
        ].join(" · "),
      }));
    const resolved = phaseState(report.consentStates[phase]);
    const observations = resolved.kind === "observed"
      ? [...controlObservations, ...browserObservations(report, phase)]
      : controlObservations;
    const notExecuted = resolved.kind === "not-observed" && notExecutedByDesign(report, phase);
    const notLocated = phase === "rejected" ? rejectSearchNote(report) : undefined;
    const caption = notLocated === undefined
      ? quoteRejectButton(CONSENT_JOURNEY_COPY.phaseCaptions[phase], report)
      : CONSENT_JOURNEY_COPY.rejectSearchedCaption;
    const note = notExecuted
      ? getLimitationLabel(NOT_EXECUTED_LIMITATION)
      : notLocated ?? phaseNote(resolved.kind, observations.length);
    return {
      phase,
      position: index + 1,
      label: getPhaseLabel(phase),
      caption: notExecuted ? null : caption,
      state: resolved.state,
      note,
      observations,
    };
  });
}
