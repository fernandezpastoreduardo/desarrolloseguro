import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PublicAuditLunaVisionContractError } from "@desarrolloseguro/core";
import {
  createPublicAuditLunaVisionTransportV1,
  PUBLIC_AUDIT_LUNA_VISION_CALL_TIMEOUT_MS_V1,
  PUBLIC_AUDIT_LUNA_VISION_STAGE_TIMEOUT_MS_V1,
} from "./public-audit-luna-vision-transport-v1.js";
import {
  jsonResponse,
  LUNA_VISION_TEST_API_KEY,
  LUNA_VISION_TEST_START,
  lunaVisionInputFor,
  lunaVisionJpegOfSizeDataUrl,
  lunaVisionModelTextFor,
  responsesEnvelope,
} from "./public-audit-luna-vision-transport-fixtures.js";

type Responder = (init: RequestInit) => Promise<Response> | Response;

/** Fetch simulado: cada llamada consume el siguiente responder. Un responder `hang` respeta la cancelación. */
function scriptedFetch(responders: Responder[]) {
  const calls: { url: string; init: RequestInit }[] = [];
  const fetchImpl = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), init: init ?? {} });
    const responder = responders[calls.length - 1];
    if (!responder) throw new Error("unexpected_extra_call");
    return responder(init ?? {});
  });
  return { fetchImpl: fetchImpl as unknown as typeof fetch, calls };
}

const ok = (load: "load1" | "load2", state: "absent" | "present" = "absent"): Responder => () =>
  jsonResponse(responsesEnvelope(lunaVisionModelTextFor(load, state)));
const invalid: Responder = () => jsonResponse(responsesEnvelope("{broken"));
const refusal: Responder = () => jsonResponse(responsesEnvelope("", {
  output: [{ type: "message", role: "assistant", content: [{ type: "refusal", refusal: "no" }] }],
}));
const httpError: Responder = () => jsonResponse({ error: "boom" }, 500);
const hang: Responder = (init) => new Promise<Response>((_, reject) => {
  init.signal?.addEventListener("abort", () => reject(new Error("aborted")));
});
const hangIgnoringAbort: Responder = () => new Promise<Response>(() => undefined);

const inputs = () => [lunaVisionInputFor("load1"), lunaVisionInputFor("load2")];

function makeTransport(
  responders: Responder[],
  extra: { now?: () => number } = {},
) {
  const script = scriptedFetch(responders);
  const transport = createPublicAuditLunaVisionTransportV1({
    apiKey: LUNA_VISION_TEST_API_KEY,
    fetchImpl: script.fetchImpl,
    ...extra,
  });
  return { transport, calls: script.calls, fetchImpl: script.fetchImpl };
}

beforeEach(() => {
  vi.useFakeTimers({ now: LUNA_VISION_TEST_START });
});

afterEach(() => {
  vi.useRealTimers();
});

