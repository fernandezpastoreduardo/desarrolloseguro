import { describe, expect, it } from "vitest";
import { formatDuration, formatLayoutShift, formatTransfer } from "./performance-format.js";

describe("formatDuration", () => {
  it("usa ms por debajo de 1000 ms, redondeado", () => {
    expect(formatDuration(0)).toEqual({ value: "0", unit: "ms" });
    expect(formatDuration(310)).toEqual({ value: "310", unit: "ms" });
    expect(formatDuration(999.4)).toEqual({ value: "999", unit: "ms" });
  });

  it("usa segundos con una cifra decimal y coma desde 1 s", () => {
    expect(formatDuration(1000)).toEqual({ value: "1,0", unit: "s" });
    expect(formatDuration(2140)).toEqual({ value: "2,1", unit: "s" });
    expect(formatDuration(12_345)).toEqual({ value: "12,3", unit: "s" });
  });

  it("no muestra «1000 ms»: un valor que redondea a 1000 pasa a segundos", () => {
    expect(formatDuration(999.6)).toEqual({ value: "1,0", unit: "s" });
  });

  it("no agrupa miles en un valor largo", () => {
    expect(formatDuration(1_234_500)).toEqual({ value: "1234,5", unit: "s" });
  });
});

describe("formatTransfer", () => {
  it("expresa los bytes en MB (1 MB = 1 000 000 bytes) con un decimal", () => {
    expect(formatTransfer(1_834_221)).toEqual({ value: "1,8", unit: "MB" });
    expect(formatTransfer(12_500_000)).toEqual({ value: "12,5", unit: "MB" });
  });

  it("usa dos decimales por debajo de 1 MB para no mostrar «0,0 MB»", () => {
    expect(formatTransfer(40_000)).toEqual({ value: "0,04", unit: "MB" });
    expect(formatTransfer(0)).toEqual({ value: "0,00", unit: "MB" });
  });
});

describe("formatLayoutShift", () => {
  it("no lleva unidad y usa coma decimal", () => {
    expect(formatLayoutShift(0.08)).toEqual({ value: "0,08", unit: "" });
    expect(formatLayoutShift(0)).toEqual({ value: "0,00", unit: "" });
  });

  it("enseña un tercer decimal si hace falta para no redondear a cero", () => {
    expect(formatLayoutShift(0.004)).toEqual({ value: "0,004", unit: "" });
    expect(formatLayoutShift(1.5)).toEqual({ value: "1,50", unit: "" });
  });
});
