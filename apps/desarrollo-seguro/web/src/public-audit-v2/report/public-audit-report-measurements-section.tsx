import type { PublicAuditPublishedReportV2 } from "@desarrolloseguro/core/public-audit-published-report-v2";
import { formatAuditDate, getCauseLabel, getPhaseLabel } from "./public-audit-report-copy.js";

const CONTROL_LABELS: Record<string, string> = {
  "DS-DNS-01": "Resolución DNS",
  "DS-TLS-01": "Certificado y conexión TLS",
  "DS-HTTP-01": "Respuesta HTTP del documento",
  "DS-HDR-01": "Cabeceras de seguridad",
};

const PHASES = ["before_consent", "rejected", "accepted", "withdrawn"] as const;

type MeasurementEvidence = PublicAuditPublishedReportV2["deterministicMeasurements"]["evidence"][number];
type ControlEvidence = Extract<MeasurementEvidence, { kind: "dns" | "tls" | "http" | "headers" }>;

/** Browser state rows (cookie, web_storage, third_party_request) belong to their own section, not to the controls. */
function isControlEvidence(evidence: MeasurementEvidence): evidence is ControlEvidence {
  return evidence.kind === "dns" || evidence.kind === "tls" || evidence.kind === "http" || evidence.kind === "headers";
}

export function PublicAuditReportMeasurementsSection({ report }: { report: PublicAuditPublishedReportV2 }) {
  const evidenceByRef = new Map(report.deterministicMeasurements.evidence.filter(isControlEvidence).map((evidence) => [evidence.evidenceRef, evidence]));

  return (
    <section className="ds-audit-report__section ds-audit-report__measurements" id="public-audit-measurements" aria-labelledby="public-audit-measurements-heading">
      <p className="ds-audit-report__eyebrow">Comprobaciones independientes del análisis asistido</p>
      <h2 id="public-audit-measurements-heading">Mediciones deterministas</h2>
      <p>DNS, TLS, HTTP y cabeceras se observan mediante comprobaciones reproducibles. Sus fallos técnicos no se convierten por sí solos en perjuicio del sitio.</p>
      <div className="ds-audit-report__measurement-phases">
        {PHASES.map((phase) => {
          const observations = report.deterministicMeasurements.observations.filter((item) => item.phase === phase);
          return (
            <section className="ds-audit-report__measurement-phase" key={phase} aria-labelledby={`public-audit-measurement-${phase}`}>
              <h3 id={`public-audit-measurement-${phase}`}>{getPhaseLabel(phase)}</h3>
              {observations.length === 0
                ? <p className="ds-audit-report__muted">No hay mediciones publicadas para esta fase.</p>
                : (
                  <ul className="ds-audit-report__measurement-list">
                    {observations.map((observation) => (
                      <li key={`${observation.controlId}:${observation.phase}`} data-state={observation.status}>
                        <h4>{CONTROL_LABELS[observation.controlId] ?? "Comprobación determinista"}</h4>
                        <p><strong>{getMeasurementStatus(observation.status, observation.outcome)}</strong></p>
                        {observation.causeCode && <p>{getCauseLabel(observation.causeCode)}</p>}
                        {observation.status === "observed" && observation.evidenceRefs.length > 0 && (
                          <ul className="ds-audit-report__measurement-evidence">
                            {observation.evidenceRefs.map((ref) => {
                              const evidence = evidenceByRef.get(ref);
                              return evidence ? <li key={ref}>{describeEvidence(evidence)} <span className="ds-audit-report__measurement-provenance">{getBranchLabel(evidence.branch)} · {getCheckpointLabel(evidence.checkpoint)} · {formatAuditDate(evidence.observedAt)} UTC</span></li> : null;
                            })}
                          </ul>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
            </section>
          );
        })}
      </div>
    </section>
  );
}

function getMeasurementStatus(status: "observed" | "unknown" | "failed", outcome: "observed" | "inconclusive" | "not_observed"): string {
  if (status === "failed") return "No se pudo completar la comprobación";
  if (status === "unknown") return "Evidencia insuficiente para concluir";
  if (outcome === "not_observed") return "No observado dentro de la cobertura";
  if (outcome === "inconclusive") return "Resultado no concluyente";
  return "Medición observada";
}

function describeEvidence(evidence: ControlEvidence): string {
  const host = `Host observado: ${evidence.hostname}`;
  if (evidence.kind === "dns") return `${host}; estado DNS: ${evidence.status === "resolved" ? "resuelto" : "sin resolución"}; A: ${evidence.aRecordCount ?? "sin dato"}, AAAA: ${evidence.aaaaRecordCount ?? "sin dato"}.`;
  if (evidence.kind === "tls") return `${host}; certificado: ${getCertificateLabel(evidence.certificate)}; nombre: ${getHostnameMatchLabel(evidence.hostnameMatch)}${evidence.protocol ? `; protocolo ${evidence.protocol}` : ""}.`;
  if (evidence.kind === "http") return `${host}; HTTP ${evidence.statusCode ?? "sin respuesta"}; ${getHttpTransitionLabel(evidence.transition)}.`;
  return `${host}; HTTP ${evidence.statusCode}; HSTS ${yesNo(evidence.hsts)}, nosniff ${yesNo(evidence.nosniff)}, protección de marcos ${yesNo(evidence.frameProtection)}, referrer policy ${yesNo(evidence.referrerPolicy)}, CSP ${yesNo(evidence.csp)}.`;
}

function getCertificateLabel(value: "valid" | "invalid" | "expired" | "self_signed" | "unknown"): string {
  return { valid: "válido", invalid: "inválido", expired: "caducado", self_signed: "autofirmado", unknown: "desconocido" }[value];
}

function getHostnameMatchLabel(value: "match" | "mismatch" | "unknown"): string {
  return { match: "coincide", mismatch: "no coincide", unknown: "desconocido" }[value];
}

function getHttpTransitionLabel(value: "initial" | "http_redirect" | "redirect_destination" | "document_navigation"): string {
  return {
    initial: "solicitud inicial del documento",
    http_redirect: "respuesta de redirección HTTP",
    redirect_destination: "destino de la redirección",
    document_navigation: "nueva navegación del documento",
  }[value];
}

function yesNo(value: boolean): string { return value ? "presente" : "ausente"; }

function getBranchLabel(branch: "reject" | "accept_withdraw"): string {
  return branch === "reject" ? "rama de rechazo" : "rama de aceptación y retirada";
}

function getCheckpointLabel(checkpoint: "initial" | "after_action" | "after_reload"): string {
  return {
    initial: "carga inicial",
    after_action: "después de la acción",
    after_reload: "después de recargar",
  }[checkpoint];
}
