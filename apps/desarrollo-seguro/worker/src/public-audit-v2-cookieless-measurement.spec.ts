import type { Page, Request } from "playwright";
import { CookielessAuxBudget } from "./public-audit-v2-cookieless-aux-budget.js";
import { describe, expect, it } from "vitest";
import {
  CookielessIdentifierMeasurement,
  type PublicAuditV2CookielessDiagnostic,
} from "./public-audit-v2-cookieless-measurement.js";
import { MAX_STORED_VALUES, MAX_STORED_VALUE_CHARS, selectStoredIdentifierValues } from "./public-audit-v2-cookieless-stored-values.js";
import { createDefaultPublicAuditTrackerCatalogV2 } from "./public-audit-v2-tracker-recognition-annotator.js";
import type { PublicAuditV2BrowserThirdPartyRequest } from "./public-audit-v2-browser-observation-types.js";

/*
 * Medición sin cookies: lo que no depende de una recarga real (fallo de huellas en la primera carga, lectura de valores
 * almacenados y límites de la selección). La prueba «almacenado» con recarga y su criterio temporal están en
 * public-audit-v2-cookieless-repeat.spec.ts.
 */

const CATALOG = createDefaultPublicAuditTrackerCatalogV2();
const STORED_ID = "ds-stored-id-12345";

describe("CookielessIdentifierMeasurement", () => {
  it("reports both proofs as failed, with a closed diagnostic and no value, when a first-load request cannot be fingerprinted", async () => {
    const diagnostics: PublicAuditV2CookielessDiagnostic[] = [];
    const measurement = new CookielessIdentifierMeasurement({ catalog: CATALOG, writeDiagnostic: (value) => diagnostics.push(value) });
    const broken = { url: () => { throw new Error(`boom ${STORED_ID}`); } } as unknown as Request;
    const entry: PublicAuditV2BrowserThirdPartyRequest = {
      hostname: "www.google-analytics.com",
      resourceType: "image",
      statusCode: null,
      outcome: "completed",
      hasIdentifierParam: true,
    };
    measurement.recordTrackedRequest(broken, entry);

    let touched = false;
    const page = {
      url: () => {
        touched = true;
        return "https://scan-fixture.example.net/";
      },
    } as unknown as Page;
    const proofs = await measurement.measureProofs({
      page,
      requestedHostname: "scan-fixture.example.net",
      entries: [entry],
      readStoredValues: async () => [STORED_ID],
      openCleanContext: async () => {
        throw new Error("must not open");
      },
      signal: new AbortController().signal,
      quietWindowMs: 5,
      budget: new CookielessAuxBudget(),
      quietMaxWaitMs: 1_000,
    });

    expect(proofs).toEqual({ stored: { status: "failed" }, repeat: { status: "failed" } });
    expect(touched).toBe(false);
    expect(diagnostics).toEqual([{ type: "public_audit_v2_cookieless_identifier", stage: "request_fingerprint", causeCode: "fingerprint_failed" }]);
    expect(JSON.stringify({ proofs, diagnostics })).not.toContain(STORED_ID);
  });
});

describe("selectStoredIdentifierValues", () => {
  it("keeps values of at least eight characters and at most the character cap, in source order", () => {
    const long = "x".repeat(MAX_STORED_VALUE_CHARS);
    const tooLong = "y".repeat(MAX_STORED_VALUE_CHARS + 1);

    expect(selectStoredIdentifierValues([["short", "eightchr", tooLong], [long, "   "]])).toEqual(["eightchr", long]);
  });

  it("limits the total to the maximum number of values, dropping the last sources first", () => {
    const many = Array.from({ length: MAX_STORED_VALUES + 10 }, (_, index) => `value-${String(index).padStart(4, "0")}`);

    const selected = selectStoredIdentifierValues([many.slice(0, 60), many.slice(60)]);

    expect(selected).toHaveLength(MAX_STORED_VALUES);
    expect(selected[0]).toBe("value-0000");
    expect(selected.at(-1)).toBe(many[MAX_STORED_VALUES - 1]);
  });
});
