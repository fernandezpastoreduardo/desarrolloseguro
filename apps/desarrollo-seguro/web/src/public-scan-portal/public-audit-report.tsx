import { resolvePublicAuditFindingCopyV1, resolvePublicAuditSummaryCopyV1 } from "@desarrolloseguro/core/public-audit-published-copy-v1";
import type { PublicAuditPublishedReportV1 } from "@desarrolloseguro/core/public-audit-published-report-v1";
import type { PublicAuditPublishedReportV2 } from "@desarrolloseguro/core/public-audit-published-report-v2";
import { parsePublicAuditReportResponse } from "./public-audit-report-parser.js";
import { PublicAuditReportConsentSection } from "./public-audit-report-consent-section.js";
import { PublicAuditReportBrowserStateSection, BROWSER_STATE_SECTION_ID } from "./public-audit-report-browser-state-section.js";
import { isBrowserStateEvidence } from "./public-audit-report-browser-state-presenter.js";
import { PublicAuditReportCoverageSection } from "./public-audit-report-coverage-section.js";
import { PublicAuditReportDataSection } from "./public-audit-report-data-section.js";
import { PublicAuditReportFindingsSection } from "./public-audit-report-findings-section.js";
import { PublicAuditReportMeasurementsSection } from "./public-audit-report-measurements-section.js";
import { PublicAuditReportSourcesSection } from "./public-audit-report-sources-section.js";
import { PublicAuditReportTimeline } from "./public-audit-report-timeline.js";
import { FINDING_SEVERITY_LABEL, formatAuditDate, getCauseLabel, getFindingSeverityLabel, getPhaseLabel, getStageLabel } from "./public-audit-report-copy.js";
import "./public-audit-report.scss";

const SEVERITY_ORDER = { critical: 4, grave: 3, moderate: 2, low: 1 } as const;
type PublicAuditReport = PublicAuditPublishedReportV1 | PublicAuditPublishedReportV2;

export function PublicAuditReportView({ report: input }: { report: unknown }) {
  let report: PublicAuditReport;
  try {
    report = parsePublicAuditReportResponse(input);
  } catch {
    return (
      <main className="ds-audit-report" aria-label="Informe público de auditoría">
        <div className="ds-audit-report__invalid" role="alert">
          <h1>No se puede mostrar este informe</h1>
          <p>La respuesta no coincide con el contrato público de auditoría. Vuelve a abrir el informe desde su dominio.</p>
          <a href="/desarrollo-seguro/">Volver a Desarrollo Seguro</a>
        </div>
      </main>
    );
  }

  return <ValidatedPublicAuditReport report={report} />;
}

