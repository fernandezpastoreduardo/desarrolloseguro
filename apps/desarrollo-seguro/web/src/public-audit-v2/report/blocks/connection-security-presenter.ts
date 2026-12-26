import type { PublicAuditPublishedReportV2 } from "@desarrolloseguro/core/public-audit-published-report-v2";
import { CONNECTION_SECURITY_COPY } from "../../copy/connection-security-copy.js";
import { CONSENT_STAGE_STATUS_LABELS } from "../../copy/consent-stage-copy.js";
import type { ReportStateId } from "../../copy/report-state-copy.js";
import { resolveReportState } from "../../ui/resolve-report-state.js";
import { getCauseLabel, getPhaseLabel } from "../public-audit-report-copy.js";
import { describeControlEvidence, describeEvidenceProvenance, isControlEvidence } from "./connection-security-evidence.js";

type Measurements = PublicAuditPublishedReportV2["deterministicMeasurements"];
type Observation = Measurements["observations"][number];
type ControlId = keyof typeof CONNECTION_SECURITY_COPY.checks;

const CONTROL_IDS = Object.keys(CONNECTION_SECURITY_COPY.checks) as ControlId[];
const PHASES = ["before_consent", "rejected", "accepted", "withdrawn"] as const;

export type ConnectionCheck = { readonly controlId: ControlId; readonly label: string; readonly state: ReportStateId };

export type ConnectionTechnicalLine = {
  readonly id: string;
  readonly controlId: string;
  /** Nombre llano de la comprobación; el código interno no se muestra. */
  readonly label: string;
  readonly phase: string;
  readonly status: string;
  readonly outcome: string;
  readonly cause: string | null;
  /** Fase sin objeto (consentimiento «no aplica»): se muestra solo esta etiqueta, sin estado ni causa. */
  readonly notApplicable: string | null;
  readonly evidence: readonly { readonly ref: string; readonly description: string; readonly provenance: string; readonly observedAt: string }[];
};

export type ConnectionSecurityModel = {
  readonly state: ReportStateId;
  readonly checks: readonly ConnectionCheck[];
  /** Nombres cuyo DNS y certificado se midieron, según la evidencia (vale para informes guardados). */
  readonly measuredAddresses: readonly string[];
  readonly technicalByPhase: readonly { readonly phase: string; readonly lines: readonly ConnectionTechnicalLine[] }[];
};

/** Estado de una observación según su estado interno; uno desconocido nunca se presenta como medido. */
export function observationState(observation: Pick<Observation, "status">): ReportStateId {
  return resolveReportState(observation.status) ?? "not-evaluable";
}

/** Une los estados de varias fases: si todos coinciden es ese; si no, la medición está incompleta. Sin datos: no medido. */
export function mergeStates(states: readonly ReportStateId[]): ReportStateId {
  if (states.length === 0) return "not-measured";
  return states.every((state) => state === states[0]) ? states[0]! : "incomplete";
}

/**
 * Estado de una comprobación a partir de sus fases. La conexión se mide al cargar la página; si esa medición existe, las
 * fases que el navegador no captura (`capture_observation_incomplete`) o que esta versión no ejecuta
 * (`accept_withdraw_not_executed_in_version`: aceptar y retirar) no la convierten en parcial. Cualquier otro
 * resultado distinto (un fallo o una causa concreta) sigue contando.
 */
const NOT_MEASURED_BY_DESIGN = ["capture_observation_incomplete", "accept_withdraw_not_executed_in_version"];

function checkState(observations: readonly Observation[]): ReportStateId {
  const measuredOnLoad = observations.some((item) => item.phase === "before_consent" && observationState(item) === "measured");
  const relevant = measuredOnLoad
    ? observations.filter((item) => !(item.status === "unknown" && item.causeCode !== undefined && item.causeCode !== null && NOT_MEASURED_BY_DESIGN.includes(item.causeCode)))
    : observations;
  return mergeStates(relevant.map(observationState));
}

