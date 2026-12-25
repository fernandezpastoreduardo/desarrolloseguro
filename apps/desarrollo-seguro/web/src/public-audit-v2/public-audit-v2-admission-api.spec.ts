import { describe, expect, it, vi } from "vitest";
import { describeAdmissionError } from "./public-audit-v2-admission-submit.js";
import { createPublicAuditV2AdmissionApi, PublicAuditV2AdmissionApiError } from "./public-audit-v2-admission-api.js";

const JOB = "11111111-1111-4111-8111-111111111111";
const REPORT = "22222222-2222-4222-8222-222222222222";
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const job = (patch: Record<string, unknown> = {}) => ({
  jobId: JOB, hostname: "example.org", state: "queued", queuedAt: "2026-12-15T10:00:00.000Z",
  startedAt: null, finishedAt: null, progress: null, errorCode: null, failureCategory: null, reportId: null, ...patch,
});
const apiWith = (response: Response | Error) => {
  const fetchMock = vi.fn(async () => { if (response instanceof Error) throw response; return response; });
  return { fetchMock, api: createPublicAuditV2AdmissionApi(fetchMock as unknown as typeof fetch) };
};
const code = async (promise: Promise<unknown>) => (await promise.catch((e: unknown) => e) as PublicAuditV2AdmissionApiError).code;

