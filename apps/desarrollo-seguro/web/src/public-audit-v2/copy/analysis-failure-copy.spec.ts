import { describe, expect, it } from "vitest";
import { PUBLIC_AUDIT_V2_STAGES } from "../public-audit-v2-admission-api.js";
import { ANALYSIS_FAILURE_COPY as COPY } from "./analysis-failure-copy.js";

describe("ANALYSIS_FAILURE_COPY", () => {
  it("usa literalmente los textos de T7-textos.md", () => {
    expect([
      COPY.eyebrow, COPY.title("example.org"), COPY.lead, COPY.routeTitle,
      COPY.status.passed, COPY.status.broken, COPY.status.unreached, COPY.status.unknown,
      COPY.stoppedAt("Visitar la web"), COPY.unknownStageTitle, COPY.result,
      COPY.retry, COPY.retrying, COPY.retryHint("example.org"), COPY.back, COPY.history,
    ]).toEqual([
      "Análisis interrumpido",
      "No hemos podido terminar el análisis de example.org",
      "No has hecho nada mal. El análisis se paró por un problema técnico antes de llegar al final.",
      "Hasta dónde llegó",
      "Superado", "Aquí se paró", "No llegó a hacerse", "Sin información",
      "Se paró en «Visitar la web»",
      "No sabemos en qué paso se paró",
      "De este intento no hay informe ni nota. El resultado no permite determinar la presencia ni la ausencia de un incumplimiento.",
      "Reintentar", "Reintentando…", "Empezará un análisis nuevo de example.org desde el principio.", "Volver", "Consultar historial",
    ]);
  });

  it("explica cada fase y el caso sin fase", () => {
    expect(Object.keys(COPY.explanation).sort()).toEqual([...PUBLIC_AUDIT_V2_STAGES, "unknown"].sort());
    expect(COPY.explanation).toEqual({
      target_resolution: "No conseguimos abrir la web. Puede que no respondiera en ese momento o que el problema fuera nuestro.",
      navigation: "No conseguimos abrir la web. Puede que no respondiera en ese momento o que el problema fuera nuestro.",
      deterministic_checks: "Las mediciones técnicas de la conexión no llegaron a terminar.",
      capture: "Abrimos la web, pero no pudimos terminar de registrar qué carga y con quién se conecta.",
      consent: "No pudimos terminar de comprobar qué pasa con las cookies antes de elegir y después de rechazar.",
      luna_analysis: "Recogimos los datos, pero no pudimos terminar de revisarlos.",
      assembly: "Hicimos las comprobaciones, pero no pudimos preparar o guardar el informe.",
      unknown: "El análisis se interrumpió y no quedó registrado el paso.",
    });
  });
});
