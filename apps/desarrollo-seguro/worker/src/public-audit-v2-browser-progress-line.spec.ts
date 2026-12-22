import { describe, expect, it } from "vitest";
import { PublicAuditV2BrowserContractError } from "./public-audit-v2-browser-run-contract.js";
import {
  isPublicAuditV2BrowserProgressLine,
  parsePublicAuditV2BrowserProgressLine,
  serializePublicAuditV2BrowserProgressLine,
} from "./public-audit-v2-browser-progress-line.js";

const REQUEST_ID = "123e4567-e89b-42d3-a456-426614174010";

describe("progreso en curso de la observación con navegador (E-2)", () => {
  it("serializa una línea con la forma exacta y la lee de vuelta", () => {
    const line = serializePublicAuditV2BrowserProgressLine(REQUEST_ID, { stage: "capture", code: "completed" });

    expect(line.endsWith("\n")).toBe(true);
    expect(JSON.parse(line)).toEqual({ protocolVersion: 1, requestId: REQUEST_ID, progress: { stage: "capture", code: "completed" } });
    expect(isPublicAuditV2BrowserProgressLine(line)).toBe(true);
    expect(parsePublicAuditV2BrowserProgressLine(line, REQUEST_ID)).toEqual({ stage: "capture", code: "completed" });
  });

  it("distingue la línea de progreso de la respuesta final, que nunca lleva la clave progress", () => {
    expect(isPublicAuditV2BrowserProgressLine(`{"protocolVersion":1,"requestId":"${REQUEST_ID}","observation":{}}`)).toBe(false);
    expect(isPublicAuditV2BrowserProgressLine(`{"protocolVersion":1,"failure":{"codes":["runtime_failed"]}}`)).toBe(false);
    expect(isPublicAuditV2BrowserProgressLine("no es json")).toBe(false);
    expect(isPublicAuditV2BrowserProgressLine("[1,2]")).toBe(false);
  });

  it.each([
    ["una fase fuera del vocabulario de navegador", { stage: "navigation", code: "started" }],
    ["un código no permitido en la etapa de consentimiento", { stage: "consent", code: "completed" }],
    ["un valor desconocido", { stage: "capture", code: "started" }],
  ])("rechaza %s con un error de contrato sin contenido", (_label, progress) => {
    const line = `${JSON.stringify({ protocolVersion: 1, requestId: REQUEST_ID, progress })}\n`;

    expect(() => parsePublicAuditV2BrowserProgressLine(line, REQUEST_ID)).toThrow(PublicAuditV2BrowserContractError);
  });

  it("rechaza una línea de otra petición, una versión distinta o campos extra", () => {
    const other = serializePublicAuditV2BrowserProgressLine("123e4567-e89b-42d3-a456-426614174099", { stage: "capture", code: "completed" });
    const extra = `${JSON.stringify({ protocolVersion: 1, requestId: REQUEST_ID, progress: { stage: "capture", code: "completed" }, url: "x" })}\n`;
    const version = `${JSON.stringify({ protocolVersion: 2, requestId: REQUEST_ID, progress: { stage: "capture", code: "completed" } })}\n`;

    expect(() => parsePublicAuditV2BrowserProgressLine(other, REQUEST_ID)).toThrow(PublicAuditV2BrowserContractError);
    expect(() => parsePublicAuditV2BrowserProgressLine(extra, REQUEST_ID)).toThrow(PublicAuditV2BrowserContractError);
    expect(() => parsePublicAuditV2BrowserProgressLine(version, REQUEST_ID)).toThrow(PublicAuditV2BrowserContractError);
  });
});
