import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { publicAuditReportV2Fixture } from "../public-audit-report-test-fixture.js";
import { ConnectionGroups } from "./connection-groups.js";
import { selectConnectionGroups } from "./connection-groups-presenter.js";

/** 26 dominios sintéticos: 3 de un proveedor curado, 1 de dos a la vez y 22 sin reconocer. */
function report() {
  const base = publicAuditReportV2Fixture("complete");
  const request = (index: number, hostname: string, providerId: string | null) => ({
    evidenceRef: `123e4567-e89b-42d3-a456-4266141750${String(index).padStart(2, "0")}`, type: "third_party_request",
    phase: "before_consent", observedAt: "2026-12-16T10:00:00.000Z", hostname, resourceType: "script", statusCode: 200,
    outcome: "completed", hasIdentifierParam: false,
    recognition: providerId === null
      ? { origin: "seed", providerId: null, category: "unclassified_tracker" }
      : { origin: "curated", providerId, category: providerId === "google-ads" ? "advertising" : "analytics" },
  });
  const evidence = [
    ...[0, 1, 2].map((index) => request(index, `a${index}.example.net`, "google-analytics")),
    request(3, "b.example.net", "google-ads"),
    request(4, "b.example.net", "google-analytics"),
    // El nombre del dominio no basta: sin reconocimiento curado queda sin identificar.
    request(5, "google-analytics.example.net", null),
    ...Array.from({ length: 21 }, (_, index) => request(6 + index, `c${index}.example.net`, null)),
  ];
  return { ...base, dataFlows: [], evidence } as unknown as typeof base;
}

describe("agrupación de «Con quién se conecta» (RD-6)", () => {
  afterEach(cleanup);

  it("cada dominio cuenta una vez y la suma de grupos es el total", () => {
    const model = selectConnectionGroups(report())!;
    expect(model.total).toBe(26);
    expect(model.groups.reduce((sum, { count }) => sum + count, 0)).toBe(26);
    expect(model.groups.map(({ label, count }) => [label, count])).toEqual([
      ["Google Analytics", 3], ["Google Ads y Google Analytics", 1], ["Servicio no identificado en nuestro catálogo", 22],
    ]);
  });

  it("escribe el total y el recuento de cada grupo", () => {
    render(<ConnectionGroups model={selectConnectionGroups(report())!} />);
    expect(screen.getByText("El navegador se conectó con 26 dominios de terceros.")).toBeInTheDocument();
    const list = screen.getByRole("list", { name: "Dominios por servicio reconocido" });
    expect(within(list).getAllByRole("listitem")[0]).toHaveTextContent("Google Analytics · Analítica3 dominios");
  });

  it("sin dominios no hay agrupación", () => {
    expect(selectConnectionGroups({ ...report(), evidence: [] } as never)).toBeNull();
  });
});
