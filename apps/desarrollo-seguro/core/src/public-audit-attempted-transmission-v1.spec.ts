/** «Se acreditó la transmisión» solo si la petición se completó; si el análisis la bloqueó, «intentó transmitir». */
import { describe, expect, it } from "vitest";
import {
  isPublicAuditAttemptedOnlyFindingV1,
  resolvePublicAuditFindingCopyV1,
} from "./public-audit-published-copy-v1.js";
import { parsePublicAuditIdentifierTransmissionV1 } from "./public-audit-identifier-transmission-v1.js";

const finding = (findingCode: string) => ({ findingCode, evidenceRefs: ["ev-1"] });
const sent = (attempted?: true) => [{ evidenceRef: "ev-1", type: "identifier_transmission", ...(attempted ? { attempted } : {}) }];
const requested = (outcome: string) => [{ evidenceRef: "ev-1", type: "third_party_request", outcome }];
const text = (code: string, evidence: Parameters<typeof isPublicAuditAttemptedOnlyFindingV1>[1]) =>
  resolvePublicAuditFindingCopyV1(code, undefined, isPublicAuditAttemptedOnlyFindingV1(finding(code), evidence)).description;

describe("identificador tras rechazar: completado o intentado", () => {
  it("petición completada: se acreditó la transmisión", () => {
    const description = text("tracking_identifier_after_reject", sent());
    expect(description).toContain("la transmisión de un identificador");
    expect(description).not.toContain("intentó");
  });

  it("envío bloqueado: intentó transmitir, sin afirmar la transmisión", () => {
    const description = text("tracking_identifier_after_reject", sent(true));
    expect(description).toContain("la web intentó transmitir un identificador");
    expect(description).toContain("El análisis bloqueó el envío antes de su entrega.");
    expect(description).not.toContain("la transmisión de un identificador");
  });

  it("parámetros en la URL: bloqueadas dicen «intentó transmitir» y completadas no", () => {
    expect(text("tracking_identifier_request_after_reject", requested("blocked"))).toContain("la web intentó transmitir");
    expect(text("tracking_identifier_request_after_reject", requested("completed"))).not.toContain("intentó");
  });

  it("la medición admite la marca de intento solo como «true»", () => {
    const measured = (provider: object) => () => parsePublicAuditIdentifierTransmissionV1(
      { status: "measured", completedProofs: ["stored"], providers: [provider] });
    const provider = { providerId: "example", proof: "stored" };
    expect(measured({ ...provider, attempted: true })().providers).toEqual([{ ...provider, attempted: true }]);
    expect(measured({ ...provider, attempted: false })).toThrow("public_audit_identifier_transmission_invalid");
  });
});
