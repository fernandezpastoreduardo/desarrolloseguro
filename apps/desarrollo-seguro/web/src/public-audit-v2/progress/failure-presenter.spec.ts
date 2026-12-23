import { describe, expect, it } from "vitest";
import { PUBLIC_AUDIT_V2_STAGES, type PublicAuditV2Job } from "../public-audit-v2-admission-api.js";
import { buildFailureAnnouncement, presentFailure } from "./failure-presenter.js";
import { PROGRESS_STEP_COPY } from "./progress-copy.js";

const job = (progress: PublicAuditV2Job["progress"]): PublicAuditV2Job => ({
  jobId: "7f8f3c52-5d0e-4e0a-9c1e-1d2f3a4b5c6d", hostname: "example.com", state: "failed",
  queuedAt: "2026-12-19T10:00:00.000Z", startedAt: "2026-12-19T10:01:00.000Z", finishedAt: "2026-12-19T10:03:00.000Z",
  progress, errorCode: "lease_expired", reportId: null,
});

describe("presentFailure", () => {
  it.each(PUBLIC_AUDIT_V2_STAGES.map((stage, index) => [stage, index] as const))("parada en %s: anteriores superadas, siguientes sin hacer", (stage, index) => {
    const view = presentFailure(job({ stage, code: "started" }));
    expect(view.steps.map((step) => step.status)).toEqual(
      PUBLIC_AUDIT_V2_STAGES.map((_, i) => (i < index ? "passed" : i === index ? "broken" : "unreached")),
    );
    expect(view.explanationTitle).toBe(`Se paró en «${PROGRESS_STEP_COPY[stage].name}»`);
  });

  it("sin fase conocida no marca ninguna", () => {
    const view = presentFailure(job(null));
    expect(view.steps.every((step) => step.status === "unknown" && step.statusLabel === "Sin información")).toBe(true);
    expect(view.explanationTitle).toBe("No sabemos en qué paso se paró");
    expect(view.explanation).toBe("El análisis se interrumpió y no quedó registrado el paso.");
  });

  it("no arrastra el código de cierre ni el identificador", () => {
    const view = presentFailure(job({ stage: "consent", code: "started" }));
    expect(JSON.stringify(view)).not.toMatch(/lease_expired|7f8f3c52/u);
    expect(buildFailureAnnouncement(view)).toBe("No hemos podido terminar el análisis de example.com. Se paró en «Probar el aviso de cookies».");
  });
});
