import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PublicAuditV2ReadApiError } from "./public-audit-v2-api.js";
import { PublicAuditV2Page, type PublicAuditV2ReadApi } from "./public-audit-v2-page.js";

vi.mock("./report/public-audit-report.js", () => ({
  PublicAuditReportView: ({ report }: { report: { hostname: string } }) => (
    <main aria-label="Informe público de auditoría"><h1 tabIndex={-1}>Informe V2: {report.hostname}</h1></main>
  ),
}));

// Límite explícito para esperas asíncronas: la cadena de promesas simuladas tarda >1 s con la máquina saturada
// (carga 60-116). No sube el timeout global; una condición que nunca se cumple sigue fallando.
const ASYNC_WAIT = { timeout: 5000 };

const REPORT_ID = "123e4567-e89b-42d3-a456-426614174200";
const HISTORY = [{
  reportId: REPORT_ID,
  hostname: "example.org",
  status: "incomplete" as const,
  completedAt: "2026-12-10T12:00:00.000Z",
  score: null,
  methodology: "previous" as const,
  provisionalHttpNote: false,
}];

describe("public audit V2 entry", () => {
  afterEach(() => {
    cleanup();
    delete document.documentElement.dataset.theme;
    document.cookie = "ds-theme=; Path=/; Max-Age=0";
  });

  beforeEach(() => {
    window.history.replaceState({}, "", "/app/v2/");
  });

  it.each(["complete", "incomplete"] as const)("opens and announces a %s report", async (state) => {
    const jobId = "11111111-1111-4111-8111-111111111111";
    window.history.replaceState({}, "", `/app/v2/?audit-job=${jobId}&audit-host=example.org`);
    const api = createReadApi({ report: { reportId: REPORT_ID, hostname: "example.org" } });
    const admissionApi = { requestAnalysis: vi.fn(), loadJob: vi.fn().mockResolvedValue({ jobId, hostname: "example.org", state, reportId: REPORT_ID, queuedAt: "2026-12-15T10:00:00.000Z", startedAt: null, finishedAt: "2026-12-15T10:01:00.000Z", progress: null, errorCode: null }) };
    render(<PublicAuditV2Page api={api} admissionApi={admissionApi} />);
    const heading = await screen.findByRole("heading", { name: "Informe V2: example.org" }, ASYNC_WAIT);
    expect(heading).toHaveFocus();
    expect(window.location.search).toBe(`?audit-report=${REPORT_ID}&audit-host=example.org`);
    expect(screen.getByText("El análisis ha terminado. Se muestra el informe de example.org.")).toBeInTheDocument();
  });

  it("keeps one live region mounted from the progress view and fills it only after the automatic report opens", async () => {
    const jobId = "11111111-1111-4111-8111-111111111111";
    window.history.replaceState({}, "", `/app/v2/?audit-job=${jobId}&audit-host=example.org`);
    const api = createReadApi({ report: { reportId: REPORT_ID, hostname: "example.org" } });
    const admissionApi = { requestAnalysis: vi.fn(), loadJob: vi.fn().mockResolvedValue({ jobId, hostname: "example.org", state: "incomplete", reportId: REPORT_ID, queuedAt: "2026-12-15T10:00:00.000Z", startedAt: null, finishedAt: "2026-12-15T10:01:00.000Z", progress: null, errorCode: null }) };
    render(<PublicAuditV2Page api={api} admissionApi={admissionApi} />);
    const region = liveRegion();
    expect(region).toHaveAttribute("role", "status");
    expect(region).toHaveAttribute("aria-live", "polite");
    expect(region).toBeEmptyDOMElement();

    await screen.findByRole("heading", { name: "Informe V2: example.org" }, ASYNC_WAIT);
    expect(liveRegion()).toBe(region);
    expect(document.querySelectorAll(".ds-audit-v2__announcement")).toHaveLength(1);
    expect(region).toHaveTextContent("El análisis ha terminado. Se muestra el informe de example.org.");
  });

  it("shows a missing report error without announcing success", async () => {
    const jobId = "11111111-1111-4111-8111-111111111111";
    window.history.replaceState({}, "", `/app/v2/?audit-job=${jobId}&audit-host=example.org`);
    const api = createReadApi({});
    api.loadReport.mockRejectedValue(new PublicAuditV2ReadApiError("http_error", 404));
    const admissionApi = { requestAnalysis: vi.fn(), loadJob: vi.fn().mockResolvedValue({ jobId, hostname: "example.org", state: "incomplete", reportId: REPORT_ID, queuedAt: "2026-12-15T10:00:00.000Z", startedAt: null, finishedAt: "2026-12-15T10:01:00.000Z", progress: null, errorCode: null }) };
    render(<PublicAuditV2Page api={api} admissionApi={admissionApi} />);
    expect(await screen.findByRole("alert", undefined, ASYNC_WAIT)).toHaveTextContent("No se encontró el informe solicitado. Comprueba el enlace o consulta el historial del dominio.");
    expect(screen.queryByText(/El análisis ha terminado/u)).not.toBeInTheDocument();
  });

  it("opens the request view at /app/v2/ with its own h1, three plain steps and no other option", () => {
    const api = createReadApi({});
    const admissionApi = { requestAnalysis: vi.fn(), loadJob: vi.fn() };
    render(<PublicAuditV2Page api={api} admissionApi={admissionApi} />);

    expect(screen.getByRole("heading", { level: 1, name: "Mira qué hace una web con tus datos" })).toBeInTheDocument();
    expect(screen.getByRole("list", { name: "Pasos del análisis" }).querySelectorAll("li")).toHaveLength(3);
    expect(screen.queryByRole("link", { name: "Consultar informes anteriores" })).not.toBeInTheDocument();
    expect([...screen.getByRole("main").querySelectorAll("a")].map((link) => link.textContent)).toEqual(["Condiciones de uso"]);
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Auditar" })).toBeInTheDocument();
    expect(screen.queryByLabelText("Dominio", { exact: true })).not.toBeInTheDocument();
    expect(screen.queryByText(/V2|Análisis de esta sesión/u)).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /^#/u })).not.toBeInTheDocument();
    expect(document.querySelector('a[href^="#"]')).toBeNull();
    expect(api.loadHistory).not.toHaveBeenCalled();
    expectSharedPublicShell();
  });

  it("opens the history form without a domain at ?view=history", () => {
    openHistoryView();
    render(<PublicAuditV2Page api={createReadApi({})} />);

    expect(screen.getByRole("heading", { level: 1, name: "Consulta el historial de una web" })).toBeInTheDocument();
    expect(screen.getByLabelText("Dominio", { exact: true })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Solicitar un análisis nuevo" })).toHaveAttribute("href", "/app/v2/");
    expect(screen.queryByText(/V2/u)).not.toBeInTheDocument();
  });

  it("looks up a domain history and links each report within /app/v2/", async () => {
    openHistoryView();
    const api = createReadApi({ history: HISTORY });
    const admissionApi = { requestAnalysis: vi.fn(), loadJob: vi.fn() };
    render(<PublicAuditV2Page api={api} admissionApi={admissionApi} />);
    expectSharedPublicShell();

    fireEvent.change(screen.getByLabelText("Dominio"), { target: { value: "EXAMPLE.ORG." } });
    fireEvent.click(screen.getByRole("button", { name: "Buscar informes" }));

    expect(await screen.findByText(/Informe del 10 dic 2026, 13:00/u, undefined, ASYNC_WAIT)).toBeInTheDocument();
    expectSharedPublicShell();
    expect(api.loadHistory).toHaveBeenCalledWith("example.org");
    expect(screen.getByText("Sin nota · no se pudo comprobar lo suficiente")).toBeInTheDocument();
    expect(screen.getByText("Terminado con partes sin comprobar")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Informe del/ })).toHaveAttribute(
      "href",
      `/app/v2/?audit-report=${REPORT_ID}&audit-host=example.org`,
    );
    expect(admissionApi.requestAnalysis).not.toHaveBeenCalled();
    expect(admissionApi.loadJob).not.toHaveBeenCalled();
  });

  it("shows an honest empty state that links to the request view", async () => {
    openHistoryView();
    const api = createReadApi({ history: [] });
    render(<PublicAuditV2Page api={api} />);

    fireEvent.change(screen.getByLabelText("Dominio"), { target: { value: "example.org" } });
    fireEvent.click(screen.getByRole("button", { name: "Buscar informes" }));

    expect(await screen.findByRole("heading", { level: 2, name: "Todavía no hay informes de example.org" }, ASYNC_WAIT)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Solicitar análisis" })).toHaveAttribute("href", "/app/v2/");
    expectSharedPublicShell();
  });

  it("does not reveal raw network errors", async () => {
    openHistoryView();
    const api = createReadApi({ historyError: new Error("database password: private") });
    render(<PublicAuditV2Page api={api} />);

    fireEvent.change(screen.getByLabelText("Dominio"), { target: { value: "example.org" } });
    fireEvent.click(screen.getByRole("button", { name: "Buscar informes" }));

    expect(await screen.findByRole("alert", undefined, ASYNC_WAIT)).toHaveTextContent("No se pudo consultar el historial público.");
    expect(screen.queryByText(/password|private/iu)).not.toBeInTheDocument();
    expectSharedPublicShell();
  });

  it("keeps the shared shell visible while a report is loading", () => {
    window.history.replaceState({}, "", `/app/v2/?audit-report=${REPORT_ID}&audit-host=example.org`);
    const api = createReadApi({ reportPending: true });
    render(<PublicAuditV2Page api={api} />);

    expect(screen.getByRole("heading", { name: "Cargando el informe público V2" })).toBeInTheDocument();
    // Reserva el alto de una pantalla para que el pie no se desplace (CLS) cuando llegue el informe.
    expect(screen.getByRole("main")).toHaveClass("ds-audit-v2--loading");
    expectSharedPublicShell();
  });

  it("uses the shared theme control: dark is the default and light is marked on the document", () => {
    render(<PublicAuditV2Page api={createReadApi({})} />);

    expect(document.documentElement).not.toHaveAttribute("data-theme");
    fireEvent.click(screen.getByRole("button", { name: "Cambiar a modo claro" }));

    expect(document.documentElement).toHaveAttribute("data-theme", "light");
    expect(document.cookie).toContain("ds-theme=light");
    expect(screen.getByRole("button", { name: "Cambiar a modo oscuro" })).toBeVisible();
  });

  it("loads a report from its direct URL and binds the expected hostname", async () => {
    window.history.replaceState({}, "", `/app/v2/?audit-report=${REPORT_ID}&audit-host=example.org`);
    const report = { reportId: REPORT_ID, hostname: "example.org" };
    const api = createReadApi({ report });
    render(<PublicAuditV2Page api={api} />);

    expect(await screen.findByText("Informe V2: example.org", undefined, ASYNC_WAIT)).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Informe V2: example.org" })).not.toHaveFocus();
    expect(screen.queryByText(/El análisis ha terminado/u)).not.toBeInTheDocument();
    expect(liveRegion()).toBeEmptyDOMElement();
    expectSharedPublicShell();
    expect(api.loadReport).toHaveBeenCalledWith(REPORT_ID, "example.org");
    expect(screen.getByRole("link", { name: "Volver al historial de example.org" })).toHaveAttribute(
      "href",
      "/app/v2/?audit-host=example.org",
    );
  });

  it("explains that a reused report is not a new analysis, and omits the notice otherwise", async () => {
    window.history.replaceState({}, "", `/app/v2/?audit-report=${REPORT_ID}&audit-host=example.org&audit-reused=1`);
    const reused = render(<PublicAuditV2Page api={createReadApi({ report: { reportId: REPORT_ID, hostname: "example.org" } })} />);
    expect(await screen.findByText("Informe V2: example.org", undefined, ASYNC_WAIT)).toBeInTheDocument();
    expect(screen.getByText("Este resultado corresponde a un informe ya existente. No se inicia un análisis nuevo con esta consulta.")).toBeInTheDocument();
    reused.unmount();
    window.history.replaceState({}, "", `/app/v2/?audit-report=${REPORT_ID}&audit-host=example.org`);
    render(<PublicAuditV2Page api={createReadApi({ report: { reportId: REPORT_ID, hostname: "example.org" } })} />);
    expect(await screen.findByText("Informe V2: example.org", undefined, ASYNC_WAIT)).toBeInTheDocument();
    expect(screen.queryByText(/informe ya existente/u)).not.toBeInTheDocument();
  });

  it("rejects malformed report identifiers without making a request", async () => {
    window.history.replaceState({}, "", "/app/v2/?audit-report=bad&audit-host=example.org");
    const api = createReadApi({});
    render(<PublicAuditV2Page api={api} />);

    expect(await screen.findByRole("alert", undefined, ASYNC_WAIT)).toHaveTextContent("El identificador del informe no es válido.");
    expectSharedPublicShell();
    expect(api.loadReport).not.toHaveBeenCalled();
  });

  it("opens the progress view from its URL without loading history or reports", async () => {
    const JOB = "11111111-1111-4111-8111-111111111111";
    window.history.replaceState({}, "", `/app/v2/?audit-job=${JOB}&audit-host=example.org`);
    const api = createReadApi({});
    const admissionApi = {
      requestAnalysis: vi.fn(),
      loadJob: vi.fn().mockResolvedValue({
        jobId: JOB, hostname: "example.org", state: "running", queuedAt: "2026-12-15T10:00:00.000Z",
        startedAt: "2026-12-15T10:00:05.000Z", finishedAt: null, progress: { stage: "capture", code: "started" },
        errorCode: null, failureCategory: null, failureStage: null, reportId: null,
      }),
    };
    render(<PublicAuditV2Page api={api} admissionApi={admissionApi} />);

    expect(await screen.findByRole("heading", { level: 2, name: "Captura" }, ASYNC_WAIT)).toBeInTheDocument();
    expect(screen.getByRole("list", { name: "Pasos del análisis" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1, name: "example.org" })).toBeInTheDocument();
    expectSharedPublicShell();
    expect(admissionApi.loadJob).toHaveBeenCalledWith("example.org", JOB);
    expect(api.loadHistory).not.toHaveBeenCalled();
    expect(api.loadReport).not.toHaveBeenCalled();
  });

  it("rejects a malformed job link without any request", () => {
    window.history.replaceState({}, "", "/app/v2/?audit-job=bad&audit-host=example.org");
    const api = createReadApi({});
    const admissionApi = { requestAnalysis: vi.fn(), loadJob: vi.fn() };
    render(<PublicAuditV2Page api={api} admissionApi={admissionApi} />);

    expect(screen.getByRole("alert")).toHaveTextContent("El enlace de este análisis no es válido");
    expect(admissionApi.loadJob).not.toHaveBeenCalled();
    expect(api.loadHistory).not.toHaveBeenCalled();
  });

  it("rejects invalid domains before requesting history", async () => {
    openHistoryView();
    const api = createReadApi({});
    render(<PublicAuditV2Page api={api} />);

    fireEvent.change(screen.getByLabelText("Dominio"), { target: { value: "localhost" } });
    fireEvent.click(screen.getByRole("button", { name: "Buscar informes" }));

    expect(await screen.findByRole("alert", undefined, ASYNC_WAIT)).toHaveTextContent("Escribe un dominio público válido.");
    expect(api.loadHistory).not.toHaveBeenCalled();
  });
});

