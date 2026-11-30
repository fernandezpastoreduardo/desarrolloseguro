import { cleanup, render, screen } from "@testing-library/react";
import { assessPrivacy } from "@desarrolloseguro/core/privacy-score";
import { afterEach, describe, expect, it } from "vitest";
import { PrivacyReportSummary } from "./privacy-report-summary.js";

const assessment = assessPrivacy({
  criteria: [],
  evidence: {
    cookieNames: ["_ga", "consent"],
    providers: ["Google Analytics"],
    domains: ["www.google-analytics.com"],
  },
});

describe("PrivacyReportSummary", () => {
  afterEach(cleanup);

  it("shows the original privacy labels, evidence and cookie audit", () => {
    render(<PrivacyReportSummary assessment={assessment} scoreLabel="Sin puntuación · 0 de 5 criterios evaluados · 5 sin resultado · 0 sin flujo de consentimiento" />);

    expect(screen.getByRole("region", { name: "Privacidad" })).toBeVisible();
    expect(screen.getByText("Nota independiente")).toBeVisible();
    expect(screen.getByText("Sin puntuación · 0 de 5 criterios evaluados · 5 sin resultado · 0 sin flujo de consentimiento")).toBeVisible();
    expect(screen.getByText("_ga, consent")).toBeVisible();
    expect(screen.getByText("Google Analytics")).toBeVisible();
    expect(screen.getByText("www.google-analytics.com")).toBeVisible();
    expect(screen.getByRole("heading", { name: "Cookies antes y después de elegir" })).toBeVisible();
  });
});
