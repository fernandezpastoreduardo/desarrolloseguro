import type { ReactNode } from "react";
import "./responsive-table.scss";

export interface ResponsiveTableColumn {
  readonly key: string;
  readonly label: string;
}

export interface ResponsiveTableRow {
  readonly id: string;
  readonly cells: Readonly<Record<string, ReactNode>>;
}

export interface ResponsiveTableProps {
  /** Título de la tabla; se ve y la nombra para lectores de pantalla. */
  readonly caption: string;
  readonly columns: readonly ResponsiveTableColumn[];
  readonly rows: readonly ResponsiveTableRow[];
}

/**
 * Tabla que en una columna estrecha apila cada fila: cada celda muestra su nombre de columna delante (`data-label`),
 * así nada se desborda a 390 px. En ancho normal es una tabla corriente.
 */
export function ResponsiveTable({ caption, columns, rows }: ResponsiveTableProps) {
  return (
    <div className="ds-responsive-table">
      <table className="ds-responsive-table__table">
        <caption className="ds-responsive-table__caption">{caption}</caption>
        <thead>
          <tr>
            {columns.map((column) => (
              <th key={column.key} scope="col">{column.label}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id}>
              {columns.map((column) => (
                <td key={column.key} data-label={column.label}>{row.cells[column.key] ?? null}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
