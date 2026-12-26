import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PublicAuditReportSummaryV1 } from "@desarrolloseguro/core/public-audit-report-summary-v1";
import { PUBLIC_AUDIT_PUBLISHED_SUMMARY_CODES_V1 } from "@desarrolloseguro/core/public-audit-published-copy-v1";
import { createPublicAuditV2ReadApi, PublicAuditV2ReadApiError } from "./public-audit-v2-api.js";
import { PublicAuditV2Page, type PublicAuditV2ReadApi } from "./public-audit-v2-page.js";

const REPORT_ID = "123e4567-e89b-42d3-a456-426614174200";
const HASH = "0123456789abcdef".repeat(4);
const SUMMARY: PublicAuditReportSummaryV1 = {
  contractVersion: "public-audit-report-summary-v1",
  reportId: REPORT_ID,
  hostname: "example.org",
  status: "complete",
  completedAt: "2026-09-01T10:00:00.000Z",
  summaryCode: "audit_complete",
  score: 80,
  methodology: "current",
  scoreNote: null,
  reportSha256: HASH,
};
const ASYNC_WAIT = { timeout: 5000 };

function api(loadReportSummary: PublicAuditV2ReadApi["loadReportSummary"], status = 404): PublicAuditV2ReadApi {
  return {
    loadReport: vi.fn(async (): Promise<never> => { throw new PublicAuditV2ReadApiError("http_error", status); }),
    loadReportSummary,
  };
}

async function open(summary: Partial<PublicAuditReportSummaryV1> = {}) {
  render(<PublicAuditV2Page api={api(vi.fn(async () => ({ ...SUMMARY, ...summary })))} />);
  return screen.findByRole("heading", { level: 1, name: "Resumen del informe de example.org" }, ASYNC_WAIT);
}

describe("public audit report summary view", () => {
  afterEach(cleanup);
  beforeEach(() => window.history.replaceState({}, "", `/app/v2/?audit-report=${REPORT_ID}&audit-host=example.org`));

  it("shows summary, date, result and hash when the full report is gone", async () => {
    await open();
    const main = screen.getByRole("main");
    expect(main).toHaveTextContent("1 sept 2026");
    expect(main).toHaveTextContent("Evaluación global: 80 de 100");
    expect(main).toHaveTextContent("Se completaron las observaciones esenciales incluidas en esta auditoría.");
    expect(main).toHaveTextContent(HASH);
    expect(main).toHaveTextContent("La huella digital (hash) se conserva únicamente como referencia de integridad y no permite reconstruir la evidencia eliminada.");
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(screen.getByRole("link", { name: "Volver a analizar esta" })).toBeInTheDocument();
  });

  it.each(PUBLIC_AUDIT_PUBLISHED_SUMMARY_CODES_V1)("explains %s without pointing to removed evidence", async (summaryCode) => {
    await open({ summaryCode });
    expect(screen.getByRole("main")).not.toHaveTextContent(/Consulta la etapa|preceptos legales citados|evidencia publicada/u);
  });

  it.each([
    [{ score: null }, "Sin nota"],
    [{ score: null, scoreNote: "provisional_http" as const }, "Nota provisional no disponible"],
    [{ scoreNote: "provisional" as const }, "Provisional"],
    [{ methodology: "previous" as const }, "Metodología anterior"],
  ])("shows the result as the report did: %o", async (patch, text) => {
    await open(patch);
    expect(screen.getByRole("main")).toHaveTextContent(text);
  });

  it("shows the rectification mark next to the score of a rectified report", async () => {
    const rectifications = [
      { reviewedAt: "2026-09-02T10:00:00.000Z", element: { kind: "score" }, siteChange: false },
      { reviewedAt: "2026-09-03T10:00:00.000Z", element: { kind: "finding", findingCode: "analytics_before_choice" }, siteChange: false },
    ];
    const client = createPublicAuditV2ReadApi(vi.fn(async () => Response.json({ ...SUMMARY, rectifications })));
    const loaded = await client.loadReportSummary(REPORT_ID, "example.org");
    render(<PublicAuditV2Page api={api(vi.fn(async () => loaded))} />);
    await screen.findByRole("heading", { level: 1, name: "Resumen del informe de example.org" }, ASYNC_WAIT);

    const note = screen.getByRole("note");
    expect(note).toHaveTextContent("Informe marcado como rectificado");
    expect(note).toHaveTextContent("La rectificación afecta a la nota.");
    expect(note).toHaveTextContent("La rectificación afecta al hallazgo “");
    expect(screen.getByRole("main")).toHaveTextContent("Evaluación global: 80 de 100");
  });

  it("rejects a summary with a malformed mark", async () => {
    const client = createPublicAuditV2ReadApi(vi.fn(async () => Response.json({ ...SUMMARY, rectifications: [{}] })));
    await expect(client.loadReportSummary(REPORT_ID, "example.org")).rejects.toMatchObject({ code: "invalid_response" });
  });

  it("explains a legal fact with the dictamen 53 literal", async () => {
    render(<PublicAuditV2Page api={api(vi.fn(async () => ({ ...SUMMARY, summaryCode: "confirmed_legal_violation" as const })))} />);
    await screen.findByRole("heading", { level: 1, name: "Resumen del informe de example.org" }, ASYNC_WAIT);

    expect(screen.getByRole("main")).toHaveTextContent("El informe describió un hecho relacionado con criterios legales. La evidencia y el detalle metodológico ya no están disponibles en esta vista.");
  });

  it("answers not found when there is no summary either", async () => {
    render(<PublicAuditV2Page api={api(vi.fn(async (): Promise<never> => { throw new PublicAuditV2ReadApiError("http_error", 404); }))} />);
    expect(await screen.findByRole("alert", undefined, ASYNC_WAIT)).toHaveTextContent("No se encontró el informe solicitado.");
  });

  it("does not ask for a summary when the report read fails for another reason", async () => {
    const loadReportSummary = vi.fn();
    render(<PublicAuditV2Page api={api(loadReportSummary, 503)} />);
    await screen.findByRole("alert", undefined, ASYNC_WAIT);
    expect(loadReportSummary).not.toHaveBeenCalled();
  });

  it("reads the summary route and rejects a foreign or unknown answer", async () => {
    const fetchImpl = vi.fn(async () => Response.json(SUMMARY));
    const client = createPublicAuditV2ReadApi(fetchImpl);
    await expect(client.loadReportSummary(REPORT_ID, "example.org")).resolves.toEqual(SUMMARY);
    expect(fetchImpl).toHaveBeenCalledWith(
      `/api/desarrollo-seguro/v1/public-audit-v2/reports/${REPORT_ID}/summary`,
      expect.objectContaining({ method: "GET", credentials: "omit", cache: "no-store" }),
    );
    await expect(client.loadReportSummary(REPORT_ID, "other.org")).rejects.toMatchObject({ code: "invalid_response" });
  });

  it("no recupera el historial de análisis ni cuantías", async () => {
    await open();
    const text = document.body.textContent ?? "";
    expect(text).not.toMatch(/historial|informes anteriores|€|euros|multa|sanci/iu);
  });
});
