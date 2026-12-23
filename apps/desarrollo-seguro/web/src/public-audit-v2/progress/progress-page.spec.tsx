import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  PUBLIC_AUDIT_V2_ERROR_CODES, PUBLIC_AUDIT_V2_STAGES, PublicAuditV2AdmissionApiError, type PublicAuditV2Job,
} from "../public-audit-v2-admission-api.js";
import { PublicAuditV2ProgressPage } from "./progress-page.js";
import { FINAL_STATE_HOLD_MS } from "./report-opening.js";

const JOB = "11111111-1111-4111-8111-111111111111";
const REPORT = "22222222-2222-4222-8222-222222222222";
const target = { jobId: JOB, hostname: "example.org" };
const OPTIONS = { intervalMs: 1000, maxPolls: 3 };
const snap = (patch: Partial<PublicAuditV2Job> = {}): PublicAuditV2Job => ({
  jobId: JOB, hostname: "example.org", state: "queued", queuedAt: "2026-12-15T10:00:00.000Z",
  startedAt: null, finishedAt: null, progress: null, errorCode: null, reportId: null, ...patch,
});
const running = (stage: NonNullable<PublicAuditV2Job["progress"]>["stage"], code: NonNullable<PublicAuditV2Job["progress"]>["code"]) =>
  snap({ state: "running", startedAt: "2026-12-15T10:00:05.000Z", progress: { stage, code } });
const tick = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
const stepNamed = (name: RegExp) =>
  within(screen.getByRole("list", { name: "Pasos del análisis" })).getByText(name).closest("li") as HTMLElement;

