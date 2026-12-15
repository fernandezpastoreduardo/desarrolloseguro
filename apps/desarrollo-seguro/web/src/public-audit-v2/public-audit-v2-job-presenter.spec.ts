import { describe, expect, it } from "vitest";
import type { PublicAuditV2Job } from "./public-audit-v2-admission-api.js";
import { presentPublicAuditV2Job, type TrackedPublicAuditV2Job } from "./public-audit-v2-job-presenter.js";

const REPORT = "22222222-2222-4222-8222-222222222222";
const base: PublicAuditV2Job = {
  jobId: "11111111-1111-4111-8111-111111111111", hostname: "example.org", state: "queued",
  queuedAt: "2026-12-15T10:00:00.000Z", startedAt: null, finishedAt: null, progress: null, errorCode: null, reportId: null,
};
const tracked = (patch: Partial<TrackedPublicAuditV2Job>, job: Partial<PublicAuditV2Job> | null = {}): TrackedPublicAuditV2Job => ({
  hostname: "example.org", jobId: base.jobId, state: "queued", tracking: "active", polls: 0,
  job: job === null ? null : { ...base, ...job }, ...patch,
});

describe("presentPublicAuditV2Job", () => {
  it("labels a job that has not been polled yet from its admitted state", () => {
    expect(presentPublicAuditV2Job(tracked({ state: "running" }, null))).toEqual({ stateLabel: "En curso", detail: null, reportHref: null, canResume: false });
  });

  it.each([
    ["target_resolution", "Resolviendo el dominio"], ["capture", "Capturando el tráfico"], ["consent", "Comprobando el consentimiento"],
    ["luna_analysis", "Interpretando la evidencia"], ["assembly", "Montando el informe"],
  ] as const)("describes the %s stage", (stage, text) => {
    const view = presentPublicAuditV2Job(tracked({}, { state: "running", progress: { stage, code: "started" } }));
    expect(view).toMatchObject({ stateLabel: "En curso", detail: text });
  });

  it("links finished reports inside /app/v2/ and labels partial coverage honestly", () => {
    const complete = presentPublicAuditV2Job(tracked({ tracking: "finished" }, { state: "complete", reportId: REPORT, finishedAt: "2026-12-15T10:01:00.000Z" }));
    expect(complete.reportHref).toBe(`/app/v2/?audit-report=${REPORT}&audit-host=example.org`);
    const incomplete = presentPublicAuditV2Job(tracked({ tracking: "finished" }, { state: "incomplete", reportId: REPORT, finishedAt: "2026-12-15T10:01:00.000Z" }));
    expect(incomplete.stateLabel).toBe("Terminado con cobertura parcial");
  });

  it("shows the public failure reason and never a report link", () => {
    const view = presentPublicAuditV2Job(tracked({ tracking: "finished" }, { state: "failed", errorCode: "capture_failed", finishedAt: "2026-12-15T10:01:00.000Z" }));
    expect(view).toEqual({ stateLabel: "Fallido", detail: "No se pudo capturar el sitio.", reportHref: null, canResume: false });
  });

  it("offers to resume only when tracking stopped", () => {
    expect(presentPublicAuditV2Job(tracked({ tracking: "stopped" }, {})).canResume).toBe(true);
    expect(presentPublicAuditV2Job(tracked({ tracking: "active" }, {})).canResume).toBe(false);
  });

  it("explains a tracking error without inventing a state", () => {
    expect(presentPublicAuditV2Job(tracked({ tracking: "error" }, {})).detail).toBe("No se pudo comprobar el estado de este análisis.");
  });
});
