import { PERFORMANCE_PROVISIONAL_COPY, PERFORMANCE_TECHNICAL_COPY } from "../../copy/performance-copy.js";
import { ResponsiveTable } from "../../ui/responsive-table.js";
import { TechnicalDetails } from "../../ui/technical-details.js";
import type { PerformanceModel } from "./performance-presenter.js";

/** Detalle técnico cerrado: valores crudos del contrato por perfil (versión de puntuación, fecha, evidencia y score). */
export function PerformanceTechnical({ technical }: { technical: PerformanceModel["technical"] }) {
  const columns = [
    { key: "field", label: PERFORMANCE_TECHNICAL_COPY.fieldColumn },
    ...technical.profiles.map((profile) => ({ key: profile, label: profile })),
  ];
  const rows = technical.rows.map((row) => ({
    id: row.field,
    cells: {
      field: row.label === null ? row.field : <><b>{row.field}</b> · {row.label}</>,
      ...Object.fromEntries(technical.profiles.map((profile, index) => [profile, row.values[index]])),
    },
  }));
  return (
    <TechnicalDetails summary={PERFORMANCE_PROVISIONAL_COPY.technicalSummary}>
      <ResponsiveTable caption={PERFORMANCE_PROVISIONAL_COPY.rawValuesTitle} columns={columns} rows={rows} />
      <span>{PERFORMANCE_PROVISIONAL_COPY.unitsNote}</span>
    </TechnicalDetails>
  );
}
