import { describe, expect, it, vi } from "vitest";
import { PUBLIC_AUDIT_SOURCES_V2 } from "@desarrolloseguro/core";
import { createPublicAuditLunaConsentUiFlowV1 } from "./public-audit-luna-consent-ui-flow-v1.js";

const run = { runId: "fixture-run" };
const registry = PUBLIC_AUDIT_SOURCES_V2;
const response = {
  policyVersion: "public-audit-luna-response-v1",
  findings: [{ findingId: "finding-one", status: "candidate" }],
  toolRequest: null as null | { kind: string },
};

function inspectionWith(result: unknown) {
  return { execute: vi.fn().mockResolvedValue(result) };
}

describe("public audit Luna consent UI flow v1", () => {
  it("keeps the initial response and reports no request without a capture", async () => {
    const analyze = vi.fn().mockResolvedValue(response);
    const inspection = inspectionWith({ status: "no_request" });
    const flow = createPublicAuditLunaConsentUiFlowV1({ analyze, inspectConsentUi: inspection });
    const signal = new AbortController().signal;

    await expect(flow.execute(run, registry, signal)).resolves.toEqual({ response, consentUi: { status: "no_request" } });
    expect(analyze).toHaveBeenCalledOnce();
    expect(inspection.execute).toHaveBeenCalledWith(response, run, registry, signal);
  });

  it("returns the visual interpretation beside findings without merging them", async () => {
    const initialResponse = { ...response, toolRequest: { kind: "inspect_consent_ui" } };
    const analyze = vi.fn().mockResolvedValue(initialResponse);
    const consentUi = { status: "interpreted", interpretation: { bannerPresence: "visible", controls: [] } };
    const inspection = inspectionWith(consentUi);
    const flow = createPublicAuditLunaConsentUiFlowV1({ analyze, inspectConsentUi: inspection });

    const result = await flow.execute(run, registry, new AbortController().signal);

    expect(result).toEqual({ response: initialResponse, consentUi });
    expect(result.response.findings).toBe(initialResponse.findings);
    expect(inspection.execute).toHaveBeenCalledOnce();
    expect(JSON.stringify(result)).not.toContain("screenshot");
  });

  it("does not run consent inspection for a different tool request", async () => {
    const analyze = vi.fn().mockResolvedValue({ ...response, toolRequest: { kind: "retrieve_registered_source" } });
    const inspection = inspectionWith({ status: "unsupported_request" });
    const flow = createPublicAuditLunaConsentUiFlowV1({ analyze, inspectConsentUi: inspection });

    const result = await flow.execute(run, registry, new AbortController().signal);

    expect(result.consentUi).toEqual({ status: "unsupported_request" });
    expect(inspection.execute).toHaveBeenCalledOnce();
  });

  it("does not call Luna when cancelled before analysis", async () => {
    const analyze = vi.fn();
    const inspection = inspectionWith({ status: "no_request" });
    const flow = createPublicAuditLunaConsentUiFlowV1({ analyze, inspectConsentUi: inspection });
    const controller = new AbortController();
    controller.abort();

    await expect(flow.execute(run, registry, controller.signal)).rejects.toMatchObject({ code: "cancelled" });
    expect(analyze).not.toHaveBeenCalled();
    expect(inspection.execute).not.toHaveBeenCalled();
  });
});
