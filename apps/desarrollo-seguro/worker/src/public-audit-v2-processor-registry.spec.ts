import { describe, expect, it, vi, beforeEach } from "vitest";

const transportProcessor = vi.hoisted(() => vi.fn<(options: unknown) => { marker: string }>(() => ({ marker: "transport" })));
const browserProcessor = vi.hoisted(() => vi.fn<(options: unknown) => { marker: string }>(() => ({ marker: "browser" })));

vi.mock("./public-audit-v2-transport-processor.js", () => ({
  createPublicAuditV2TransportProcessor: transportProcessor,
}));
vi.mock("./public-audit-v2-browser-processor-from-coordinator.js", () => ({
  createPublicAuditV2BrowserProcessorFromCoordinator: browserProcessor,
}));

import { createPublicAuditV2QueueConsumer } from "./public-audit-v2-queue-consumer.js";
import { selectPublicAuditV2ProcessorFactory } from "./public-audit-v2-processor-registry.js";

const RUNNER = { execute: vi.fn() } as never;
const COORDINATOR = { socketPath: "/run/ds/coordinator.sock", expectedSocketUid: 1101, expectedSocketGid: 1101 };
const DEPENDENCIES = { transportRunner: RUNNER, browserCoordinator: COORDINATOR };
const onProgress = vi.fn();

/** Qué procesador registra el consumidor para cada combinación de banderas. */
function registeredMarker(environment: NodeJS.ProcessEnv): string {
  const factory = selectPublicAuditV2ProcessorFactory(environment, DEPENDENCIES);
  return (factory(onProgress) as unknown as { marker: string }).marker;
}

beforeEach(() => {
  transportProcessor.mockClear();
  browserProcessor.mockClear();
});

describe("V2 processor registry with the score V3 flag (T5b)", () => {
  it("is off by default and reaches both the transport and the browser processor when on", () => {
    registeredMarker({ DS_PUBLIC_AUDIT_V2_WORKER_ENABLED: "true" });
    expect(transportProcessor.mock.calls[0][0]).toMatchObject({ scoreV3: { enabled: false } });

    transportProcessor.mockClear();
    registeredMarker({ DS_PUBLIC_AUDIT_V2_WORKER_ENABLED: "true", DS_PUBLIC_AUDIT_V2_SCORE_V3_ENABLED: "true" });
    expect(transportProcessor.mock.calls[0][0]).toMatchObject({ scoreV3: { enabled: true } });

    registeredMarker({
      DS_PUBLIC_AUDIT_V2_WORKER_ENABLED: "true", DS_PUBLIC_AUDIT_V2_BROWSER_ENABLED: "true",
      DS_PUBLIC_AUDIT_V2_SCORE_V3_ENABLED: "true",
    });
    expect(browserProcessor.mock.calls[0][0]).toMatchObject({ scoreV3: { enabled: true } });
  });

  it("passes publishDimensions only with the score V3 flag on; the dimensions flag is off by default", () => {
    registeredMarker({ DS_PUBLIC_AUDIT_V2_WORKER_ENABLED: "true", DS_PUBLIC_AUDIT_V2_SCORE_V3_ENABLED: "true" });
    expect(transportProcessor.mock.calls[0][0]).toMatchObject({ scoreV3: { enabled: true, publishDimensions: false } });

    transportProcessor.mockClear();
    registeredMarker({
      DS_PUBLIC_AUDIT_V2_WORKER_ENABLED: "true", DS_PUBLIC_AUDIT_V2_SCORE_V3_ENABLED: "true",
      DS_PUBLIC_AUDIT_V2_SCORE_V3_DIMENSIONS_PUBLISH_ENABLED: "true",
    });
    expect(transportProcessor.mock.calls[0][0]).toMatchObject({ scoreV3: { enabled: true, publishDimensions: true } });

    transportProcessor.mockClear();
    registeredMarker({ DS_PUBLIC_AUDIT_V2_WORKER_ENABLED: "true", DS_PUBLIC_AUDIT_V2_SCORE_V3_DIMENSIONS_PUBLISH_ENABLED: "true" });
    expect(transportProcessor.mock.calls[0][0]).toStrictEqual(expect.objectContaining({ scoreV3: { enabled: false } }));
  });

  it("an invalid dimensions flag aborts the startup even with the score V3 flag off", () => {
    expect(() => selectPublicAuditV2ProcessorFactory(
      { DS_PUBLIC_AUDIT_V2_SCORE_V3_DIMENSIONS_PUBLISH_ENABLED: "on" },
      DEPENDENCIES,
    )).toThrow("public_audit_v2_score_v3_dimensions_flag_invalid");
    expect(transportProcessor).not.toHaveBeenCalled();
  });

  it("an invalid score V3 flag fails before any processor is selected, in both branches", () => {
    expect(() => selectPublicAuditV2ProcessorFactory({ DS_PUBLIC_AUDIT_V2_SCORE_V3_ENABLED: "on" }, DEPENDENCIES))
      .toThrow("public_audit_v2_score_v3_flag_invalid");
    expect(() => selectPublicAuditV2ProcessorFactory(
      { DS_PUBLIC_AUDIT_V2_BROWSER_ENABLED: "true", DS_PUBLIC_AUDIT_V2_SCORE_V3_ENABLED: "on" },
      DEPENDENCIES,
    )).toThrow("public_audit_v2_score_v3_flag_invalid");
    expect(transportProcessor).not.toHaveBeenCalled();
    expect(browserProcessor).not.toHaveBeenCalled();
  });
});

