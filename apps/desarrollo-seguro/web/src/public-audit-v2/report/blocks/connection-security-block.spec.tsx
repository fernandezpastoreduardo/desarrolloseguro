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
    expect(screen.getAllByText(/La observación de esta etapa no se completó/u).length).toBeGreaterThan(0);
    expect(screen.queryByText(/capture_observation_incomplete|status:/u)).toBeNull();
  });

  it("never renders anchors and never says the site complies or is secure", () => {
    const { container } = render(<ConnectionSecurityBlock report={publicAuditReportV2Fixture()} />);
    expect(container.querySelector("a")).toBeNull();
    expect(container.textContent).not.toMatch(/cumple|es seguro|está bien/iu);
  });
});

describe("connection security: dirección medida", () => {
  afterEach(cleanup);
  const report = (...rows: Array<[kind: "dns" | "tls", hostname: string]>) => {
    const base = publicAuditReportV2Fixture();
    const dns = base.deterministicMeasurements.evidence.find((row) => row.kind === "dns")!;
    return { ...base, deterministicMeasurements: { ...base.deterministicMeasurements,
      evidence: rows.map(([kind, hostname], index) => ({ ...dns, kind, hostname, evidenceRef: `ref-${index}` })) } } as typeof base;
  };
  const lines = (...rows: Array<["dns" | "tls", string]>) =>
    buildConnectionSecurityModel(report(...rows).deterministicMeasurements).measuredAddresses;

  it("dice qué direcciones se midieron, también en informes guardados con una sola", () => {
    expect(lines(["dns", "example.org"], ["tls", "example.org"], ["tls", "example.org"]))
      .toEqual(["Dirección medida (DNS y certificado): example.org."]);
    expect(lines(["dns", "example.org"], ["dns", "www.example.org"], ["tls", "example.org"], ["tls", "www.example.org"]))
      .toEqual(["Direcciones medidas (DNS y certificado): example.org y www.example.org."]);
  });

  it("si el DNS y el certificado no se midieron en las mismas, lo separa", () => {
    expect(lines(["dns", "example.org"], ["dns", "www.example.org"], ["tls", "example.org"])).toEqual([
      "Direcciones medidas (DNS): example.org y www.example.org.",
      "Dirección medida (certificado): example.org.",
    ]);
  });

  it("dice en qué dirección no se pudo comprobar, y no la cuenta como medida", () => {
    const base = report(["dns", "example.org"], ["tls", "example.org"], ["tls", "www.example.org"]);
    const evidence = base.deterministicMeasurements.evidence.map((row, index) =>
      index === 2 ? { ...row, protocol: null, certificate: "unknown", hostnameMatch: "unknown" } : row) as typeof base.deterministicMeasurements.evidence;

    expect(buildConnectionSecurityModel({ ...base.deterministicMeasurements, evidence }).measuredAddresses).toEqual([
      "Dirección medida (DNS y certificado): example.org.",
      "No se pudo comprobar el DNS en www.example.org.",
      "No se pudo comprobar el certificado en www.example.org.",
    ]);
  });

  it("sin medición de DNS ni certificado no afirma ninguna dirección", () => {
    expect(lines()).toEqual([]);
  });

  it("se ve sin abrir el detalle técnico", () => {
    render(<ConnectionSecurityBlock report={report(["dns", "www.example.org"])} />);
    const line = screen.getByText("Dirección medida (DNS): www.example.org.");
    expect(line.closest("details")).toBeNull();
  });
});

