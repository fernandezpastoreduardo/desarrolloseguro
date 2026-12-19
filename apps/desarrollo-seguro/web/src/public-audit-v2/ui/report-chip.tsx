import type { ReactNode } from "react";
import { ChipIcon, type ChipIconName } from "./chip-icon.js";
import "./report-chip.scss";

/** `fail` es el rojo de infracción: solo lo usa el nivel «Incumplimiento legal acreditado» (D7). */
export type ReportChipTone = "fail" | "ok" | "na" | "warn";

type ReportChipProps = {
  tone: ReportChipTone;
  icon: ChipIconName;
  children: ReactNode;
};

/** Ficha de texto con icono: base visual común de `StateBadge` y `LevelBadge`. */
export function ReportChip({ tone, icon, children }: ReportChipProps) {
  return (
    <span className={`ds-report-chip ds-report-chip--${tone}`}>
      <ChipIcon name={icon} />
      {children}
    </span>
  );
}
