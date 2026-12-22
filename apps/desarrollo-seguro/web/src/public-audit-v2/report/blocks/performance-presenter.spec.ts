import { describe, expect, it } from "vitest";
import { parsePublicAuditReportResponse } from "../public-audit-report-parser.js";
import { publicAuditReportFixture, publicAuditReportV2Fixture } from "../public-audit-report-test-fixture.js";
import { PERFORMANCE_CASES, measuredPerformance, notMeasuredPerformance } from "./performance-fixtures.js";
import { reportWithPerformance } from "./performance-report-fixture.js";
import { PERFORMANCE_BLOCK_ORDER, selectPerformance } from "./performance-presenter.js";

const select = (rows: ReturnType<(typeof PERFORMANCE_CASES)[keyof typeof PERFORMANCE_CASES]>) => {
  const model = selectPerformance(reportWithPerformance(rows));
  if (model === null) throw new Error("model_expected");
  return model;
};

describe("selectPerformance", () => {
  it("el bloque propone el orden 100 de la spec §6.2", () => {
    expect(PERFORMANCE_BLOCK_ORDER).toBe(100);
  });

  it("devuelve null sin performanceMeasurements (ausente no es «no medido»), también en V1 y con lista vacía", () => {
    expect(selectPerformance(publicAuditReportV2Fixture())).toBeNull();
    expect(selectPerformance(parsePublicAuditReportResponse(publicAuditReportFixture()))).toBeNull();
    expect(selectPerformance(reportWithPerformance([]))).toBeNull();
  });

  it("con los dos perfiles medidos: estado Medido, comparativa y seis cifras por perfil con unidad", () => {
    const model = select(PERFORMANCE_CASES.both());
    expect(model.state).toBe("measured");
    expect(model.comparison).not.toBeNull();
    expect(model.profiles.map((profile) => profile.profile)).toEqual(["mobile", "desktop"]);
    const mobile = model.profiles[0]!;
    expect(mobile.state).toBe("measured");
    expect(mobile.cause).toBeNull();
    expect(mobile.tiles.map((tile) => tile.key)).toEqual(["fcpMs", "lcpMs", "cls", "tbtMs", "ttfbMs", "transferBytes"]);
    expect(mobile.tiles.map((tile) => (tile.state === "measured" ? `${tile.value}${tile.unit}` : "—"))).toEqual([
      "2,1s", "3,4s", "0,08", "310ms", "640ms", "1,8MB",
    ]);
    expect(model.profiles[1]!.tiles.find((tile) => tile.key === "tbtMs")).toMatchObject({ value: "0", unit: "ms" });
  });

  it("con un solo perfil medido: Incompleto, sin comparativa y con la causa del que falta", () => {
    const budget = select(PERFORMANCE_CASES.budget());
    expect(budget.state).toBe("incomplete");
    expect(budget.comparison).toBeNull();
    expect(budget.profiles[1]).toMatchObject({ state: "not-measured", cause: expect.stringContaining("tiempo previsto") });
    const failed = select(PERFORMANCE_CASES.failed());
    expect(failed.state).toBe("incomplete");
    expect(failed.profiles[0]).toMatchObject({ state: "not-measured", cause: expect.stringContaining("No se pudo completar") });
  });

  it("sin ningún perfil medido: No medido, sin comparativa y sin cifras", () => {
    const model = select(PERFORMANCE_CASES.none());
    expect(model.state).toBe("not-measured");
    expect(model.comparison).toBeNull();
    for (const profile of model.profiles) {
      expect(profile.tiles.every((tile) => tile.state === "not-measured")).toBe(true);
      expect(profile.cause).not.toBeNull();
    }
  });

  it("una métrica null en un perfil medido se queda sin cifra y no se inventa valor", () => {
    const row = measuredPerformance("mobile");
    const withNull = { ...row, metrics: { ...row.metrics, tbtMs: null } } as unknown as typeof row;
    const model = select([withNull, measuredPerformance("desktop")]);
    expect(model.profiles[0]!.tiles.find((tile) => tile.key === "tbtMs")).toEqual(expect.objectContaining({ state: "not-measured" }));
    expect(model.profiles[0]!.tiles.find((tile) => tile.key === "fcpMs")).toEqual(expect.objectContaining({ state: "measured" }));
    expect(model.comparison!.map((row) => row.key)).not.toContain("tbtMs");
  });

  it("rotula la limitación de cada perfil", () => {
    const model = select(PERFORMANCE_CASES.both());
    expect(model.profiles[0]!.throttling).toBe("Perfil móvil con condiciones simuladas de conexión y procesamiento.");
    expect(model.profiles[1]!.throttling).toBe("Sin limitaciones adicionales de conexión ni de procesamiento aplicadas por la prueba.");
  });

  it("en cada métrica móvil y escritorio comparten escala, con origen en cero y sin mínimo artificial", () => {
    const model = select(PERFORMANCE_CASES.both());
    const fcp = model.comparison!.find((row) => row.key === "fcpMs")!;
    expect(fcp.bars.map((bar) => bar.percent)).toEqual([100, 40.7]);
    expect(fcp.bars.map((bar) => bar.text)).toEqual(["2,1 s", "870 ms"]);
    const tbt = model.comparison!.find((row) => row.key === "tbtMs")!;
    expect(tbt.bars.map((bar) => bar.percent)).toEqual([100, 0]);
    const tiny = select([measuredPerformance("mobile", { tbtMs: 100_000 }), measuredPerformance("desktop", { tbtMs: 1 })]);
    expect(tiny.comparison!.find((row) => row.key === "tbtMs")!.bars.map((bar) => bar.percent)).toEqual([100, 0]);
  });

  it("si todos los valores de una fila son 0, las barras quedan en 0 sin dividir por cero", () => {
    const model = select([measuredPerformance("mobile", { tbtMs: 0 }), measuredPerformance("desktop", { tbtMs: 0 })]);
    expect(model.comparison!.find((row) => row.key === "tbtMs")!.bars.map((bar) => bar.percent)).toEqual([0, 0]);
  });

  it("sin ninguna fila con valores en la comparativa, esta no existe (ni título ni nota)", () => {
    const row = (profile: "mobile" | "desktop") => {
      const measured = measuredPerformance(profile);
      return { ...measured, metrics: { fcpMs: null, lcpMs: null, tbtMs: null, cls: null, ttfbMs: null, transferBytes: null } } as unknown as typeof measured;
    };
    expect(select([row("mobile"), row("desktop")]).comparison).toBeNull();
  });

  it("el detalle técnico lleva los valores numéricos, la puntuación con su texto, la versión, la fecha y la evidencia, con rótulos en español", () => {
    const model = select(PERFORMANCE_CASES.budget());
    expect(model.technical.profiles).toEqual(["mobile", "desktop"]);
    const row = (label: string) => model.technical.rows.find((candidate) => candidate.label === label)!;
    expect(row("Primer contenido (FCP)").values).toEqual(["2140", "Sin dato"]);
    expect(row("Puntuación técnica de rendimiento del perfil (0–100)")).toMatchObject({
      values: ["72", "Sin dato"],
      note: "Esta puntuación corresponde a la medición técnica de rendimiento del perfil y no equivale a la Evaluación global de DesarrolloSeguro.",
    });
    expect(row("Peso transferido").values).toEqual(["1834221", "Sin dato"]);
    expect(row("Versión del cálculo de la puntuación").values).toEqual(["scan-performance-v1", "scan-performance-v1"]);
    expect(row("Estado de la medición").values).toEqual(["Medido", "No medido"]);
    expect(row("Observado el (UTC)").values[0]).toBe("2026-12-22T10:43:11.000Z");
    expect(row("Referencia de la evidencia").values[1]).toBe(notMeasuredPerformance("desktop", "not_measured_budget").evidenceRef);
    expect(model.technical.rows.filter((candidate) => candidate.note !== null)).toHaveLength(1);
  });
});
