import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { PublicAuditV2Job } from "../public-audit-v2-admission-api.js";
import { presentProgress, type ProgressView } from "./progress-presenter.js";
import { STAGE_GLYPHS } from "./progress-visuals.js";
import { StageTrack } from "./stage-track.js";

const job = (patch: Partial<PublicAuditV2Job>): PublicAuditV2Job => ({
  jobId: "7f8f3c52-5d0e-4e0a-9c1e-1d2f3a4b5c6d", hostname: "example.com", state: "running",
  queuedAt: "2026-12-19T10:00:00.000Z", startedAt: "2026-12-19T10:01:00.000Z", finishedAt: null,
  progress: null, errorCode: null, failureCategory: null, reportId: null, ...patch,
});
const present = (patch: Partial<PublicAuditV2Job>): ProgressView => presentProgress(job(patch), new Date("2026-12-19T10:05:00.000Z"));
const track = (patch: Partial<PublicAuditV2Job>) => {
  const view = present(patch);
  return <StageTrack steps={view.steps} motion={view.motion} />;
};
const glows = () => document.querySelectorAll(".ds-stage-track__glow");

describe("StageTrack", () => {
  beforeEach(() => {
    Element.prototype.scrollIntoView = () => undefined;
    window.matchMedia = ((query: string) => ({ matches: false, media: query, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
  });
  afterEach(cleanup);

  it("animates only the glyph of the active stage, with no ring indicator", () => {
    render(track({ progress: { stage: "capture", code: "started" } }));
    expect(document.querySelector(".ds-stage-track__spinner")).toBeNull();
    const animated = document.querySelectorAll("svg.is-animated");
    expect(animated).toHaveLength(1);
    const active = screen.getByRole("list").querySelector("li[aria-current='step']");
    expect(active).toContainElement(animated[0] as unknown as HTMLElement);
    expect(animated[0]).toHaveAttribute("aria-hidden", "true");
    expect(active?.querySelector(".ds-stage-track__icon svg.is-animated .a-wave")).not.toBeNull();
  });

  it("glows only the step in progress, together with its animated icon", () => {
    render(track({ progress: { stage: "consent", code: "started" } }));
    expect(glows()).toHaveLength(1);
    const active = document.querySelector("li[data-stage='consent']");
    expect(active?.querySelector(".ds-stage-track__glow")).toHaveAttribute("aria-hidden", "true");
    expect(active?.querySelector("svg.is-animated")).not.toBeNull();
    expect(document.querySelectorAll("li:not([data-stage='consent']) .ds-stage-track__glow")).toHaveLength(0);
  });

  it("glows the next step as in progress after a completed one, with its animated icon and aria-current", () => {
    render(track({ progress: { stage: "deterministic_checks", code: "completed" } }));
    expect(glows()).toHaveLength(1);
    const next = document.querySelector("li[data-stage='capture']");
    expect(next).toHaveAttribute("aria-current", "step");
    expect(next).toHaveTextContent("En curso");
    expect(next?.querySelector(".ds-stage-track__glow")).toHaveAttribute("aria-hidden", "true");
    expect(next?.querySelector("svg.is-animated")).not.toBeNull();
  });

  it("glows nothing once the final step has completed, where only the panel bar moves", () => {
    render(track({ progress: { stage: "assembly", code: "completed" } }));
    expect(glows()).toHaveLength(0);
    expect(document.querySelector("svg.is-animated")).toBeNull();
  });

  it.each([
    ["complete", { state: "complete" as const, progress: null }],
    ["incomplete", { state: "incomplete" as const, progress: null }],
    ["failed", { state: "failed" as const, progress: { stage: "consent" as const, code: "failed" as const } }],
    ["queued", { state: "queued" as const, startedAt: null }],
  ])("animates nothing when the job is %s", (_name, patch) => {
    render(track(patch));
    expect(glows()).toHaveLength(0);
    expect(document.querySelector("svg.is-animated")).toBeNull();
  });

  it("animates nothing when no stage is in progress", () => {
    render(track({ state: "queued", startedAt: null }));
    expect(document.querySelector("svg.is-animated")).toBeNull();
    expect(document.querySelector("li[aria-current='step']")).toBeNull();
  });

  it.each([
    ["target_resolution", "globe", ".a-globe-mer"],
    ["navigation", "window", ".a-win-page"],
    ["capture", "wave", ".a-wave"],
    ["consent", "cookie", ".a-cookie-body"],
    ["deterministic_checks", "gauge", ".a-gauge-needle"],
    ["luna_analysis", "eye", ".a-eye-pupil"],
    ["assembly", "doc", ".a-doc-l1"],
  ] as const)("uses the %s glyph (%s) with its own animated group", (stage, glyph, selector) => {
    expect(STAGE_GLYPHS[stage]).toBe(glyph);
    render(track({ progress: { stage, code: "started" } }));
    const icon = document.querySelector(`li[data-stage='${stage}'] .ds-stage-track__icon svg`);
    expect(icon?.querySelector(selector)).not.toBeNull();
    expect(icon).toHaveClass("is-animated");
  });
});