describe("requestAnalysis", () => {
  it("posts the exact authorization body without credentials or caching", async () => {
    const { api, fetchMock } = apiWith(json({ hostname: "example.org", targetUrl: "https://example.org/", state: "queued", jobId: JOB }, 202));
    await expect(api.requestAnalysis(" Example.ORG ")).resolves.toEqual({ hostname: "example.org", jobId: JOB, state: "queued" });
    const [path, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(path).toBe("/api/desarrollo-seguro/v1/public-audit-v2/domains/example.org/analysis-requests");
    expect(init).toMatchObject({ method: "POST", credentials: "omit", cache: "no-store" });
    expect(JSON.parse(init.body as string)).toEqual({ targetUrl: "https://example.org/" });
  });

  it("accepts the job of a report published in the last 10 minutes, complete or incomplete (FLW2-T6)", async () => {
    for (const state of ["complete", "incomplete"] as const) {
      const { api } = apiWith(json({ hostname: "example.org", targetUrl: "https://example.org/", state, jobId: JOB }, 202));
      await expect(api.requestAnalysis("example.org")).resolves.toEqual({ hostname: "example.org", jobId: JOB, state });
    }
  });

  it("rejects an admitted state outside the closed list (FLW2-T6)", async () => {
    const { api } = apiWith(json({ hostname: "example.org", targetUrl: "https://example.org/", state: "failed", jobId: JOB }, 202));
    expect(await code(api.requestAnalysis("example.org"))).toBe("invalid_response");
  });

  it.each([["", "invalid_input"], ["127.0.0.1", "invalid_input"], ["http://x.org/a", "invalid_input"]])("rejects %j before any request", async (input, expected) => {
    const { api, fetchMock } = apiWith(json({}));
    expect(await code(api.requestAnalysis(input))).toBe(expected);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("rejects a percent sign with its own code before any request (T6, regla de «%»)", async () => {
    const { api, fetchMock } = apiWith(json({}));
    expect(await code(api.requestAnalysis("ex%41mple.com"))).toBe("hostname_percent_encoding");
    expect(await code(api.requestAnalysis("example%2Ecom"))).toBe("hostname_percent_encoding");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("rejects a reserved name or suffix with hostname_reserved_suffix before any request (H6)", async () => {
    const { api, fetchMock } = apiWith(json({}));
    for (const input of ["localhost", "x.test", "printer.local", "x.example.localhost"]) {
      expect(await code(api.requestAnalysis(input))).toBe("hostname_reserved_suffix");
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("keeps accepting a valid IDN hostname in canonical form (T6, criterio 5)", async () => {
    const { api, fetchMock } = apiWith(json({ hostname: "xn--bcher-kva.de", targetUrl: "https://xn--bcher-kva.de/", state: "queued", jobId: JOB }, 202));
    await expect(api.requestAnalysis("bücher.de")).resolves.toEqual({ hostname: "xn--bcher-kva.de", jobId: JOB, state: "queued" });
    expect((fetchMock.mock.calls[0] as unknown as [string, RequestInit])[0]).toBe("/api/desarrollo-seguro/v1/public-audit-v2/domains/xn--bcher-kva.de/analysis-requests");
  });

  it.each([
    [404, {}, "unavailable"], [429, {}, "rate_limited"], [409, {}, "domain_unavailable"],
    [503, { message: "public_audit_v2_capacity_reached" }, "capacity"], [503, { message: "development_security_unavailable" }, "http_error"],
    [400, { message: "invalid_public_audit_admission" }, "invalid_input"], [500, {}, "http_error"],
  ])("classifies HTTP %i", async (status, body, expected) => {
    expect(await code(apiWith(json(body, status)).api.requestAnalysis("example.org"))).toBe(expected);
  });

  it("classifies network failures and malformed answers without exposing content", async () => {
    expect(await code(apiWith(new Error("boom")).api.requestAnalysis("example.org"))).toBe("http_error");
    expect(await code(apiWith(json({ hostname: "other.org", targetUrl: "https://other.org/", state: "queued", jobId: JOB }, 202)).api.requestAnalysis("example.org"))).toBe("invalid_response");
    expect(await code(apiWith(json({ hostname: "example.org", targetUrl: "https://example.org/", state: "queued", jobId: "x" }, 202)).api.requestAnalysis("example.org"))).toBe("invalid_response");
  });
});

describe("loadJob", () => {
  it("returns a validated snapshot for each state", async () => {
    expect((await apiWith(json(job())).api.loadJob("example.org", JOB)).state).toBe("queued");
    const running = job({ state: "running", startedAt: "2026-12-15T10:00:05.000Z", progress: { stage: "capture", code: "started" } });
    expect((await apiWith(json(running)).api.loadJob("example.org", JOB)).progress).toEqual({ stage: "capture", code: "started" });
    const done = job({ state: "complete", finishedAt: "2026-12-15T10:01:00.000Z", reportId: REPORT });
    expect((await apiWith(json(done)).api.loadJob("example.org", JOB)).reportId).toBe(REPORT);
    const failed = job({ state: "failed", finishedAt: "2026-12-15T10:01:00.000Z", errorCode: "capture_failed" });
    expect((await apiWith(json(failed)).api.loadJob("example.org", JOB)).errorCode).toBe("capture_failed");
    const categorized = job({ state: "failed", finishedAt: "2026-12-15T10:01:00.000Z", errorCode: "capture_failed", failureCategory: "timeout_global" });
    expect((await apiWith(json(categorized)).api.loadJob("example.org", JOB)).failureCategory).toBe("timeout_global");
    const legacy = job({ state: "failed", finishedAt: "2026-12-15T10:01:00.000Z", errorCode: "capture_failed", failureCategory: null });
    expect((await apiWith(json(legacy)).api.loadJob("example.org", JOB)).failureCategory).toBeNull();
  });

  it.each([
    ["extra field", job({ cookie: "x" })], ["other host", job({ hostname: "other.org" })], ["other job", job({ jobId: REPORT })],
    ["unknown state", job({ state: "paused" })], ["running w/o progress", job({ state: "running" })],
    ["complete w/o report", job({ state: "complete", finishedAt: "2026-12-15T10:01:00.000Z" })],
    ["failed w/ unlisted code", job({ state: "failed", finishedAt: "2026-12-15T10:01:00.000Z", errorCode: "stack" })],
    ["bad timestamp", job({ queuedAt: "yesterday" })],
    ["category outside the vocabulary", job({ state: "failed", finishedAt: "2026-12-15T10:01:00.000Z", errorCode: "capture_failed", failureCategory: "restricted_access_maybe" })],
    ["category on a queued job", job({ failureCategory: "timeout_global" })],
  ])("rejects %s", async (_n, body) => {
    expect(await code(apiWith(json(body)).api.loadJob("example.org", JOB))).toBe("invalid_response");
  });

  // T4 (FLW2): `failureStage` es opcional en la web (API antigua = ausente = null); solo en `failed` y con fase cerrada.
  it("reads the failure stage of a failed job, and treats an absent key as null (API antigua)", async () => {
    const failed = job({ state: "failed", finishedAt: "2026-12-15T10:01:00.000Z", errorCode: "capture_failed", failureCategory: "timeout_global", failureStage: "consent" });
    expect((await apiWith(json(failed)).api.loadJob("example.org", JOB)).failureStage).toBe("consent");
    const absent = job({ state: "failed", finishedAt: "2026-12-15T10:01:00.000Z", errorCode: "capture_failed" });
    expect((await apiWith(json(absent)).api.loadJob("example.org", JOB)).failureStage).toBeNull();
  });

  it.each([
    ["stage on a running job", job({ state: "running", startedAt: "2026-12-15T10:00:05.000Z", progress: { stage: "capture", code: "started" }, failureStage: "capture" })],
    ["stage outside the closed list", job({ state: "failed", finishedAt: "2026-12-15T10:01:00.000Z", errorCode: "capture_failed", failureStage: "analysis" })],
    ["stage on a complete job", job({ state: "complete", finishedAt: "2026-12-15T10:01:00.000Z", reportId: REPORT, failureStage: "assembly" })],
  ])("rejects a failure stage: %s", async (_n, body) => {
    expect(await code(apiWith(json(body)).api.loadJob("example.org", JOB))).toBe("invalid_response");
  });

  it("rejects an invalid job id locally and maps 404", async () => {
    const { api, fetchMock } = apiWith(json({}, 404));
    expect(await code(api.loadJob("example.org", "nope"))).toBe("invalid_input");
    expect(fetchMock).not.toHaveBeenCalled();
    expect(await code(api.loadJob("example.org", JOB))).toBe("unavailable");
  });
});

describe("análisis pendientes por origen (429)", () => {
  it("reads the pending count from the body and tells the user plainly, without a Retry-After promise", async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(new Response('{"message":"too_many_pending_analyses","pending":4}', { status: 429 }));
    const error = await createPublicAuditV2AdmissionApi(fetchImpl).requestAnalysis("example.org").catch((value: unknown) => value);
    expect(error).toMatchObject({ code: "too_many_pending", status: 429, pending: 4 });
    expect(describeAdmissionError(error)).toBe("Ya tienes 4 análisis en marcha. Podrás pedir otro cuando termine uno de ellos.");
  });

  it("ignores an implausible pending count", async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(new Response('{"message":"too_many_pending_analyses","pending":-3}', { status: 429 }));
    const error = await createPublicAuditV2AdmissionApi(fetchImpl).requestAnalysis("example.org").catch((value: unknown) => value);
    expect(describeAdmissionError(error)).toBe("Ya tienes varios análisis en marcha. Podrás pedir otro cuando termine uno de ellos.");
  });
});

describe("límite de solicitudes (429)", () => {
  const messageFor = async (headers: Record<string, string>): Promise<string> => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(new Response('{"message":"rate_limited"}', { status: 429, headers }));
    const error = await createPublicAuditV2AdmissionApi(fetchImpl).requestAnalysis("example.org").catch((value: unknown) => value);
    return describeAdmissionError(error);
  };

  it.each([
    ["1", "Has hecho demasiadas solicitudes. Espera 1 segundo y vuelve a intentarlo."],
    ["42", "Has hecho demasiadas solicitudes. Espera 42 segundos y vuelve a intentarlo."],
    ["3600", "Has hecho demasiadas solicitudes. Espera 3600 segundos y vuelve a intentarlo."],
  ])("dice cuántos segundos esperar con Retry-After %s", async (value, message) => {
    await expect(messageFor({ "Retry-After": value })).resolves.toBe(message);
  });

  it.each(["0", "-5", "1.5", "3601", "", "1e3", "0x10", "Wed, 21 Oct 2026 07:28:00 GMT"])(
    "no inventa una cifra con Retry-After «%s»",
    async (value) => {
      await expect(messageFor({ "Retry-After": value })).resolves.toBe("Has hecho demasiadas solicitudes. Espera un momento.");
    },
  );

  it("no inventa una cifra sin la cabecera", async () => {
    await expect(messageFor({})).resolves.toBe("Has hecho demasiadas solicitudes. Espera un momento.");
  });
});
