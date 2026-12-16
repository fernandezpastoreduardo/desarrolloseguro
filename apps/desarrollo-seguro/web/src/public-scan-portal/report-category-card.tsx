import { CategoryScoreRing } from "./category-score-ring.js";
import "./legal-chip.scss";
import "./report-categories.scss";

export type ReportCategoryCardProgress = "pending" | "running" | "complete";

export type ReportCategoryCardEvidenceRow = {
  id: string;
  status: string;
  statusLabel: string;
  label: string;
};

export type ReportCategoryCardPerformanceProfile = {
  label: string;
  score: number | null;
  evidenceSummary: string;
};

export type ReportCategoryCardLegalFinding = {
  id: string;
  title: string;
};

export type ReportCategoryCardProps = {
  categoryId: string;
  title: string;
  label: string;
  score: number | null;
  scoreLabel: string;
  assessedCriteria: number;
  totalCriteria: number;
  progress: ReportCategoryCardProgress | null;
  evidenceLabel: string;
  evidenceRows: ReportCategoryCardEvidenceRow[];
  performanceProfiles: ReportCategoryCardPerformanceProfile[];
  legalFindings: ReportCategoryCardLegalFinding[];
  isExpanded: boolean;
  onOpen: () => void;
};

export function ReportCategoryCard({
  categoryId,
  title,
  label,
  score,
  scoreLabel,
  assessedCriteria,
  totalCriteria,
  progress,
  evidenceLabel,
  evidenceRows,
  performanceProfiles,
  legalFindings,
  isExpanded,
  onOpen,
}: ReportCategoryCardProps) {
  const isProgressing = progress !== null && progress !== "complete";
  const progressLabel = progress === "running" ? "En curso" : "Pendiente";
  const showPerformanceProfiles = performanceProfiles.length > 0;

  return (
    <section
      className="ds-portal__report-category"
      data-legal-violation={legalFindings.length > 0}
      data-expanded={isExpanded}
      data-dialog-open={isExpanded}
    >
      <div className="ds-portal__category-heading">
        <div>
          <h4>{title}</h4>
          <strong>{scoreLabel}</strong>
          {legalFindings.length > 0 && (
            <span className="ds-portal__legal-chip">Incumplimiento legal acreditado</span>
          )}
        </div>
        <CategoryScoreRing
          label={label}
          score={score}
          assessedCriteria={assessedCriteria}
          totalCriteria={totalCriteria}
        />
      </div>
      {showPerformanceProfiles && (
        <ul className="ds-portal__category-evidence" aria-label="Perfiles de rendimiento">
          {performanceProfiles.map(({ label: profileLabel, score: profileScore, evidenceSummary }) => (
            <li key={profileLabel} aria-busy={isProgressing ? "true" : undefined}>
              <strong>{profileLabel}</strong>
              <span>
                {profileScore === null ? "Sin puntuación" : `${profileScore}/100`}
                {isProgressing && <><span className="ds-portal__spinner" aria-hidden="true" /> {progressLabel}</>}
              </span>
              <small className="ds-portal__performance-summary">{evidenceSummary}</small>
            </li>
          ))}
        </ul>
      )}
      {!showPerformanceProfiles && evidenceRows.length > 0 && (
        <ul className="ds-portal__category-evidence" aria-label={evidenceLabel}>
          {evidenceRows.map(({ id, status, statusLabel: rowStatusLabel, label: rowLabel }) => (
            <li key={id} data-status={status} aria-busy={isProgressing ? "true" : undefined}>
              <strong>
                {isProgressing
                  ? <><span className="ds-portal__spinner" aria-hidden="true" />{progressLabel}</>
                  : rowStatusLabel}
              </strong>
              <span>{rowLabel}</span>
            </li>
          ))}
        </ul>
      )}
      {legalFindings.length > 0 && (
        <div className="ds-portal__category-legal-findings">
          <strong>{legalFindings.length === 1 ? "1 incumplimiento legal acreditado" : `${legalFindings.length} incumplimientos legales acreditados`}</strong>
          <ul>
            {legalFindings.map(({ id, title: findingTitle }) => <li key={id}>{findingTitle}</li>)}
          </ul>
        </div>
      )}
      <button
        className="ds-portal__category-more"
        type="button"
        aria-expanded={isExpanded}
        aria-haspopup="dialog"
        data-category-id={categoryId}
        onClick={onOpen}
      >
        <span>Ver detalle</span>
        <span className="ds-portal__category-more-icon" aria-hidden="true">+</span>
      </button>
    </section>
  );
}
