import { PERFORMANCE_APPROVED_COPY, PERFORMANCE_COPY, PERFORMANCE_TECHNICAL_COPY } from "../../copy/performance-copy.js";
import { ResponsiveTable } from "../../ui/responsive-table.js";
import { TechnicalDetails } from "../../ui/technical-details.js";
import type { PerformanceModel } from "./performance-presenter.js";

/** Detalle técnico cerrado: valores numéricos por perfil (puntuación técnica con su texto asociado B6, versión del cálculo, fecha y evidencia). Sin nombres de campos del contrato. */
export function PerformanceTechnical({ technical }: { technical: PerformanceModel["technical"] }) {
  const columns = [
    { key: "field", label: PERFORMANCE_TECHNICAL_COPY.fieldColumn },
    ...technical.profiles.map((profile) => ({ key: profile, label: PERFORMANCE_COPY.profiles[profile] })),
  ];
  const rows = technical.rows.map((row) => ({
    id: row.label,
    cells: {
      field: row.note === null ? row.label : <><b>{row.label}</b><span className="ds-performance__technical-note">{row.note}</span></>,
      ...Object.fromEntries(technical.profiles.map((profile, index) => [profile, row.values[index]])),
    },
  }));
  return (
    <TechnicalDetails summary={PERFORMANCE_APPROVED_COPY.technicalSummary}>
      <ResponsiveTable caption={PERFORMANCE_APPROVED_COPY.rawValuesTitle} columns={columns} rows={rows} />
      <span>{PERFORMANCE_APPROVED_COPY.unitsNote}</span>
    </TechnicalDetails>
  );
}
