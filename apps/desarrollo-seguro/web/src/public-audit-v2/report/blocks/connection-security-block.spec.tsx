import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { publicAuditReportV2Fixture } from "../public-audit-report-test-fixture.js";
import { ConnectionSecurityBlock } from "./connection-security-block.js";
import { buildConnectionSecurityModel, mergeStates, observationState } from "./connection-security-presenter.js";

describe("ConnectionSecurityBlock", () => {
  afterEach(cleanup);

  it("lists the four checks in plain language with a state each and the codes only in the closed detail", () => {
    const { container } = render(<ConnectionSecurityBlock report={publicAuditReportV2Fixture()} />);
    const section = screen.getByRole("region", { name: "Seguridad de la conexión" });
    expect(section).toHaveAttribute("id", "connection-security");
    const checks = within(section).getByRole("list", { name: "Comprobaciones de la conexión" });
    expect(checks.children).toHaveLength(4);
    expect(within(checks).getByText(/DNS/u)).toBeInTheDocument();
    expect(within(checks).getByText(/certificado/u)).toBeInTheDocument();
    expect(within(checks).getByText(/servidor responde/u)).toBeInTheDocument();
    expect(within(checks).getByText(/cabeceras/u)).toBeInTheDocument();
    expect(checks.textContent).not.toMatch(/AAAA|HTTP\s\d|DS-/u);
    const details = container.querySelector("details") as HTMLElement;
    expect(details).not.toHaveAttribute("open");
    expect(within(details).getByText("Detalle técnico: cabeceras y TLS")).toBeInTheDocument();
    expect(within(details).getByText(/registros A: 1, AAAA: 0/u)).toBeInTheDocument();
  });

  it("states measured for the DNS check that was observed and not measured for those without data", () => {
    render(<ConnectionSecurityBlock report={publicAuditReportV2Fixture()} />);
    const checks = screen.getByRole("list", { name: "Comprobaciones de la conexión" });
    const rows = Array.from(checks.children);
    expect(rows[0]).toHaveAttribute("data-state", "measured");
    expect(rows[1]).toHaveAttribute("data-state", "not-measured");
  });

  it("marks an unknown observation as not evaluable with its cause in the technical detail", () => {
    render(<ConnectionSecurityBlock report={publicAuditReportV2Fixture("incomplete")} />);
    const checks = screen.getByRole("list", { name: "Comprobaciones de la conexión" });
    expect(checks.children[0]).toHaveAttribute("data-state", "not-evaluable");
    expect(screen.getByText(/capture_observation_incomplete/u)).toBeInTheDocument();
  });

  it("never renders anchors and never says the site complies or is secure", () => {
    const { container } = render(<ConnectionSecurityBlock report={publicAuditReportV2Fixture()} />);
    expect(container.querySelector("a")).toBeNull();
    expect(container.textContent).not.toMatch(/cumple|es seguro|está bien/iu);
  });
});

describe("connection security presenter", () => {
  it("does not turn a measured check into incomplete because accept/withdraw phases were not run in this version", () => {
    const obs = (phase: string, status: string, causeCode: string | null) => ({ controlId: "DS-DNS-01", phase, status, outcome: null, causeCode, evidenceRefs: [] });
    const model = buildConnectionSecurityModel({
      evidence: [],
      observations: [
        obs("before_consent", "observed", null),
        obs("accepted", "unknown", "accept_withdraw_not_executed_in_version"),
        obs("withdrawn", "unknown", "accept_withdraw_not_executed_in_version"),
      ],
    } as unknown as Parameters<typeof buildConnectionSecurityModel>[0]);
    expect(model.checks.find((check) => check.controlId === "DS-DNS-01")?.state).toBe("measured");
  });

  it("maps statuses to the closed state vocabulary", () => {
    expect(observationState({ status: "observed" })).toBe("measured");
    expect(observationState({ status: "unknown" })).toBe("not-evaluable");
    expect(observationState({ status: "failed" })).toBe("stage-failed");
  });

  it("merges phase states: equal stays, mixed is incomplete, empty is not measured", () => {
    expect(mergeStates([])).toBe("not-measured");
    expect(mergeStates(["measured", "measured"])).toBe("measured");
    expect(mergeStates(["measured", "stage-failed"])).toBe("incomplete");
  });

  it("builds one check per control with a technical group per phase", () => {
    const model = buildConnectionSecurityModel(publicAuditReportV2Fixture().deterministicMeasurements);
    expect(model.checks.map((check) => check.controlId)).toEqual(["DS-DNS-01", "DS-TLS-01", "DS-HTTP-01", "DS-HDR-01"]);
    expect(model.technicalByPhase).toHaveLength(4);
  });
});
