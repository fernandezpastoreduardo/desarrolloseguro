import type { Request, Response } from "playwright";
import { describe, expect, it, vi } from "vitest";

import type { PublicAuditV2BrowserThirdPartyRequest } from "./public-audit-v2-browser-observation-types.js";
import type { CookielessDiagnosticCause, CookielessDiagnosticStage } from "./public-audit-v2-cookieless-diagnostics.js";
import { CookielessLoadRecorder } from "./public-audit-v2-cookieless-load-recorder.js";
import { createIdentifierFingerprinter } from "./public-audit-v2-identifier-fingerprints.js";
import { createDefaultPublicAuditTrackerCatalogV2 } from "./public-audit-v2-tracker-recognition-annotator.js";

vi.mock("./public-audit-v2-identifier-purpose-rules-table.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./public-audit-v2-identifier-purpose-rules-table.js")>()),
  IDENTIFIER_PURPOSE_RULES: (await import("./public-audit-v2-identifier-rules-test-fixture.js")).TEST_IDENTIFIER_PURPOSE_RULES,
}));

/*
 * Registro de huellas de una carga auxiliar, con peticiones y respuestas falsas. Comprueba: solo finalidad no exenta
 * cuenta, las respuestas que no son reales (HSTS, 3xx sin cabecera de red real) y las peticiones no completadas no
 * entran, el diagnóstico `purpose_undetermined` se emite una vez por carga, un fallo de huella deja la carga como no
 * fiable, y ni valores ni URLs salen del registro.
 */

const CATALOG = createDefaultPublicAuditTrackerCatalogV2();
const RAW_VALUE = "ds-recorder-value-0001";
const GA_URL = `https://www.google-analytics.com/g/collect?cid=${RAW_VALUE}`;
const GA_UNLISTED_PATH_URL = `https://www.google-analytics.com/j/collect?cid=${RAW_VALUE}`;

function fakeRequest(url: string | (() => string)): Request {
  const read = typeof url === "string" ? () => url : url;
  return { url: read, resourceType: () => "image", sizes: async () => ({ responseBodySize: 0, responseHeadersSize: 0 }) } as unknown as Request;
}

function fakeResponse(request: Request, status: number, headers: Record<string, string> = {}): Response {
  return { status: () => status, headers: () => headers, request: () => request } as unknown as Response;
}

function entryFor(hostname: string, outcome: PublicAuditV2BrowserThirdPartyRequest["outcome"] = "completed"): PublicAuditV2BrowserThirdPartyRequest {
  return { hostname, resourceType: "image", statusCode: outcome === "completed" ? 200 : null, outcome, hasIdentifierParam: true };
}

function setup() {
  const diagnostics: Array<{ stage: CookielessDiagnosticStage; cause: CookielessDiagnosticCause }> = [];
  const recorder = new CookielessLoadRecorder({
    catalog: CATALOG,
    fingerprinter: createIdentifierFingerprinter(),
    emit: (stage, cause) => diagnostics.push({ stage, cause }),
  });
  return { recorder, diagnostics };
}

