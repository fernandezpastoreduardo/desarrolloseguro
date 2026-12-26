import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { PublicAuditReportBrowserStateSection } from "./public-audit-report-browser-state-section.js";

type Evidence = Parameters<typeof PublicAuditReportBrowserStateSection>[0]["evidence"];

const FACT = "Antes de cualquier interacción con la web o con su aviso de consentimiento, se observó una comunicación con "
  + "Microsoft Clarity. La información disponible no permite determinar todavía qué datos se transmitieron ni si existía "
  + "una base jurídica suficiente para esa comunicación.";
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

  it.each([
    ["the script load", [script]],
    ["the collect request", [collect]],
    ["a communication with Clarity cookies also observed", [script, collect, cookie]],
  ])("states the reserve text of dictamen 49 with %s", (_case, rows) => {
    expect(text(rows)).toContain(FACT);
  });

  it.each([
    ["a failed request", [{ ...collect, outcome: "failed", statusCode: null }]],
    ["rows measured after rejecting", [{ ...script, phase: "rejected" }, { ...collect, phase: "rejected" }]],
    ["only Clarity cookies", [cookie]],
    ["a request of another provider", [{ ...script, recognition: { ...CLARITY, providerId: "hotjar" } }]],
  ])("says nothing with %s", (_case, rows) => {
    expect(text(rows)).not.toContain("comunicación con Microsoft Clarity");
  });
});
