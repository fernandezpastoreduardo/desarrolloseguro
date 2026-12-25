import { describe, expect, it } from "vitest";
import {
  PUBLIC_AUDIT_V2_ERROR_CODES,
  type PublicAuditV2Job,
} from "../public-audit-v2-admission-api.js";
import { PROGRESS_STEP_COPY } from "./progress-copy.js";
import { findCurrentStep, findLastCompletedStep, presentProgress } from "./progress-presenter.js";
import { PROGRESS_STEP_IDS } from "./progress-steps.js";

const NOW = new Date("2026-12-19T10:05:00.000Z");
const CODES = ["started", "completed", "partial", "unavailable", "failed"] as const;
const CODE_LABELS = {
  started: "En curso", completed: "Superado", partial: "Incompleto", unavailable: "No disponible", failed: "No se completó",
} as const;

function job(overrides: Partial<PublicAuditV2Job>): PublicAuditV2Job {
  return {
    jobId: "7f8f3c52-5d0e-4e0a-9c1e-1d2f3a4b5c6d", hostname: "example.com", state: "running",
    queuedAt: "2026-12-19T10:00:00.000Z", startedAt: "2026-12-19T10:01:00.000Z", finishedAt: null,
    progress: null, errorCode: null, failureCategory: null, failureStage: null, reportId: null, ...overrides,
  };
}

