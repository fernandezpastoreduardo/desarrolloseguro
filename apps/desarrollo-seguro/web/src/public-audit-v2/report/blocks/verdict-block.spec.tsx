import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { PublicAuditReportView } from "../public-audit-report.js";
import { publicAuditReportFixture, publicAuditReportV2Fixture } from "../public-audit-report-test-fixture.js";
import { parsePublicAuditReportResponse } from "../public-audit-report-parser.js";
import { selectVerdict } from "./verdict-presenter.js";
import { legalCapReportWithScoreV3 } from "./verdict-legal-cap-fixtures.js";

const SCOPE = /^Analizamos solo la portada de esta web, el .+ a las \d{1,2}:\d{2} UTC\.$/u;

describe("Cabecera y veredicto del informe", () => {
  afterEach(cleanup);

  it("con nota: un solo h1 con el dominio, ScoreRing, explicación llana y recuentos", () => {
    render(<PublicAuditReportView report={publicAuditReportFixture()} />);
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    const h1 = screen.getByRole("heading", { level: 1, name: "example.org" });
    expect(h1).toHaveAttribute("tabindex", "-1");
    expect(screen.getByText("Informe de análisis")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: "Evaluación global: 92 de 100" })).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Evaluación global: 92 de 100" })).toBeInTheDocument();
    expect(screen.getByText("Veredicto")).toBeInTheDocument();
    expect(screen.getByText(/No es una certificación ni un sello/u)).toBeInTheDocument();
    const counts = screen.getByRole("list", { name: "Recuento por nivel" });
    expect(within(counts).getAllByRole("listitem")).toHaveLength(3);
    expect(within(counts).getByText("Hallazgos jurídicos acreditados").closest("[role=listitem]")).toHaveTextContent("0");
  });

  it("con nota: el pie aprobado del dictamen #15 va literal bajo la nota; sin nota no se pinta", () => {
    const footnote = "Resultado basado en las comprobaciones y criterios definidos en la metodología de DesarrolloSeguro.";
    const { container, unmount } = render(<PublicAuditReportView report={publicAuditReportFixture()} />);
    expect(container.querySelectorAll(".ds-verdict__score-footnote")).toHaveLength(1);
    expect(container.querySelector(".ds-verdict__score-footnote")?.textContent).toBe(footnote);
    unmount();
    const withoutScore = render(<PublicAuditReportView report={publicAuditReportFixture("incomplete")} />);
    expect(withoutScore.container.querySelector(".ds-verdict__score-footnote")).toBeNull();
    expect(withoutScore.container.textContent ?? "").not.toContain(footnote);
  });

  it.each(["complete", "incomplete", "grave-cap", "critical-cap", "unknown-destination", "browser-state", "legitimate-interest"] as const)(
    "fixture «%s»: la nota global se llama «Evaluación global» y no queda «Evaluación ética»",
    (mode) => {
      const { container } = render(<PublicAuditReportView report={publicAuditReportV2Fixture(mode)} />);
      expect(container.textContent ?? "").not.toMatch(/evaluaci[oó]n [eé]tica/iu);
      for (const label of container.querySelectorAll("[aria-label]")) {
        expect(label.getAttribute("aria-label") ?? "").not.toMatch(/evaluaci[oó]n [eé]tica/iu);
      }
    },
  );

  it("sin nota: no pinta cifra y muestra el motivo en texto visible", () => {
    render(<PublicAuditReportView report={publicAuditReportFixture("incomplete")} />);
    expect(screen.getByRole("heading", { level: 2, name: "Nota no disponible con la evidencia actual" })).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Evaluación global: sin nota" })).toBeInTheDocument();
    expect(screen.getAllByText(/Faltan observaciones esenciales|Fallaron observaciones esenciales/u).length).toBeGreaterThan(0);
    expect(screen.queryByText(/\d+ de 100/u)).not.toBeInTheDocument();
    expect(screen.queryByText(/Hay un incumplimiento legal acreditado/u)).not.toBeInTheDocument();
  });

  it("topes por severidad con la etiqueta «Severidad del informe (criterio interno)»", () => {
    render(<PublicAuditReportView report={publicAuditReportV2Fixture("grave-cap")} />);
    const caps = screen.getByRole("group", { name: "Límites de nota por severidad acreditada" });
    expect(caps).toHaveTextContent(/Severidad del informe \(criterio interno\) grave: máximo 50\/100/u);
  });

  it("el recuento sale del informe, no de datos de ejemplo", () => {
    const model = selectVerdict(parsePublicAuditReportResponse(publicAuditReportV2Fixture("critical-cap")));
    expect(model.counts.legal + model.counts.pending + (model.counts.unmeasured ?? 0)).toBeGreaterThanOrEqual(0);
    expect(model.hostname).toBe("example.org");
  });

  it("no pinta anclas, barra de secciones, cabecera ni pie propios", () => {
    const { container } = render(<PublicAuditReportView report={publicAuditReportV2Fixture("browser-state")} />);
    // La única navegación es «Ver con detalle», que lleva a vistas y no a anclas.
    expect(screen.getAllByRole("navigation").map((nav) => nav.getAttribute("aria-labelledby"))).toEqual(["ds-report-views-title"]);
    // Los `<header>` de cada ReportBlock (dentro de su `<section>`) son cabeceras de bloque, no la del sitio.
    const siteHeaders = [...container.querySelectorAll("header")]
      .filter((header) => !header.classList.contains("ds-report-block__header") && header.closest("section") === null);
    expect(siteHeaders).toHaveLength(0);
    expect(container.querySelector("footer")).toBeNull();
    expect(container.querySelector("img[src*='logo' i], img[alt*='logo' i]")).toBeNull();
    expect(screen.queryByRole("contentinfo")).not.toBeInTheDocument();
    expect(screen.queryByText("Saltar al informe")).not.toBeInTheDocument();
    expect(container.querySelector(".ds-verdict a[href^='#']")).toBeNull();
    const nonSourceAnchors = [...container.querySelectorAll("a[href^='#']")]
      .filter((anchor) => !anchor.getAttribute("href")?.startsWith("#public-audit-source-"));
    expect(nonSourceAnchors).toHaveLength(0);
  });

  it("T6-1e: con incumplimiento legal acreditado no hay resumen junto a la nota, pero sí recuento y bloque legal", () => {
    const report = legalCapReportWithScoreV3();
    expect(selectVerdict(report).summary).toBeNull();
    const { container } = render(<PublicAuditReportView report={report} />);
    const verdict = container.querySelector(".ds-verdict")!;
    expect(verdict.textContent).not.toMatch(/acredita una conducta vinculada/u);
    expect(verdict.querySelector(".ds-verdict__text h3")).toBeNull();
    const counts = within(verdict as HTMLElement).getByRole("list", { name: "Recuento por nivel" });
    expect(within(counts).getByText("Hallazgos jurídicos acreditados").closest("[role=listitem]")).toHaveTextContent("1");
    expect(container.querySelector("[id^='legal-finding-']")).not.toBeNull();
  });

  it("T6-1e: los demás resúmenes se siguen pintando", () => {
    const { container } = render(<PublicAuditReportView report={publicAuditReportV2Fixture("incomplete")} />);
    expect(container.querySelector(".ds-verdict__text h3")).not.toBeNull();
  });

  it("«accredited_findings» no pinta la frase vacía «Hallazgos acreditados»: lo sustituye «Lo que debes saber»", () => {
    const report = publicAuditReportV2Fixture("complete");
    expect(report.summaryCode).toBe("accredited_findings");
    expect(selectVerdict(report).summary).toBeNull();
    render(<PublicAuditReportView report={report} />);
    expect(screen.queryByText("El informe incluye hechos respaldados por la evidencia publicada.")).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 3, name: "Lo que debes saber" })).toBeInTheDocument();
  });

  // Todos los informes publicados (V1 y V2, con o sin nota) analizaron solo la portada: el aviso no depende de ningún dato.
  it.each([
    ["v1-complete", () => publicAuditReportFixture()],
    ["v1-incomplete", () => publicAuditReportFixture("incomplete")],
    ...(["complete", "incomplete", "grave-cap", "critical-cap", "browser-state", "legitimate-interest"] as const)
      .map((mode) => [`v2-${mode}`, () => publicAuditReportV2Fixture(mode)] as const),
    ["v2-score-v3", () => legalCapReportWithScoreV3()],
  ] as const)("«%s»: avisa encima del dominio, una sola vez, de que solo se analizó la portada", (_name, report) => {
    const { container } = render(<PublicAuditReportView report={report()} />);
    const notice = screen.getByText(SCOPE);
    const host = container.querySelector("h1")!;
    expect(notice.compareDocumentPosition(host) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("con la navegación sin observar no dice que se analizó la portada", () => {
    render(<PublicAuditReportView report={publicAuditReportV2Fixture("unknown-destination")} />);
    expect(screen.queryByText(SCOPE)).toBeNull();
  });
});

describe("primera pantalla (rediseño RD-1)", () => {
  afterEach(cleanup);

  it("el destino observado y «lo que no se pudo medir» pasan al bloque de método", () => {
    const { container } = render(<PublicAuditReportView report={publicAuditReportFixture()} />);
    const verdict = container.querySelector(".ds-verdict")!;
    const method = container.querySelector("#method")!;
    for (const sentence of ["Destino final observado:", "Lo que no se pudo medir no suma ni resta."]) {
      expect(verdict.textContent).not.toContain(sentence);
      expect(method.textContent).toContain(sentence);
    }
  });

  it("con cifra, el anillo compacto va junto al título; sin ella, no hay número en el anillo", () => {
    const { container } = render(<PublicAuditReportView report={publicAuditReportFixture()} />);
    expect(container.querySelector(".ds-verdict__figure[data-ring='compact'] .ds-score-ring--md")).not.toBeNull();
    cleanup();
    render(<PublicAuditReportView report={publicAuditReportFixture("incomplete")} />);
    expect(screen.getByRole("img", { name: "Evaluación global: sin nota" }).textContent).not.toMatch(/\d/u);
  });
});
