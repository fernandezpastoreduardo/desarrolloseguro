import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PublicAuditV2AdmissionApiError, type PublicAuditV2Job } from "../public-audit-v2-admission-api.js";
import { PublicAuditV2ProgressPage } from "./progress-page.js";
import { FINAL_STATE_HOLD_MS } from "./report-opening.js";

const JOB = "11111111-1111-4111-8111-111111111111";
const REPORT = "22222222-2222-4222-8222-222222222222";
const target = { jobId: JOB, hostname: "example.org" };
const OPTIONS = { intervalMs: 1000, budgetMs: 60_000 };
const snap = (patch: Partial<PublicAuditV2Job> = {}): PublicAuditV2Job => ({
  jobId: JOB, hostname: "example.org", state: "queued", queuedAt: "2026-12-15T10:00:00.000Z",
  startedAt: null, finishedAt: null, progress: null, errorCode: null, failureCategory: null, failureStage: null, reportId: null, ...patch,
});
const running = (stage: NonNullable<PublicAuditV2Job["progress"]>["stage"], code: NonNullable<PublicAuditV2Job["progress"]>["code"]) =>
  snap({ state: "running", startedAt: "2026-12-15T10:00:05.000Z", progress: { stage, code } });
const tick = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
const stepNamed = (name: RegExp) =>
  within(screen.getByRole("list", { name: "Pasos del análisis" })).getByText(name).closest("li") as HTMLElement;

beforeEach(() => vi.useFakeTimers());
afterEach(() => { cleanup(); vi.useRealTimers(); });

const authorize = () => fireEvent.click(screen.getByRole("checkbox", { name: /^Confirmo que soy titular/u }));

