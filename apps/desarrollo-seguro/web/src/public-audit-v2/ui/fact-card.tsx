import type { ReactNode } from "react";
import type { ReportLevelId } from "../copy/report-level-copy.js";
import { LevelBadge } from "./level-badge.js";
import { ReportChip } from "./report-chip.js";
import "./fact-card.scss";

type FactCardProps = {
  /** Id estable del título; la tarjeta se nombra con él. */
  id: string;
  level: ReportLevelId;
  heading: string;
  /** Rótulo de fase («Antes de elegir», «Tras rechazar»…), de `copy/`. */
  phase?: string;
  children: ReactNode;
};

/**
 * Un hallazgo o hecho: nivel, título y contenido. El texto jurídico aprobado se pasa como `children` y se pinta sin
 * transformar. Con «Incumplimiento legal acreditado» la tarjeta adopta el tono de infracción (D7).
 */
export function FactCard({ id, level, heading, phase, children }: FactCardProps) {
  return (
    <article className="ds-fact" data-level={level} aria-labelledby={id}>
      <div className="ds-fact__chips">
        <LevelBadge level={level} />
        {phase ? <ReportChip tone="na" icon="dash">{phase}</ReportChip> : null}
      </div>
      <h3 id={id} className="ds-fact__title">{heading}</h3>
      {children}
    </article>
  );
}
