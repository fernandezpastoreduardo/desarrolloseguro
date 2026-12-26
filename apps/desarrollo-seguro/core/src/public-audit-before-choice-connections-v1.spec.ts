/** Spec `public-audit-v2-before-choice-connections.md`. */
import { describe, expect, it } from "vitest";
import {
  classifyBeforeChoiceConnectionV1,
  isPublicAuditBeforeChoiceConnectionRowV1,
  type PublicAuditBeforeChoiceConnectionRowV1,
} from "./public-audit-before-choice-connections-v1.js";

const row = (change: Partial<PublicAuditBeforeChoiceConnectionRowV1> = {}): PublicAuditBeforeChoiceConnectionRowV1 => ({
  hostname: "collect.example.net", party: "third", method: "GET", resourceType: "image", outcome: "completed",
  identifiers: [], data: [], contentStatus: "none", requests: 1, ...change,
});
const withId = { identifiers: ["user" as const], contentStatus: "decoded" as const };

describe("clasificación de una conexión anterior a la elección", () => {
  it.each(["analytics", "advertising", "tracking"] as const)("tercero con identificador y finalidad %s: hallazgo (a)", (purpose) => {
    expect(classifyBeforeChoiceConnectionV1(row(withId), purpose)).toEqual({ kind: "finding_a" });
  });

  it.each([
    ["sin finalidad demostrada", row(withId), null, "purpose_undetermined"],
    ["host propio con identificador", row({ ...withId, party: "own" }), "analytics", "own_host_identifier"],
    ["cuerpo ilegible", row({ method: "POST", outcome: "blocked", contentStatus: "not_decoded" }), "analytics", "content_not_decoded"],
    ["datos sin identificador", row({ data: ["page_url"], contentStatus: "decoded" }), "analytics", "data_without_identifier"],
    ["ruta propia con datos", row({ party: "own", contentStatus: "decoded" }), null, "data_without_identifier"],
  ] as const)("hecho observado: %s", (_case, value, purpose, reason) => {
    expect(classifyBeforeChoiceConnectionV1(value, purpose)).toEqual({ kind: "observed_fact", reason });
  });

  it("la medición propia o reenviada por el host propio es hallazgo si envía su cookie de medición", () => {
    expect(classifyBeforeChoiceConnectionV1(row({ ...withId, party: "own", measurement: "analytics" }), null))
      .toEqual({ kind: "finding_a" });
  });

  it("sin consulta, cuerpo ni cookie es un recurso sin datos añadidos, sea del servicio que sea", () => {
    expect(classifyBeforeChoiceConnectionV1(row(), "advertising")).toEqual({ kind: "resource_without_added_data" });
  });

  it("toda combinación queda en una de las tres clases", () => {
    for (const party of ["own", "third"] as const) {
      for (const contentStatus of ["none", "decoded", "not_decoded"] as const) {
        for (const identifiers of [[], ["session" as const]]) {
          for (const purpose of [null, "analytics" as const]) {
            expect(["finding_a", "observed_fact", "resource_without_added_data"]).toContain(
              classifyBeforeChoiceConnectionV1(row({ party, contentStatus, identifiers }), purpose).kind);
          }
        }
      }
    }
  });

  it("la fila admite solo categorías cerradas: ni rutas ni valores", () => {
    expect(isPublicAuditBeforeChoiceConnectionRowV1(row(withId))).toBe(true);
    for (const value of [
      { ...row(), url: "https://collect.example.net/x" }, { ...row(), identifiers: ["abc123"] }, { ...row(), data: ["x"] },
      { ...row(), method: "get x" }, { ...row(), requests: 0 }, { ...row(), hostname: "a/b" },
    ]) expect(isPublicAuditBeforeChoiceConnectionRowV1(value)).toBe(false);
  });
});
