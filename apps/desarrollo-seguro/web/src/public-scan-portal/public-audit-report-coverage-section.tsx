import type { PublicAuditPublishedReportV1 } from "@desarrolloseguro/core/public-audit-published-report-v1";
import type { PublicAuditPublishedReportV2 } from "@desarrolloseguro/core/public-audit-published-report-v2";
import { getCauseLabel, getLimitationLabel, getLimitationScopeLabel, getStageLabel } from "./public-audit-report-copy.js";

export function PublicAuditReportCoverageSection({ report }: { report: PublicAuditPublishedReportV1 | PublicAuditPublishedReportV2 }) {
  const causeEntries = report.coverage.unobserved.map((item) => ({ stage: item.stage, causeCode: item.causeCode, controlId: item.controlId }));
  for (const stage of report.timeline) {
    if (stage.state !== "complete" && stage.causeCode && !causeEntries.some((item) => item.stage === stage.stage && item.causeCode === stage.causeCode)) {
      causeEntries.push({ stage: stage.stage, causeCode: stage.causeCode, controlId: "" });
    }
  }
  const limitations = report.limitations.map((code) => ({
    code,
    scope: report.diagnostics.limitations.find((item) => item.code === code),
  }));
  const essentialLabel = report.coverage.essentialObservationStatus === "complete"
    ? "Observaciones esenciales completas"
    : report.coverage.essentialObservationStatus === "incomplete"
      ? "Faltan observaciones esenciales"
      : "Falló una observación esencial";

  return (
    <section className="ds-audit-report__section" id="public-audit-coverage" aria-labelledby="public-audit-coverage-heading">
      <p className="ds-audit-report__eyebrow">Qué se pudo observar</p>
      <h2 id="public-audit-coverage-heading">Cobertura y límites</h2>
      <p>{report.coverage.observedControlCount} controles con observaciones públicas.</p>
      <p className="ds-audit-report__state">{essentialLabel}</p>

      {causeEntries.length > 0 && (
        <>
          <h3>Observaciones no completadas</h3>
          <ul className="ds-audit-report__coverage-list">
            {causeEntries.map((item, index) => (
              <li key={`${item.stage}:${item.causeCode}:${item.controlId}:${index}`}>
                <strong>{getStageLabel(item.stage)}</strong>
                {item.controlId && <span> · Control {item.controlId}</span>}
                <p>{getCauseLabel(item.causeCode)}</p>
              </li>
            ))}
          </ul>
        </>
      )}

      <h3>Límites conocidos</h3>
      {limitations.length === 0
        ? <p>No se registraron límites adicionales.</p>
        : (
          <ul className="ds-audit-report__coverage-list">
            {limitations.map(({ code, scope }, index) => (
              <li key={`${code}:${index}`}>
                {getLimitationLabel(code)}
                {scope && <p className="ds-audit-report__muted">Alcance: {getLimitationScopeLabel(scope)}.</p>}
              </li>
            ))}
          </ul>
        )}
      <p className="ds-audit-report__disclaimer">Esta evaluación describe únicamente las observaciones, fases y límites incluidos aquí. No es una certificación ni una garantía de seguridad completa.</p>
    </section>
  );
}
