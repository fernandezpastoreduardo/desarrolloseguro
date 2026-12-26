import { describe, expect, it, vi } from "vitest";
import { createJsonLinePublicAuditV2Diagnostic } from "./public-audit-v2-diagnostic-telemetry.js";
import type { PublicAuditWorkerLoopDiagnosticV2 } from "./public-audit-worker-loop-v2.js";

const jobId = "123e4567-e89b-42d3-a456-426614174030";

function capture() {
  const write = vi.fn();
  return { write, emit: createJsonLinePublicAuditV2Diagnostic(write) };
}

describe("createJsonLinePublicAuditV2Diagnostic", () => {
  it("writes one JSON line with the job identifier, stage, code and closed browser codes", () => {
    const { write, emit } = capture();

    emit({
      jobId, stage: "processor", code: "public_browser_observation_incomplete",
      browserCodes: ["navigation_timeout", "proxy_missing"],
    });

    expect(write).toHaveBeenCalledOnce();
    const line = write.mock.calls[0]![0] as string;
    expect(line.endsWith("\n")).toBe(true);
    expect(JSON.parse(line)).toEqual({
      type: "public_audit_v2_diagnostic", jobId, stage: "processor",
      code: "public_browser_observation_incomplete", browserCodes: ["navigation_timeout", "proxy_missing"],
    });
  });

  it("writes the safe response shape only with coordinator_response_invalid, and drops any malformed shape", () => {
    const shape = { bytes: 3, lines: 1, nonJsonLines: 1, firstInvalidPosition: 0, firstInvalidCharCode: 91, empty: false };
    const { write, emit } = capture();

    emit({
      jobId, stage: "processor", code: "public_browser_observation_incomplete",
      browserCodes: ["coordinator_response_invalid", "json_invalid"], responseShape: shape,
    } as unknown as PublicAuditWorkerLoopDiagnosticV2);
    emit({
      jobId, stage: "processor", code: "public_browser_observation_incomplete",
      browserCodes: ["coordinator_response_invalid", "json_invalid"], responseShape: { ...shape, text: "leak" },
    } as unknown as PublicAuditWorkerLoopDiagnosticV2);
    emit({
      jobId, stage: "processor", code: "public_browser_observation_incomplete",
      browserCodes: ["navigation_timeout"], responseShape: shape,
    } as unknown as PublicAuditWorkerLoopDiagnosticV2);

    const lines = write.mock.calls.map((call) => JSON.parse(call[0] as string) as Record<string, unknown>);
    expect(lines[0]).toMatchObject({ responseShape: shape });
    expect(lines[1]).not.toHaveProperty("responseShape");
    expect(lines[2]).not.toHaveProperty("responseShape");
  });

  it("writes a claim-stage diagnostic without job identifier or browser codes", () => {
    const { write, emit } = capture();

    emit({ stage: "claim", code: "public_claim_invalid" });

    expect(JSON.parse(write.mock.calls[0]![0] as string)).toEqual({
      type: "public_audit_v2_diagnostic", stage: "claim", code: "public_claim_invalid",
    });
  });

  it.each([
    ["an unknown stage", { stage: "navigation", code: "public_claim_invalid" }],
    ["an unknown code", { stage: "claim", code: "https://example.org/private" }],
    ["a job identifier that is not a UUID", { stage: "claim", code: "public_claim_invalid", jobId: "https://example.org" }],
    ["browser codes outside the incomplete code", { stage: "claim", code: "public_claim_invalid", browserCodes: ["navigation_timeout"] }],
    ["an incomplete observation without browser codes", { stage: "processor", code: "public_browser_observation_incomplete" }],
    ["an empty browser code list", { stage: "processor", code: "public_browser_observation_incomplete", browserCodes: [] }],
    ["free text as browser code", { stage: "processor", code: "public_browser_observation_incomplete", browserCodes: ["Chromium crashed at /home/user"] }],
    ["duplicate browser codes", { stage: "processor", code: "public_browser_observation_incomplete", browserCodes: ["proxy_missing", "proxy_missing"] }],
    ["an extra field with request data", { stage: "claim", code: "public_claim_invalid", targetUrl: "https://example.org/?token=1" }],
  ])("drops a diagnostic with %s", (_label, event) => {
    const { write, emit } = capture();

    emit(event as unknown as PublicAuditWorkerLoopDiagnosticV2);

    expect(write).not.toHaveBeenCalled();
  });

  it("never serializes header, body or URL content even when present on the event", () => {
    const { write, emit } = capture();

    emit({ jobId, stage: "processor", code: "public_browser_observation_incomplete", browserCodes: ["proxy_missing"],
      headers: { cookie: "session=secret" }, body: "<html>private</html>", url: "https://example.org/a" } as unknown as PublicAuditWorkerLoopDiagnosticV2);

    expect(write).not.toHaveBeenCalled();
  });

  it("keeps failures of the writer away from the job path", () => {
    const emit = createJsonLinePublicAuditV2Diagnostic(() => { throw new Error("disk full"); });

    expect(() => emit({ stage: "claim", code: "public_claim_invalid" })).not.toThrow();
  });

  it("writes the closed after-reject status code of an incomplete browser observation", () => {
    const { write, emit } = capture();

    emit({ jobId, stage: "processor", code: "public_browser_observation_incomplete", browserCodes: ["after_reject_control_ambiguous"] });

    expect(JSON.parse(write.mock.calls[0]![0] as string)).toEqual({
      type: "public_audit_v2_diagnostic", jobId, stage: "processor",
      code: "public_browser_observation_incomplete", browserCodes: ["after_reject_control_ambiguous"],
    });
  });

  it.each([
    ["an after-reject code that is not in the closed list", ["after_reject_text_leaked"]],
    ["an after-reject code next to a free text", ["after_reject_click_uncertain", "https://example.org/?consent=reject"]],
  ])("drops a diagnostic carrying %s", (_label, browserCodes) => {
    const { write, emit } = capture();

    emit({ jobId, stage: "processor", code: "public_browser_observation_incomplete", browserCodes } as unknown as PublicAuditWorkerLoopDiagnosticV2);

    expect(write).not.toHaveBeenCalled();
  });
});