describe("V2 processor registry with the browser flag", () => {
  it("flags off: registers exactly the network transport processor, as before", () => {
    const factory = selectPublicAuditV2ProcessorFactory({ DS_PUBLIC_AUDIT_V2_WORKER_ENABLED: "true" }, DEPENDENCIES);
    expect(factory(onProgress)).toEqual({ marker: "transport" });
    expect(transportProcessor).toHaveBeenCalledOnce();
    expect(transportProcessor.mock.calls[0][0]).toMatchObject({ runner: RUNNER });
    expect(browserProcessor).not.toHaveBeenCalled();
  });

  it("flags off by default and explicitly false select the same transport processor", () => {
    expect(registeredMarker({})).toBe("transport");
    expect(registeredMarker({ DS_PUBLIC_AUDIT_V2_BROWSER_ENABLED: "false" })).toBe("transport");
    expect(browserProcessor).not.toHaveBeenCalled();
  });

  it("forwards the progress events of the transport processor to the consumer callback", () => {
    onProgress.mockClear();
    selectPublicAuditV2ProcessorFactory({ DS_PUBLIC_AUDIT_V2_WORKER_ENABLED: "true" }, DEPENDENCIES)(onProgress);
    const forwarded = transportProcessor.mock.calls[0]?.[0] as { onProgress(progress: unknown): void };

    forwarded.onProgress({ stage: "navigation", code: "started" });

    expect(onProgress).toHaveBeenCalledExactlyOnceWith({ stage: "navigation", code: "started" });
  });

  it("forwards the progress events of the browser processor to the consumer callback", () => {
    onProgress.mockClear();
    selectPublicAuditV2ProcessorFactory({ DS_PUBLIC_AUDIT_V2_BROWSER_ENABLED: "true" }, DEPENDENCIES)(onProgress);
    const forwarded = browserProcessor.mock.calls[0]?.[0] as { onProgress(progress: unknown): void };

    forwarded.onProgress({ stage: "deterministic_checks", code: "completed" });

    expect(onProgress).toHaveBeenCalledExactlyOnceWith({ stage: "deterministic_checks", code: "completed" });
  });

  it("browser flag on with the worker flag on: registers the processor with the browser", () => {
    const environment = { DS_PUBLIC_AUDIT_V2_WORKER_ENABLED: "true", DS_PUBLIC_AUDIT_V2_BROWSER_ENABLED: "true" };

    expect(registeredMarker(environment)).toBe("browser");
    expect(browserProcessor).toHaveBeenCalledOnce();
    expect(transportProcessor).not.toHaveBeenCalled();
  });

  it("browser flag on with the worker flag off: no consumer and no processor is created", () => {
    const environment = { DS_PUBLIC_AUDIT_V2_BROWSER_ENABLED: "true" };
    const createProcessor = vi.fn(() => ({ execute: vi.fn() }));

    const consumer = createPublicAuditV2QueueConsumer(environment, { pool: { query: vi.fn(), connect: vi.fn() }, createProcessor });

    expect(consumer).toBeNull();
    expect(createProcessor).not.toHaveBeenCalled();
    expect(selectPublicAuditV2ProcessorFactory(environment, DEPENDENCIES)).toBeTypeOf("function");
    expect(browserProcessor).not.toHaveBeenCalled();
  });

  it("worker flag on and browser flag off: the consumer is created with the transport processor factory", () => {
    const environment = { DS_PUBLIC_AUDIT_V2_WORKER_ENABLED: "true" };
    const consumer = createPublicAuditV2QueueConsumer(environment, {
      pool: { query: vi.fn(), connect: vi.fn() },
      createProcessor: selectPublicAuditV2ProcessorFactory(environment, DEPENDENCIES),
    });

    expect(consumer).not.toBeNull();
    expect(browserProcessor).not.toHaveBeenCalled();
  });

  it("rejects an invalid browser flag before any processor is selected", () => {
    expect(() => selectPublicAuditV2ProcessorFactory({ DS_PUBLIC_AUDIT_V2_BROWSER_ENABLED: "yes" }, DEPENDENCIES))
      .toThrow("public_audit_v2_browser_flag_invalid");
    expect(transportProcessor).not.toHaveBeenCalled();
    expect(browserProcessor).not.toHaveBeenCalled();
  });

  it("paso 2a: the reject flag reaches the browser processor only with the browser flag on", () => {
    const browserOn = { DS_PUBLIC_AUDIT_V2_WORKER_ENABLED: "true", DS_PUBLIC_AUDIT_V2_BROWSER_ENABLED: "true" };

    registeredMarker(browserOn);
    expect(browserProcessor.mock.calls[0][0]).toMatchObject({ afterReject: false });

    browserProcessor.mockClear();
    registeredMarker({ ...browserOn, DS_PUBLIC_AUDIT_V2_BROWSER_REJECT_ENABLED: "false" });
    expect(browserProcessor.mock.calls[0][0]).toMatchObject({ afterReject: false });

    browserProcessor.mockClear();
    registeredMarker({ ...browserOn, DS_PUBLIC_AUDIT_V2_BROWSER_REJECT_ENABLED: "true" });
    expect(browserProcessor.mock.calls[0][0]).toMatchObject({ afterReject: true });
  });

  it("C2a: the cookieless flag reaches the browser processor only with the browser flag on, and is off by default", () => {
    const browserOn = { DS_PUBLIC_AUDIT_V2_WORKER_ENABLED: "true", DS_PUBLIC_AUDIT_V2_BROWSER_ENABLED: "true" };

    registeredMarker(browserOn);
    expect(browserProcessor.mock.calls[0][0]).toMatchObject({ cookieless: false });

    browserProcessor.mockClear();
    registeredMarker({ ...browserOn, DS_PUBLIC_AUDIT_V2_BROWSER_COOKIELESS_ENABLED: "true" });
    expect(browserProcessor.mock.calls[0][0]).toMatchObject({ cookieless: true });
  });

  it("C2a: an invalid cookieless flag fails before any browser processor is selected", () => {
    expect(() => selectPublicAuditV2ProcessorFactory(
      { DS_PUBLIC_AUDIT_V2_BROWSER_ENABLED: "true", DS_PUBLIC_AUDIT_V2_BROWSER_COOKIELESS_ENABLED: "yes" },
      DEPENDENCIES,
    )).toThrow("public_audit_v2_browser_cookieless_flag_invalid");
    expect(browserProcessor).not.toHaveBeenCalled();
  });

  it("paso 2a: an invalid reject flag fails before any browser processor is selected", () => {
    expect(() => selectPublicAuditV2ProcessorFactory(
      { DS_PUBLIC_AUDIT_V2_BROWSER_ENABLED: "true", DS_PUBLIC_AUDIT_V2_BROWSER_REJECT_ENABLED: "TRUE" },
      DEPENDENCIES,
    )).toThrow("public_audit_v2_browser_reject_flag_invalid");
    expect(browserProcessor).not.toHaveBeenCalled();
  });
});

describe("selectPublicAuditV2ProcessorFactory: bandera de Transparencia", () => {
  it.each([[{}, false], [{ DS_PUBLIC_AUDIT_V2_TRANSPARENCY_ENABLED: "true" }, true]])(
    "con %j entrega transparency=%s al procesador",
    (flags, transparency) => {
      browserProcessor.mockClear();
      selectPublicAuditV2ProcessorFactory({ DS_PUBLIC_AUDIT_V2_BROWSER_ENABLED: "true", ...flags }, DEPENDENCIES)(onProgress);
      expect(browserProcessor.mock.calls[0]?.[0]).toMatchObject({ transparency });
    },
  );
});