function measuredAddressLines(evidence: Measurements["evidence"]): string[] {
  const rows = evidence.filter(isControlEvidence)
    .flatMap((row) => (row.kind === "dns" || row.kind === "tls") && row.phase === "before_consent" ? [row] : []);
  // Un TLS sin ningún resultado es un nombre examinado al que no se pudo conectar: no cuenta como medido.
  const unexamined = (row: typeof rows[number]) =>
    row.kind === "tls" && row.protocol === null && row.certificate === "unknown" && row.hostnameMatch === "unknown";
  const hostsOf = (kind: "dns" | "tls") =>
    [...new Set(rows.filter((row) => row.kind === kind && !unexamined(row)).map((row) => row.hostname))];
  const failed = [...new Set(rows.filter(unexamined).map((row) => row.hostname))];
  const { measuredAddress, measuredSubjects, uncheckedAddress, uncheckedSubjects } = CONNECTION_SECURITY_COPY;
  const dns = hostsOf("dns");
  const tls = hostsOf("tls");
  const measured = dns.length > 0 && dns.join() === tls.join()
    ? [measuredAddress(dns, measuredSubjects.both)]
    : [
      ...(dns.length > 0 ? [measuredAddress(dns, measuredSubjects.dns)] : []),
      ...(tls.length > 0 ? [measuredAddress(tls, measuredSubjects.tls)] : []),
    ];
  return [...measured, ...(["dns", "tls"] as const).flatMap((kind) => {
    const hosts = failed.filter((host) => !hostsOf(kind).includes(host));
    return hosts.length > 0 ? [uncheckedAddress(hosts, uncheckedSubjects[kind])] : [];
  })];
}

function isPhaseWithoutSubject(item: Observation): boolean {
  return item.phase !== "before_consent" && item.status === "unknown" && item.causeCode != null &&
    NOT_MEASURED_BY_DESIGN.includes(item.causeCode);
}

export function buildConnectionSecurityModel(
  measurements: Measurements,
  consentNotApplicable = false,
): ConnectionSecurityModel {
  const evidenceByRef = new Map(measurements.evidence.filter(isControlEvidence).map((evidence) => [evidence.evidenceRef, evidence]));
  const checks = CONTROL_IDS.map((controlId): ConnectionCheck => ({
    controlId,
    label: CONNECTION_SECURITY_COPY.checks[controlId],
    state: checkState(measurements.observations.filter((item) => item.controlId === controlId)),
  }));
  // Una comprobación medida al cargar no lista sus otras fases. Las fases «sin concluir» (rechazar sin captura, aceptar y retirar no ejecutados)
  // no son una medición de la conexión: mostrarlas como «inconclusive» confunde, sobre todo en webs sin aviso.
  const measuredOnLoad = new Set(measurements.observations
    .filter((item) => item.phase === "before_consent" && item.status === "observed").map((item) => item.controlId));
  const technicalByPhase = PHASES.map((phase) => ({
    phase: getPhaseLabel(phase),
    lines: measurements.observations.filter((item) => item.phase === phase && !(item.status === "unknown" && measuredOnLoad.has(item.controlId))).map((item): ConnectionTechnicalLine => ({
      id: `${item.controlId}:${item.phase}`,
      controlId: item.controlId,
      label: CONNECTION_SECURITY_COPY.checks[item.controlId as ControlId] ?? item.controlId,
      phase: getPhaseLabel(phase),
      status: item.status,
      outcome: item.outcome,
      cause: item.causeCode ? getCauseLabel(item.causeCode) : null,
      notApplicable: consentNotApplicable && isPhaseWithoutSubject(item) ? CONSENT_STAGE_STATUS_LABELS.not_applicable : null,
      evidence: item.status !== "observed" ? [] : item.evidenceRefs.flatMap((ref) => {
        const evidence = evidenceByRef.get(ref);
        if (evidence === undefined) return [];
        const provenance = describeEvidenceProvenance(evidence);
        return [{ ref, description: describeControlEvidence(evidence), provenance: `${provenance.branch} · ${provenance.checkpoint}`, observedAt: provenance.observedAt }];
      }),
    })),
  }));
  return { state: mergeStates(checks.map((check) => check.state)), checks,
    measuredAddresses: measuredAddressLines(measurements.evidence), technicalByPhase: technicalByPhase.filter(({ lines }) => lines.length > 0) };
}