function ValidatedPublicAuditReport({ report }: { report: PublicAuditReport }) {
  const summary = resolvePublicAuditSummaryCopyV1(report.summaryCode);
  const canShowScore = report.score.state === "scored" &&
    typeof report.score.value === "number" && report.coverage.essentialObservationStatus === "complete";
  const leadFinding = report.findings
    .filter(({ status, certainty }) => status === "accredited" && certainty === "confirmed")
    .sort((left, right) => SEVERITY_ORDER[right.severity] - SEVERITY_ORDER[left.severity])[0];
  const gap = report.coverage.unobserved[0];
  const failedStage = report.timeline.find(({ state }) => state === "failed" || state === "incomplete");
  const gapStage = gap?.stage ?? failedStage?.stage;
  const gapCause = gap?.causeCode ?? failedStage?.causeCode;
  const hasBrowserState = report.evidence.some(isBrowserStateEvidence);

  return (
    <div className="ds-audit-report">
      <a className="ds-audit-report__skip" href="#public-audit-content">Saltar al informe</a>
      <header className="ds-audit-report__header">
        <a className="ds-audit-report__brand" href="/desarrollo-seguro/" aria-label="Desarrollo Seguro, inicio">
          <img src="/app/assets/desarrollo-seguro-logo-v1.svg" alt="DesarrolloSeguro.org" />
        </a>
        <p>Informe público de auditoría</p>
      </header>

      <nav className="ds-audit-report__nav" aria-label="Secciones del informe">
        <a href="#public-audit-summary">Resumen</a>
        <a href="#public-audit-timeline">Cronología</a>
        <a href="#public-audit-consent">Consentimiento</a>
        <a href="#public-audit-data">Datos y destinatarios</a>
        <a href="#public-audit-findings">Hallazgos</a>
        <a href="#public-audit-sources">Fuentes</a>
        <a href="#public-audit-coverage">Cobertura y límites</a>
        {report.policyVersion === "public-audit-published-report-v2" && <a href="#public-audit-measurements">Mediciones</a>}
        {hasBrowserState && <a href={`#${BROWSER_STATE_SECTION_ID}`}>Cookies y terceros</a>}
      </nav>

      <main className="ds-audit-report__main" id="public-audit-content" aria-label="Informe público de auditoría">
        <div className="ds-audit-report__title-row">
          <div>
            <p className="ds-audit-report__eyebrow">Informe ético · Perfil {report.profileVersion}</p>
            <h1>Informe público: {report.hostname}</h1>
            {report.finalHostname !== null && report.finalHostname !== report.hostname && (
              <p className="ds-audit-report__destination">Destino final observado: <strong>{report.finalHostname}</strong>. Pertenece a este mismo informe.</p>
            )}
            {report.policyVersion === "public-audit-published-report-v2" && report.finalHostname === null && (
              <p className="ds-audit-report__destination">No se pudo determinar el destino final de forma suficiente.</p>
            )}
          </div>
          <div className="ds-audit-report__status-pill" data-state={report.status}>
            {getReportStatusLabel(report.status)}
          </div>
        </div>
        <p className="ds-audit-report__timestamp">Observado {formatAuditDate(report.completedAt)} UTC</p>

        <section className="ds-audit-report__summary" id="public-audit-summary" aria-labelledby="public-audit-summary-heading">
          <div className="ds-audit-report__summary-copy">
            <p className="ds-audit-report__eyebrow">Resumen comprensible</p>
            <h2 id="public-audit-summary-heading">{summary.title}</h2>
            <p>{summary.description}</p>
            {leadFinding && (
              <div className="ds-audit-report__lead-finding">
                <h3>{leadFinding.classification === "legal" ? "Incumplimiento legal acreditado" : resolvePublicAuditFindingCopyV1(leadFinding.findingCode).title}</h3>
                <p>{FINDING_SEVERITY_LABEL}: {getFindingSeverityLabel(leadFinding.severity)} · certeza confirmada · {getPhaseLabel(leadFinding.phase)}</p>
              </div>
            )}
            {!canShowScore && (
              <div className="ds-audit-report__no-score" role="status">
                <h3>Nota no disponible con la evidencia actual</h3>
                {gapStage && <p>Etapa: {getStageLabel(gapStage)}.</p>}
                {gapCause && <p>Causa: {getCauseLabel(gapCause)}</p>}
                <p>{getScoreReasonLabel(report.score.reasonCodes[0], report.coverage.essentialObservationStatus)}</p>
              </div>
            )}
            {report.policyVersion === "public-audit-published-report-v2" && report.score.severityCaps.length > 0 && (
              <div className="ds-audit-report__score-caps" role="group" aria-label="Límites de nota por severidad acreditada">
                <h3>Límites aplicados por hechos acreditados</h3>
                <ul>
                  {report.score.severityCaps.map((cap) => {
                    const group = report.rubric.groups.find(({ factGroupRef }) => factGroupRef === cap.factGroupRef);
                    const findings = group?.findingIds
                      .map((findingId) => report.findings.find((finding) => finding.findingId === findingId))
                      .filter((finding) => finding !== undefined);
                    return (
                      <li key={cap.factGroupRef}>
                        <strong>{FINDING_SEVERITY_LABEL} {cap.severity === "critical" ? "crítica" : "grave"}: máximo {cap.maximum}/100.</strong>
                        {findings && findings.length > 0 && <span> Grupo causal: {findings.map((finding) => resolvePublicAuditFindingCopyV1(finding.findingCode).title).join("; ")}.</span>}
                        {!findings?.length && <span> Grupo causal acreditado en la rúbrica.</span>}
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}
          </div>
          {canShowScore && (
            <div className="ds-audit-report__score" role="group" aria-label={`Evaluación ética: ${report.score.value} de 100`}>
              <strong>{report.score.value} <span>de 100</span></strong>
              <p>La cifra resume los perjuicios acreditados según una rúbrica versionada; no es certificación.</p>
            </div>
          )}
          <p className="ds-audit-report__disclaimer">El resultado describe esta observación acotada; no certifica el sitio ni garantiza seguridad completa.</p>
        </section>

        <div className="ds-audit-report__columns">
          <PublicAuditReportTimeline report={report} />
          <PublicAuditReportConsentSection report={report} />
          <PublicAuditReportDataSection report={report} />
          <PublicAuditReportFindingsSection report={report} />
          <PublicAuditReportSourcesSection report={report} />
          <PublicAuditReportCoverageSection report={report} />
          {report.policyVersion === "public-audit-published-report-v2" && (
            <PublicAuditReportMeasurementsSection report={report} />
          )}
          <PublicAuditReportBrowserStateSection evidence={report.evidence} />
          <PublicAuditReportBrowserStateSection evidence={report.evidence} phase="rejected" />
        </div>
      </main>
      <footer className="ds-audit-report__footer">
        <p>Informe público de auditoría · <a href="/desarrollo-seguro/metodologia.html">Metodología</a></p>
        <p>La evaluación ética no es una certificación ni un sello.</p>
      </footer>
    </div>
  );
}

function getReportStatusLabel(status: PublicAuditReport["status"]): string {
  return { complete: "Completo", incomplete: "Incompleto", failed: "Fallido" }[status];
}

export function getScoreReasonLabel(
  reason: PublicAuditReport["score"]["reasonCodes"][number] | undefined,
  observationStatus: PublicAuditReport["coverage"]["essentialObservationStatus"],
): string {
  if (reason === "essential_observation_incomplete") {
    return observationStatus === "failed"
      ? "Fallaron observaciones esenciales; la cifra no está suficientemente fundamentada."
      : "Faltan observaciones esenciales; la cifra no está suficientemente fundamentada.";
  }
  if (reason === "required_evidence_missing") return "Falta evidencia necesaria para fundamentar la cifra.";
  if (reason === "evidence_uncertain") return "La evidencia disponible no permite fundamentar una cifra con suficiente certeza.";
  if (reason === "source_unavailable") return "No estuvo disponible una fuente necesaria para calcular la cifra.";
  if (reason === "assessment_incomplete") return "La evaluación quedó incompleta y no permite fundamentar una cifra.";
  return observationStatus === "failed"
    ? "Fallaron observaciones esenciales; la cifra no está suficientemente fundamentada."
    : observationStatus === "incomplete"
      ? "Faltan observaciones esenciales; la cifra no está suficientemente fundamentada."
      : "La evidencia disponible no permite fundamentar una cifra.";
}