describe("presentProgress", () => {
  it("lista los cuatro pasos reales en su orden", () => {
    const view = presentProgress(job({ state: "queued", startedAt: null }), NOW);
    expect(view.steps.map((step) => step.stage)).toEqual([...PROGRESS_STEP_IDS]);
    expect(view.steps.map((step) => step.name)).toEqual(PROGRESS_STEP_IDS.map((id) => PROGRESS_STEP_COPY[id].name));
  });

  it("en cola: todo pendiente, sin tiempo transcurrido ni señal de apertura", () => {
    const view = presentProgress(job({ state: "queued", startedAt: null }), NOW);
    expect(view.stateLabel).toBe("En cola");
    expect(view.steps.every((step) => step.status === "pending" && step.statusLabel === "Pendiente")).toBe(true);
    expect(view.elapsedMs).toBeNull();
    expect(view.openReport).toBeNull();
  });

  // T4 (FLW2): el paso que contiene `failureStage` queda «No se completó»; antes, «Superado»; después, «Pendiente».
  it.each([
    ["target_resolution", "connection"], ["deterministic_checks", "connection"], ["capture", "capture"],
    ["consent", "consent"], ["luna_analysis", "report"], ["assembly", "report"],
  ] as const)("marks the step of failure stage %s as not completed", (failureStage, step) => {
    const view = presentProgress(
      job({ state: "failed", finishedAt: "2026-12-19T10:02:00.000Z", errorCode: "capture_failed", failureCategory: "timeout_global", failureStage }),
      NOW,
    );
    const at = PROGRESS_STEP_IDS.indexOf(step);
    expect(view.steps.map((item) => item.status)).toEqual(PROGRESS_STEP_IDS.map((_id, index) => (index < at ? "passed" : index === at ? "failed" : "pending")));
    expect(view.steps[at]?.statusLabel).toBe("No se completó");
  });

  it("keeps every step as unknown when a failed job has no failure stage", () => {
    const view = presentProgress(job({ state: "failed", finishedAt: "2026-12-19T10:02:00.000Z", errorCode: "capture_failed", failureStage: null }), NOW);
    expect(view.steps.every((step) => step.status === "unknown")).toBe(true);
  });

  const FASES = [
    ["target_resolution", 0, false], ["navigation", 0, false], ["deterministic_checks", 0, true], ["capture", 1, true],
    ["consent", 2, true], ["luna_analysis", 3, false], ["assembly", 3, true],
  ] as const;

  describe.each(FASES)("fase %s", (stage, index, closes) => {
    it.each(CODES)("con código %s: pasos anteriores Superado, el actual según si la fase cierra el paso, siguientes Pendiente", (code) => {
      const view = presentProgress(job({ progress: { stage, code } }), NOW);
      expect(view.stateLabel).toBe("Analizando");
      view.steps.forEach((step, i) => {
        if (i < index) expect(step.statusLabel).toBe("Superado");
        else if (i === index) expect(step.statusLabel).toBe(closes || code === "failed" ? CODE_LABELS[code] : "En curso");
        else if (i === index + 1 && code === "completed" && closes) expect(step.statusLabel).toBe("En curso");
        else expect(step.statusLabel).toBe("Pendiente");
      });
      expect(view.openReport).toBeNull();
      expect(view.failure).toBeNull();
    });
  });

  it("en curso sin progreso publicado: todo pendiente", () => {
    const view = presentProgress(job({ progress: null }), NOW);
    expect(view.steps.every((step) => step.status === "pending")).toBe(true);
  });

  it("calcula el tiempo transcurrido solo desde startedAt", () => {
    expect(presentProgress(job({ progress: null }), NOW).elapsedMs).toBe(4 * 60 * 1000);
    expect(presentProgress(job({ startedAt: "no-es-fecha" }), NOW).elapsedMs).toBeNull();
    expect(presentProgress(job({ startedAt: "2026-12-19T11:00:00.000Z" }), NOW).elapsedMs).toBe(0);
  });

  it.each([
    ["complete", "Terminado"],
    ["incomplete", "Terminado con partes sin comprobar"],
  ] as const)("%s emite la señal de apertura con reportId", (state, label) => {
    const view = presentProgress(
      job({ state, reportId: "0b6c1f9e-2a41-4c5d-8e3f-9a7b6c5d4e3f", progress: { stage: "assembly", code: "completed" } }),
      NOW,
    );
    expect(view.stateLabel).toBe(label);
    expect(view.openReport).toEqual({ reportId: "0b6c1f9e-2a41-4c5d-8e3f-9a7b6c5d4e3f" });
    expect(view.failure).toBeNull();
  });

  it("terminado sin reportId no emite apertura", () => {
    expect(presentProgress(job({ state: "complete", reportId: null }), NOW).openReport).toBeNull();
  });

  it.each(PUBLIC_AUDIT_V2_ERROR_CODES)("failed con %s no muestra el código, usa la categoría y no abre el informe", (errorCode) => {
    const view = presentProgress(job({ state: "failed", errorCode, failureCategory: "timeout_global", progress: { stage: "capture", code: "failed" } }), NOW);
    expect(view.stateLabel).toBe("No se pudo terminar");
    expect(view.failure?.cause).toBe("No se pudo completar el trabajo dentro del tiempo máximo previsto. La observación quedó incompleta.");
    expect(JSON.stringify(view.failure)).not.toContain(errorCode);
    expect(view.openReport).toBeNull();
  });

  it("terminado sin etapa publicada: todos los pasos superados y el tiempo se congela en finishedAt", () => {
    const view = presentProgress(
      job({ state: "incomplete", finishedAt: "2026-12-19T10:03:00.000Z", reportId: "0b6c1f9e-2a41-4c5d-8e3f-9a7b6c5d4e3f" }),
      NOW,
    );
    expect(view.steps.every((step) => step.status === "passed" && step.statusLabel === "Superado")).toBe(true);
    expect(view.finishedAt).toBe("2026-12-19T10:03:00.000Z");
    expect(view.elapsedMs).toBe(2 * 60 * 1000);
  });

  it("failed sin etapa publicada: no inventa en qué paso falló", () => {
    const view = presentProgress(job({ state: "failed", errorCode: "capture_failed", finishedAt: "2026-12-19T10:03:00.000Z" }), NOW);
    expect(view.steps.every((step) => step.status === "unknown" && step.statusLabel === "Sin información")).toBe(true);
    expect(findCurrentStep(view.steps)).toBeNull();
  });

  it("findCurrentStep devuelve el paso en curso, parcial, no disponible o fallido", () => {
    expect(findCurrentStep(presentProgress(job({ progress: null }), NOW).steps)).toBeNull();
    const view = presentProgress(job({ progress: { stage: "consent", code: "partial" } }), NOW);
    expect(findCurrentStep(view.steps)?.stage).toBe("consent");
  });

  it("failed sin categoría (trabajo anterior) muestra la causa genérica", () => {
    expect(presentProgress(job({ state: "failed" }), NOW).failure?.cause).toBe("No se pudo determinar la causa del fallo de la observación.");
  });

  it("no incluye porcentajes ni estimaciones en ningún texto", () => {
    const texts = JSON.stringify(presentProgress(job({ progress: { stage: "consent", code: "started" } }), NOW).steps);
    expect(texts).not.toMatch(/%|minuto|segundo|restante|estimad/iu);
  });
});

