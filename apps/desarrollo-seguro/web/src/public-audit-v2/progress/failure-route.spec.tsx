import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { PUBLIC_AUDIT_V2_STAGES, type PublicAuditV2Job } from "../public-audit-v2-admission-api.js";
import { presentFailure } from "./failure-presenter.js";
import { FailureRoute } from "./failure-route.js";

const show = (progress: PublicAuditV2Job["progress"]) => render(<FailureRoute steps={presentFailure({
  jobId: "7f8f3c52-5d0e-4e0a-9c1e-1d2f3a4b5c6d", hostname: "example.com", state: "failed", queuedAt: "2026-12-19T10:00:00.000Z",
  startedAt: null, finishedAt: "2026-12-19T10:03:00.000Z", progress, errorCode: "capture_failed", reportId: null,
}).steps} />);
const items = () => within(screen.getByRole("list")).getAllByRole("listitem");

afterEach(cleanup);

describe("FailureRoute", () => {
  it("es una lista ordenada de siete fases con nombre y estado en texto, y trazos ocultos", () => {
    show({ stage: "consent", code: "started" });
    expect(screen.getByRole("heading", { level: 2, name: "Hasta dónde llegó" })).toBeInTheDocument();
    expect(screen.getByRole("list").tagName).toBe("OL");
    expect(items()).toHaveLength(7);
    expect(items()[4]).toHaveTextContent("Probar el aviso de cookiesAquí se paró");
    expect(screen.getAllByText("Superado")).toHaveLength(4);
    expect(screen.getAllByText("No llegó a hacerse")).toHaveLength(2);
    document.querySelectorAll(".ds-failure-route__link, svg").forEach((node) => expect(node).toHaveAttribute("aria-hidden", "true"));
  });

  it.each(PUBLIC_AUDIT_V2_STAGES.map((stage, index) => [stage, index] as const))("rompe la línea solo en %s", (stage, index) => {
    show({ stage, code: "started" });
    expect(document.querySelectorAll(".ds-failure-route__link i")).toHaveLength(2);
    expect(items()[index]!.querySelectorAll(".ds-failure-route__link i")).toHaveLength(2);
  });

  it("sin fase conocida no rompe la línea", () => {
    show(null);
    expect(screen.getAllByText("Sin información")).toHaveLength(7);
    expect(document.querySelectorAll(".ds-failure-route__link i")).toHaveLength(0);
  });
});
