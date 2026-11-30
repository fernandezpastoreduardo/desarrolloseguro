import type { PublicReport } from "./public-scan-contract.js";
import { useRevealOnView } from "./use-reveal-on-view.js";

type PublicEthicsCriterion = PublicReport["ethicsAssessment"]["criteria"][number];

const EVALUATION_LEVELS = [
  { id: "passed", label: "Superadas", statuses: ["pass"] },
  { id: "findings", label: "Incumplimientos detectados", statuses: ["fail"] },
  { id: "unknown", label: "Sin resultado", statuses: ["unknown"] },
] as const;

export function BetaEvaluationCharts({ criteria }: { criteria: PublicEthicsCriterion[] }) {
  const counts = {
    pass: criteria.filter(({ status }) => status === "pass").length,
    fail: criteria.filter(({ status }) => status === "fail").length,
    unknown: criteria.filter(({ status }) => status === "unknown").length,
  };

  return (
    <section className="ds-portal__beta-evaluation" aria-labelledby="beta-evaluation-heading">
      <div className="ds-portal__beta-evaluation-heading">
        <div>
          <p className="ds-portal__eyebrow">Lectura beta</p>
          <h3 id="beta-evaluation-heading">Niveles de evaluación</h3>
        </div>
        <p>
          {counts.pass} superadas · {counts.fail} incumplimientos detectados · {counts.unknown} sin resultado.
          {" "}Un incumplimiento detectado significa que la comprobación se ejecutó y falló; sin resultado significa que no pudo completarse.
        </p>
      </div>
      <div className="ds-portal__beta-charts">
        {EVALUATION_LEVELS.map((level) => {
          const count = criteria.filter((criterion) =>
            (level.statuses as readonly string[]).includes(criterion.status),
          ).length;
          return (
            <BetaEvaluationChart
              key={level.id}
              id={level.id}
              label={level.label}
              value={count}
              max={criteria.length}
              valueLabel={`${criteria.length === 0 ? 0 : Math.round((count / criteria.length) * 100)}%`}
              detail={`${count} de ${criteria.length} criterios`}
              accessibleLabel={`${level.label}: ${count} de ${criteria.length} criterios (${criteria.length === 0 ? 0 : Math.round((count / criteria.length) * 100)}%)`}
            />
          );
        })}
      </div>
    </section>
  );
}

function BetaEvaluationChart({
  id,
  label,
  value,
  max,
  valueLabel,
  detail,
  accessibleLabel,
}: {
  id: string;
  label: string;
  value: number;
  max: number;
  valueLabel: string;
  detail: string;
  accessibleLabel: string;
}) {
  const { ref, isVisible } = useRevealOnView<HTMLElement>();
  const progress = max === 0 ? 0 : Math.min(100, Math.max(0, Math.round((value / max) * 100)));
  const radius = 44;
  const circumference = 2 * Math.PI * radius;

  return (
    <article
      ref={ref}
      className="ds-portal__beta-chart"
      data-level={id}
      data-visible={isVisible}
    >
      <svg
        className="ds-portal__beta-chart-svg"
        viewBox="0 0 120 120"
        role="img"
        aria-label={accessibleLabel}
        focusable="false"
      >
        <circle className="ds-portal__beta-chart-track" cx="60" cy="60" r={radius} />
        <circle
          className="ds-portal__beta-chart-progress"
          cx="60"
          cy="60"
          r={radius}
          strokeDasharray={circumference}
          strokeDashoffset={isVisible ? circumference * (1 - progress / 100) : circumference}
        />
        <text className="ds-portal__beta-chart-value" x="60" y="63" textAnchor="middle">
          {valueLabel}
        </text>
      </svg>
      <div>
        <h4>{label}</h4>
        <p>{detail}</p>
      </div>
    </article>
  );
}
