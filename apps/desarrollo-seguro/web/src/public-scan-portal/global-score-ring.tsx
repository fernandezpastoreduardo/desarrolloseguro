import { getScoreBand } from "./category-score-ring.js";
import { useRevealOnView } from "./use-reveal-on-view.js";
import type { PublicReport } from "./public-scan-contract.js";

export function GlobalScoreRing({
  score,
  status,
}: {
  score: number | null;
  status: PublicReport["globalAssessment"]["status"];
}) {
  const { ref, isVisible } = useRevealOnView<HTMLElement>();
  const value = score ?? 0;
  const radius = 52;
  const circumference = 2 * Math.PI * radius;
  const progress = Math.min(100, Math.max(0, value));
  const accessibleLabel =
    status === "review" && score !== null
      ? `Puntuación global provisional basada solo en Legalidad: ${score} de 100 puntos`
      : status === "review"
      ? "Puntuación global: en revisión"
      : status === "not_available"
        ? "Puntuación global: no disponible en este informe"
        : `Puntuación global: ${score} de 100 puntos`;

  return (
    <section
      ref={ref}
      className="ds-portal__score-ring"
      data-visible={isVisible}
      data-score-band={getScoreBand(score)}
      aria-label={accessibleLabel}
    >
      <svg
        className="ds-portal__score-ring-svg"
        viewBox="0 0 140 140"
        role="img"
        aria-label={accessibleLabel}
        focusable="false"
      >
        <circle className="ds-portal__score-ring-track" cx="70" cy="70" r={radius} />
        <circle className="ds-portal__score-ring-halo" cx="70" cy="70" r="60" />
        <circle
          className="ds-portal__score-ring-progress"
          cx="70"
          cy="70"
          r={radius}
          strokeDasharray={circumference}
          strokeDashoffset={isVisible ? circumference * (1 - progress / 100) : circumference}
        />
        <text className="ds-portal__score-ring-value" x="70" y="67" textAnchor="middle">
          {score === null ? "—" : score}
        </text>
        <text className="ds-portal__score-ring-unit" x="70" y="85" textAnchor="middle">
          /100
        </text>
      </svg>
      <span className="ds-portal__score-ring-caption">
        {status === "review" && score !== null ? "Legalidad" : "Valoración global"}
      </span>
    </section>
  );
}
