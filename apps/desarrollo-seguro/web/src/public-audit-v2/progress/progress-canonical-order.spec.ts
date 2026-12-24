import { PUBLIC_AUDIT_V2_PROGRESS_STAGES } from "@desarrolloseguro/core/public-audit-v2-progress";
import { describe, expect, it } from "vitest";
import { PUBLIC_AUDIT_V2_STAGES, type PublicAuditV2Job } from "../public-audit-v2-admission-api.js";
import { holdStageFloor, type StageFloor } from "./hold-stage-floor.js";
import { PROGRESS_STEP_COPY } from "./progress-copy.js";
import { presentProgress } from "./progress-presenter.js";

const NOW = new Date("2026-12-19T10:05:00.000Z");
const at = (stage: (typeof PUBLIC_AUDIT_V2_STAGES)[number], code: NonNullable<PublicAuditV2Job["progress"]>["code"]): PublicAuditV2Job => ({
  jobId: "7f8f3c52-5d0e-4e0a-9c1e-1d2f3a4b5c6d", hostname: "example.com", state: "running",
  queuedAt: "2026-12-19T10:00:00.000Z", startedAt: "2026-12-19T10:01:00.000Z", finishedAt: null,
  progress: { stage, code }, errorCode: null, failureCategory: null, reportId: null,
});

describe("orden canónico de las fases de la pantalla de espera", () => {
  it("la web usa la lista de core, sin copia propia", () => {
    expect(PUBLIC_AUDIT_V2_STAGES).toBe(PUBLIC_AUDIT_V2_PROGRESS_STAGES);
  });

  it("pinta las fases en el orden de ejecución del motor", () => {
    const view = presentProgress({ ...at("target_resolution", "started"), state: "queued", progress: null, startedAt: null }, NOW);
    expect(view.steps.map((step) => step.stage)).toEqual([
      "target_resolution", "navigation", "deterministic_checks", "capture", "consent", "luna_analysis", "assembly",
    ]);
    expect(view.steps.map((step) => step.name)).toEqual([
      "Localizar la web", "Visitar la web", "Hacer mediciones", "Anotar qué ocurre",
      "Probar el aviso de cookies", "Revisar lo observado", "Montar el informe",
    ]);
    expect(view.steps.map((step) => step.name)).toEqual(PUBLIC_AUDIT_V2_STAGES.map((stage) => PROGRESS_STEP_COPY[stage].name));
  });

  it("la secuencia del motor avanza fase a fase sin saltos ni retrocesos", () => {
    // Lo que emite el worker (createPublicAuditV2ProgressSequence): started y un único resultado por fase, en orden.
    const events = PUBLIC_AUDIT_V2_STAGES.flatMap((stage) => [at(stage, "started"), at(stage, "completed")]);
    let floor: StageFloor = null;
    let previousCurrent = -1;
    let previousPassed = 0;
    for (const [position, event] of events.entries()) {
      const held = holdStageFloor(floor, event);
      floor = held.floor;
      expect(held.job.progress).toEqual(event.progress);
      const steps = presentProgress(held.job, NOW).steps;
      const current = steps.findIndex((step) => step.status === "started");
      const passed = steps.filter((step) => step.statusLabel === "Superado").length;
      const stageIndex = Math.floor(position / 2);
      // Con `completed`, la siguiente fase (si la hay) aparece En curso a la espera de su started real (P-4).
      const nextInProgress = event.progress?.code === "completed" && stageIndex + 1 < steps.length ? stageIndex + 1 : -1;
      // Antes de la fase actual todo es Superado y después todo Pendiente, salvo esa siguiente En curso.
      steps.forEach((step, index) => {
        if (index < stageIndex) expect(step.statusLabel).toBe("Superado");
        if (index > stageIndex) expect(step.statusLabel).toBe(index === nextInProgress ? "En curso" : "Pendiente");
      });
      if (current >= 0) {
        expect(current).toBe(nextInProgress >= 0 ? nextInProgress : stageIndex);
        expect(current).toBeGreaterThanOrEqual(previousCurrent);
        previousCurrent = current;
      }
      expect(passed).toBeGreaterThanOrEqual(previousPassed);
      previousPassed = passed;
    }
    expect(previousPassed).toBe(7);
  });

  it("deterministic_checks completado no da por superadas «Anotar» ni «Probar el aviso»; «Anotar» aparece En curso (P-4)", () => {
    const steps = presentProgress(at("deterministic_checks", "completed"), NOW).steps;
    const status = Object.fromEntries(steps.map((step) => [step.stage, step.statusLabel]));
    expect(status).toMatchObject({
      target_resolution: "Superado", navigation: "Superado", deterministic_checks: "Superado",
      capture: "En curso", consent: "Pendiente", luna_analysis: "Pendiente", assembly: "Pendiente",
    });
  });
});