describe("createPublicAuditLunaVisionTransportV1", () => {
  it("runs the two loads sequentially with the Responses contract and returns both classified", async () => {
    const { transport, calls } = makeTransport([ok("load1"), ok("load2", "present")]);

    const result = await transport.analyze(inputs());

    expect(result.stageBudgetExhausted).toBe(false);
    expect(result.loads).toEqual([
      expect.objectContaining({ status: "classified", load: "load1" }),
      expect.objectContaining({ status: "classified", load: "load2" }),
    ]);
    expect(calls).toHaveLength(2);
    for (const call of calls) {
      expect(call.url).toBe("https://api.openai.com/v1/responses");
      expect(call.init.method).toBe("POST");
      expect(call.init.redirect).toBe("error");
      expect((call.init.headers as Record<string, string>).authorization).toBe(`Bearer ${LUNA_VISION_TEST_API_KEY}`);
      const body = JSON.parse(call.init.body as string);
      expect(body.store).toBe(false);
      expect(body).not.toHaveProperty("tools");
    }
    expect(JSON.parse(calls[0].init.body as string).input[0].content[0].text).toContain("load1_dom_content_loaded");
    expect(JSON.parse(calls[1].init.body as string).input[0].content[0].text).toContain("load2_dom_content_loaded");
  });

  it("retries invalid_response once and then succeeds", async () => {
    const { transport, calls } = makeTransport([invalid, ok("load1"), ok("load2")]);

    const result = await transport.analyze(inputs());

    expect(calls).toHaveLength(3);
    expect(result.loads.map((load) => load.status)).toEqual(["classified", "classified"]);
  });

  it("reports invalid_response for every capture after the single retry fails, without leaking the key", async () => {
    const { transport, calls } = makeTransport([invalid, invalid, ok("load2")]);

    const result = await transport.analyze(inputs());

    expect(calls).toHaveLength(3);
    expect(result.loads[0]).toEqual({
      status: "failed",
      load: "load1",
      failureCode: "invalid_response",
      captures: [
        { captureId: "load1_dom_content_loaded", state: "indeterminate", failureCode: "invalid_response" },
        { captureId: "load1_load_plus_2s", state: "indeterminate", failureCode: "invalid_response" },
        { captureId: "load1_load_plus_5s", state: "indeterminate", failureCode: "invalid_response" },
      ],
    });
    expect(JSON.stringify(result)).not.toContain(LUNA_VISION_TEST_API_KEY);
  });

  it("never retries a refusal", async () => {
    const { transport, calls } = makeTransport([refusal, ok("load2")]);

    const result = await transport.analyze(inputs());

    expect(calls).toHaveLength(2);
    expect(result.loads[0]).toMatchObject({ status: "failed", load: "load1", failureCode: "refusal" });
    expect(result.loads[1]).toMatchObject({ status: "classified", load: "load2" });
  });

  it("classifies an HTTP error as model_unavailable and does not retry it", async () => {
    const { transport, calls } = makeTransport([httpError, ok("load2")]);

    const result = await transport.analyze(inputs());

    expect(calls).toHaveLength(2);
    expect(result.loads[0]).toMatchObject({ status: "failed", failureCode: "model_unavailable" });
  });

  it("classifies a transport failure as model_unavailable", async () => {
    const { transport } = makeTransport([() => { throw new TypeError("network down"); }, ok("load2")]);

    const result = await transport.analyze(inputs());

    expect(result.loads[0]).toMatchObject({ status: "failed", failureCode: "model_unavailable" });
  });

  it("times out a call at 20 seconds when fetch honours cancellation, without retrying", async () => {
    const { transport, calls } = makeTransport([hang, ok("load2")]);

    const pending = transport.analyze(inputs());
    let settled = false;
    void pending.then(() => { settled = true; });

    await vi.advanceTimersByTimeAsync(PUBLIC_AUDIT_LUNA_VISION_CALL_TIMEOUT_MS_V1 - 1);
    expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    const result = await pending;

    expect(calls).toHaveLength(2);
    expect(result.loads[0]).toMatchObject({ status: "failed", failureCode: "model_timeout" });
    expect(result.loads[1]).toMatchObject({ status: "classified", load: "load2" });
    expect(result.stageBudgetExhausted).toBe(false);
  });

  it("still times out at 20 seconds when fetch ignores cancellation", async () => {
    const { transport } = makeTransport([hangIgnoringAbort, ok("load2")]);

    const pending = transport.analyze(inputs());
    await vi.advanceTimersByTimeAsync(PUBLIC_AUDIT_LUNA_VISION_CALL_TIMEOUT_MS_V1);
    const result = await pending;

    expect(result.loads[0]).toMatchObject({ status: "failed", failureCode: "model_timeout" });
    expect(result.loads[1]).toMatchObject({ status: "classified" });
  });

  it("stops before calling the provider when the stage budget is already spent, and flags it", async () => {
    const now = vi.fn().mockReturnValueOnce(LUNA_VISION_TEST_START)
      .mockReturnValue(LUNA_VISION_TEST_START + PUBLIC_AUDIT_LUNA_VISION_STAGE_TIMEOUT_MS_V1);
    const { transport, calls } = makeTransport([ok("load1")], { now });

    const result = await transport.analyze(inputs());

    expect(calls).toHaveLength(0);
    expect(result).toEqual({ loads: [], stageBudgetExhausted: true });
  });

  it("cuts a retry that runs out of stage time and marks the stage as exhausted", async () => {
    let elapsedMs = 0;
    const now = () => LUNA_VISION_TEST_START + elapsedMs;
    const firstAttempt: Responder = () => {
      elapsedMs = 75_000;
      return jsonResponse(responsesEnvelope("{broken"));
    };
    const { transport, calls } = makeTransport([firstAttempt, hang], { now });

    const pending = transport.analyze(inputs());
    await vi.advanceTimersByTimeAsync(15_000);
    const result = await pending;

    expect(calls).toHaveLength(2);
    expect(result).toEqual({ loads: [], stageBudgetExhausted: true });
  });

  it("rejects the input set before any provider call when loads are out of order", async () => {
    const { transport, calls } = makeTransport([ok("load1"), ok("load2")]);

    await expect(transport.analyze([lunaVisionInputFor("load2"), lunaVisionInputFor("load1")]))
      .rejects.toBeInstanceOf(PublicAuditLunaVisionContractError);
    await expect(transport.analyze([lunaVisionInputFor("load1")]))
      .rejects.toBeInstanceOf(PublicAuditLunaVisionContractError);
    expect(calls).toHaveLength(0);
  });

  it("rejects a malformed capture before any provider call", async () => {
    const { transport, calls } = makeTransport([ok("load1"), ok("load2")]);
    const broken = lunaVisionInputFor("load1") as { captures: { imageJpeg: string }[] };
    broken.captures[1].imageJpeg = "data:image/png;base64,AAAA";

    await expect(transport.analyze([broken, lunaVisionInputFor("load2")]))
      .rejects.toMatchObject({ code: "luna_vision_input_jpeg_format" });
    expect(calls).toHaveLength(0);
  });

  it("accepts the largest valid load (three 512 KiB JPEG) and keeps its body within the 2,5 MiB cap", async () => {
    const maxJpeg = lunaVisionJpegOfSizeDataUrl(512 * 1024);
    const maxInputs = [lunaVisionInputFor("load1", maxJpeg), lunaVisionInputFor("load2", maxJpeg)];
    const { transport, calls } = makeTransport([ok("load1"), ok("load2")]);

    const result = await transport.analyze(maxInputs);

    expect(result.loads.every((load) => load.status === "classified")).toBe(true);
    expect(calls).toHaveLength(2);
    for (const call of calls) {
      const bytes = new TextEncoder().encode(call.init.body as string).byteLength;
      expect(bytes).toBeGreaterThan(2 * 1024 * 1024);
      expect(bytes).toBeLessThanOrEqual(2.5 * 1024 * 1024);
    }
  });

  it("refuses to start without an API key", () => {
    expect(() => createPublicAuditLunaVisionTransportV1({ apiKey: "   " }))
      .toThrow("public_audit_luna_vision_configuration_invalid");
  });
});
