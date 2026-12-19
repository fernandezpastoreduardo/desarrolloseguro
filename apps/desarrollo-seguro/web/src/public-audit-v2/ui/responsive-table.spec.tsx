import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { ResponsiveTable } from "./responsive-table.js";

afterEach(cleanup);

const columns = [
  { key: "type", label: "Tipo" },
  { key: "phase", label: "Fase" },
  { key: "dest", label: "Destino" },
];

describe("ResponsiveTable", () => {
  it("es una tabla con título y cabeceras de columna", () => {
    render(<ResponsiveTable caption="Conexiones observadas" columns={columns} rows={[]} />);
    expect(screen.getByRole("table", { name: "Conexiones observadas" })).toBeInTheDocument();
    expect(screen.getAllByRole("columnheader").map((h) => h.textContent)).toEqual(["Tipo", "Fase", "Destino"]);
  });

  it("pinta una fila por dato y deja en blanco las celdas sin valor", () => {
    render(
      <ResponsiveTable
        caption="Conexiones"
        columns={columns}
        rows={[
          { id: "a", cells: { type: "Petición", phase: "Antes de elegir", dest: "analitica-1.example" } },
          { id: "b", cells: { type: "Cookie", phase: "Tras rechazar" } },
        ]}
      />,
    );
    const body = screen.getAllByRole("rowgroup")[1] as HTMLElement;
    const rows = within(body).getAllByRole("row");
    expect(rows).toHaveLength(2);
    expect(within(rows[0] as HTMLElement).getByText("analitica-1.example")).toBeInTheDocument();
    expect((rows[1] as HTMLElement).querySelectorAll("td")[2]?.textContent).toBe("");
  });

  it("cada celda lleva el nombre de su columna para el apilado móvil", () => {
    const { container } = render(
      <ResponsiveTable caption="C" columns={columns} rows={[{ id: "a", cells: { type: "x", phase: "y", dest: "z" } }]} />,
    );
    const labels = [...container.querySelectorAll("td")].map((td) => td.getAttribute("data-label"));
    expect(labels).toEqual(["Tipo", "Fase", "Destino"]);
  });
});
