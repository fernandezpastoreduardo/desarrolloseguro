import { describe, expect, it, vi } from "vitest";
import { createPublicAuditV2ReadApi, PublicAuditV2ReadApiError } from "./public-audit-v2-api.js";

const HOST = "example.org";
const ROUTE = "/api/desarrollo-seguro/v1/public-audit-v2/domains/example.org/history";
const ID_A = "123e4567-e89b-42d3-a456-426614174200";
const ID_B = "123e4567-e89b-42d3-a456-426614174201";
const MAX_HISTORY_BYTES = 64 * 1024;

type Entry = Record<string, unknown>;

function entry(overrides: Entry = {}): Entry {
  return {
    reportId: ID_A,
    hostname: HOST,
    status: "complete",
    completedAt: "2026-12-10T12:00:00.000Z",
    score: 39,
    methodology: "current",
    ...overrides,
  };
}

function apiReturning(body: unknown) {
  return createPublicAuditV2ReadApi(vi.fn(async () => Response.json(body)));
}

function rawApi(raw: string) {
  return createPublicAuditV2ReadApi(vi.fn(async () => new Response(raw, {
    status: 200,
    headers: { "Content-Type": "application/json" },
  })));
}

describe("public audit V2 history response contract", () => {
  it("accepts an empty history and the maximum of twelve entries", async () => {
    await expect(apiReturning([]).loadHistory(HOST)).resolves.toEqual([]);

    const twelve = Array.from({ length: 12 }, (_, index) => entry({
      reportId: `123e4567-e89b-42d3-a456-4266141742${String(index).padStart(2, "0")}`,
      completedAt: new Date(Date.UTC(2026, 11, 20 - index)).toISOString(),
    }));
    await expect(apiReturning(twelve).loadHistory(HOST)).resolves.toHaveLength(12);
  });

  it("rejects more than twelve entries", async () => {
    const thirteen = Array.from({ length: 13 }, (_, index) => entry({
      reportId: `123e4567-e89b-42d3-a456-4266141743${String(index).padStart(2, "0")}`,
      completedAt: new Date(Date.UTC(2026, 11, 20 - index)).toISOString(),
    }));
    await expect(apiReturning(thirteen).loadHistory(HOST)).rejects.toMatchObject({ code: "invalid_response" });
  });

  it.each<[string, unknown]>([
    ["an object instead of an array", { entries: [entry()] }],
    ["null", null],
    ["a string", "[]"],
    ["an array containing null", [null]],
    ["an array containing an array", [[entry()]]],
  ])("rejects a payload that is %s", async (_label, payload) => {
    await expect(apiReturning(payload).loadHistory(HOST)).rejects.toMatchObject({ code: "invalid_response" });
  });

  it("rejects a body that is not valid UTF-8 JSON", async () => {
    await expect(rawApi("[{").loadHistory(HOST)).rejects.toMatchObject({ code: "invalid_response" });
    await expect(rawApi("").loadHistory(HOST)).rejects.toMatchObject({ code: "invalid_response" });
  });

  it("rejects a body larger than the history byte budget before parsing it", async () => {
    const padded = JSON.stringify([entry()]).replace("]", `,"${"x".repeat(MAX_HISTORY_BYTES)}"]`);
    await expect(rawApi(padded).loadHistory(HOST)).rejects.toMatchObject({ code: "invalid_response" });
  });

  it("rejects duplicated report IDs, comparing them case-insensitively", async () => {
    await expect(apiReturning([entry(), entry()]).loadHistory(HOST))
      .rejects.toMatchObject({ code: "invalid_response" });
    await expect(apiReturning([entry(), entry({ reportId: ID_A.toUpperCase(), completedAt: "2026-12-09T12:00:00.000Z" })])
      .loadHistory(HOST)).rejects.toMatchObject({ code: "invalid_response" });
  });

  it("requires entries ordered from newest to oldest and accepts equal timestamps", async () => {
    const oldestFirst = [
      entry({ reportId: ID_B, completedAt: "2026-12-09T12:00:00.000Z" }),
      entry({ reportId: ID_A, completedAt: "2026-12-10T12:00:00.000Z" }),
    ];
    await expect(apiReturning(oldestFirst).loadHistory(HOST)).rejects.toMatchObject({ code: "invalid_response" });

    const sameInstant = [
      entry({ reportId: ID_A, completedAt: "2026-12-10T12:00:00.000Z" }),
      entry({ reportId: ID_B, completedAt: "2026-12-10T12:00:00.000Z" }),
    ];
    await expect(apiReturning(sameInstant).loadHistory(HOST)).resolves.toHaveLength(2);
  });

  it.each([
    "2026-12-10T12:00:00Z",
    "2026-12-10T12:00:00.000+00:00",
    "2026-12-10",
    "10/12/2026 12:00",
    "not a date",
  ])("rejects a completedAt that is not canonical UTC: %s", async (completedAt) => {
    await expect(apiReturning([entry({ completedAt })]).loadHistory(HOST))
      .rejects.toMatchObject({ code: "invalid_response" });
  });

  it.each(["sealed", "COMPLETE", "", null])("rejects an unknown status %j", async (status) => {
    await expect(apiReturning([entry({ status })]).loadHistory(HOST))
      .rejects.toMatchObject({ code: "invalid_response" });
  });

  it("rejects report IDs that are not version 1-8 UUIDs", async () => {
    await expect(apiReturning([entry({ reportId: "report-1" })]).loadHistory(HOST))
      .rejects.toMatchObject({ code: "invalid_response" });
    await expect(apiReturning([entry({ reportId: "123e4567-e89b-02d3-a456-426614174200" })]).loadHistory(HOST))
      .rejects.toMatchObject({ code: "invalid_response" });
    await expect(apiReturning([entry({ reportId: 42 })]).loadHistory(HOST))
      .rejects.toMatchObject({ code: "invalid_response" });
  });

  it("returns upper-case report IDs in lower case", async () => {
    const [result] = await apiReturning([entry({ reportId: ID_A.toUpperCase() })]).loadHistory(HOST);
    expect(result!.reportId).toBe(ID_A);
  });

  it.each([0, 100])("accepts the score boundary %i", async (score) => {
    await expect(apiReturning([entry({ score })]).loadHistory(HOST)).resolves.toHaveLength(1);
  });

  it.each([-1, 101, 50.5, "39", true, []])("rejects the score %j", async (score) => {
    await expect(apiReturning([entry({ score })]).loadHistory(HOST))
      .rejects.toMatchObject({ code: "invalid_response" });
  });

  it("rejects an entry whose hostname differs from the requested domain after normalization", async () => {
    await expect(apiReturning([entry({ hostname: "EXAMPLE.org" })]).loadHistory(HOST))
      .rejects.toMatchObject({ code: "invalid_response" });
  });

  it("requests the normalized domain path for a differently written input", async () => {
    const fetchImpl = vi.fn(async () => Response.json([]));
    await createPublicAuditV2ReadApi(fetchImpl).loadHistory("Example.ORG.");
    expect(fetchImpl).toHaveBeenCalledWith(ROUTE, expect.anything());
  });

  it.each(["example.org/../admin", "example.org?x=1", "http://example.org/", "localhost"])(
    "rejects the domain input %s before any request",
    async (input) => {
      const fetchImpl = vi.fn();
      await expect(createPublicAuditV2ReadApi(fetchImpl).loadHistory(input))
        .rejects.toBeInstanceOf(PublicAuditV2ReadApiError);
      expect(fetchImpl).not.toHaveBeenCalled();
    },
  );

  it("maps network failures and non-success statuses to http_error with the status", async () => {
    const offline = createPublicAuditV2ReadApi(vi.fn(async () => {
      throw new TypeError("Failed to fetch");
    }));
    await expect(offline.loadHistory(HOST)).rejects.toMatchObject({ code: "http_error" });

    const serverError = createPublicAuditV2ReadApi(vi.fn(async () => new Response("{}", { status: 500 })));
    await expect(serverError.loadHistory(HOST)).rejects.toMatchObject({ code: "http_error", status: 500 });
  });

  it("returns only the validated fields of an incomplete entry without a score", async () => {
    const [result] = await apiReturning([entry({ score: null, status: "incomplete", methodology: "previous" })])
      .loadHistory(HOST);
    expect(result).toEqual({
      reportId: ID_A,
      hostname: HOST,
      status: "incomplete",
      completedAt: "2026-12-10T12:00:00.000Z",
      score: null,
      methodology: "previous",
      provisional: false, provisionalHttpNote: false,
    });
  });
});
