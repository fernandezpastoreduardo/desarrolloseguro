import { describe, expect, it } from "vitest";
import type { PublicAuditV2Job } from "../public-audit-v2-admission-api.js";
import { buildProgressAnnouncement } from "./progress-announcement.js";
import { buildProgressMeta, QUEUED_META } from "./progress-meta.js";
import { presentProgress } from "./progress-presenter.js";

const NOW = new Date("2026-12-19T10:05:00.000Z");
const job = (patch: Partial<PublicAuditV2Job>): PublicAuditV2Job => ({
  jobId: "7f8f3c52-5d0e-4e0a-9c1e-1d2f3a4b5c6d", hostname: "example.com", state: "running",
  queuedAt: "2026-12-19T10:00:00.000Z", startedAt: "2026-12-19T10:01:00.000Z", finishedAt: null,
  progress: { stage: "consent", code: "started" }, errorCode: null, failureCategory: null, failureStage: null, reportId: null, ...patch,
});

describe("buildProgressAnnouncement", () => {
  it("names the state and the current step, and is identical between polls of the same step", () => {
    const first = buildProgressAnnouncement(presentProgress(job({}), NOW), "active");
    const later = buildProgressAnnouncement(presentProgress(job({}), new Date("2026-12-19T10:09:00.000Z")), "active");
    expect(first).toBe("example.com: Analizando. Paso 3 de 4: Consentimiento, en curso.");
    expect(later).toBe(first);
  });

  it("changes when the step or the state change", () => {
    const next = buildProgressAnnouncement(presentProgress(job({ progress: { stage: "luna_analysis", code: "started" } }), NOW), "active");
    expect(next).toContain("Paso 4 de 4");
    expect(buildProgressAnnouncement(presentProgress(job({ progress: null, state: "queued", startedAt: null }), NOW), "active"))
      .toBe("example.com: En cola.");
  });

  it("announces the next step as in progress after a completed one and stays identical across polls", () => {
    const between = () => presentProgress(job({ progress: { stage: "deterministic_checks", code: "completed" } }), NOW);
    const text = buildProgressAnnouncement(between(), "active");
    expect(text).toBe("example.com: Analizando. Paso 2 de 4: Captura, en curso.");
    expect(buildProgressAnnouncement(between(), "active")).toBe(text);
    expect(buildProgressAnnouncement(presentProgress(job({ progress: { stage: "capture", code: "started" } }), NOW), "active")).toBe(text);
  });

  it("adds nothing once the final step has completed", () => {
    const last = presentProgress(job({ progress: { stage: "assembly", code: "completed" } }), NOW);
    expect(buildProgressAnnouncement(last, "active")).toBe("example.com: Analizando.");
  });

  it("mentions a stopped follow-up", () => {
    expect(buildProgressAnnouncement(presentProgress(job({}), NOW), "stopped")).toContain("Se detuvo el seguimiento automático.");
  });
});

describe("buildProgressMeta", () => {
  it("covers queued, running, stopped and finished jobs without estimates", () => {
    expect(buildProgressMeta(presentProgress(job({ state: "queued", startedAt: null, progress: null }), NOW), "active", "UTC")).toBe(QUEUED_META);
    expect(buildProgressMeta(presentProgress(job({}), NOW), "active", "UTC")).toBe("Empezó a las 10:01 · lleva 4 min 00 s");
    expect(buildProgressMeta(presentProgress(job({}), NOW), "stopped", "UTC")).toBe("Empezó a las 10:01");
    const done = presentProgress(job({ state: "complete", progress: null, finishedAt: "2026-12-19T10:03:00.000Z", reportId: "0b6c1f9e-2a41-4c5d-8e3f-9a7b6c5d4e3f" }), NOW);
    expect(buildProgressMeta(done, "finished", "UTC")).toBe("Empezó a las 10:01 · terminó a las 10:03 · duró 2 min 00 s");
  });

  it("en cola anuncia el número de análisis por delante solo cuando cambia", () => {
    const queued = (queueAhead: number) => buildProgressAnnouncement(presentProgress(job({ progress: null, state: "queued", startedAt: null, queueAhead }), NOW), "active");
    expect(queued(3)).toBe("example.com: En cola. Hay 3 análisis por delante.");
    expect(queued(3)).toBe(queued(3));
    expect(queued(1)).toBe("example.com: En cola. Hay 1 análisis por delante.");
    expect(queued(0)).toBe("example.com: En cola. Eres el siguiente.");
  });
});