describe("CookielessLoadRecorder", () => {
  it("records only the fingerprint of a non-exempt listed identifier, never the raw value or the URL", () => {
    const { recorder, diagnostics } = setup();
    const request = fakeRequest(GA_URL);
    const entry = entryFor("www.google-analytics.com");
    recorder.recordTrackedRequest(request, entry);
    recorder.recordTrackedResponse(fakeResponse(request, 200), entry);

    const byProvider = recorder.fingerprintsByProvider([entry]);
    const fingerprints = byProvider.get("google-analytics") ?? [];
    expect(fingerprints).toHaveLength(1);
    expect(JSON.stringify([...byProvider.entries()])).not.toContain(RAW_VALUE);
    expect(JSON.stringify([...byProvider.entries()])).not.toContain("g/collect");
    expect(diagnostics).toEqual([]);
    expect(recorder.failed).toBe(false);
  });

  it("ignores requests to hosts that no curated non-necessary provider owns, without diagnostics", () => {
    const { recorder, diagnostics } = setup();
    const request = fakeRequest(`https://cdn.example.net/app.js?cid=${RAW_VALUE}`);
    const entry = entryFor("cdn.example.net");
    recorder.recordTrackedRequest(request, entry);
    recorder.recordTrackedResponse(fakeResponse(request, 200), entry);

    expect(recorder.fingerprintsByProvider([entry]).size).toBe(0);
    expect(diagnostics).toEqual([]);
  });

  it("reports purpose_undetermined once per load, however many undetermined identifiers it sees, and records nothing for them", () => {
    const { recorder, diagnostics } = setup();
    const first = fakeRequest(GA_UNLISTED_PATH_URL);
    const second = fakeRequest(`https://www.google-analytics.com/j/collect?cid=${RAW_VALUE}-second`);
    const firstEntry = entryFor("www.google-analytics.com");
    const secondEntry = entryFor("www.google-analytics.com");
    recorder.recordTrackedRequest(first, firstEntry);
    recorder.recordTrackedRequest(second, secondEntry);
    recorder.recordTrackedResponse(fakeResponse(first, 200), firstEntry);
    recorder.recordTrackedResponse(fakeResponse(second, 200), secondEntry);

    expect(diagnostics).toEqual([{ stage: "request_fingerprint", cause: "purpose_undetermined" }]);
    expect(recorder.fingerprintsByProvider([firstEntry, secondEntry]).size).toBe(0);
    expect(recorder.failed).toBe(false);
  });

  it("counts a request only when its response is real: an HSTS internal leg or a 4xx does not prove anything", () => {
    const { recorder } = setup();
    const hsts = fakeRequest(GA_URL);
    const hstsEntry = entryFor("www.google-analytics.com");
    const refused = fakeRequest(`https://www.google-analytics.com/g/collect?cid=${RAW_VALUE}-refused`);
    const refusedEntry = entryFor("www.google-analytics.com");
    recorder.recordTrackedRequest(hsts, hstsEntry);
    recorder.recordTrackedRequest(refused, refusedEntry);
    recorder.recordTrackedResponse(fakeResponse(hsts, 307, { "non-authoritative-reason": "HSTS" }), hstsEntry);
    recorder.recordTrackedResponse(fakeResponse(refused, 404), refusedEntry);

    expect(recorder.fingerprintsByProvider([hstsEntry, refusedEntry]).size).toBe(0);
  });

  it("does not count a request whose outcome is not completed, even with a real response recorded", () => {
    const { recorder } = setup();
    const request = fakeRequest(GA_URL);
    const pending = entryFor("www.google-analytics.com", "pending");
    const failedEntry = entryFor("www.google-analytics.com", "failed");
    recorder.recordTrackedRequest(request, pending);
    recorder.recordTrackedResponse(fakeResponse(request, 200), pending);
    recorder.recordTrackedRequest(request, failedEntry);
    recorder.recordTrackedResponse(fakeResponse(request, 200), failedEntry);

    expect(recorder.fingerprintsByProvider([pending, failedEntry]).size).toBe(0);
  });

  it("ignores a response for an entry it never recorded", () => {
    const { recorder } = setup();
    const request = fakeRequest(GA_URL);
    const unknown = entryFor("www.google-analytics.com");
    recorder.recordTrackedResponse(fakeResponse(request, 200), unknown);

    expect(recorder.fingerprintsByProvider([unknown]).size).toBe(0);
  });

  it("becomes not reliable with a closed diagnostic when a URL cannot be read, and stops recording the rest of the load", () => {
    const { recorder, diagnostics } = setup();
    const broken = fakeRequest("not a url");
    const brokenEntry = entryFor("www.google-analytics.com");
    recorder.recordTrackedRequest(broken, brokenEntry);

    expect(recorder.failed).toBe(true);
    expect(diagnostics).toEqual([{ stage: "request_fingerprint", cause: "fingerprint_failed" }]);

    const later = fakeRequest(GA_URL);
    const laterEntry = entryFor("www.google-analytics.com");
    recorder.recordTrackedRequest(later, laterEntry);
    recorder.recordTrackedResponse(fakeResponse(later, 200), laterEntry);
    expect(recorder.fingerprintsByProvider([laterEntry]).size).toBe(0);
    expect(diagnostics).toHaveLength(1);
  });
});