describe("createJsonLinePublicAuditV2Diagnostic: consent and report events", () => {
  const reportId = "123e4567-e89b-42d3-a456-426614174031";

  it("writes an incomplete consent stage with its closed codes", () => {
    const { write, emit } = capture();

    emit({ jobId, stage: "processor", code: "public_consent_stage_incomplete", browserCodes: ["consent_storage_read_incomplete", "navigation_timeout"] });

    expect(JSON.parse(write.mock.calls[0]![0] as string)).toEqual({
      type: "public_audit_v2_diagnostic", jobId, stage: "processor", code: "public_consent_stage_incomplete",
      browserCodes: ["consent_storage_read_incomplete", "navigation_timeout"],
    });
  });

  it("writes a decided consent stage with status, motive and closed detail", () => {
    const { write, emit } = capture();

    emit({
      jobId, stage: "processor", code: "public_consent_stage_decided",
      consentStatus: "indeterminate", consentMotive: "storage_read_incomplete", consentDetail: "consent_observation_truncated",
    });

    expect(JSON.parse(write.mock.calls[0]![0] as string)).toEqual({
      type: "public_audit_v2_diagnostic", jobId, stage: "processor", code: "public_consent_stage_decided",
      consentStatus: "indeterminate", consentMotive: "storage_read_incomplete", consentDetail: "consent_observation_truncated",
    });
  });

  it("writes a published report linking the job with the report and its consent stage", () => {
    const { write, emit } = capture();

    emit({ jobId, stage: "publish", code: "public_report_published", reportId, consentStatus: "not_applicable", consentMotive: "no_unexempt_cookies_two_loads" });

    expect(JSON.parse(write.mock.calls[0]![0] as string)).toEqual({
      type: "public_audit_v2_diagnostic", jobId, stage: "publish", code: "public_report_published", reportId,
      consentStatus: "not_applicable", consentMotive: "no_unexempt_cookies_two_loads",
    });
  });

  it("writes a published report without consent stage as status none and no motive", () => {
    const { write, emit } = capture();

    emit({ jobId, stage: "publish", code: "public_report_published", reportId, consentStatus: "none" });

    expect(write).toHaveBeenCalledOnce();
  });

  it.each([
    ["an incomplete consent stage with free text", { stage: "processor", code: "public_consent_stage_incomplete", browserCodes: ["Cookie _ga=123"] }],
    ["an incomplete consent stage without codes", { stage: "processor", code: "public_consent_stage_incomplete" }],
    ["a decided consent stage with an unknown motive", { stage: "processor", code: "public_consent_stage_decided", consentStatus: "applicable", consentMotive: "https://example.org" }],
    ["a decided consent stage with an unknown status", { stage: "processor", code: "public_consent_stage_decided", consentStatus: "maybe", consentMotive: "decided" }],
    ["a decided consent stage with free text as detail", { stage: "processor", code: "public_consent_stage_decided", consentStatus: "applicable", consentMotive: "decided", consentDetail: "usuario@example.org" }],
    ["a published report with a non-UUID report", { stage: "publish", code: "public_report_published", reportId: "no-es-uuid", consentStatus: "none" }],
    ["a published report with a motive and no consent stage", { stage: "publish", code: "public_report_published", reportId, consentStatus: "none", consentMotive: "decided" }],
    ["consent fields on a claim diagnostic", { stage: "claim", code: "public_claim_invalid", consentStatus: "applicable" }],
  ])("drops %s", (_label, event) => {
    const { write, emit } = capture();

    emit(event as unknown as PublicAuditWorkerLoopDiagnosticV2);

    expect(write).not.toHaveBeenCalled();
  });
});

describe("public audit V2 diagnostic of a rejected processor result", () => {
  const event = { stage: "processor", code: "public_processor_result_invalid" } as const;

  it("writes the closed name of the rejected part", () => {
    const lines: string[] = [];
    createJsonLinePublicAuditV2Diagnostic((line) => lines.push(line))({ ...event, resultRejection: "report" });
    expect(JSON.parse(lines[0] ?? "null")).toEqual({ type: "public_audit_v2_diagnostic", ...event, resultRejection: "report" });
  });

  it("drops the event when the rejected part is open text", () => {
    const lines: string[] = [];
    createJsonLinePublicAuditV2Diagnostic((line) => lines.push(line))({ ...event, resultRejection: "_ga=valor" as never });
    expect(lines).toEqual([]);
  });
});
