import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createPublicAuditV2ReadApi } from "./public-audit-v2-api.js";
import { PublicAuditV2Page } from "./public-audit-v2-page.js";
import { publicAuditReportV2Fixture } from "./report/public-audit-report-test-fixture.js";

const LABEL = "Informe histórico";

function clientFor(body: unknown) {
  return createPublicAuditV2ReadApi(vi.fn(async () => Response.json(body)));
}

async function openReport(extra: object) {
  const body = { ...publicAuditReportV2Fixture(), ...extra };
  window.history.replaceState({}, "", `/app/v2/?audit-report=${body.reportId}&audit-host=${body.hostname}`);
  render(<PublicAuditV2Page api={clientFor(body)} />);
  const main = await screen.findByRole("main", { name: "Informe público de auditoría" }, { timeout: 10_000 });
  return main;
}

afterEach(() => {
  cleanup();
  window.history.replaceState({}, "", "/");
});

describe("public audit V2 superseded report (dictamen 53, punto 1)", () => {
  it("marks it as historic before the report", async () => {
    const main = await openReport({ historic: true });
    const label = screen.getByText(LABEL);

    expect(label.compareDocumentPosition(main) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("does not mark the current report", async () => {
    await openReport({});
    expect(screen.queryByText(LABEL)).not.toBeInTheDocument();
  });

  it.each([false, "true", null])("rejects a mark that is not the literal true (%s)", async (historic) => {
    const report = publicAuditReportV2Fixture();
    await expect(clientFor({ ...report, historic }).loadReport(report.reportId))
      .rejects.toMatchObject({ code: "invalid_response" });
  });
});
