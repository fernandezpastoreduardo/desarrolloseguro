import { BROWSER_STATE_TECHNICAL_SUMMARY } from "../../copy/browser-state-copy.js";
import { ResponsiveTable, type ResponsiveTableColumn, type ResponsiveTableRow } from "../../ui/responsive-table.js";
import { TechnicalDetails } from "../../ui/technical-details.js";
import type { BrowserStateModel } from "./browser-state-presenter.js";

const COLUMNS: readonly ResponsiveTableColumn[] = [
  { key: "type", label: "Tipo" },
  { key: "name", label: "Nombre o clave" },
  { key: "host", label: "Dominio" },
  { key: "attributes", label: "Atributos" },
  { key: "identifier", label: "Identificador en la URL" },
  { key: "recognition", label: "Reconocimiento" },
];

/** Tabla de evidencias dentro de un plegable técnico cerrado. Nunca contiene valores ni nombres de claves no reconocidas. */
export function BrowserStateTable({ model }: { model: BrowserStateModel }) {
  const rows: readonly ResponsiveTableRow[] = model.rows.map((row) => ({
    id: row.evidenceRef,
    cells: {
      type: row.typeLabel,
      name: row.name,
      host: row.hostname,
      attributes: row.attributes,
      identifier: row.identifierInUrl,
      recognition: row.recognitionLabel,
    },
  }));
  return (
    <TechnicalDetails summary={BROWSER_STATE_TECHNICAL_SUMMARY}>
      <ResponsiveTable caption="Detalle observado" columns={COLUMNS} rows={rows} />
    </TechnicalDetails>
  );
}
