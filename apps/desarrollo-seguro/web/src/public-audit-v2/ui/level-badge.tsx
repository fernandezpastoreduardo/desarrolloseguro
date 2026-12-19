import { REPORT_LEVEL_LABEL, type ReportLevelId } from "../copy/report-level-copy.js";
import type { ChipIconName } from "./chip-icon.js";
import { ReportChip, type ReportChipTone } from "./report-chip.js";

type LevelVisual = { tone: ReportChipTone; icon: ChipIconName };

// El tono `fail` (rojo de infracción) es exclusivo de «Incumplimiento legal acreditado» (D7).
const LEVEL_VISUAL: Readonly<Record<ReportLevelId, LevelVisual>> = {
  "legal-proven": { tone: "fail", icon: "warn" },
  "pending-confirmation": { tone: "warn", icon: "clock" },
  "measured-fact": { tone: "ok", icon: "dot" },
  "review-hint": { tone: "na", icon: "eye" },
};

/** Nivel de un resultado. Los tres niveles del spec §5.2 y la pista de revisión nunca se mezclan en un mismo rótulo. */
export function LevelBadge({ level }: { level: ReportLevelId }) {
  const visual = LEVEL_VISUAL[level];
  return (
    <span data-level={level}>
      <ReportChip tone={visual.tone} icon={visual.icon}>
        {REPORT_LEVEL_LABEL[level]}
      </ReportChip>
    </span>
  );
}
