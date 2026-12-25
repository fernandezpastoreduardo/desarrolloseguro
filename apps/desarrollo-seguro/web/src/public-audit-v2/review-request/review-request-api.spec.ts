import { describe, expect, it, vi } from "vitest";
import { createReviewRequestApi } from "./review-request-api.js";

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

describe("review request api", () => {
  it("is enabled only when the backend route answers enabled: true", async () => {
    await expect(createReviewRequestApi(vi.fn().mockResolvedValue(json(200, { enabled: true }))).isEnabled()).resolves.toBe(true);
    await expect(createReviewRequestApi(vi.fn().mockResolvedValue(json(404, {}))).isEnabled()).resolves.toBe(false);
    await expect(createReviewRequestApi(vi.fn().mockResolvedValue(new Response("<html>", { status: 200 }))).isEnabled()).resolves.toBe(false);
    await expect(createReviewRequestApi(vi.fn().mockRejectedValue(new Error("network"))).isEnabled()).resolves.toBe(false);
  });

  it("with the flag off the backend answers 200 enabled: false and the form stays hidden without posting", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(json(200, { enabled: false }));
    await expect(createReviewRequestApi(fetchImpl).isEnabled()).resolves.toBe(false);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(fetchImpl.mock.calls[0]?.[0]).toBe("/api/desarrollo-seguro/v1/public-audit-v2/review-requests/availability");
  });

  it("posts the body without credentials and counts only 202 as received", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(json(202, { requestId: "x", status: "received" }));
    const body = { hostname: "example.org", reportReference: "r", requestType: "factual_error" as const, reason: "m", contactEmail: "a@example.com" };
    await expect(createReviewRequestApi(fetchImpl).submit(body)).resolves.toBe("received");
    expect(fetchImpl).toHaveBeenCalledWith("/api/desarrollo-seguro/v1/public-audit-v2/review-requests", expect.objectContaining({
      method: "POST", credentials: "omit", body: JSON.stringify(body),
    }));
    await expect(createReviewRequestApi(vi.fn().mockResolvedValue(json(429, {}))).submit(body)).resolves.toBe("limited");
    await expect(createReviewRequestApi(vi.fn().mockResolvedValue(json(400, {}))).submit(body)).resolves.toBe("rejected");
    await expect(createReviewRequestApi(vi.fn().mockResolvedValue(json(500, {}))).submit(body)).resolves.toBe("failed");
    await expect(createReviewRequestApi(vi.fn().mockRejectedValue(new Error("network"))).submit(body)).resolves.toBe("failed");
  });
});
