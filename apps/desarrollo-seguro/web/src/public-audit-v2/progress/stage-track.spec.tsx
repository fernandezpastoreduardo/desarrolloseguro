import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { PublicAuditV2Job } from "../public-audit-v2-admission-api.js";
import { presentProgress } from "./progress-presenter.js";
import { STAGE_GLYPHS } from "./progress-visuals.js";
import { StageTrack } from "./stage-track.js";

const job = (patch: Partial<PublicAuditV2Job>): PublicAuditV2Job => ({
  jobId: "7f8f3c52-5d0e-4e0a-9c1e-1d2f3a4b5c6d", hostname: "example.com", state: "running",
  queuedAt: "2026-12-19T10:00:00.000Z", startedAt: "2026-12-19T10:01:00.000Z", finishedAt: null,
  progress: null, errorCode: null, reportId: null, ...patch,
});
const steps = (patch: Partial<PublicAuditV2Job>) => presentProgress(job(patch), new Date("2026-12-19T10:05:00.000Z")).steps;

describe("StageTrack", () => {
  beforeEach(() => {
    Element.prototype.scrollIntoView = () => undefined;
    window.matchMedia = ((query: string) => ({ matches: false, media: query, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
  });
  afterEach(cleanup);

  it("animates only the glyph of the active stage, with no ring indicator", () => {
    render(<StageTrack steps={steps({ progress: { stage: "capture", code: "started" } })} />);
    expect(document.querySelector(".ds-stage-track__spinner")).toBeNull();
    const animated = document.querySelectorAll("svg.is-animated");
    expect(animated).toHaveLength(1);
    const active = screen.getByRole("list").querySelector("li[aria-current='step']");
    expect(active).toContainElement(animated[0] as unknown as HTMLElement);
    expect(animated[0]).toHaveAttribute("aria-hidden", "true");
    expect(active?.querySelector(".ds-stage-track__icon svg.is-animated .a-wave")).not.toBeNull();
  });

  it("animates nothing when no stage is in progress", () => {
    render(<StageTrack steps={steps({ state: "queued", startedAt: null })} />);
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
    render(<StageTrack steps={steps({ progress: { stage, code: "started" } })} />);
    const icon = document.querySelector(`li[data-stage='${stage}'] .ds-stage-track__icon svg`);
    expect(icon?.querySelector(selector)).not.toBeNull();
    expect(icon).toHaveClass("is-animated");
  });
});
