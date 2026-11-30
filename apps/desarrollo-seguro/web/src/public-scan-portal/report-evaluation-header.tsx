import type { PublicReport } from "./public-scan-contract.js";
import { BetaEvaluationCharts } from "./beta-evaluation-charts.js";
import { GlobalScoreRing } from "./global-score-ring.js";

type PublicEthicsCriterion = PublicReport["ethicsAssessment"]["criteria"][number];

type EthicsStatusCounts = {
  pass: number;
  fail: number;
  unknown: number;
};

export function ReportEvaluationHeader({
  globalScore,
  globalStatus,
  takeaway,
  ethicsScore,
  ethicsStatusCounts,
  ethicsCriteria,
}: {
  globalScore: number | null;
  globalStatus: PublicReport["globalAssessment"]["status"];
  takeaway: string;
  ethicsScore: number | null;
  ethicsStatusCounts: EthicsStatusCounts;
  ethicsCriteria: PublicEthicsCriterion[];
}) {
  const ethicsScoreSummary = ethicsScore === null
    ? `En revisión · ${ethicsStatusCounts.pass} superadas · ${ethicsStatusCounts.fail} incumplimientos detectados · ${ethicsStatusCounts.unknown} sin resultado`
    : `${ethicsScore}/100 · ${ethicsStatusCounts.pass} superadas · ${ethicsStatusCounts.fail} incumplimientos detectados · ${ethicsStatusCounts.unknown} sin resultado`;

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
      <p className="ds-portal__ethics-score">
        <strong>Ética</strong><br />
        {ethicsScoreSummary}
      </p>
      <BetaEvaluationCharts criteria={ethicsCriteria} />
    </>
  );
}
