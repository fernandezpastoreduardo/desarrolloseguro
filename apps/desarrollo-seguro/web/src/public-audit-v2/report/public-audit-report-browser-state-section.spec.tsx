import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { PublicAuditReportBrowserStateSection } from "./public-audit-report-browser-state-section.js";
import { PublicAuditReportView } from "./public-audit-report.js";
import { publicAuditReportFixture, publicAuditReportV2Fixture } from "./public-audit-report-test-fixture.js";
import { showReportView } from "../test-support/report-view-url.js";

describe("PublicAuditReportBrowserStateSection", () => {
  afterEach(cleanup);

  it("renders nothing without browser evidence", () => {
    const { container } = render(<PublicAuditReportBrowserStateSection evidence={publicAuditReportV2Fixture("complete").evidence} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("renders the section heading, totals and legend with browser evidence", () => {
    render(<PublicAuditReportBrowserStateSection evidence={publicAuditReportV2Fixture("browser-state").evidence} />);

    const section = screen.getByRole("region", { name: /Qué guarda tu navegador y con quién se conecta/u });
    expect(section).toHaveAttribute("id", "public-audit-browser-state");
    const totals = screen.getByLabelText("Totales observados");
    expect(within(totals).getByText("Cookies").closest(".ds-metric-tile")).toHaveTextContent("3");
    expect(screen.getByText("Reconocido")).toBeInTheDocument();
    expect(screen.getByText(/Figura en nuestro catálogo curado/u)).toBeInTheDocument();
    expect(screen.getByText(/No figura en nuestro catálogo curado/u)).toBeInTheDocument();
  });

  it("shows one card per recognized provider with category label and counts", () => {
    render(<PublicAuditReportBrowserStateSection evidence={publicAuditReportV2Fixture("browser-state").evidence} />);

    const providers = screen.getByRole("heading", { name: "Reconocidos en nuestro catálogo" }).nextElementSibling;
    expect(providers).not.toBeNull();
    const cards = within(providers as HTMLElement).getAllByRole("listitem");
    expect(cards).toHaveLength(2);
    expect(within(cards[0]!).getByRole("heading", { level: 4, name: "Google Analytics" })).toBeInTheDocument();
    expect(within(cards[0]!).getByText("Analítica")).toBeInTheDocument();
    expect(within(cards[1]!).getByRole("heading", { level: 4, name: "hotjar" })).toBeInTheDocument();
    expect(within(cards[1]!).getByText("Mapa de calor")).toBeInTheDocument();
  });

  it("exposes the category icon as decorative so the category is read from visible text", () => {
    const { container } = render(<PublicAuditReportBrowserStateSection evidence={publicAuditReportV2Fixture("browser-state").evidence} />);
    const icons = container.querySelectorAll("svg.ds-browser-state__icon");
    expect(icons).toHaveLength(2);
    icons.forEach((icon) => expect(icon).toHaveAttribute("aria-hidden", "true"));
  });

  it("lists unrecognized items without accusation and says so in the unrecognized block", () => {
    render(<PublicAuditReportBrowserStateSection evidence={publicAuditReportV2Fixture("browser-state").evidence} />);

    const block = screen.getByRole("heading", { name: "No reconocidos en nuestro catálogo" }).parentElement!;
    expect(block).toHaveTextContent("2 cookie(s), 1 clave(s) de almacenamiento y 1 petición(es) a terceros");
    expect(block).toHaveTextContent("sin atribuirles finalidad ni acusación");
    expect(screen.queryByText(/infracción|ilegal|incumplimiento/iu)).not.toBeInTheDocument();
  });

  it("renders an accessible table with column headers, row headers for names and provenance per row", () => {
    render(<PublicAuditReportBrowserStateSection evidence={publicAuditReportV2Fixture("browser-state").evidence} />);

    const table = screen.getByRole("table", { name: "Detalle observado" });
    const headers = within(table).getAllByRole("columnheader").map((header) => header.textContent);
    expect(headers).toEqual(["Tipo", "Nombre o clave", "Dominio", "Atributos", "Identificador en la URL", "Reconocimiento"]);
    expect(within(table).getByRole("cell", { name: "_ga" })).toBeInTheDocument();
    const gaRow = within(table).getByRole("cell", { name: "_ga" }).closest("tr")!;
    expect(within(gaRow).getByRole("cell", { name: "google-analytics.com" })).toBeInTheDocument();
    expect(within(gaRow).getByRole("cell", { name: "Secure: no, HttpOnly: no" })).toBeInTheDocument();
    expect(within(gaRow).getByRole("cell", { name: "Reconocido: Google Analytics" })).toBeInTheDocument();
    const scriptRow = within(table).getByRole("cell", { name: "Petición de script" }).closest("tr")!;
    expect(within(scriptRow).getByRole("cell", { name: "Sí" })).toBeInTheDocument();
  });

  it("labels unrecognized rows explicitly", () => {
    render(<PublicAuditReportBrowserStateSection evidence={publicAuditReportV2Fixture("browser-state").evidence} />);
    const table = screen.getByRole("table", { name: "Detalle observado" });
    const seedRow = within(table).getByRole("cell", { name: "_seed_track" }).closest("tr")!;
    expect(within(seedRow).getByRole("cell", { name: "No reconocido" })).toBeInTheDocument();
  });

  it("explains that unrecognized storage key names are not published and shows only their numbered labels", () => {
    const { container } = render(<PublicAuditReportBrowserStateSection evidence={publicAuditReportV2Fixture("browser-state").evidence} />);
    expect(container.textContent).toContain("no se publican los nombres de las claves de almacenamiento no reconocidas");
    const table = screen.getByRole("table", { name: "Detalle observado" });
    expect(within(table).getByRole("cell", { name: "clave no reconocida #1" })).toBeInTheDocument();
    expect(within(table).getByRole("cell", { name: "hjSession" })).toBeInTheDocument();
  });

  it("puts the evidence table inside a closed technical details block", () => {
    const { container } = render(<PublicAuditReportBrowserStateSection evidence={publicAuditReportV2Fixture("browser-state").evidence} />);
    const details = container.querySelector("details.ds-report-tech");
    expect(details).not.toBeNull();
    expect(details).not.toHaveAttribute("open");
    expect(details!.querySelector("table")).not.toBeNull();
    expect(container.querySelectorAll("a[href^='#']")).toHaveLength(0);
  });

  it("shows the plain-language meaning and the literal privacy notes", () => {
    render(<PublicAuditReportBrowserStateSection evidence={publicAuditReportV2Fixture("browser-state").evidence} />);
    const section = screen.getByRole("region", { name: /Qué guarda tu navegador y con quién se conecta/u });
    expect(section).toHaveTextContent("Una cookie es un pequeño archivo que la web guarda en tu navegador.");
    expect(section).toHaveTextContent("Se publican nombres de cookies, dominios y atributos. Nunca se publican sus valores.");
  });

  it("never renders cookie or storage values", () => {
    const { container } = render(<PublicAuditReportBrowserStateSection evidence={publicAuditReportV2Fixture("browser-state").evidence} />);
    expect(container.textContent).not.toMatch(/value|valor=|=\w/iu);
  });
});

describe("PublicAuditReportView browser state integration", () => {
  afterEach(() => { cleanup(); showReportView("summary"); });

  it("adds the section to the cookies view only for reports with browser evidence", () => {
    showReportView("cookies");
    const { unmount } = render(<PublicAuditReportView report={publicAuditReportV2Fixture("browser-state")} />);
    expect(screen.getByRole("heading", { name: "Qué guarda tu navegador y con quién se conecta" })).toBeInTheDocument();
    unmount();
  });

  it("states the measurement date and the clean-profile conditions without any legal wording", () => {
    render(<PublicAuditReportBrowserStateSection evidence={publicAuditReportV2Fixture("browser-state").evidence} notice="visible" />);
    const section = screen.getByRole("region", { name: /Qué guarda tu navegador y con quién se conecta/u });
    expect(within(section).getByText(/Fecha de observación:/u).closest("p")).toHaveTextContent("UTC.");
    expect(within(section).getByText(/Condiciones de medición:/u).closest("p")).toHaveTextContent(
      "Observación pasiva en un navegador de perfil limpio, sin historial ni cookies previas. No se interactuó con el aviso de cookies.",
    );
    expect(section).not.toHaveTextContent(/infracción|sancion|acceso a/iu);
  });

  it("keeps reports without browser evidence unchanged", () => {
    showReportView("cookies");
    render(<PublicAuditReportView report={publicAuditReportFixture()} />);
    expect(screen.queryByRole("heading", { name: "Qué guarda tu navegador y con quién se conecta" })).not.toBeInTheDocument();
  });
});

describe("PublicAuditReportBrowserStateSection after rejecting (phase rejected)", () => {
  afterEach(cleanup);

  /** Two post-click rows derived from the before-choice fixture, with their own identities and phase. */
  function evidenceWithRejected(rejected: "two" | "none") {
    const before = publicAuditReportV2Fixture("browser-state").evidence;
    if (rejected === "none") return before;
    const after = before.filter((row) => row.type === "cookie").slice(0, 2).map((row, index) => ({
      ...row, phase: "rejected", observedAt: "2026-12-16T10:00:09.000Z",
      evidenceRef: `123e4567-e89b-42d3-a456-42661417030${index}`,
    }));
    return [...before, ...after] as typeof before;
  }

  it("shows the post-click state under its own heading, with its own totals and without mixing the before-choice rows", () => {
    render(<PublicAuditReportBrowserStateSection evidence={evidenceWithRejected("two")} phase="rejected" />);

    const section = screen.getByRole("region", { name: /Qué guarda tu navegador y con quién se conecta/u });
    expect(section).toHaveAttribute("id", "public-audit-browser-state-rejected");
    expect(screen.getByText("Estado observado tras rechazar")).toBeInTheDocument();
    const totals = screen.getByLabelText("Totales observados");
    expect(within(totals).getByText("Cookies").closest(".ds-metric-tile")).toHaveTextContent("2");
    // Only the two post-click cookies are listed: the before-choice storage and request rows stay out of this section.
    const table = screen.getByRole("table", { name: "Detalle observado" });
    expect(within(table).getAllByRole("row")).toHaveLength(3);
  });

  it("keeps the date but not the passive-observation conditions, which deny the reject click that this phase made", () => {
    render(<PublicAuditReportBrowserStateSection evidence={evidenceWithRejected("two")} phase="rejected" />);

    const section = screen.getByRole("region", { name: /Qué guarda tu navegador y con quién se conecta/u });
    expect(section).toHaveTextContent("con un único clic en el control de rechazo");
    expect(within(section).getByText(/Fecha de observación:/u)).toBeInTheDocument();
    expect(section).not.toHaveTextContent("No se interactuó con el aviso de cookies");
    expect(within(section).queryByText(/Condiciones de medición:/u)).toBeNull();
  });

  it("gives the two phase regions distinct accessible names", () => {
    const evidence = evidenceWithRejected("two");
    const { container } = render(<>
      <PublicAuditReportBrowserStateSection evidence={evidence} />
      <PublicAuditReportBrowserStateSection evidence={evidence} phase="rejected" />
    </>);
    const names = [...container.querySelectorAll("section.ds-report-block")].map((section) =>
      section.getAttribute("aria-labelledby")!.split(" ").map((id) => container.querySelector(`#${id}`)!.textContent).join(" "));
    expect(names).toEqual([
      "Estado observado antes de elegir Qué guarda tu navegador y con quién se conecta",
      "Estado observado tras rechazar Qué guarda tu navegador y con quién se conecta",
    ]);
  });

  it("keeps the before-choice section unchanged and renders nothing for the rejected phase when there is no post-click state", () => {
    const { container } = render(<PublicAuditReportBrowserStateSection evidence={evidenceWithRejected("none")} phase="rejected" />);
    expect(container).toBeEmptyDOMElement();
    cleanup();
    render(<PublicAuditReportBrowserStateSection evidence={evidenceWithRejected("two")} />);
    expect(screen.getByRole("region", { name: /Qué guarda tu navegador y con quién se conecta/u })).toHaveAttribute("id", "public-audit-browser-state");
    expect(screen.getByLabelText("Totales observados")).toHaveTextContent("3");
  });
});

describe("PublicAuditReportBrowserStateSection hostile input", () => {
  afterEach(cleanup);

  it("does not render a value field smuggled into the published evidence", () => {
    const evidence = publicAuditReportV2Fixture("browser-state").evidence.map((item) => ({ ...item, value: "CANARY_VALUE_42" }));
    const { container } = render(<PublicAuditReportBrowserStateSection evidence={evidence as never} />);
    expect(container.textContent).not.toContain("CANARY_VALUE_42");
    expect(container.innerHTML).not.toContain("CANARY_VALUE_42");
  });

  it("renders a hostile key name as text, never as markup", () => {
    const evidence = publicAuditReportV2Fixture("browser-state").evidence.map((item) =>
      item.type === "web_storage" ? { ...item, keyName: "<img src=x onerror=alert(1)>" } : item);
    const { container } = render(<PublicAuditReportBrowserStateSection evidence={evidence} />);
    expect(container.querySelector("img")).toBeNull();
    expect(screen.getAllByText("<img src=x onerror=alert(1)>")).toHaveLength(2);
  });
});
