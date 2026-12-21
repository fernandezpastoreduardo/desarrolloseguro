import type { ReactNode } from "react";
import type { ReportStateId } from "../../copy/report-state-copy.js";
import { StateBadge } from "../../ui/state-badge.js";
import "./check-row-list.scss";

export type CheckRow = {
  readonly id: string;
  readonly label: ReactNode;
  /** Línea secundaria breve (atributos observados). */
  readonly detail?: ReactNode;
  readonly state: ReportStateId;
};

/** Lista de comprobaciones de la lámina (`.checks`): una frase llana por fila y su estado. */
export function CheckRowList({ rows, label }: { rows: readonly CheckRow[]; label: string }) {
  return (
    <ul className="ds-check-rows" aria-label={label}>
      {rows.map((row) => (
        <li className="ds-check-rows__row" key={row.id} data-state={row.state}>
          <span className="ds-check-rows__text">
            <span>{row.label}</span>
            {row.detail ? <span className="ds-check-rows__detail">{row.detail}</span> : null}
          </span>
          <StateBadge state={row.state} />
        </li>
      ))}
    </ul>
  );
}
