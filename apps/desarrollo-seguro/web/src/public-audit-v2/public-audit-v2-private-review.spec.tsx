import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createPublicAuditV2ReadApi } from "./public-audit-v2-api.js";
import { PublicAuditV2Page } from "./public-audit-v2-page.js";
import { publicAuditReportV2Fixture } from "./report/public-audit-report-test-fixture.js";

// Spec: agentic-guidelines/desarrollo-seguro/public-audit-v2-private-review.md. Solo datos sintéticos.
const REPORT_ID = "123e4567-e89b-42d3-a456-426614174200";
const WAIT = { timeout: 10000 };
const TITLE = "Revisión interna de Grumphya";
const REVIEW = { policyVersion: "private-review-public-v2", reviewedOn: "2026-12-24", outcome: "con_aspectos_a_mejorar" };

function response(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

/** El informe sintético V2 se reescribe al dominio pedido: solo cambia el nombre. */
function open(hostname: string, review: () => Response) {
  window.history.replaceState({}, "", `/app/v2/?audit-report=${REPORT_ID}`);
  const report = JSON.parse(JSON.stringify(publicAuditReportV2Fixture()).replaceAll("example.org", hostname)) as Record<string, unknown>;
  const fetchImpl = vi.fn(async (input: RequestInfo | URL) =>
    String(input).endsWith("/private-review") ? review() : response(report));
  const api = createPublicAuditV2ReadApi(fetchImpl);
  render(<PublicAuditV2Page api={api} />);
  return { fetchImpl, privateCalls: () => fetchImpl.mock.calls.filter(([url]) => String(url).endsWith("/private-review")) };
}

const reportShown = () => screen.findByRole("main", { name: "Informe público de auditoría" }, WAIT);

describe("revisión interna de Grumphya en el informe V2", { timeout: 30000 }, () => {
  afterEach(cleanup);

  it("muestra solo día, resultado sin enumerar y el literal del dictamen 53", async () => {
    const { privateCalls } = open("grumphya.com", () => response(REVIEW));
    const block = await screen.findByRole("region", { name: TITLE }, WAIT);
    expect(block.textContent).toBe(
      "Revisión interna de Grumphya" +
      "Fecha de la revisión24 de diciembre de 2026" +
      "ResultadoHay aspectos a mejorar" +
      // Literal del dictamen 53, punto 4.
      "Resultado aportado por la empresa analizada. No constituye una verificación externa ni modifica la nota de este informe.",
    );
    expect(privateCalls()).toHaveLength(1);
    expect(privateCalls()[0]![0]).toBe(`/api/desarrollo-seguro/v1/public-audit-v2/reports/${REPORT_ID}/private-review`);
  });

  it.each([
    ["bandera apagada o sin resultado (404)", () => response({ message: "Not Found" }, 404)],
    ["fallo del servicio", () => response({}, 503)],
    ["respuesta con datos de más", () => response({ ...REVIEW, criteria: [] })],
  ])("con %s el informe se abre igual y sin bloque", async (_name, review) => {
    const { privateCalls } = open("grumphya.com", review);
    await reportShown();
    await waitFor(() => expect(privateCalls()).toHaveLength(1), WAIT);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(screen.queryByText(TITLE)).not.toBeInTheDocument();
    expect(screen.getByRole("main", { name: "Informe público de auditoría" })).toBeInTheDocument();
  });

  it.each(["example.org", "desarrolloseguro.org"])("no pide nada para %s", async (hostname) => {
    const { privateCalls } = open(hostname, () => response(REVIEW));
    await reportShown();
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(privateCalls()).toHaveLength(0);
    expect(screen.queryByText(TITLE)).not.toBeInTheDocument();
  });
});
