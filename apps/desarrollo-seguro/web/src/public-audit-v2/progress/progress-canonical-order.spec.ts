import { PUBLIC_AUDIT_V2_PROGRESS_STAGES } from "@desarrolloseguro/core/public-audit-v2-progress";
import { describe, expect, it } from "vitest";
import { PUBLIC_AUDIT_V2_STAGES, type PublicAuditV2Job } from "../public-audit-v2-admission-api.js";
import { holdStageFloor, type StageFloor } from "./hold-stage-floor.js";
import { presentProgress } from "./progress-presenter.js";
import { PROGRESS_STEP_IDS, PROGRESS_STEP_STAGES } from "./progress-steps.js";

const NOW = new Date("2026-12-19T10:05:00.000Z");
const at = (stage: (typeof PUBLIC_AUDIT_V2_STAGES)[number], code: NonNullable<PublicAuditV2Job["progress"]>["code"]): PublicAuditV2Job => ({
  jobId: "7f8f3c52-5d0e-4e0a-9c1e-1d2f3a4b5c6d", hostname: "example.com", state: "running",
  queuedAt: "2026-12-19T10:00:00.000Z", startedAt: "2026-12-19T10:01:00.000Z", finishedAt: null,
  progress: { stage, code }, errorCode: null, failureCategory: null, failureStage: null, reportId: null,
});

describe("orden canónico de las fases de la pantalla de espera", () => {
  it("la web usa la lista de core, sin copia propia", () => {
    expect(PUBLIC_AUDIT_V2_STAGES).toBe(PUBLIC_AUDIT_V2_PROGRESS_STAGES);
  });

  it("los pasos agrupan todas las fases, contiguas y en el orden de ejecución del motor", () => {
    expect(PROGRESS_STEP_IDS.flatMap((id) => [...PROGRESS_STEP_STAGES[id]])).toEqual([...PUBLIC_AUDIT_V2_STAGES]);
  });

  it("la secuencia del motor avanza paso a paso sin saltos ni retrocesos", () => {
    // Lo que emite el worker (createPublicAuditV2ProgressSequence): started y un único resultado por fase, en orden.
    const events = PUBLIC_AUDIT_V2_STAGES.flatMap((stage) => [at(stage, "started"), at(stage, "completed")]);
    let floor: StageFloor = null;
    let previousCurrent = 0;
    let previousPassed = 0;
    for (const event of events) {
      const held = holdStageFloor(floor, event);
      floor = held.floor;
      expect(held.job.progress).toEqual(event.progress);
      const steps = presentProgress(held.job, NOW).steps;
      const current = steps.findIndex((step) => step.status === "started");
      const passed = steps.filter((step) => step.statusLabel === "Superado").length;
      if (current >= 0) {
        expect(current).toBeGreaterThanOrEqual(previousCurrent);
        previousCurrent = current;
        steps.forEach((step, index) => expect(step.statusLabel).toBe(index < current ? "Superado" : index > current ? "Pendiente" : "En curso"));
      }
      expect(passed).toBeGreaterThanOrEqual(previousPassed);
      previousPassed = passed;
    }
    expect(previousPassed).toBe(4);
  });

  it("deterministic_checks completado cierra «Conexión» y pone «Captura» En curso (P-4)", () => {
    const steps = presentProgress(at("deterministic_checks", "completed"), NOW).steps;
    expect(steps.map((step) => step.statusLabel)).toEqual(["Superado", "En curso", "Pendiente", "Pendiente"]);
  });
});
