import type { PublicReport } from "./public-scan-contract.js";
import { BetaEvaluationCharts } from "./beta-evaluation-charts.js";
import { GlobalScoreRing } from "./global-score-ring.js";

type PublicEthicsCriterion = PublicReport["ethicsAssessment"]["criteria"][number];

export function ReportEvaluationHeader({
  globalScore,
  globalStatus,
  takeaway,
  ethicsCriteria,
}: {
  globalScore: number | null;
  globalStatus: PublicReport["globalAssessment"]["status"];
  takeaway: string;
  ethicsCriteria: PublicEthicsCriterion[];
}) {
  return (
    <>
      <div className="ds-portal__score-lead">
        <GlobalScoreRing score={globalScore} status={globalStatus} />
        <div className="ds-portal__score-copy">
          <p className="ds-portal__eyebrow">Resultado de la evaluación</p>
          <h3 id="ethics-summary-heading">Qué significa esta valoración</h3>
          <p className="ds-portal__report-takeaway">{takeaway}</p>
        </div>
      </div>
      <BetaEvaluationCharts criteria={ethicsCriteria} />
    </>
  );
}
