import type { PublicReportHistoryEntry, ScanVerdict } from "./public-scan-contract.js";
import { formatPublicDate } from "./public-date-format.js";

type PublicReportHistorySectionProps = {
  history: PublicReportHistoryEntry[];
  currentReportId: string;
};

export function PublicReportHistorySection({
  history,
  currentReportId,
}: PublicReportHistorySectionProps) {
  if (history.length === 0) return null;
  return (
    <section className="ds-portal__history" aria-labelledby="report-history-heading">
      <div className="ds-portal__history-heading">
        <div>
          <p className="ds-portal__eyebrow">Trazabilidad pública</p>
          <h3 id="report-history-heading">Historial de observaciones</h3>
        </div>
        <span>{history.length} informe{history.length === 1 ? "" : "s"}</span>
      </div>
      <p className="ds-portal__disclaimer">
        Las puntuaciones solo son comparables cuando comparten el mismo perfil de controles.
        Cada ficha conserva su fecha y alcance originales.
      </p>
      <ol className="ds-portal__history-list">
        {history.map((entry) => (
          <li key={entry.id} data-current={entry.id === currentReportId}>
            <a href={`?report=${encodeURIComponent(entry.id)}`}>
              <span>{formatPublicDate(entry.completedAt)}</span>
              <strong>{getHistoryGlobalScoreLabel(entry.globalAssessment)}</strong>
              <small>
                {entry.profileVersion} · Legalidad {entry.score === null ? "sin nota" : `${entry.score}/100`} · {getHistoryVerdictLabel(entry.verdict)}
              </small>
            </a>
          </li>
        ))}
      </ol>
    </section>
  );
}

export function getHistoryVerdictLabel(verdict: ScanVerdict): string {
  const labels: Record<ScanVerdict, string> = {
    pass: "Controles observados aprobados",
    fail: "Hay controles observados que no se cumplen",
    inconclusive: "En revisión · el análisis no pudo completar todas las comprobaciones",
  };
  return labels[verdict] ?? "En revisión";
}

function getHistoryGlobalScoreLabel(assessment: PublicReportHistoryEntry["globalAssessment"]): string {
  if (assessment.status === "scored") return `Global ${assessment.score}/100`;
  return assessment.status === "review" ? "En revisión" : "Sin nota global";
}
