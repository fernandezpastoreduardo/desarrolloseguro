import { describe, expect, it } from "vitest";
import { buildDidomiEvidenceRecord, type DidomiEvidenceInput } from "./privacy-didomi-evidence.js";

const complete: DidomiEvidenceInput = {
  url: "https://consent.ejemplo.es/sdk/loader.js",
  initiator: "https://www.ejemplo.es/",
  responseStatus: 200,
  configPresent: true,
  capturedAt: "2026-12-23T22:15:00.000Z",
};

describe("buildDidomiEvidenceRecord", () => {
  it("conserva todos los campos obligatorios", () => {
    const result = buildDidomiEvidenceRecord(complete);
    expect(result).toEqual({ ok: true, record: complete });
  });

  it.each(["url", "initiator", "capturedAt"] as const)("rechaza un %s vacío con su código", (field) => {
    const result = buildDidomiEvidenceRecord({ ...complete, [field]: "   " });
    expect(result).toEqual({ ok: false, code: `missing_field:${field}` });
  });

  it("rechaza un responseStatus ausente sin usar valor por defecto", () => {
    expect(buildDidomiEvidenceRecord({ ...complete, responseStatus: undefined })).toEqual({
      ok: false,
      code: "missing_field:responseStatus",
    });
  });

  it("rechaza configPresent que no es booleano", () => {
    expect(buildDidomiEvidenceRecord({ ...complete, configPresent: undefined })).toEqual({
      ok: false,
      code: "missing_field:configPresent",
    });
  });

  it("rechaza un código HTTP fuera de rango", () => {
    expect(buildDidomiEvidenceRecord({ ...complete, responseStatus: 42 })).toEqual({
      ok: false,
      code: "invalid_response_status",
    });
    expect(buildDidomiEvidenceRecord({ ...complete, responseStatus: 200.5 })).toEqual({
      ok: false,
      code: "invalid_response_status",
    });
  });

  it("rechaza una fecha no válida", () => {
    expect(buildDidomiEvidenceRecord({ ...complete, capturedAt: "ayer" })).toEqual({
      ok: false,
      code: "invalid_captured_at",
    });
  });

  it.each([
    "23 Dec 2026 22:15:00 GMT",
    "Wed, 23 Dec 2026 22:15:00 GMT",
    "2026/12/23 22:15",
    "2026-12-23",
    "2026-12-23T22:15:00",
  ])("rechaza %s porque no es ISO 8601 con desfase", (capturedAt) => {
    const result = buildDidomiEvidenceRecord({ ...complete, capturedAt });
    expect(result.ok).toBe(false);
  });

  it.each(["2026-12-23T22:15:00Z", "2026-12-23T22:15:00.123+01:00", "2026-12-23T22:15Z"])(
    "acepta %s como ISO 8601",
    (capturedAt) => {
      expect(buildDidomiEvidenceRecord({ ...complete, capturedAt }).ok).toBe(true);
    },
  );
});