describe("PublicAuditV2ProgressPage", () => {
  it.each(["complete", "incomplete"] as const)("opens a %s report once", async (state) => {
    const onComplete = vi.fn();
    const loadJob = vi.fn().mockResolvedValue(snap({ state, reportId: REPORT, finishedAt: "2026-12-15T10:01:00.000Z" }));
    render(<PublicAuditV2ProgressPage target={target} api={{ loadJob }} options={OPTIONS} onComplete={onComplete} />);
    await tick(0);
    expect(onComplete).toHaveBeenCalledOnce();
    expect(onComplete).toHaveBeenCalledWith(REPORT, "example.org");
  });

  it("holds the final state for 1500 ms after a live running to complete transition, then opens once", async () => {
    const onComplete = vi.fn();
    const loadJob = vi.fn()
      .mockResolvedValueOnce(running("assembly", "started"))
      .mockResolvedValue(snap({ state: "complete", startedAt: "2026-12-15T10:00:05.000Z", finishedAt: "2026-12-15T10:01:00.000Z", reportId: REPORT }));
    render(<PublicAuditV2ProgressPage target={target} api={{ loadJob }} options={OPTIONS} onComplete={onComplete} />);
    await tick(0);
    await tick(1000);
    expect(screen.getAllByText("Superado")).toHaveLength(4);
    expect(screen.getByRole("heading", { level: 2, name: "Informe listo" })).toBeInTheDocument();
    expect(onComplete).not.toHaveBeenCalled();
    await tick(FINAL_STATE_HOLD_MS - 1);
    expect(onComplete).not.toHaveBeenCalled();
    await tick(1);
    expect(onComplete).toHaveBeenCalledOnce();
    expect(onComplete).toHaveBeenCalledWith(REPORT, "example.org");
    await tick(5000);
    expect(onComplete).toHaveBeenCalledOnce();
  });

  it("opens at once when the link is pressed during the hold and cancels the timer", async () => {
    const onComplete = vi.fn();
    const loadJob = vi.fn()
      .mockResolvedValueOnce(running("assembly", "started"))
      .mockResolvedValue(snap({ state: "complete", startedAt: "2026-12-15T10:00:05.000Z", finishedAt: "2026-12-15T10:01:00.000Z", reportId: REPORT }));
    render(<PublicAuditV2ProgressPage target={target} api={{ loadJob }} options={OPTIONS} onComplete={onComplete} />);
    await tick(0);
    await tick(1000);
    await act(async () => { fireEvent.click(screen.getByRole("link", { name: "Abrir el informe" })); });
    expect(onComplete).toHaveBeenCalledOnce();
    await tick(FINAL_STATE_HOLD_MS * 2);
    expect(onComplete).toHaveBeenCalledOnce();
  });

  it("leaves no pending opening timer when unmounted during the hold", async () => {
    const onComplete = vi.fn();
    const loadJob = vi.fn()
      .mockResolvedValueOnce(running("assembly", "started"))
      .mockResolvedValue(snap({ state: "complete", startedAt: "2026-12-15T10:00:05.000Z", finishedAt: "2026-12-15T10:01:00.000Z", reportId: REPORT }));
    const { unmount } = render(<PublicAuditV2ProgressPage target={target} api={{ loadJob }} options={OPTIONS} onComplete={onComplete} />);
    await tick(0);
    await tick(1000);
    unmount();
    expect(vi.getTimerCount()).toBe(0);
    await tick(FINAL_STATE_HOLD_MS * 2);
    expect(onComplete).not.toHaveBeenCalled();
  });

  it("rejects an invalid link without calling the API and offers to request an analysis", () => {
    const loadJob = vi.fn();
    render(<PublicAuditV2ProgressPage target={null} api={{ loadJob }} />);
    expect(screen.getByRole("alert")).toHaveTextContent("El enlace de este análisis no es válido");
    expect(screen.getByRole("link", { name: "Solicitar análisis" })).toHaveAttribute("href", "/app/v2/");
    expect(loadJob).not.toHaveBeenCalled();
  });

  it("shows the queued job, then the running steps with aria-current on the current one", async () => {
    const loadJob = vi.fn().mockResolvedValueOnce(snap()).mockResolvedValue(running("consent", "started"));
    render(<PublicAuditV2ProgressPage target={target} api={{ loadJob }} options={OPTIONS} timeZone="UTC" />);
    expect(screen.getByRole("heading", { level: 1, name: "example.org" })).toBeInTheDocument();
    await tick(0);
    expect(screen.getByText("Esperando turno")).toBeInTheDocument();
    expect(screen.getAllByText("Pendiente")).toHaveLength(4);
    expect(document.querySelector("[aria-current='step']")).toBeNull();

    await tick(1000);
    expect(within(stepNamed(/Consentimiento/u)).getByText("En curso")).toBeInTheDocument();
    expect(stepNamed(/Consentimiento/u)).toHaveAttribute("aria-current", "step");
    expect(document.querySelectorAll("[aria-current='step']")).toHaveLength(1);
    expect(within(stepNamed(/Conexión/u)).getByText("Superado")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: "Consentimiento" })).toBeInTheDocument();
    expect(screen.getByText("Empezó a las 10:00 · lleva", { exact: false })).toBeInTheDocument();
  });

  it("follows the real engine sequence without going back, and never shows the queue while running", async () => {
    const loadJob = vi.fn()
      .mockResolvedValueOnce(running("navigation", "started"))
      .mockResolvedValueOnce(running("deterministic_checks", "completed"))
      .mockResolvedValueOnce(running("capture", "completed"))
      .mockResolvedValue(running("assembly", "completed"));
    render(<PublicAuditV2ProgressPage target={target} api={{ loadJob }} options={OPTIONS} />);
    await tick(0);
    expect(screen.getByRole("heading", { level: 2, name: "Conexión" })).toBeInTheDocument();
    await tick(1000);
    expect(screen.queryByText("Esperando turno")).not.toBeInTheDocument();
    expect(screen.getByText("Qué estamos comprobando")).toBeInTheDocument();
    // Tras las mediciones, «Anotar» aparece En curso a la espera de su started real; «Probar el aviso» sigue Pendiente.
    expect(screen.getByRole("heading", { level: 2, name: "Captura" })).toBeInTheDocument();
    expect(within(stepNamed(/Conexión/u)).getByText("Superado")).toBeInTheDocument();
    expect(within(stepNamed(/Captura/u)).getByText("En curso")).toBeInTheDocument();
    expect(within(stepNamed(/Consentimiento/u)).getByText("Pendiente")).toBeInTheDocument();
    await tick(1000);
    // El real prevalece: capture completado pasa a «Superado» y la siguiente, «Probar el aviso», a En curso.
    expect(within(stepNamed(/Captura/u)).getByText("Superado")).toBeInTheDocument();
    expect(within(stepNamed(/Consentimiento/u)).getByText("En curso")).toBeInTheDocument();
    await tick(1000);
    expect(screen.getByRole("heading", { level: 2, name: "Informe" })).toBeInTheDocument();
    expect(screen.getAllByText("Superado")).toHaveLength(4);
  });

  it("starts from what the server says after a reload", async () => {
    const loadJob = vi.fn().mockResolvedValue(running("capture", "started"));
    const first = render(<PublicAuditV2ProgressPage target={target} api={{ loadJob: vi.fn().mockResolvedValue(running("consent", "started")) }} options={OPTIONS} />);
    await tick(0);
    expect(within(stepNamed(/Captura/u)).getByText("Superado")).toBeInTheDocument();
    first.unmount();
    render(<PublicAuditV2ProgressPage target={target} api={{ loadJob }} options={OPTIONS} />);
    await tick(0);
    expect(within(stepNamed(/Captura/u)).getByText("En curso")).toBeInTheDocument();
    expect(within(stepNamed(/Conexión/u)).getByText("Superado")).toBeInTheDocument();
    expect(within(stepNamed(/Consentimiento/u)).getByText("Pendiente")).toBeInTheDocument();
  });

  it("announces only when the step or the state changes, never on a plain poll", async () => {
    const loadJob = vi.fn()
      .mockResolvedValueOnce(running("consent", "started"))
      .mockResolvedValueOnce(running("consent", "started"))
      .mockResolvedValue(running("luna_analysis", "started"));
    render(<PublicAuditV2ProgressPage target={target} api={{ loadJob }} options={OPTIONS} />);
    await tick(0);
    const live = document.querySelector(".ds-progress__live") as HTMLElement;
    const first = live.textContent;
    expect(first).toContain("Paso 3 de 4");
    const mutations = vi.fn();
    new MutationObserver(mutations).observe(live, { childList: true, characterData: true, subtree: true });
    await tick(1000);
    await Promise.resolve();
    expect(live.textContent).toBe(first);
    expect(mutations).not.toHaveBeenCalled();
    await tick(2000);
    expect(live.textContent).toContain("Paso 4 de 4");
  });

  it("explains a partial step with a notice", async () => {
    const loadJob = vi.fn().mockResolvedValue(running("consent", "partial"));
    render(<PublicAuditV2ProgressPage target={target} api={{ loadJob }} options={OPTIONS} />);
    await tick(0);
    expect(within(stepNamed(/Consentimiento/u)).getByText("Incompleto")).toBeInTheDocument();
    expect(screen.getByText(/ha comprobado solo una parte/u)).toBeInTheDocument();
  });

  it("shows the approved cause and the way out of a failed analysis, without a report link", async () => {
    const loadJob = vi.fn().mockResolvedValue(snap({
      state: "failed", startedAt: "2026-12-15T10:00:05.000Z", finishedAt: "2026-12-15T10:01:00.000Z", errorCode: "consent_incomplete", failureCategory: "timeout_page",
    }));
    render(<PublicAuditV2ProgressPage target={target} api={{ loadJob }} options={OPTIONS} timeZone="UTC" />);
    await tick(0);
    expect(screen.getAllByText("No se pudo terminar").length).toBeGreaterThan(0);
    expect(screen.getByText("La página no terminó de responder dentro del tiempo previsto para esta observación. La comprobación quedó incompleta.")).toBeInTheDocument();
    expect(screen.getByText("El resultado no permite determinar la presencia ni la ausencia de un incumplimiento.")).toBeInTheDocument();
    expect(screen.getByText("De este intento no se emite informe ni nota.")).toBeInTheDocument();
    expect(screen.getByText("El análisis se ha parado antes de terminar. La causa indicada aparece a continuación. Puedes pulsar «Reintentar» para empezar uno nuevo.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Solicitar de nuevo" })).toHaveAttribute("href", "/app/v2/");
    expect(screen.getByRole("link", { name: "Consultar historial" })).toHaveAttribute("href", "/app/v2/?audit-host=example.org");
    expect(screen.getAllByText("Sin información")).toHaveLength(4);
    expect(screen.queryByRole("link", { name: "Abrir el informe" })).not.toBeInTheDocument();
    expect(screen.queryByText(/consent_incomplete|Fallo interno|Error de red/u)).not.toBeInTheDocument();
    expect(screen.getByText("Empezó a las 10:00 · terminó a las 10:01 · duró 55 s")).toBeInTheDocument();
  });

  // Dictamen 33: solo se anuncia una causa cuando de verdad se muestra una.
  it.each([null, "undetermined_cause"] as const)(
    "sin causa que mostrar (%s) no anuncia ninguna", async (failureCategory) => {
      const loadJob = vi.fn().mockResolvedValue(snap({ state: "failed", finishedAt: "2026-12-15T10:01:00.000Z", failureCategory }));
      render(<PublicAuditV2ProgressPage target={target} api={{ loadJob }} options={OPTIONS} />);
      await tick(0);
      expect(screen.getByText("El análisis se ha parado antes de terminar. Puedes pulsar «Reintentar» para empezar uno nuevo.")).toBeInTheDocument();
      expect(screen.queryByText(/La causa indicada|nada que hayas hecho/u)).not.toBeInTheDocument();
    });

  it.each(["internal_failure", "timeout_probe"] as const)("con literal aprobado (%s) anuncia la causa", async (failureCategory) => {
    const loadJob = vi.fn().mockResolvedValue(snap({ state: "failed", finishedAt: "2026-12-15T10:01:00.000Z", failureCategory }));
    render(<PublicAuditV2ProgressPage target={target} api={{ loadJob }} options={OPTIONS} />);
    await tick(0);
    expect(screen.getByText(/La causa indicada aparece a continuación/u)).toBeInTheDocument();
  });

  it("«Reintentar» no pide nada sin la casilla y lo explica junto a ella", async () => {
    const loadJob = vi.fn().mockResolvedValue(snap({ state: "failed", finishedAt: "2026-12-15T10:01:00.000Z", failureCategory: null }));
    const requestAnalysis = vi.fn();
    render(<PublicAuditV2ProgressPage target={target} api={{ loadJob }} options={OPTIONS} requestApi={{ requestAnalysis }} navigate={vi.fn()} />);
    await tick(0);
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    await tick(0);
    expect(requestAnalysis).not.toHaveBeenCalled();
    const box = screen.getByRole("checkbox", { name: /^Confirmo que soy titular/u });
    expect(box).toBeRequired();
    expect(box).toHaveAttribute("aria-invalid", "true");
    expect(box).toHaveAccessibleDescription("Debes confirmar que eres titular del sitio o que tienes autorización para solicitar este análisis. El análisis no se iniciará hasta que confirmes esta autorización.");
    expect(box).toHaveFocus();
  });

  it("«Reintentar» pide un único análisis del mismo dominio y navega al trabajo nuevo", async () => {
    const loadJob = vi.fn().mockResolvedValue(snap({ state: "failed", finishedAt: "2026-12-15T10:01:00.000Z", failureCategory: null }));
    const requestAnalysis = vi.fn().mockResolvedValue({ jobId: REPORT, hostname: "example.org" });
    const navigate = vi.fn();
    render(<PublicAuditV2ProgressPage target={target} api={{ loadJob }} options={OPTIONS} requestApi={{ requestAnalysis }} navigate={navigate} />);
    await tick(0);
    authorize();
    const button = screen.getByRole("button", { name: "Reintentar" });
    fireEvent.click(button);
    fireEvent.click(button);
    await tick(0);
    expect(requestAnalysis).toHaveBeenCalledTimes(1);
    expect(requestAnalysis).toHaveBeenCalledWith("example.org");
    expect(navigate).toHaveBeenCalledWith(`/app/v2/?audit-job=${REPORT}&audit-host=example.org`);
  });

  it("si el reintento no se admite muestra el motivo en un aviso y permite repetir", async () => {
    const loadJob = vi.fn().mockResolvedValue(snap({ state: "failed", finishedAt: "2026-12-15T10:01:00.000Z" }));
    const requestAnalysis = vi.fn()
      .mockRejectedValueOnce(new PublicAuditV2AdmissionApiError("capacity"))
      .mockResolvedValue({ jobId: REPORT, hostname: "example.org" });
    const navigate = vi.fn();
    render(<PublicAuditV2ProgressPage target={target} api={{ loadJob }} options={OPTIONS} requestApi={{ requestAnalysis }} navigate={navigate} />);
    await tick(0);
    authorize();
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    await tick(0);
    expect(screen.getByRole("alert")).toHaveTextContent("Hay demasiados análisis en cola. Inténtalo de nuevo en unos minutos.");
    expect(navigate).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    await tick(0);
    expect(navigate).toHaveBeenCalledOnce();
  });

  it("offers the report link when the analysis finished", async () => {
    const loadJob = vi.fn().mockResolvedValue(snap({
      state: "incomplete", startedAt: "2026-12-15T10:00:05.000Z", finishedAt: "2026-12-15T10:01:00.000Z", reportId: REPORT,
    }));
    render(<PublicAuditV2ProgressPage target={target} api={{ loadJob }} options={OPTIONS} />);
    await tick(0);
    expect(screen.getAllByText("Superado")).toHaveLength(4);
    expect(screen.getByRole("link", { name: "Abrir el informe" })).toHaveAttribute("href", `/app/v2/?audit-report=${REPORT}&audit-host=example.org`);
  });

  it("stops after the poll budget and resumes with «Seguir comprobando»", async () => {
    const loadJob = vi.fn().mockResolvedValue(running("capture", "started"));
    render(<PublicAuditV2ProgressPage target={target} api={{ loadJob }} options={{ intervalMs: 1000, budgetMs: 1000 }} />);
    await tick(0);
    await tick(1000);
    expect(screen.getByText(/Se detuvo el seguimiento automático/u, { selector: "strong" })).toBeInTheDocument();
    const calls = loadJob.mock.calls.length;
    await tick(5000);
    expect(loadJob).toHaveBeenCalledTimes(calls);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Seguir comprobando" })); });
    expect(loadJob).toHaveBeenCalledTimes(calls + 1);
    expect(screen.queryByRole("button", { name: "Seguir comprobando" })).not.toBeInTheDocument();
  });

  it("shows a safe error when the job cannot be queried", async () => {
    const loadJob = vi.fn().mockRejectedValue(new PublicAuditV2AdmissionApiError("unavailable", 404));
    render(<PublicAuditV2ProgressPage target={target} api={{ loadJob }} options={OPTIONS} />);
    await tick(0);
    expect(screen.getByRole("alert")).toHaveTextContent("No se pudo comprobar el estado de este análisis");
    expect(screen.getByRole("link", { name: "Consultar historial" })).toBeInTheDocument();
  });

  it("stores nothing in the browser", async () => {
    const setItem = typeof Storage === "undefined" ? undefined : vi.spyOn(Storage.prototype, "setItem");
    const loadJob = vi.fn().mockResolvedValue(running("capture", "started"));
    render(<PublicAuditV2ProgressPage target={target} api={{ loadJob }} options={OPTIONS} />);
    await tick(1000);
    expect(setItem).not.toHaveBeenCalled();
    expect(document.cookie).toBe("");
  });
});
