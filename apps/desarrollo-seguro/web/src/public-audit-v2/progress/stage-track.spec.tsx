import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { PublicAuditV2Job } from "../public-audit-v2-admission-api.js";
import { presentProgress } from "./progress-presenter.js";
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

  it("shows one decorative spinner, only on the active stage", () => {
    render(<StageTrack steps={steps({ progress: { stage: "capture", code: "started" } })} />);
    const spinners = document.querySelectorAll(".ds-stage-track__spinner");
    expect(spinners).toHaveLength(1);
    expect(spinners[0]).toHaveAttribute("aria-hidden", "true");
    expect(spinners[0]?.textContent).toBe("");
    const active = screen.getByRole("list").querySelector("li[aria-current='step']");
    expect(active).toContainElement(spinners[0] as HTMLElement);
  });

  it("shows no spinner when no stage is in progress", () => {
    render(<StageTrack steps={steps({ state: "queued", startedAt: null })} />);
    expect(document.querySelector(".ds-stage-track__spinner")).toBeNull();
    expect(document.querySelector("li[aria-current='step']")).toBeNull();
  });
});
