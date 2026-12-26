import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { PublicAuditReportView } from "../public-audit-report.js";
import {
  reportAsSeenInProduction,
  reportWithScoreV3NotEvaluated,
  reportWithStorageBeforeAndAfterReject,
} from "./production-report-fixtures.js";
import { reportWithScoreV3 } from "./verdict-score-v3-fixtures.js";
import { showReportView } from "../../test-support/report-view-url.js";

const show = (report: Parameters<typeof PublicAuditReportView>[0]["report"]) => render(<PublicAuditReportView report={report} />).container;
const region = (name: string) => screen.getByRole("region", { name });
const LUNA = "El análisis asistido no forma parte de esta versión del informe y no afecta a la nota.";
const TWO_FACTS = "Se han observado dos hechos diferenciados: determinadas tecnologías se instalaron o transmitieron antes de la elección y seguían presentes en el navegador después de seleccionar «Rechazar». La metodología evalúa ambos hechos por separado.";

describe("textos de informes reales (LOTE4B)", () => {
  afterEach(() => { cleanup(); showReportView("summary"); });

  it("aceptar y retirar, no ejecutados por diseño, no se presentan como fallo de esta vez", () => {
    showReportView("cookies");
    const container = show(reportAsSeenInProduction());
    // Una sola línea en lugar de dos tarjetas «No medido»; no son un fallo de esta vez.
    for (const phase of ["accepted", "withdrawn"]) expect(container.querySelector(`.ds-consent-journey__phase[data-phase="${phase}"]`)).toBeNull();
    const line = container.querySelector<HTMLElement>(".ds-consent-journey__not-run")!;
    expect(line).toHaveTextContent("Las fases «Tras aceptar» y «Tras retirar el consentimiento» no forman parte de esta versión del informe y no afectan a la nota.");
    expect(line).not.toHaveTextContent("esta vez");
    expect(container).not.toHaveTextContent("Probamos la web en cuatro momentos");
  });

  it("un solo criterio de observación esencial arriba y en Cobertura", () => {
    const container = show(reportAsSeenInProduction());
    expect(container).not.toHaveTextContent("Algunas observaciones esenciales no pudieron completarse");
    expect(container).toHaveTextContent("Se completaron las observaciones esenciales incluidas en esta auditoría.");
    expect(region("Qué pudimos comprobar y qué no")).toHaveTextContent("Observaciones esenciales completas");
  });

  it("sin terceros con la captura observada: lo dice, no «No evaluable»", () => {
    showReportView("conexiones");
    show(reportAsSeenInProduction());
    const block = region("Datos y destinatarios");
    expect(block).toHaveTextContent("No se observaron conexiones a terceros.");
    expect(block).not.toHaveTextContent("No evaluable");
    expect(block).not.toHaveTextContent("No hay cobertura suficiente");
  });

  it("el análisis asistido omitido es un límite, no algo sin medir", () => {
    show(reportAsSeenInProduction());
    const coverage = region("Qué pudimos comprobar y qué no");
    // Sin nada a medias no hay columna «No medido o incompleto» (antes decía a la vez «incompleto» y «todas las fases se completaron»).
    expect(within(coverage).queryByRole("heading", { name: "No medido o incompleto" })).toBeNull();
    // AUTO1: con una fase «No ejecutada» en la cronología no se afirma que todas se completaron.
    expect(coverage).not.toHaveTextContent("Ninguna fase quedó a medias");
    expect(coverage).toHaveTextContent(LUNA);
    expect(coverage).not.toHaveTextContent("Hay pasos que todavía no se han podido observar");
  });

  it("no pinta «0 controles con observaciones públicas»", () => {
    const container = show(reportAsSeenInProduction());
    expect(container).not.toHaveTextContent("0 controles con observaciones públicas");
  });

  it("nota V3 sin cifra ni dimensiones: «No evaluada», no «Próximamente»", () => {
    const container = show(reportWithScoreV3NotEvaluated());
    const states = [...container.querySelectorAll(".ds-dimension-summary__state")].map((node) => node.textContent);
    expect(states).toEqual(["No evaluada", "No evaluada", "No evaluada", "Próximamente", "Previsto", "Previsto"]);
  });

  it("«Metodología anterior» no aparece en un informe con nota V3", () => {
    expect(show(reportWithScoreV3({ score: 90 }))).not.toHaveTextContent("Metodología anterior");
  });

  it("antes de preguntar y tras el rechazo: dos hallazgos y una explicación llana", () => {
    const container = show(reportWithStorageBeforeAndAfterReject());
    expect(container.querySelector(".ds-dimension-summary")).toHaveTextContent(TWO_FACTS);
    expect(region("Cómo se hizo")).toHaveTextContent(TWO_FACTS);
  });

  it("con un solo hecho no hay explicación de dos hechos", () => {
    expect(show(reportAsSeenInProduction())).not.toHaveTextContent(TWO_FACTS);
  });
});
