import { resolvePublicAuditFindingCopyV1 } from "@desarrolloseguro/core/public-audit-published-copy-v1";
import type { PublicAuditPublishedReportV1 } from "@desarrolloseguro/core/public-audit-published-report-v1";
import type { PublicAuditPublishedReportV2 } from "@desarrolloseguro/core/public-audit-published-report-v2";
import { resolvePublicAuditModelAdvisoryCopyV2 } from "./public-audit-model-advisory-copy-v2.js";
import {
  FINDING_SEVERITY_LABEL,
  formatAuditDate,
  getCertaintyLabel,
  getFindingSeverityLabel,
  getFindingStatusLabel,
  getIdentifierProofLabel,
  getLegalActionRouteLabel,
  getLegalAuthorityLabel,
  getLegalConditionLabel,
  getLegalConductLabel,
  getLegalTipificationLabel,
  getPhaseLabel,
} from "./public-audit-report-copy.js";
import { MeasurementNotes } from "./public-audit-report-measurement-notes.js";
import { measurementObservedAt } from "./public-audit-report-measurement-date.js";

type PublicAuditReport = PublicAuditPublishedReportV1 | PublicAuditPublishedReportV2;
type LegalProvision = PublicAuditReport["legalConsequences"][number]["provisions"][number];

export function PublicAuditReportFindingsSection({ report }: { report: PublicAuditReport }) {
  const accredited = report.findings.filter(({ status }) => status === "accredited");
  const candidates = report.findings.filter(({ status }) => status === "candidate");
  const modelAdvisories = "modelAdvisories" in report ? report.modelAdvisories : [];
  return (
    <section className="ds-audit-report__section" id="public-audit-findings" aria-labelledby="public-audit-findings-heading">
      <p className="ds-audit-report__eyebrow">Hechos y evidencia</p>
      <h2 id="public-audit-findings-heading">Hallazgos</h2>
      {accredited.length === 0 && <p>No hay hallazgos acreditados en este informe.</p>}
      {accredited.length > 0 && (
        <ul className="ds-audit-report__finding-list">
          {accredited.map((finding) => {
            const copy = resolvePublicAuditFindingCopyV1(finding.findingCode);
            return (
              <li className="ds-audit-report__finding" key={finding.findingId}>
                <p className="ds-audit-report__finding-state">{getFindingStatusLabel(finding.status)}</p>
                <h3>{getFindingHeading(finding.classification, copy.title)}</h3>
                <p>{copy.description}</p>
                <dl className="ds-audit-report__definition-grid">
                  <div><dt>{FINDING_SEVERITY_LABEL}</dt><dd>{getFindingSeverityLabel(finding.severity)}</dd></div>
                  <div><dt>Certeza</dt><dd>{getCertaintyLabel(finding.certainty)}</dd></div>
                  <div><dt>Fase</dt><dd>{getPhaseLabel(finding.phase)}</dd></div>
                </dl>
                <SourceLinks sourceRefs={finding.sourceRefs} report={report} />
                <p className="ds-audit-report__muted">Evidencia pública enlazada: {finding.evidenceRefs.length} referencia(s). El contenido bruto no se publica.</p>
                {finding.classification === "legal" && (
                  <MeasurementNotes
                    observedAt={measurementObservedAt("evidence" in report ? report.evidence : undefined, finding.evidenceRefs)}
                    disclaimer
                  />
                )}
              </li>
            );
          })}
        </ul>
      )}

      {candidates.length > 0 && (
        <details className="ds-audit-report__details">
          <summary>Pendiente de confirmar ({candidates.length})</summary>
          <ul className="ds-audit-report__finding-list">
            {candidates.map((finding) => {
              const copy = resolvePublicAuditFindingCopyV1(finding.findingCode);
              return (
                <li className="ds-audit-report__finding" key={finding.findingId}>
                  <h3>{copy.title}</h3>
                  <p>{copy.description}</p>
                  <p>{getCertaintyLabel(finding.certainty)} · {getPhaseLabel(finding.phase)}</p>
                  <IdentifierProofLine evidenceRefs={finding.evidenceRefs} report={report} />
                  <p>Este candidato no se presenta como hecho acreditado y no forma parte de la puntuación.</p>
                  {finding.classification === "legal" && (
                    <MeasurementNotes
                      observedAt={measurementObservedAt("evidence" in report ? report.evidence : undefined, finding.evidenceRefs)}
                      disclaimer={false}
                    />
                  )}
                </li>
              );
            })}
          </ul>
        </details>
      )}

      {modelAdvisories.length > 0 && (
        <section className="ds-audit-report__model-advisories" aria-labelledby="public-audit-model-advisories-heading">
          <p className="ds-audit-report__eyebrow">Lectura asistida</p>
          <h3 id="public-audit-model-advisories-heading">Interpretaciones pendientes de comprobación</h3>
          <p>Son pistas de Luna para orientar una revisión. No son hechos acreditados ni modifican la nota.</p>
          <ul className="ds-audit-report__finding-list">
            {modelAdvisories.map((advisory) => {
              const copy = resolvePublicAuditModelAdvisoryCopyV2(advisory.summaryCode);
              return (
                <li className="ds-audit-report__finding" key={advisory.advisoryRef}>
                  <h4>{copy.title}</h4>
                  <p>{copy.description}</p>
                  <p className="ds-audit-report__muted">Evidencia relacionada: {advisory.evidenceRefs.length} referencia(s). El contenido bruto no se publica.</p>
                  <SourceLinks sourceRefs={advisory.sourceRefs} report={report} />
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <LegalConsequences report={report} />
      <details className="ds-audit-report__details">
        <summary>Cómo se formó la nota</summary>
        {report.rubric.score === null
          ? <p>La rúbrica no pudo producir una cifra con la cobertura esencial disponible.</p>
          : (
            <ul className="ds-audit-report__rubric-list">
              {report.rubric.groups.map((group) => {
                const distributionPenalty = "distributionPenalty" in group ? group.distributionPenalty : group.scalePenalty;
                const distributionLabel = "distributionPenalty" in group ? "Penalización por distribución acreditada" : "Penalización por escala acreditada";
                return <li key={group.factGroupRef}>
                  <strong>Grupo de hechos · {FINDING_SEVERITY_LABEL}: {group.severity === "none" ? "ninguna acreditada" : getFindingSeverityLabel(group.severity)}</strong>
                  <span>Penalización por consecuencia: {group.consequencePenalty} puntos.</span>
                  <span>{distributionLabel}: {distributionPenalty} puntos.</span>
                </li>;
              })}
            </ul>
          )}
        <p>{report.rubricVersion === "public-audit-rubric-v2"
          ? "Los hechos repetidos dentro de un mismo grupo reciben una sola penalización por su consecuencia más grave. La distribución solo cuenta organizaciones receptoras acreditadas."
          : "Los hechos repetidos dentro de un mismo grupo reciben una sola penalización por su consecuencia más grave. La escala se contabiliza por separado conforme a la rúbrica V1."}</p>
      </details>
    </section>
  );
}

/** Muestra la prueba observada de una transmisión de identificador enlazada al candidato (C3b-2). Sin fila, no muestra nada. */
function IdentifierProofLine({ evidenceRefs, report }: { evidenceRefs: string[]; report: PublicAuditReport }) {
  if (!("evidence" in report)) return null;
  const row = report.evidence.find((item) => evidenceRefs.includes(item.evidenceRef) && item.type === "identifier_transmission");
  if (!row || row.type !== "identifier_transmission") return null;
  return <p><strong>Prueba observada:</strong> {getIdentifierProofLabel(row.proof)}.</p>;
}

const LEGAL_FINDING_PREFIX = "Incumplimiento legal acreditado";

/** Legal copy already carries the prefix in some codes; the prefix is added only when it is missing. */
function getFindingHeading(classification: string, title: string): string {
  if (classification !== "legal" || title.startsWith(LEGAL_FINDING_PREFIX)) return title;
  return `${LEGAL_FINDING_PREFIX}: ${title}`;
}

function LegalConsequences({ report }: { report: PublicAuditReport }) {
  if (report.legalConsequences.length === 0) return null;
  const findings = new Map(report.findings.map((finding) => [finding.findingId, finding]));
  return (
    <section className="ds-audit-report__legal" aria-labelledby="public-audit-legal-heading">
      <p className="ds-audit-report__eyebrow">Normativa y procedimiento</p>
      <h3 id="public-audit-legal-heading">Incumplimientos legales acreditados y consecuencias previstas</h3>
      <ul className="ds-audit-report__finding-list">
        {report.legalConsequences.map((consequence) => {
          const finding = findings.get(consequence.findingId);
          return (
            <li className="ds-audit-report__finding" key={consequence.findingId}>
              <h4>{finding ? getFindingHeading(finding.classification, resolvePublicAuditFindingCopyV1(finding.findingCode).title) : LEGAL_FINDING_PREFIX}</h4>
              <p><strong>Conducta:</strong> {getLegalConductLabel(consequence.conductCode)}.</p>
              {consequence.provisions.map((provision) => (
                <article className="ds-audit-report__legal-provision" key={`${provision.lawCode}:${provision.version}:${provision.article}`}>
                  <p><strong>Precepto:</strong> {getLawTitle(provision.lawCode, report)}, art. {provision.article}.</p>
                  <p><strong>Clasificación:</strong> {getConsequenceLabel(provision.classification)}.</p>
                  {getLegalTipificationLabel(provision.lawCode, provision.article) !== null && (
                    <p><strong>Calificación legal:</strong> {getLegalTipificationLabel(provision.lawCode, provision.article)}.</p>
                  )}
                  <p><strong>Organismo competente:</strong> {getLegalAuthorityLabel(provision.competentAuthority.code)}.</p>
                  <p><strong>Vía de actuación:</strong> {getLegalActionRouteLabel(provision.actionRouteCode)}</p>
                  <FineSummary sanction={provision.sanction} />
                  <ul>
                    {provision.sanction.conditionCodes.map((code) => <li key={code}>{getLegalConditionLabel(code)}</li>)}
                  </ul>
                  <p className="ds-audit-report__muted">Revisión jurídica: {formatAuditDate(provision.reviewedAt)}.</p>
                  <SourceLinks sourceRefs={provision.sourceRefs} report={report} />
                </article>
              ))}
            </li>
          );
        })}
      </ul>
      <p>La cuantía indicada describe la escala prevista por la fuente; no es una sanción impuesta ni automática.</p>
    </section>
  );
}

type PublishedSanction = LegalProvision["sanction"];

/** A maximum-only sanction is presented as the legal maximum, never as an imposed or minimum amount. */
function FineSummary({ sanction }: { sanction: PublishedSanction }) {
  const { currency, minimumAmount, maximumAmount, percentageOfTurnover } = sanction;
  if (maximumAmount !== null && minimumAmount === null) {
    const turnover = percentageOfTurnover === null ? "" : ` o ${percentageOfTurnover}% de la facturación`;
    return <p><strong>Multa máxima prevista:</strong> {formatMoney(maximumAmount, currency)}{turnover}.</p>;
  }
  return (
    <p>
      <strong>Escala económica:</strong> {formatSanction(currency, minimumAmount, maximumAmount, percentageOfTurnover)}.
    </p>
  );
}

function getLawTitle(lawCode: string, report: PublicAuditReport): string {
  const source = report.sources.find(({ sourceRef }) => sourceRef === lawCode);
  return source ? source.title : humanizeCode(lawCode);
}

function SourceLinks({ sourceRefs, report }: { sourceRefs: string[]; report: PublicAuditReport }) {
  const sources = sourceRefs.map((ref) => report.sources.find(({ sourceRef }) => sourceRef === ref)).filter((source) => source !== undefined);
  if (sources.length === 0) return null;
  return (
    <ul className="ds-audit-report__source-citations" aria-label="Fuentes relacionadas">
      {sources.map((source) => <li key={source.sourceRef}><a href={`#public-audit-source-${source.sourceRef}`}>{source.title}</a></li>)}
    </ul>
  );
}

function humanizeCode(value: string): string {
  return value.replace(/[-_]+/gu, " ");
}

function getConsequenceLabel(value: PublicAuditPublishedReportV1["legalConsequences"][number]["provisions"][number]["classification"]): string {
  return {
    infringement: "infracción",
    administrative_offence: "infracción administrativa",
    civil_liability: "responsabilidad civil",
    other: "consecuencia prevista por la fuente",
  }[value];
}

function formatSanction(currency: string, minimum: number | null, maximum: number | null, percentage: number | null): string {
  const amounts = minimum !== null && maximum !== null
    ? `${formatMoney(minimum, currency)}–${formatMoney(maximum, currency)}`
    : maximum !== null ? `hasta ${formatMoney(maximum, currency)}`
      : minimum !== null ? `desde ${formatMoney(minimum, currency)}` : "";
  const turnover = percentage === null ? "" : `${percentage}% de la facturación`;
  return [amounts, turnover].filter(Boolean).join(" o ");
}

function formatMoney(value: number, currency: string): string {
  try {
    return new Intl.NumberFormat("es-ES", { style: "currency", currency }).format(value);
  } catch {
    return `${value} ${currency}`;
  }
}
