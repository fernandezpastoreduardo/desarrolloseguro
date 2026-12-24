import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { PublicAuditV2AdmissionApiError } from "../public-audit-v2-admission-api.js";
import { buildJobHref } from "../public-audit-v2-routes.js";
import { useRetryAnalysis } from "./use-retry-analysis.js";

const JOB = "11111111-1111-4111-8111-111111111111";

function setup(requestAnalysis: (hostname: string) => Promise<unknown>) {
  const navigate = vi.fn();
  const hook = renderHook(() => useRetryAnalysis({ requestAnalysis } as never, "example.org", navigate));
  return { ...hook, navigate, requestAnalysis };
}

describe("useRetryAnalysis", () => {
  it("navigates to the progress view of the admitted job and stays pending until the page changes", async () => {
    const requestAnalysis = vi.fn(async () => ({ hostname: "example.org", jobId: JOB, state: "queued" }));
    const { result, navigate } = setup(requestAnalysis);

    await act(() => result.current.retry());

    expect(requestAnalysis).toHaveBeenCalledWith("example.org");
    expect(navigate).toHaveBeenCalledWith(buildJobHref(JOB, "example.org"));
    expect(result.current.pending).toBe(true);
    expect(result.current.error).toBeNull();
  });

  it("shows the closed message, releases the button and allows a new attempt after a failure", async () => {
    const requestAnalysis = vi.fn()
      .mockRejectedValueOnce(new PublicAuditV2AdmissionApiError("rate_limited", 429))
      .mockResolvedValueOnce({ hostname: "example.org", jobId: JOB, state: "queued" });
    const { result, navigate } = setup(requestAnalysis);

    await act(() => result.current.retry());
    expect(result.current.error).toBe("Has hecho demasiadas solicitudes. Espera un momento.");
    expect(result.current.pending).toBe(false);
    expect(navigate).not.toHaveBeenCalled();

    await act(() => result.current.retry());
    expect(result.current.error).toBeNull();
    expect(requestAnalysis).toHaveBeenCalledTimes(2);
    expect(navigate).toHaveBeenCalledTimes(1);
  });

  it("sends a single request while one is in flight, even if retry is pressed again", async () => {
    let finish: (value: unknown) => void = () => undefined;
    const requestAnalysis = vi.fn(() => new Promise((resolve) => { finish = resolve; }));
    const { result, navigate } = setup(requestAnalysis);

    let first: Promise<void> = Promise.resolve();
    act(() => { first = result.current.retry(); void result.current.retry(); });
    expect(requestAnalysis).toHaveBeenCalledTimes(1);
    expect(result.current.pending).toBe(true);

    await act(async () => { finish({ hostname: "example.org", jobId: JOB, state: "queued" }); await first; });
    expect(navigate).toHaveBeenCalledTimes(1);
  });

  it("releases the button when the page is restored from the back-forward cache", async () => {
    const requestAnalysis = vi.fn(async () => ({ hostname: "example.org", jobId: JOB, state: "queued" }));
    const { result } = setup(requestAnalysis);
    await act(() => result.current.retry());
    expect(result.current.pending).toBe(true);

    act(() => {
      window.dispatchEvent(Object.assign(new Event("pageshow"), { persisted: true }));
    });
    expect(result.current.pending).toBe(false);
  });
});
