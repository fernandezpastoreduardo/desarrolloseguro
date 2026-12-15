import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { TrackedPublicAuditV2Job } from "./public-audit-v2-job-presenter.js";
import { PublicAuditV2JobList } from "./public-audit-v2-job-list.js";

afterEach(cleanup);
const job = (patch: Partial<TrackedPublicAuditV2Job>): TrackedPublicAuditV2Job => ({
  hostname: "example.org", jobId: "11111111-1111-4111-8111-111111111111", state: "queued", job: null, tracking: "active", polls: 0, ...patch,
});

describe("PublicAuditV2JobList", () => {
  it("renders nothing without jobs", () => {
    const { container } = render(<PublicAuditV2JobList jobs={[]} onResume={vi.fn()} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("lists every job with its state, and links finished reports within /app/v2/", () => {
    render(<PublicAuditV2JobList onResume={vi.fn()} jobs={[
      job({ hostname: "a.example", jobId: "11111111-1111-4111-8111-111111111111" }),
      job({
        hostname: "b.example", jobId: "22222222-2222-4222-8222-222222222222", state: "complete", tracking: "finished",
        job: {
          jobId: "22222222-2222-4222-8222-222222222222", hostname: "b.example", state: "complete", queuedAt: "2026-12-15T10:00:00.000Z",
          startedAt: "2026-12-15T10:00:05.000Z", finishedAt: "2026-12-15T10:01:00.000Z", progress: null, errorCode: null,
          reportId: "33333333-3333-4333-8333-333333333333",
        },
      }),
    ]} />);
    expect(screen.getAllByRole("listitem")).toHaveLength(2);
    expect(screen.getByText("En cola")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Abrir informe" })).toHaveAttribute(
      "href", "/app/v2/?audit-report=33333333-3333-4333-8333-333333333333&audit-host=b.example",
    );
  });

  it("offers a keyboard-reachable resume button for stopped tracking", () => {
    const onResume = vi.fn();
    render(<PublicAuditV2JobList onResume={onResume} jobs={[job({ tracking: "stopped" })]} />);
    fireEvent.click(screen.getByRole("button", { name: "Reanudar seguimiento" }));
    expect(onResume).toHaveBeenCalledWith("11111111-1111-4111-8111-111111111111");
  });
});