describe("connection security presenter: informe real completo", () => {
  // Patrón de un informe real completo (laboratorio 7): medido al cargar; rechazar sin captura; aceptar y retirar no ejecutados.
  const rows = (controlId: string) => [
    { controlId, phase: "before_consent", status: "observed", outcome: "observed", causeCode: null, evidenceRefs: [] },
    { controlId, phase: "rejected", status: "unknown", outcome: "inconclusive", causeCode: "capture_observation_incomplete", evidenceRefs: [] },
    { controlId, phase: "accepted", status: "unknown", outcome: "inconclusive", causeCode: "accept_withdraw_not_executed_in_version", evidenceRefs: [] },
    { controlId, phase: "withdrawn", status: "unknown", outcome: "inconclusive", causeCode: "accept_withdraw_not_executed_in_version", evidenceRefs: [] },
  ];

  it("a check measured on load stays measured when the other phases were not run by design", () => {
    const base = publicAuditReportV2Fixture().deterministicMeasurements;
    const model = buildConnectionSecurityModel({ ...base, observations: ["DS-DNS-01", "DS-TLS-01", "DS-HTTP-01", "DS-HDR-01"].flatMap(rows) } as unknown as typeof base);
    expect(model.checks.map((check) => check.state)).toEqual(["measured", "measured", "measured", "measured"]);
    expect(model.state).toBe("measured");
  });

  it("a real failure in another phase still makes the check incomplete", () => {
    const base = publicAuditReportV2Fixture().deterministicMeasurements;
    const failed = rows("DS-TLS-01").map((row) => (row.phase === "rejected" ? { ...row, status: "failed", causeCode: "timeout", evidenceRefs: [] } : row));
    const model = buildConnectionSecurityModel({ ...base, observations: failed } as unknown as typeof base);
    expect(model.checks.find((check) => check.controlId === "DS-TLS-01")?.state).toBe("incomplete");
  });
});

describe("connection security: detalle técnico en llano", () => {
  const unknownRow = (controlId: string, phase: string, causeCode: string) => ({ controlId, phase, status: "unknown", outcome: "inconclusive", causeCode, evidenceRefs: [] });

  it("no lista fases sin concluir ni códigos internos ni palabras en inglés", () => {
    const base = publicAuditReportV2Fixture();
    const observations = ["DS-DNS-01", "DS-TLS-01"].flatMap((controlId) => [
      { controlId, phase: "before_consent", status: "observed", outcome: "observed", causeCode: null, evidenceRefs: [] },
      unknownRow(controlId, "rejected", "capture_observation_incomplete"),
      unknownRow(controlId, "accepted", "accept_withdraw_not_executed_in_version"),
    ]);
    const report = { ...base, deterministicMeasurements: { ...base.deterministicMeasurements, observations } } as unknown as typeof base;
    const { container } = render(<ConnectionSecurityBlock report={report} />);
    const text = container.textContent ?? "";
    expect(text).not.toMatch(/DS-[A-Z]+-\d|status:|outcome:|inconclusive|capture_observation|causa:/u);
    expect(text).not.toContain("Tras rechazar");
    expect(text).toContain("Antes de elegir");
    expect(text).toContain("Que el nombre de la web se localiza (DNS) · medido");
  });

  it("una medición que falló sigue visible con su causa en llano", () => {
    const base = publicAuditReportV2Fixture();
    const observations = [{ controlId: "DS-TLS-01", phase: "rejected", status: "failed", outcome: "failed", causeCode: "timeout", evidenceRefs: [] }];
    const report = { ...base, deterministicMeasurements: { ...base.deterministicMeasurements, observations } } as unknown as typeof base;
    const { container } = render(<ConnectionSecurityBlock report={report} />);
    expect(container.textContent).toContain("no se pudo medir");
    expect(container.textContent).not.toMatch(/timeout|status:/u);
  });
});

describe("connection security presenter", () => {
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
    expect(model.technicalByPhase.length).toBeGreaterThan(0);
  });
});

describe("frases del dictamen 52 en «Seguridad de la conexión»", () => {
  afterEach(cleanup);
  const literals = [
    "El servidor no envía al navegador: HSTS (indica al navegador que use la conexión cifrada mientras la política sea válida).",
    "El certificado no pudo validarse con una entidad de confianza reconocida.",
    "El nombre de la web apunta, en esta observación, a direcciones no accesibles desde Internet.",
  ];

  it("salen literales con su hallazgo acreditado y no salen sin él", () => {
    const report = publicAuditReportV2Fixture();
    const findings = ["security_header_hsts_absent", "tls_certificate_not_verifiable", "dns_no_public_address"]
      .map((findingCode) => ({ findingCode, status: "accredited" }));
    const { container } = render(<ConnectionSecurityBlock report={{ ...report, findings } as unknown as typeof report} />);
    for (const literal of literals) expect(container).toHaveTextContent(literal);
    cleanup();
    const clean = render(<ConnectionSecurityBlock report={{ ...report, findings: [] }} />);
    for (const literal of literals) expect(clean.container).not.toHaveTextContent(literal);
  });
});
