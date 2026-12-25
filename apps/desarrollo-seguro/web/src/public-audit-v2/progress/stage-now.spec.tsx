import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { PublicAuditV2Job } from "../public-audit-v2-admission-api.js";
import { presentProgress } from "./progress-presenter.js";
import { StageNow } from "./stage-now.js";

const NOW = new Date("2026-12-19T10:05:00.000Z");
const job = (patch: Partial<PublicAuditV2Job>): PublicAuditV2Job => ({
  jobId: "7f8f3c52-5d0e-4e0a-9c1e-1d2f3a4b5c6d", hostname: "example.com", state: "running",
  queuedAt: "2026-12-19T10:00:00.000Z", startedAt: "2026-12-19T10:01:00.000Z", finishedAt: null,
  progress: null, errorCode: null, failureCategory: null, failureStage: null, reportId: null, ...patch,
});
const show = (patch: Partial<PublicAuditV2Job>) => render(<StageNow view={presentProgress(job(patch), NOW)} />);

afterEach(cleanup);

describe("StageNow", () => {
  it("shows the queue panel only for a queued job", () => {
    show({ state: "queued", startedAt: null });
    expect(screen.getByText("En cola")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: "Esperando turno" })).toBeInTheDocument();
  });

  it("in the queue, does not claim there are other analyses ahead: the API does not say so", () => {
    show({ state: "queued", startedAt: null });
    expect(screen.getByText(/Empezará solo y esta página se actualiza sola/u)).toBeInTheDocument();
    expect(screen.queryByText(/por delante|Eres el siguiente/u)).not.toBeInTheDocument();
  });

  it.each([[0, "Eres el siguiente."], [1, "Hay 1 análisis por delante."], [4, "Hay 4 análisis por delante."]])(
    "in the queue with %i ahead says %s and promises no minutes", (queueAhead, text) => {
      show({ state: "queued", startedAt: null, queueAhead });
      expect(screen.getByText(text)).toBeInTheDocument();
      expect(screen.queryByText(/minutos/u)).not.toBeInTheDocument();
    });

  it("ignores a queue count on a job that is no longer queued", () => {
    show({ state: "running", queueAhead: 3 });
    expect(screen.queryByText(/por delante/u)).not.toBeInTheDocument();
  });

  it("never says queued while running: after a completed stage the next one is the current step", () => {
    show({ progress: { stage: "deterministic_checks", code: "completed" } });
    expect(screen.queryByText("En cola")).not.toBeInTheDocument();
    expect(screen.queryByText("Esperando turno")).not.toBeInTheDocument();
    expect(screen.getByText("Qué estamos comprobando")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: "Captura" })).toBeInTheDocument();
    expect(screen.queryByText(/Terminada/u)).not.toBeInTheDocument();
  });

  it("after the final stage completes, says the report is being left ready", () => {
    show({ progress: { stage: "assembly", code: "completed" } });
    expect(screen.getByText("En marcha")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: "Informe" })).toBeInTheDocument();
    expect(screen.getByText("Terminada la última fase. Estamos dejando el informe listo; esta página se actualiza sola.")).toBeInTheDocument();
  });

  it("shows a running job without any published progress as started, not queued", () => {
    show({ progress: null });
    expect(screen.queryByText("En cola")).not.toBeInTheDocument();
    expect(screen.getByText("En marcha")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: "Empezando el análisis" })).toBeInTheDocument();
  });

  it("keeps the current-step panel while a stage is in progress", () => {
    show({ progress: { stage: "capture", code: "started" } });
    expect(screen.getByText("Qué estamos comprobando")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: "Captura" })).toBeInTheDocument();
    expect(document.querySelector(".ds-stage-now__pulse")).toBeNull();
  });

  const bar = () => document.querySelector(".ds-stage-now__transition");

  it("shows the decorative indeterminate bar, as the only motion, once the final phase has completed", () => {
    show({ progress: { stage: "assembly", code: "completed" } });
    expect(bar()).toHaveAttribute("aria-hidden", "true");
    expect(bar()).toHaveTextContent("");
  });

  it("shows the bar while the analysis starts and no progress is published", () => {
    show({ progress: null });
    expect(bar()).not.toBeNull();
  });

  it.each([
    ["a phase in progress", { progress: { stage: "capture" as const, code: "started" as const } }],
    ["the next phase is shown in progress", { progress: { stage: "deterministic_checks" as const, code: "completed" as const } }],
    ["queued", { state: "queued" as const, startedAt: null }],
    ["complete", { state: "complete" as const, reportId: "123e4567-e89b-42d3-a456-426614174000" }],
    ["incomplete", { state: "incomplete" as const }],
    ["failed", { state: "failed" as const }],
  ])("shows no bar when %s", (_name, patch) => {
    show(patch);
    expect(bar()).toBeNull();
  });
});
