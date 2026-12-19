import { REPORT_STATE_COPY, type ReportStateId } from "../copy/report-state-copy.js";
import type { ChipIconName } from "./chip-icon.js";
import { ReportChip, type ReportChipTone } from "./report-chip.js";
import "./state-badge.scss";

type StateVisual = { tone: ReportChipTone; icon: ChipIconName };

// Solo «Medido» lleva icono de correcto; ningún otro estado puede sugerirlo (spec §4.4).
const STATE_VISUAL: Readonly<Record<ReportStateId, StateVisual>> = {
  measured: { tone: "ok", icon: "check" },
  "not-measured": { tone: "na", icon: "dash" },
  incomplete: { tone: "warn", icon: "warn" },
  "not-evaluable": { tone: "na", icon: "clock" },
  "stage-failed": { tone: "warn", icon: "warn" },
};

type StateBadgeProps = {
  state: ReportStateId;
  /** Muestra bajo la ficha la explicación llana del estado. */
  withExplanation?: boolean;
};

/** Estado de una medición con el vocabulario cerrado. El texto siempre es visible; el icono es decorativo. */
export function StateBadge({ state, withExplanation = false }: StateBadgeProps) {
  const copy = REPORT_STATE_COPY[state];
  const visual = STATE_VISUAL[state];
  return (
    <span className="ds-report-state" data-state={state}>
      <ReportChip tone={visual.tone} icon={visual.icon}>
        {copy.label}
      </ReportChip>
      {withExplanation ? <span className="ds-report-state__explanation">{copy.explanation}</span> : null}
    </span>
  );
}
