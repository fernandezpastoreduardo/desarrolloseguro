import type { Request, Response } from "playwright";
import { describe, expect, it } from "vitest";
import type { PublicAuditV2BrowserThirdPartyRequest, PublicAuditV2CookielessIdentifier } from "./public-audit-v2-browser-observation-types.js";
import {
  CookielessIdentifierMeasurement,
  type PublicAuditV2CookielessDiagnostic,
  type StoredValuesReader,
} from "./public-audit-v2-cookieless-measurement.js";
import { buildCookielessIdentifier } from "./public-audit-v2-cookieless-result.js";
import { MAX_STORED_VALUES, MAX_STORED_VALUE_CHARS, selectStoredIdentifierValues } from "./public-audit-v2-cookieless-stored-values.js";
import { createDefaultPublicAuditTrackerCatalogV2 } from "./public-audit-v2-tracker-recognition-annotator.js";

const CATALOG = createDefaultPublicAuditTrackerCatalogV2();
const STORED_ID = "ds-stored-id-12345";

function fakeRequest(url: string): Request {
  return { url: () => url } as unknown as Request;
}

function entry(
  hostname: string,
  outcome: PublicAuditV2BrowserThirdPartyRequest["outcome"] = "completed",
): PublicAuditV2BrowserThirdPartyRequest {
  return { hostname, resourceType: "image", statusCode: outcome === "completed" ? 200 : null, outcome, hasIdentifierParam: true };
}

/** Registra una petición como lo hace el tracker y devuelve la entrada para la lectura final. */
function track(
  measurement: CookielessIdentifierMeasurement,
  url: string,
  outcome: PublicAuditV2BrowserThirdPartyRequest["outcome"] = "completed",
): PublicAuditV2BrowserThirdPartyRequest {
  const item = entry(new URL(url).hostname, outcome);
  measurement.recordTrackedRequest(fakeRequest(url), item);
  if (outcome === "completed") measurement.recordTrackedResponse(fakeResponse(200), item);
  return item;
}

/** Resultado categórico de la prueba «almacenado» sola (la prueba «repetido» se da por completada sin proveedores). */
async function complete(
  measurement: CookielessIdentifierMeasurement,
  readStoredValues: StoredValuesReader,
  entries: readonly PublicAuditV2BrowserThirdPartyRequest[],
): Promise<PublicAuditV2CookielessIdentifier> {
  const stored = await measurement.measureStored(readStoredValues, entries);
  return buildCookielessIdentifier(stored, { status: "completed", providerIds: [], fingerprintsByProvider: {} });
}

/** Respuesta viva mínima: estado y cabeceras, como las expone Playwright. */
function fakeResponse(status: number, headers: Record<string, string> = {}): Response {
  return { status: () => status, headers: () => headers } as unknown as Response;
}

function measurementWithDiagnostics() {
  const diagnostics: PublicAuditV2CookielessDiagnostic[] = [];
  const measurement = new CookielessIdentifierMeasurement({ catalog: CATALOG, writeDiagnostic: (value) => diagnostics.push(value) });
  return { measurement, diagnostics };
}

