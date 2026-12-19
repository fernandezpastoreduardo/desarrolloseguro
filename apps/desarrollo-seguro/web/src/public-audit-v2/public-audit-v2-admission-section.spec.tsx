import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PublicAuditV2AdmissionApiError, type PublicAuditV2Job } from "./public-audit-v2-admission-api.js";
import { PublicAuditV2AdmissionSection } from "./public-audit-v2-admission-section.js";
import type { PublicAuditV2JobsApi } from "./use-public-audit-v2-jobs.js";

afterEach(cleanup);
const JOB = "11111111-1111-4111-8111-111111111111";
const REPORT = "22222222-2222-4222-8222-222222222222";
const snap = (patch: Partial<PublicAuditV2Job>): PublicAuditV2Job => ({
  jobId: JOB, hostname: "example.org", state: "queued", queuedAt: "2026-12-15T10:00:00.000Z",
  startedAt: null, finishedAt: null, progress: null, errorCode: null, reportId: null, ...patch,
});
const deferred = <T,>() => {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => { resolve = done; });
  return { promise, resolve };
};
const ask = () => {
  fireEvent.change(screen.getByLabelText("Dominio a analizar"), { target: { value: "example.org" } });
  fireEvent.click(screen.getByRole("checkbox"));
  fireEvent.click(screen.getByRole("button", { name: "Solicitar análisis" }));
};

describe("PublicAuditV2AdmissionSection", () => {
  it("shows progress from request to a finished report without leaving /app/v2/", async () => {
    const running = deferred<PublicAuditV2Job>();
    const finished = deferred<PublicAuditV2Job>();
    const api: PublicAuditV2JobsApi = {
      requestAnalysis: vi.fn().mockResolvedValue({ hostname: "example.org", jobId: JOB, state: "queued" }),
      loadJob: vi.fn().mockReturnValueOnce(running.promise).mockReturnValueOnce(finished.promise).mockReturnValue(new Promise(() => undefined)),
    };
    render(<PublicAuditV2AdmissionSection api={api} options={{ intervalMs: 10, maxPolls: 50 }} />);
    ask();

    expect(await screen.findByText("En cola")).toBeInTheDocument();
    await act(async () => running.resolve(snap({ state: "running", startedAt: "2026-12-15T10:00:05.000Z", progress: { stage: "capture", code: "started" } })));
    expect(await screen.findByText("Capturando el tráfico")).toBeInTheDocument();
    await act(async () => finished.resolve(snap({ state: "incomplete", finishedAt: "2026-12-15T10:01:00.000Z", reportId: REPORT })));
    expect(await screen.findByText("Terminado con cobertura parcial")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Abrir informe" })).toHaveAttribute("href", `/app/v2/?audit-report=${REPORT}&audit-host=example.org`);
    expect(api.requestAnalysis).toHaveBeenCalledWith("example.org");
  });

  it("tells the user the feature is not available yet instead of failing silently", async () => {
    const api: PublicAuditV2JobsApi = {
      requestAnalysis: vi.fn().mockRejectedValue(new PublicAuditV2AdmissionApiError("unavailable", 404)),
      loadJob: vi.fn(),
    };
    render(<PublicAuditV2AdmissionSection api={api} />);
    ask();
    expect(await screen.findByRole("alert")).toHaveTextContent("El análisis V2 todavía no está disponible.");
    expect(screen.queryByRole("list")).not.toBeInTheDocument();
  });

  it("shows a failed analysis with its public reason and no report link", async () => {
    const api: PublicAuditV2JobsApi = {
      requestAnalysis: vi.fn().mockResolvedValue({ hostname: "example.org", jobId: JOB, state: "queued" }),
      loadJob: vi.fn().mockResolvedValue(snap({ state: "failed", finishedAt: "2026-12-15T10:01:00.000Z", errorCode: "capture_failed" })),
    };
    render(<PublicAuditV2AdmissionSection api={api} options={{ intervalMs: 10, maxPolls: 50 }} />);
    ask();
    expect(await screen.findByText("No se pudo capturar el sitio.")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Abrir informe" })).not.toBeInTheDocument();
  });

  it("stores nothing in the browser", async () => {
    const api: PublicAuditV2JobsApi = {
      requestAnalysis: vi.fn().mockResolvedValue({ hostname: "example.org", jobId: JOB, state: "queued" }),
      loadJob: vi.fn().mockResolvedValue(snap({})),
    };
    const setItem = typeof Storage === "undefined" ? undefined : vi.spyOn(Storage.prototype, "setItem");
    render(<PublicAuditV2AdmissionSection api={api} options={{ intervalMs: 10, maxPolls: 2 }} />);
    ask();
    await screen.findByText("En cola");
    expect(setItem).not.toHaveBeenCalled();
    expect(document.cookie).toBe("");
  });
});
