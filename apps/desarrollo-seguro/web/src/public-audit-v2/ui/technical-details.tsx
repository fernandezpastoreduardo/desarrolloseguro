import type { ReactNode } from "react";
import type { ReportLevelId } from "../copy/report-level-copy.js";
import "./technical-details.scss";

type TechnicalDetailsProps = {
  summary: string;
  /**
   * Nivel del resultado que describe el contenido. Un incumplimiento legal acreditado nunca va en un plegable
   * (norma 19, spec §4.2): el tipo lo excluye y la ejecución lo rechaza.
   */
  level?: Exclude<ReportLevelId, "legal-proven">;
  children: ReactNode;
};

/** Plegable de datos técnicos en lenguaje técnico (D-UI-6). Cerrado por defecto (D-UI-8). */
export function TechnicalDetails({ summary, level, children }: TechnicalDetailsProps) {
  if ((level as ReportLevelId | undefined) === "legal-proven") {
    throw new Error("TechnicalDetails no puede contener un incumplimiento legal acreditado (norma 19).");
  }
  return (
    <details className="ds-report-tech">
      <summary className="ds-report-tech__summary">{summary}</summary>
      <div className="ds-report-tech__body">{children}</div>
    </details>
  );
}
