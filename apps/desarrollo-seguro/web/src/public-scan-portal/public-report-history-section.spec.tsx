import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { PublicReportHistoryEntry } from "./public-scan-contract.js";
import { PublicReportHistorySection } from "./public-report-history-section.js";

const entry = (overrides: Partial<PublicReportHistoryEntry> = {}): PublicReportHistoryEntry => ({
  id: "123e4567-e89b-42d3-a456-426614174123",
  hostname: "example.com",
  profileVersion: "domain-v5",
  completedAt: "2026-11-29T10:00:00.000Z",
  expiresAt: "2026-11-29T11:00:00.000Z",
  verdict: "fail",
  globalAssessment: {
    policyVersion: "mvp-global-v2",
    status: "scored",
    score: 52,
    legalViolationAccredited: false,
    weights: { ethics: 50, privacy: 50 },
    ethicsCoverage: { assessedCriteria: 4, totalCriteria: 8 },
    privacyCoverage: { assessedCriteria: 3, unknownCriteria: 1, notApplicableCriteria: 0, totalCriteria: 4 },
  },
  score: 48,
  assessedCriteria: 4,
  totalCriteria: 8,
  certificationState: null,
  ...overrides,
});

describe("PublicReportHistorySection", () => {
  afterEach(cleanup);

  it("renders nothing when the history is empty", () => {
    const { container } = render(<PublicReportHistorySection history={[]} currentReportId="current" />);
    expect(container).toBeEmptyDOMElement();
  });

  it("renders one report with the current marker, labels, local date, and encoded link", () => {
    const report = entry({ id: "id with space", verdict: "pass" });
    render(<PublicReportHistorySection history={[report]} currentReportId={report.id} />);
    const item = screen.getByRole("listitem");

    expect(screen.getByText("1 informe")).toBeVisible();
    expect(item).toHaveAttribute("data-current", "true");
    expect(within(item).getByRole("link")).toHaveAttribute("href", "?report=id%20with%20space");
    expect(within(item).getByText("29 nov 2026, 11:00")).toBeVisible();
    expect(within(item).getByText("Global 52/100")).toBeVisible();
    expect(within(item).getByText("domain-v5 · Legalidad 48/100 · Controles observados aprobados")).toBeVisible();
  });

  it("preserves received ordering and renders plural, non-current and review labels", () => {
    const first = entry({ id: "first", globalAssessment: { ...entry().globalAssessment, status: "review", score: null } });
    const second = entry({ id: "second", globalAssessment: { ...entry().globalAssessment, status: "not_available", score: null }, score: null, verdict: "inconclusive" });
    render(<PublicReportHistorySection history={[first, second]} currentReportId="other" />);
    const items = screen.getAllByRole("listitem");

    expect(screen.getByText("2 informes")).toBeVisible();
    expect(items[0]).toHaveAttribute("data-current", "false");
    expect(within(items[0]).getByText("En revisión")).toBeVisible();
    expect(within(items[1]).getByText("Sin nota global")).toBeVisible();
    expect(within(items[1]).getByText(/Legalidad sin nota · En revisión/)).toBeVisible();
  });
});
