import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createPublicAuditV2ReadApi } from "./public-audit-v2-api.js";
import { PublicAuditV2Page } from "./public-audit-v2-page.js";
import { publicAuditReportV2Fixture } from "./report/public-audit-report-test-fixture.js";

const ANNOTATED_AT = "2026-12-24T10:00:00.000Z";
const NOTICE = "Informe rectificado";

function clientFor(body: unknown) {
  return createPublicAuditV2ReadApi(vi.fn(async () => Response.json(body)));
}

async function openReport(body: ReturnType<typeof publicAuditReportV2Fixture> & { rectification?: unknown }) {
  window.history.replaceState({}, "", `/app/v2/?audit-report=${body.reportId}&audit-host=${body.hostname}`);
  render(<PublicAuditV2Page api={clientFor(body)} />);
  // La vista de carga tiene su propio `h1`: se espera al informe ya pintado.
  const main = await screen.findByRole("main", { name: "Informe público de auditoría" }, { timeout: 10_000 });
  return within(main).getByRole("heading", { level: 1 });
}

afterEach(() => {
  cleanup();
  window.history.replaceState({}, "", "/");
});

describe("public audit V2 rectification notice", () => {
  it("shows no notice for a report without a mark", async () => {
    await openReport(publicAuditReportV2Fixture());
    expect(screen.queryByText(NOTICE)).not.toBeInTheDocument();
  });

  it("shows the notice with its date before the verdict of a rectified report", async () => {
    const heading = await openReport({ ...publicAuditReportV2Fixture(), rectification: { annotatedAt: ANNOTATED_AT } });
    const notice = screen.getByRole("note");

    expect(notice).toHaveTextContent(NOTICE);
    expect(notice).toHaveTextContent("Tras una revisión, marcamos este informe como rectificado el");
    expect(notice.querySelector("time")).toHaveAttribute("datetime", ANNOTATED_AT);
    expect(notice.compareDocumentPosition(heading) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it.each([
    ["a non canonical date", { annotatedAt: "2026-12-24" }],
    ["an unknown key", { annotatedAt: ANNOTATED_AT, cause: "wording" }],
    ["a null mark", null],
  ])("rejects a response with %s", async (_case, rectification) => {
    const report = publicAuditReportV2Fixture();
    await expect(clientFor({ ...report, rectification }).loadReport(report.reportId))
      .rejects.toMatchObject({ code: "invalid_response" });
  });
});