function openHistoryView(): void {
  window.history.replaceState({}, "", "/app/v2/?view=history");
}

function createReadApi(options: {
  history?: typeof HISTORY;
  historyError?: Error;
  reportPending?: boolean;
  report?: { reportId: string; hostname: string };
}): PublicAuditV2ReadApi & { loadHistory: ReturnType<typeof vi.fn>; loadReport: ReturnType<typeof vi.fn>; loadReportSummary: ReturnType<typeof vi.fn> } {
  const loadHistory = vi.fn(async () => {
    if (options.historyError) throw options.historyError;
    return options.history ?? [];
  });
  const loadReport = vi.fn(async () => {
    if (options.reportPending) return new Promise<never>(() => {});
    if (!options.report) throw new Error("unexpected_report_read");
    return options.report as never;
  });
  const loadReportSummary = vi.fn(async (): Promise<never> => {
    throw new PublicAuditV2ReadApiError("http_error", 404);
  });
  return { loadHistory, loadReport, loadReportSummary };
}

function liveRegion(): HTMLElement {
  const region = document.querySelector<HTMLElement>(".ds-audit-v2__announcement");
  if (region === null) throw new Error("Falta la región de aviso de V2.");
  return region;
}

function expectSharedPublicShell(): void {
  const navigation = screen.getByRole("navigation", { name: "Navegación principal" });
  expect(within(navigation).getAllByRole("link").map(({ textContent }) => textContent?.trim())).toEqual([
    "Inicio",
    "Qué hacemos",
    "Para personas",
    "Para empresas",
    "Actualidad",
  ]);
  expect(within(navigation).getByRole("link", { name: "Para personas" })).toHaveAttribute(
    "href",
    "/desarrollo-seguro/para-personas.html",
  );
  expect(within(document.querySelector(".ds-public-shell-header") as HTMLElement)
    .getByRole("link", { name: "Analizar una web" }))
    .toHaveAttribute("href", "/app/");
  const footer = screen.getByRole("contentinfo");
  expect(within(footer).getAllByRole("link").map(({ textContent }) => textContent?.trim())).toEqual([
    "DesarrolloSeguro",
    "Inicio",
    "Qué hacemos",
    "Para personas",
    "Para empresas",
    "Actualidad",
    "Analizar una web",
    "Política de privacidad",
  ]);
}
