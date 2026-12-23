import { describe, expect, it } from "vitest";
import { measurementObservedAt } from "./public-audit-report-measurement-date.js";

type Row = { evidenceRef: string; observedAt?: unknown };

describe("measurementObservedAt", () => {
  it("devuelve la fecha más temprana de las filas referenciadas, con independencia del orden", () => {
    const evidence: Row[] = [
      { evidenceRef: "e1", observedAt: "2026-12-03T10:00:00.000Z" },
      { evidenceRef: "e2", observedAt: "2026-12-01T08:30:00.000Z" },
      { evidenceRef: "e3", observedAt: "2026-12-02T09:00:00.000Z" },
    ];
    expect(measurementObservedAt(evidence, ["e1", "e2", "e3"])).toBe("2026-12-01T08:30:00.000Z");
    expect(measurementObservedAt([...evidence].reverse(), ["e3", "e1", "e2"])).toBe("2026-12-01T08:30:00.000Z");
  });

  it("ignora filas con evidenceRef no referenciado aunque tengan una fecha anterior", () => {
    const evidence: Row[] = [
      { evidenceRef: "ajena", observedAt: "2026-01-01T00:00:00.000Z" },
      { evidenceRef: "e1", observedAt: "2026-12-05T12:00:00.000Z" },
    ];
    expect(measurementObservedAt(evidence, ["e1"])).toBe("2026-12-05T12:00:00.000Z");
  });

  it("devuelve la cadena original sin normalizarla", () => {
    const evidence: Row[] = [{ evidenceRef: "e1", observedAt: "2026-12-05T14:00:00+02:00" }];
    expect(measurementObservedAt(evidence, ["e1"])).toBe("2026-12-05T14:00:00+02:00");
  });

  it("compara instantes reales y no cadenas: 12:30+02:00 (10:30Z) es anterior a 11:00Z aunque el texto sea mayor", () => {
    const evidence: Row[] = [
      { evidenceRef: "e1", observedAt: "2026-12-05T12:00:00.000Z" },
      { evidenceRef: "e2", observedAt: "2026-12-05T11:00:00.000+00:00" },
      { evidenceRef: "e3", observedAt: "2026-12-05T12:30:00+02:00" },
    ];
    expect(measurementObservedAt(evidence, ["e1", "e2", "e3"])).toBe("2026-12-05T12:30:00+02:00");
  });

  it("no cuenta las filas con fecha inválida y usa las válidas que haya", () => {
    const evidence: Row[] = [
      { evidenceRef: "e1", observedAt: "no-es-una-fecha" },
      { evidenceRef: "e2", observedAt: "" },
      { evidenceRef: "e3", observedAt: "2026-12-04T06:00:00.000Z" },
    ];
    expect(measurementObservedAt(evidence, ["e1", "e2", "e3"])).toBe("2026-12-04T06:00:00.000Z");
  });

  it("ignora observedAt que no sea texto (número, null o ausente)", () => {
    const evidence: Row[] = [
      { evidenceRef: "e1", observedAt: 1765000000000 },
      { evidenceRef: "e2", observedAt: null },
      { evidenceRef: "e3" },
      { evidenceRef: "e4", observedAt: "2026-12-06T00:00:00.000Z" },
    ];
    expect(measurementObservedAt(evidence, ["e1", "e2", "e3", "e4"])).toBe("2026-12-06T00:00:00.000Z");
  });

  it("devuelve null si ninguna fila citada tiene fecha válida y no inventa una", () => {
    const evidence: Row[] = [
      { evidenceRef: "e1", observedAt: "basura" },
      { evidenceRef: "e2" },
    ];
    expect(measurementObservedAt(evidence, ["e1", "e2"])).toBeNull();
  });

  it("devuelve null si ninguna referencia coincide con las filas", () => {
    const evidence: Row[] = [{ evidenceRef: "e1", observedAt: "2026-12-01T00:00:00.000Z" }];
    expect(measurementObservedAt(evidence, ["e9"])).toBeNull();
  });

  it("devuelve null sin evidencias o sin referencias", () => {
    expect(measurementObservedAt(undefined, ["e1"])).toBeNull();
    expect(measurementObservedAt([], ["e1"])).toBeNull();
    const evidence: Row[] = [{ evidenceRef: "e1", observedAt: "2026-12-01T00:00:00.000Z" }];
    expect(measurementObservedAt(evidence, [])).toBeNull();
  });

  it("tolera referencias repetidas sin alterar el resultado", () => {
    const evidence: Row[] = [
      { evidenceRef: "e1", observedAt: "2026-12-02T00:00:00.000Z" },
      { evidenceRef: "e2", observedAt: "2026-12-07T00:00:00.000Z" },
    ];
    expect(measurementObservedAt(evidence, ["e2", "e1", "e1", "e2"])).toBe("2026-12-02T00:00:00.000Z");
  });
});
