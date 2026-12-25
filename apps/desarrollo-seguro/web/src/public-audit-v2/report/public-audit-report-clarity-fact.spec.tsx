import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { PublicAuditReportBrowserStateSection } from "./public-audit-report-browser-state-section.js";

type Evidence = Parameters<typeof PublicAuditReportBrowserStateSection>[0]["evidence"];

const FACT = "Antes de cualquier elección en el aviso de consentimiento, se observó la carga de Microsoft Clarity y una "
  + "petición a clarity.ms/collect. En esta observación no se ha podido determinar qué datos contenía la petición ni si "
  + "implicaba acceso a información almacenada en el dispositivo.";
const CLARITY = { origin: "curated", providerId: "microsoft-clarity", category: "heatmap" } as const;
const BASE = { phase: "before_consent", observedAt: "2026-12-25T10:00:00.000Z", recognition: CLARITY } as const;

function request(evidenceRef: string, resourceType: "script" | "xhr", extra: Record<string, unknown> = {}) {
  return {
    ...BASE, evidenceRef, type: "third_party_request", hostname: "k.clarity.ms", resourceType, statusCode: 200,
    outcome: "completed", hasIdentifierParam: false, ...extra,
  };
}

const script = request("a", "script");
const collect = request("b", "xhr", { documentedEndpoint: "clarity_collect" });
const cookie = {
  ...BASE, evidenceRef: "c", type: "cookie", hostname: "example.org", name: "_clck", secure: true, httpOnly: false,
  sameSite: "lax", session: false, setBy: "unknown", firstParty: true,
};

function text(rows: unknown[]): string {
  return render(<PublicAuditReportBrowserStateSection evidence={rows as Evidence} />).container.textContent ?? "";
}

describe("Microsoft Clarity observed before choice (dictamen 49)", () => {
  afterEach(cleanup);

  it("states the approved fact when the script load and the collect request were both observed", () => {
    expect(text([script, collect])).toContain(FACT);
  });

  it.each([
    ["only the script", [script]],
    ["only the request", [collect]],
    ["a request without the collect endpoint", [script, request("b", "xhr")]],
    ["a failed request", [script, { ...collect, outcome: "failed", statusCode: null }]],
    ["rows measured after rejecting", [{ ...script, phase: "rejected" }, { ...collect, phase: "rejected" }]],
    ["Clarity storage observed before choice", [script, collect, cookie]],
  ])("says nothing with %s", (_case, rows) => {
    expect(text(rows)).not.toContain("carga de Microsoft Clarity");
  });
});
