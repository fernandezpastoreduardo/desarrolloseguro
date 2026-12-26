import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { PublicAuditReportView } from "../public-audit-report.js";
import { publicAuditReportV2Fixture } from "../public-audit-report-test-fixture.js";
import { showReportView } from "../../test-support/report-view-url.js";
import { selectTopicPendingFindings } from "../findings-topics.js";
import { readReportView, reportViewSearch } from "./report-views.js";

const report = () => publicAuditReportV2Fixture("browser-state");

describe("vistas del informe (RD-5)", () => {
  afterEach(() => { cleanup(); showReportView("summary"); });

  it("un slug desconocido es el resumen y la URL conserva el informe", () => {
    expect(readReportView("?audit-view=nada")).toBe("summary");
    expect(reportViewSearch("?audit-report=a&audit-host=b", "cookies")).toBe("?audit-report=a&audit-host=b&audit-view=cookies");
    expect(reportViewSearch("?audit-report=a&audit-view=cookies", "summary")).toBe("?audit-report=a");
  });

  it("del resumen a la vista y de vuelta: el recorrido está solo en la vista, con un único h1 enfocado", () => {
    render(<PublicAuditReportView report={report()} />);
    expect(screen.queryByRole("heading", { name: "Qué pasó antes y después de elegir" })).toBeNull();

    fireEvent.click(screen.getByRole("link", { name: /Cookies y aviso/u }));
    expect(window.location.search).toContain("audit-view=cookies");
    const heading = screen.getByRole("heading", { level: 1 });
    expect(heading).toHaveTextContent("Cookies y aviso");
    expect(heading).toHaveFocus();
    expect(screen.getByRole("heading", { name: "Qué pasó antes y después de elegir" })).toBeInTheDocument();
    expect([...document.querySelectorAll(".ds-report-view-steps__label")].map((node) => node.textContent))
      // Sin nada observado tras rechazar no hay tercer paso.
      .toEqual(["Al entrar, sin tocar nada", "El aviso de cookies"]);
    expect(document.querySelector("a[href^='#']")).toBeNull();

    act(() => { fireEvent.click(screen.getByRole("link", { name: "‹ example.org" })); });
    expect(window.location.search).not.toContain("audit-view");
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("example.org");
  });

  it("R17: la pista sobre almacenamiento va a «Cookies y aviso»; la de red, a «Con quién se conecta»", () => {
    const value = report();
    value.modelAdvisories = ["storage_after_rejection", "external_request_after_rejection"].map((summaryCode, index) => ({
      advisoryRef: `123e4567-e89b-42d3-a456-42661417420${index}`, category: "tracking_after_rejection",
      summaryCode, evidenceRefs: ["123e4567-e89b-42d3-a456-426614174202"], sourceRefs: ["auditor-measurement"],
    })) as typeof value.modelAdvisories;
    expect(selectTopicPendingFindings(value, "cookies")!.hints.map(({ title }) => title)).toEqual(["Almacenamiento tras el rechazo"]);
    expect(selectTopicPendingFindings(value, "conexiones")!.hints.map(({ title }) => title)).toEqual(["Solicitud de red tras el rechazo"]);
  });
});
