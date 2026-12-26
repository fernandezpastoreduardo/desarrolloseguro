/**
 * Coherencia entre bloques (nodo/AUTO1): informe público real `0f41bd10` de desarrolloseguro.org, guardado tal como lo sirve
 * la API. Los bloques no pueden contradecirse entre sí; los datos publicados no se tocan.
 */
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { PublicAuditReportView } from "../public-audit-report.js";
import saved from "./report-coherence-fixture-0f41bd10.json";
import { showReportView } from "../../test-support/report-view-url.js";

type Report = Parameters<typeof PublicAuditReportView>[0]["report"];

const report = () => structuredClone(saved) as unknown as Record<string, unknown>;
const show = (value: Record<string, unknown> = report()) => render(<PublicAuditReportView report={value as unknown as Report} />).container;
const region = (name: string) => screen.getByRole("region", { name });

describe("coherencia del informe guardado 0f41bd10", () => {
  afterEach(() => { cleanup(); showReportView("summary"); });

  it("se abre y conserva la nota", () => {
    expect(show()).toHaveTextContent("Evaluación global: 100 de 100");
  });

  it("1. con el análisis asistido sin ejecutar no dice que todas las fases se completaron", () => {
    show();
    const coverage = region("Qué pudimos comprobar y qué no");
    expect(coverage).not.toHaveTextContent("Ninguna fase quedó a medias");
    expect(coverage).toHaveTextContent("El análisis asistido no forma parte de esta versión del informe y no afecta a la nota.");
  });

  it("2. con señales sin medir no dice «0 comprobaciones sin medir»", () => {
    expect(show()).not.toHaveTextContent("Comprobaciones sin medir");
  });

  it("3. Transparencia «No aplica» no cuenta comprobaciones ni una declaración que no se ha podido leer", () => {
    show();
    const block = region("Transparencia");
    expect(block).toHaveTextContent("No aplica");
    expect(block).not.toHaveTextContent("comprobaciones aplicables medidas");
    expect(block).not.toHaveTextContent("No hemos podido leer la declaración de socios");
  });

  it("4. sin nada que consentir, las fases posteriores son «No aplica» y no «inconclusive»", () => {
    const block = show().querySelector<HTMLElement>("#connection-security")!;
    expect(block).not.toBeNull();
    expect(block).not.toHaveTextContent("inconclusive");
    expect(block).not.toHaveTextContent("La observación de esta etapa no se completó");
    // Con la comprobación medida al cargar, sus otras fases no se listan.
    expect(block).toHaveTextContent("Que el nombre de la web se localiza (DNS) · medido");
    expect(block).not.toHaveTextContent("Tras aceptar");
    expect(block).not.toHaveTextContent("outcome:");
  });

  it("4 bis. una comprobación sin medir al cargar lista sus fases posteriores como «No aplica»", () => {
    const value = report() as { deterministicMeasurements: { observations: Array<Record<string, unknown>> } } & Record<string, unknown>;
    const rows = value.deterministicMeasurements.observations.filter((item) => item.controlId === "DS-DNS-01");
    const initial = rows.find((item) => item.phase === "before_consent")!;
    // La carga inicial queda como una fila sin medir real del mismo informe, con su misma fase y referencia.
    Object.assign(initial, { ...rows.find((item) => item.status === "unknown"), phase: "before_consent", observationRef: initial.observationRef });
    const block = show(value).querySelector<HTMLElement>("#connection-security")!;
    expect(block.textContent!.match(/Que el nombre de la web se localiza \(DNS\) · No aplica/gu)).toHaveLength(3);
  });

  it("5. con un aviso visible sin opciones no dice que no hay mecanismos", () => {
    showReportView("cookies");
    const container = show();
    expect(container).toHaveTextContent("sin botones para elegir");
    expect(container).not.toHaveTextContent("ni mecanismos destinados a gestionarlo");
    expect(container).toHaveTextContent("Se detectaron indicios de un aviso; no se localizaron opciones para elegir.");
  });

  it("5 bis. sin aviso visible se mantiene el literal del dictamen 16", () => {
    showReportView("cookies");
    const value = report();
    delete value.consentNotice;
    expect(show(value)).toHaveTextContent("ni mecanismos destinados a gestionarlo");
  });

  it("6. el límite de aceptar y retirar dice qué fases son", () => {
    show();
    const coverage = region("Qué pudimos comprobar y qué no");
    expect(coverage).toHaveTextContent("Alcance: Tras aceptar y Tras retirar el consentimiento.");
    expect(within(coverage).queryByText("Alcance: Toda la auditoría.")).toBeNull();
  });
});