beforeEach(() => vi.useFakeTimers());
afterEach(() => { cleanup(); vi.useRealTimers(); });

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
    expect(screen.getAllByText("Superado")).toHaveLength(7);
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
    expect(screen.getAllByText("Pendiente")).toHaveLength(7);
    expect(document.querySelector("[aria-current='step']")).toBeNull();

    await tick(1000);
    expect(within(stepNamed(/Probar el aviso de cookies/u)).getByText("En curso")).toBeInTheDocument();
    expect(stepNamed(/Probar el aviso de cookies/u)).toHaveAttribute("aria-current", "step");
    expect(document.querySelectorAll("[aria-current='step']")).toHaveLength(1);
    expect(within(stepNamed(/Localizar la web/u)).getByText("Superado")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: "Probar el aviso de cookies" })).toBeInTheDocument();
    expect(screen.getByText("Empezó a las 10:00 · lleva", { exact: false })).toBeInTheDocument();
  });

  it("follows the real engine sequence without going back, and never shows the queue while running", async () => {
    const loadJob = vi.fn()
      .mockResolvedValueOnce(running("navigation", "started"))
      .mockResolvedValueOnce(running("deterministic_checks", "completed"))
      .mockResolvedValueOnce(running("capture", "completed"))
      .mockResolvedValue(running("assembly", "completed"));
    render(<PublicAuditV2ProgressPage target={target} api={{ loadJob }} options={{ intervalMs: 1000, maxPolls: 10 }} />);
    await tick(0);
    expect(screen.getByRole("heading", { level: 2, name: "Visitar la web" })).toBeInTheDocument();
    await tick(1000);
    expect(screen.queryByText("Esperando turno")).not.toBeInTheDocument();
    expect(screen.getByText("En marcha")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: "Hacer mediciones" })).toBeInTheDocument();
    expect(within(stepNamed(/Hacer mediciones/u)).getByText("Superado")).toBeInTheDocument();
    // Orden canónico: tras las mediciones solo se da por superado lo anterior, nunca «Anotar» ni «Probar el aviso».
    expect(within(stepNamed(/Anotar qué ocurre/u)).getByText("Pendiente")).toBeInTheDocument();
    expect(within(stepNamed(/Probar el aviso de cookies/u)).getByText("Pendiente")).toBeInTheDocument();
    await tick(1000);
    expect(screen.getByRole("heading", { level: 2, name: "Anotar qué ocurre" })).toBeInTheDocument();
    expect(within(stepNamed(/Anotar qué ocurre/u)).getByText("Superado")).toBeInTheDocument();
    expect(within(stepNamed(/Probar el aviso de cookies/u)).getByText("Pendiente")).toBeInTheDocument();
    await tick(1000);
    expect(screen.getByRole("heading", { level: 2, name: "Montar el informe" })).toBeInTheDocument();
    expect(screen.getAllByText("Superado")).toHaveLength(7);
  });

  it("starts from what the server says after a reload", async () => {
    const loadJob = vi.fn().mockResolvedValue(running("capture", "started"));
    const first = render(<PublicAuditV2ProgressPage target={target} api={{ loadJob: vi.fn().mockResolvedValue(running("consent", "started")) }} options={OPTIONS} />);
    await tick(0);
    expect(within(stepNamed(/Anotar qué ocurre/u)).getByText("Superado")).toBeInTheDocument();
    first.unmount();
    render(<PublicAuditV2ProgressPage target={target} api={{ loadJob }} options={OPTIONS} />);
    await tick(0);
    expect(within(stepNamed(/Anotar qué ocurre/u)).getByText("En curso")).toBeInTheDocument();
    expect(within(stepNamed(/Hacer mediciones/u)).getByText("Superado")).toBeInTheDocument();
    expect(within(stepNamed(/Probar el aviso de cookies/u)).getByText("Pendiente")).toBeInTheDocument();
  });

  it("announces only when the step or the state changes, never on a plain poll", async () => {
    const loadJob = vi.fn()
      .mockResolvedValueOnce(running("consent", "started"))
      .mockResolvedValueOnce(running("consent", "started"))
      .mockResolvedValue(running("luna_analysis", "started"));
    render(<PublicAuditV2ProgressPage target={target} api={{ loadJob }} options={{ intervalMs: 1000, maxPolls: 10 }} />);
    await tick(0);
    const live = document.querySelector(".ds-progress__live") as HTMLElement;
    const first = live.textContent;
    expect(first).toContain("Paso 5 de 7");
    const mutations = vi.fn();
    new MutationObserver(mutations).observe(live, { childList: true, characterData: true, subtree: true });
    await tick(1000);
    await Promise.resolve();
    expect(live.textContent).toBe(first);
    expect(mutations).not.toHaveBeenCalled();
    await tick(1000);
    expect(live.textContent).toContain("Paso 6 de 7");
  });

  it("explains a partial step with a notice", async () => {
    const loadJob = vi.fn().mockResolvedValue(running("consent", "partial"));
    render(<PublicAuditV2ProgressPage target={target} api={{ loadJob }} options={OPTIONS} />);
    await tick(0);
    expect(within(stepNamed(/Probar el aviso de cookies/u)).getByText("Incompleto")).toBeInTheDocument();
    expect(screen.getByText(/ha comprobado solo una parte/u)).toBeInTheDocument();
  });

  const failedSnap = (patch: Partial<PublicAuditV2Job> = {}) => snap({
    state: "failed", startedAt: "2026-12-15T10:00:05.000Z", finishedAt: "2026-12-15T10:01:00.000Z", errorCode: "consent_incomplete",
    progress: { stage: "consent", code: "started" }, ...patch,
  });
  const routeItem = (stage: string) => document.querySelector(`.ds-failure-route li[data-stage='${stage}']`) as HTMLElement;

  it("replaces the progress screen with the failure view, without a report link", async () => {
    const loadJob = vi.fn().mockResolvedValue(failedSnap());
    render(<PublicAuditV2ProgressPage target={target} api={{ loadJob }} options={OPTIONS} timeZone="UTC" />);
    await tick(0);
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(screen.getByRole("heading", { level: 1, name: "No hemos podido terminar el análisis de example.org" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: "Se paró en «Probar el aviso de cookies»" })).toBeInTheDocument();
    expect(routeItem("consent")).toHaveTextContent("Aquí se paró");
    expect(routeItem("capture")).toHaveTextContent("Superado");
    expect(routeItem("assembly")).toHaveTextContent("No llegó a hacerse");
    expect(screen.getByRole("button", { name: "Reintentar" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Volver" })).toHaveAttribute("href", "/app/v2/");
    expect(screen.getByRole("link", { name: "Consultar historial" })).toHaveAttribute("href", "/app/v2/?audit-host=example.org");
    expect(screen.queryByRole("list", { name: "Pasos del análisis" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Abrir el informe" })).not.toBeInTheDocument();
    expect(screen.getByText("Empezó a las 10:00 · terminó a las 10:01")).toBeInTheDocument();
  });

  it("keeps the same live region from running to failed, announces it and stops polling", async () => {
    const loadJob = vi.fn()
      .mockResolvedValueOnce(running("consent", "started"))
      .mockResolvedValue(failedSnap());
    render(<PublicAuditV2ProgressPage target={target} api={{ loadJob }} options={OPTIONS} />);
    await tick(0);
    const live = document.querySelector(".ds-progress__live") as HTMLElement;
    expect(live).toHaveTextContent("Paso 5 de 7");
    await tick(1000);
    expect(document.querySelector(".ds-progress__live")).toBe(live);
    expect(live).toHaveAttribute("aria-live", "polite");
    expect(live).toHaveTextContent("No hemos podido terminar el análisis de example.org. Se paró en «Probar el aviso de cookies».");
    const calls = loadJob.mock.calls.length;
    await tick(60_000);
    expect(loadJob).toHaveBeenCalledTimes(calls);
  });

  it("uses the stage seen in this session when the failed job comes without progress", async () => {
    const loadJob = vi.fn()
      .mockResolvedValueOnce(running("capture", "started"))
      .mockResolvedValue(failedSnap({ progress: null }));
    render(<PublicAuditV2ProgressPage target={target} api={{ loadJob }} options={OPTIONS} />);
    await tick(0);
    await tick(1000);
    expect(routeItem("capture")).toHaveTextContent("Aquí se paró");
    expect(routeItem("navigation")).toHaveTextContent("Superado");
  });

  it("says it does not know the step when there is none", async () => {
    const loadJob = vi.fn().mockResolvedValue(failedSnap({ progress: null, startedAt: null }));
    render(<PublicAuditV2ProgressPage target={target} api={{ loadJob }} options={OPTIONS} />);
    await tick(0);
    expect(screen.getByRole("heading", { level: 2, name: "No sabemos en qué paso se paró" })).toBeInTheDocument();
    expect(screen.getAllByText("Sin información")).toHaveLength(7);
    expect(screen.queryByText(/Empezó a las/u)).not.toBeInTheDocument();
    expect(screen.queryByText(/Esperando turno/u)).not.toBeInTheDocument();
  });

  it.each(PUBLIC_AUDIT_V2_ERROR_CODES)("shows no internal code nor the job id for %s", async (errorCode) => {
    const loadJob = vi.fn().mockResolvedValue(failedSnap({ errorCode }));
    render(<PublicAuditV2ProgressPage target={target} api={{ loadJob }} options={OPTIONS} />);
    await tick(0);
    // data-stage ya existía y se admite; el resto del documento (texto y atributos) no lleva nombres internos.
    const html = document.body.innerHTML.replace(/ data-stage="[a-z_]+"/gu, "");
    for (const internal of [...PUBLIC_AUDIT_V2_ERROR_CODES, ...PUBLIC_AUDIT_V2_STAGES.filter((stage) => stage.includes("_")), JOB]) {
      expect(html).not.toContain(internal);
    }
  });

  it("retries the same domain once and navigates to the new job", async () => {
    const NEW_JOB = "33333333-3333-4333-8333-333333333333";
    const loadJob = vi.fn().mockResolvedValue(failedSnap());
    const requestAnalysis = vi.fn().mockResolvedValue({ hostname: "example.org", jobId: NEW_JOB, state: "queued" });
    const navigate = vi.fn();
    render(<PublicAuditV2ProgressPage target={target} api={{ loadJob }} options={OPTIONS} requestApi={{ requestAnalysis }} navigate={navigate} />);
    await tick(0);
    expect(requestAnalysis).not.toHaveBeenCalled();
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Reintentar" })); });
    expect(requestAnalysis).toHaveBeenCalledExactlyOnceWith("example.org");
    expect(navigate).toHaveBeenCalledExactlyOnceWith(`/app/v2/?audit-job=${NEW_JOB}&audit-host=example.org`);
  });

  it("offers the report link when the analysis finished", async () => {
    const loadJob = vi.fn().mockResolvedValue(snap({
      state: "incomplete", startedAt: "2026-12-15T10:00:05.000Z", finishedAt: "2026-12-15T10:01:00.000Z", reportId: REPORT,
    }));
    render(<PublicAuditV2ProgressPage target={target} api={{ loadJob }} options={OPTIONS} />);
    await tick(0);
    expect(screen.getAllByText("Superado")).toHaveLength(7);
    expect(screen.getByRole("link", { name: "Abrir el informe" })).toHaveAttribute("href", `/app/v2/?audit-report=${REPORT}&audit-host=example.org`);
  });

  it("stops after the poll budget and resumes with «Seguir comprobando»", async () => {
    const loadJob = vi.fn().mockResolvedValue(running("capture", "started"));
    render(<PublicAuditV2ProgressPage target={target} api={{ loadJob }} options={{ intervalMs: 1000, maxPolls: 2 }} />);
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
