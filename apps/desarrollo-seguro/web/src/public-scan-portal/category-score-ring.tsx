import { useRevealOnView } from "./use-reveal-on-view.js";

export type ScoreBand = "excellent" | "good" | "low" | "unknown";

export function getScoreBand(score: number | null): ScoreBand {
  if (score === null) return "unknown";
  if (score >= 90) return "excellent";
  if (score >= 75) return "good";
  return "low";
}

export function CategoryScoreRing({
  label,
  score,
  assessedCriteria,
  totalCriteria,
}: {
  label: string;
  score: number | null;
  assessedCriteria: number;
  totalCriteria: number;
}) {
  const { ref, isVisible } = useRevealOnView<HTMLDivElement>();
  const value = score ?? 0;
  const radius = 30;
  const circumference = 2 * Math.PI * radius;
  const accessibleLabel = score === null
    ? `${label}: sin puntuación; ${assessedCriteria} de ${totalCriteria} aspectos evaluados`
    : `${label}: ${score} de 100 puntos; ${assessedCriteria} de ${totalCriteria} aspectos evaluados`;

  return (
    <div
      ref={ref}
      className="ds-portal__category-score-ring"
      data-visible={isVisible}
      data-score-state={score === null ? "unknown" : "scored"}
      data-score-band={getScoreBand(score)}
      aria-label={accessibleLabel}
    >
      <svg
        className="ds-portal__category-score-ring-svg"
        viewBox="0 0 84 84"
        role="img"
        aria-label={accessibleLabel}
        focusable="false"
      >
        <circle className="ds-portal__category-score-ring-track" cx="42" cy="42" r={radius} />
        <circle
          className="ds-portal__category-score-ring-progress"
          cx="42"
          cy="42"
          r={radius}
          strokeDasharray={circumference}
          strokeDashoffset={isVisible ? circumference * (1 - value / 100) : circumference}
        />
        <text className="ds-portal__category-score-ring-value" x="42" y="40" textAnchor="middle">
          {score === null ? "—" : score}
        </text>
        <text className="ds-portal__category-score-ring-unit" x="42" y="53" textAnchor="middle">
          /100
        </text>
      </svg>
    </div>
  );
}