describe("CookielessIdentifierMeasurement", () => {
  it("publishes a provider whose completed request carries a value equal to a stored one", async () => {
    const { measurement } = measurementWithDiagnostics();
    const item = track(measurement, `https://www.google-analytics.com/collect?uid=${STORED_ID}`);

    const result = await complete(measurement, async () => [STORED_ID], [item]);

    expect(result).toEqual({ status: "measured", providers: [{ providerId: "google-analytics", proof: "stored" }] });
  });

  it("publishes no provider when the sent value does not match any stored value", async () => {
    const { measurement } = measurementWithDiagnostics();
    const item = track(measurement, `https://www.google-analytics.com/collect?uid=ds-sent-other-77`);

    const result = await complete(measurement, async () => [STORED_ID], [item]);

    expect(result).toEqual({ status: "measured", providers: [] });
  });

  it.each(["pending", "failed", "blocked"] as const)("ignores a request whose outcome is %s", async (outcome) => {
    const { measurement } = measurementWithDiagnostics();
    const item = track(measurement, `https://www.google-analytics.com/collect?uid=${STORED_ID}`, outcome);

    const result = await complete(measurement, async () => [STORED_ID], [item]);

    expect(result.providers).toEqual([]);
  });

  it("ignores hosts outside the curated catalog", async () => {
    const { measurement } = measurementWithDiagnostics();
    const item = track(measurement, `http://tracker.example.org/pixel.gif?uid=${STORED_ID}`);

    const result = await complete(measurement, async () => [STORED_ID], [item]);

    expect(result.providers).toEqual([]);
  });

  it("excludes Google Tag Manager and Matomo Cloud even with a matching value", async () => {
    const { measurement } = measurementWithDiagnostics();
    const gtm = track(measurement, `https://www.googletagmanager.com/gtm.js?uid=${STORED_ID}`);
    const matomo = track(measurement, `https://cdn.matomo.cloud/matomo.js?uid=${STORED_ID}`);

    const result = await complete(measurement, async () => [STORED_ID], [gtm, matomo]);

    expect(result.providers).toEqual([]);
  });

  it("ignores ambiguous parameter names and values shorter than eight characters on both sides", async () => {
    const { measurement } = measurementWithDiagnostics();
    const ambiguous = track(measurement, `https://www.google-analytics.com/collect?id=${STORED_ID}`);
    const short = track(measurement, "https://www.google-analytics.com/collect?uid=1234567");

    const result = await complete(measurement, async () => [STORED_ID, "1234567"], [ambiguous, short]);

    expect(result.providers).toEqual([]);
  });

  it("reports not_measured_failed with a closed diagnostic when reading the stored values fails", async () => {
    const { measurement, diagnostics } = measurementWithDiagnostics();
    const item = track(measurement, `https://www.google-analytics.com/collect?uid=${STORED_ID}`);

    const result = await complete(measurement, async () => {
      throw new Error(`SecurityError ${STORED_ID}`);
    }, [item]);

    expect(result).toEqual({ status: "not_measured_failed", providers: [] });
    expect(diagnostics).toEqual([{ type: "public_audit_v2_cookieless_identifier", stage: "stored_values", causeCode: "stored_values_read_failed" }]);
    expect(JSON.stringify(diagnostics)).not.toContain(STORED_ID);
  });

  it("reports not_measured_failed when a recognized request cannot be fingerprinted, without leaking its URL", async () => {
    const { measurement, diagnostics } = measurementWithDiagnostics();
    const broken = { url: () => { throw new Error(`boom ${STORED_ID}`); } } as unknown as Request;
    measurement.recordTrackedRequest(broken, entry("www.google-analytics.com"));

    const result = await complete(measurement, async () => [STORED_ID], []);

    expect(result).toEqual({ status: "not_measured_failed", providers: [] });
    expect(diagnostics).toEqual([{ type: "public_audit_v2_cookieless_identifier", stage: "request_fingerprint", causeCode: "fingerprint_failed" }]);
    expect(JSON.stringify(diagnostics)).not.toContain(STORED_ID);
  });

  it("serializes only the categorical result, never values, fingerprints or the parameter name", async () => {
    const { measurement, diagnostics } = measurementWithDiagnostics();
    const item = track(measurement, `https://www.google-analytics.com/collect?uid=${STORED_ID}`);

    const result = await complete(measurement, async () => [STORED_ID], [item]);

    const serialized = JSON.stringify({ result, diagnostics });
    expect(serialized).not.toContain(STORED_ID);
    expect(serialized).not.toContain("uid");
    expect(serialized).not.toContain("collect");
  });
});

describe("CookielessIdentifierMeasurement response criterion", () => {
  /** Registra una petición del proveedor con la respuesta indicada y devuelve la entrada del tracker. */
  function trackWithResponse(
    measurement: CookielessIdentifierMeasurement,
    status: number,
    headers: Record<string, string> = {},
  ): PublicAuditV2BrowserThirdPartyRequest {
    const url = `https://www.google-analytics.com/collect?uid=${STORED_ID}`;
    const item = entry("www.google-analytics.com");
    measurement.recordTrackedRequest(fakeRequest(url), item);
    measurement.recordTrackedResponse(fakeResponse(status, headers), item);
    return item;
  }

  it.each([
    ["a real 200", 200, {}],
    ["a real 302 from the provider", 302, {}],
  ])("counts %s", async (_label, status, headers) => {
    const { measurement } = measurementWithDiagnostics();
    const item = trackWithResponse(measurement, status, headers);

    expect(await complete(measurement, async () => [STORED_ID], [item])).toEqual({
      status: "measured",
      providers: [{ providerId: "google-analytics", proof: "stored" }],
    });
  });

  it("does not count the internal HSTS 307 that Chromium issues before the real request", async () => {
    const { measurement } = measurementWithDiagnostics();
    const item = trackWithResponse(measurement, 307, { "non-authoritative-reason": "HSTS" });

    expect((await complete(measurement, async () => [STORED_ID], [item])).providers).toEqual([]);
  });

  it("does not count a provider answer of 404 or 500", async () => {
    const { measurement } = measurementWithDiagnostics();
    const notFound = trackWithResponse(measurement, 404);
    const broken = trackWithResponse(measurement, 500);

    expect((await complete(measurement, async () => [STORED_ID], [notFound, broken])).providers).toEqual([]);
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