describe("next phase in progress after a completed one (P-4, decision 2026-12-24)", () => {
  const afterChecks = { progress: { stage: "deterministic_checks", code: "completed" } } as const;

  it("marks the following phase as in progress while the job runs", () => {
    const view = presentProgress(job(afterChecks), NOW);
    const next = view.steps.find((step) => step.stage === "capture");
    expect(next).toMatchObject({ status: "started", statusLabel: "En curso" });
    expect(findCurrentStep(view.steps)?.stage).toBe("capture");
    expect(view.steps.filter((step) => step.status === "started")).toHaveLength(1);
    expect(view.steps.find((step) => step.stage === "consent")?.status).toBe("pending");
    expect(view.motion).toEqual({ kind: "stage", stage: "capture" });
  });

  it("does not apply when queued, complete, incomplete or failed", () => {
    expect(presentProgress(job({ ...afterChecks, state: "queued", startedAt: null }), NOW).steps.some((s) => s.status === "started")).toBe(false);
    for (const state of ["complete", "incomplete", "failed"] as const) {
      const view = presentProgress(job({ ...afterChecks, state }), NOW);
      expect(view.steps.find((step) => step.stage === "capture")?.status).not.toBe("started");
    }
  });

  it("does not invent a next phase after the final one", () => {
    const view = presentProgress(job({ progress: { stage: "assembly", code: "completed" } }), NOW);
    expect(findCurrentStep(view.steps)).toBeNull();
    expect(view.motion).toEqual({ kind: "transition" });
  });

  it("gives way to the real started of that phase, with no change in what is shown as in progress", () => {
    const real = presentProgress(job({ progress: { stage: "capture", code: "started" } }), NOW);
    expect(real.steps.map((s) => s.statusLabel)).toEqual(presentProgress(job(afterChecks), NOW).steps.map((s) => s.statusLabel));
  });
});

describe("findLastCompletedStep", () => {
  it("returns the final completed phase of a running job with nothing in progress", () => {
    const view = presentProgress(job({ progress: { stage: "assembly", code: "completed" } }), NOW);
    expect(findCurrentStep(view.steps)).toBeNull();
    expect(findLastCompletedStep(view)?.stage).toBe("report");
  });

  it("is null while the following phase is shown in progress", () => {
    expect(findLastCompletedStep(presentProgress(job({ progress: { stage: "deterministic_checks", code: "completed" } }), NOW))).toBeNull();
  });

  it("is null when a phase is in progress, when queued and when there is no progress", () => {
    expect(findLastCompletedStep(presentProgress(job({ progress: { stage: "capture", code: "started" } }), NOW))).toBeNull();
    expect(findLastCompletedStep(presentProgress(job({ state: "queued", startedAt: null }), NOW))).toBeNull();
    expect(findLastCompletedStep(presentProgress(job({ progress: null }), NOW))).toBeNull();
  });
});

describe("motion", () => {
  it("is the stage in progress while a running job has one", () => {
    expect(presentProgress(job({ progress: { stage: "capture", code: "started" } }), NOW).motion).toEqual({ kind: "stage", stage: "capture" });
    expect(presentProgress(job({ progress: { stage: "consent", code: "partial" } }), NOW).motion).toEqual({ kind: "stage", stage: "consent" });
  });

  it("is a transition when the job runs but no phase is in progress", () => {
    expect(presentProgress(job({ progress: { stage: "assembly", code: "completed" } }), NOW).motion).toEqual({ kind: "transition" });
    expect(presentProgress(job({ progress: null }), NOW).motion).toEqual({ kind: "transition" });
  });

  it("is none when queued or finished, whatever the last progress was", () => {
    expect(presentProgress(job({ state: "queued", startedAt: null }), NOW).motion).toEqual({ kind: "none" });
    for (const state of ["complete", "incomplete", "failed"] as const) {
      const progress = { stage: "capture", code: "started" } as const;
      expect(presentProgress(job({ state, progress }), NOW).motion).toEqual({ kind: "none" });
      expect(presentProgress(job({ state, progress: null }), NOW).motion).toEqual({ kind: "none" });
    }
  });
});
