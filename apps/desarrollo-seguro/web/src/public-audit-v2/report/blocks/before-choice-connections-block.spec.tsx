import { describe, expect, it } from "vitest";
import * as copy from "../../copy/before-choice-connections-copy.js";
import type { PublicAuditReport } from "../report-block.js";
import { selectBeforeChoiceConnections } from "./before-choice-connections-block.js";

const row = (hostname: string, providerId: string | null, purpose: string | null, identifiers: string[]) => ({
  hostname, party: "third", method: "POST", resourceType: "ping", outcome: "blocked", identifiers, data: ["page_url"],
  contentStatus: "decoded", requests: 1, providerId, provider: providerId === null ? null : "Google Analytics", purpose,
});
const report = (loads: unknown[]) => ({
  policyVersion: "public-audit-published-report-v2", score: {}, beforeChoiceConnections: { version: 1, loads },
}) as unknown as PublicAuditReport;

describe("bloque de comunicaciones anteriores a la elección", () => {
  it("redacta el intento bloqueado con su literal y pliega lo que no es hallazgo", () => {
    const model = selectBeforeChoiceConnections(report([{ stored: [], rows: [
      row("www.google-analytics.com", "google-analytics", "analytics", ["user"]),
      row("x.example.net", null, null, ["user"]),
    ] }]));

    expect(model?.findings).toEqual([copy.blockedAttempt("Google Analytics",
      "un identificador de usuario y la dirección de la página")]);
    expect(model?.observed).toEqual([`x.example.net: ${copy.OBSERVED.purpose_undetermined}`]);
    expect(model?.unstored).toBe(false);
  });

  it("reCAPTCHA sin nada que proteger usa el texto de la corrección, con o sin cookie", () => {
    const model = selectBeforeChoiceConnections(report([{ rows: [], stored: [],
      recaptcha: { persistentCookie: false, protectedAction: "absent" } }]));

    expect(model?.findings).toEqual([
      "Antes de cualquier interacción, se cargó reCAPTCHA. En la vista analizada no había ningún formulario ni acción que requiriera esa protección.",
    ]);
  });

  it("un informe anterior no lleva el bloque", () => {
    expect(selectBeforeChoiceConnections({ policyVersion: "public-audit-published-report-v2" } as PublicAuditReport)).toBeNull();
  });
});
