import type { Page } from "playwright";
import { describe, expect, it } from "vitest";
import { BrowserObservationError } from "./public-audit-v2-browser-state-readers.js";
import type { LunaVisionCapturePortV1, LunaVisionLoadTimingV1 } from "./public-audit-luna-vision-capture-port-v1.js";
import { captureLunaVisionLoadV1 } from "./public-audit-luna-vision-capture-v1.js";

/** JPEG sintético con SOF de `width`×`height` y relleno COM opcional. Solo estructura; no es una imagen real. */
function syntheticJpeg(width: number, height: number, padding = 0): Uint8Array {
  const parts: Buffer[] = [
    Buffer.from([0xff, 0xd8, 0xff, 0xc0, 0x00, 0x11, 0x08, height >> 8, height & 0xff, width >> 8, width & 0xff, 0x03, 0x01, 0x22, 0x00, 0x02, 0x11, 0x00, 0x03, 0x11, 0x00]),
  ];
  let remaining = padding;
  while (remaining > 0) {
    const chunk = Math.min(remaining, 65_533);
    parts.push(Buffer.from([0xff, 0xfe, (chunk + 2) >> 8, (chunk + 2) & 0xff]), Buffer.alloc(chunk, 0x41));
    remaining -= chunk;
  }
  parts.push(Buffer.from([0xff, 0xd9]));
  return new Uint8Array(Buffer.concat(parts));
}

const VALID_JPEG = (): Uint8Array => syntheticJpeg(1024, 713);
const FAKE_PAGE = {} as unknown as Page;

type FakeOptions = {
  timing?: LunaVisionLoadTimingV1 | "reject";
  domContentLoaded?: "ok" | "reject";
  captureFails?: number[];
  image?: (index: number) => Uint8Array;
};

/** Puerto simulado: registra esperas y opciones de captura, sin navegador. */
function fakePort(options: FakeOptions = {}) {
  const delays: number[] = [];
  const captureOptions: { outputWidthPx: number; quality: number }[] = [];
  let captureIndex = 0;
  const port: LunaVisionCapturePortV1 = {
    async waitForDomContentLoaded() {
      if (options.domContentLoaded === "reject") throw new Error("timeout");
    },
    async readLoadTiming() {
      if (options.timing === "reject") throw new Error("detached");
      return options.timing ?? { nowMs: 1_000, loadEventEndMs: 500 };
    },
    async delay(ms) {
      delays.push(ms);
    },
    async captureViewportJpeg(_page, captureOption) {
      const index = captureIndex;
      captureIndex += 1;
      captureOptions.push(captureOption);
      if (options.captureFails?.includes(index)) throw new Error("screenshot failed");
      return options.image ? options.image(index) : VALID_JPEG();
    },
  };
  return { port, delays, captureOptions };
}

const signal = () => new AbortController().signal;

describe("captureLunaVisionLoadV1", () => {
  it("captures the three instants of a load in order, waiting until 2 s and 5 s after load", async () => {
    const { port, delays, captureOptions } = fakePort();

    const result = await captureLunaVisionLoadV1({ page: FAKE_PAGE, load: "load2", loadReached: true, port, signal: signal() });

    expect(result.status).toBe("complete");
    expect(result.failures).toEqual([]);
    expect(result.captures.map((capture) => capture.captureId)).toEqual([
      "load2_dom_content_loaded",
      "load2_load_plus_2s",
      "load2_load_plus_5s",
    ]);
    expect(result.captures.every((capture) => capture.imageJpeg.startsWith("data:image/jpeg;base64,"))).toBe(true);
    // loadEventEnd 500 ms y ahora 1000 ms: faltan 1500 ms para +2 s y 4500 ms para +5 s.
    expect(delays).toEqual([1_500, 4_500]);
    expect(captureOptions).toEqual([{ outputWidthPx: 1024, quality: 70 }, { outputWidthPx: 1024, quality: 70 }, { outputWidthPx: 1024, quality: 70 }]);
  });

  it("does not wait for instants already past, and reports load_not_reached when load did not happen", async () => {
    const past = fakePort({ timing: { nowMs: 9_000, loadEventEndMs: 500 } });
    const pastResult = await captureLunaVisionLoadV1({ page: FAKE_PAGE, load: "load1", loadReached: true, port: past.port, signal: signal() });
    expect(past.delays).toEqual([0, 0]);
    expect(pastResult.status).toBe("complete");

    const noLoad = fakePort();
    const result = await captureLunaVisionLoadV1({ page: FAKE_PAGE, load: "load1", loadReached: false, port: noLoad.port, signal: signal() });
    expect(result.status).toBe("incomplete");
    expect(result.captures.map((capture) => capture.captureId)).toEqual(["load1_dom_content_loaded"]);
    expect(result.failures).toEqual([
      { captureId: "load1_load_plus_2s", failureCode: "load_not_reached", contractCode: null },
      { captureId: "load1_load_plus_5s", failureCode: "load_not_reached", contractCode: null },
    ]);
    expect(noLoad.delays).toEqual([]);
  });

  it("treats a failed timing read as load_not_reached instead of inventing a time", async () => {
    const { port, delays } = fakePort({ timing: "reject" });

    const result = await captureLunaVisionLoadV1({ page: FAKE_PAGE, load: "load1", loadReached: true, port, signal: signal() });

    expect(delays).toEqual([]);
    expect(result.failures.map((failure) => failure.failureCode)).toEqual(["load_not_reached", "load_not_reached"]);
  });

  it("keeps the other instants when DOMContentLoaded is not reached or a screenshot fails", async () => {
    // Sin DOMContentLoaded no se toma captura; la primera llamada al navegador es la del instante +2 s, que falla.
    const { port } = fakePort({ domContentLoaded: "reject", captureFails: [0] });

    const result = await captureLunaVisionLoadV1({ page: FAKE_PAGE, load: "load1", loadReached: true, port, signal: signal() });

    expect(result.status).toBe("incomplete");
    expect(result.captures.map((capture) => capture.captureId)).toEqual(["load1_load_plus_5s"]);
    expect(result.failures).toEqual([
      { captureId: "load1_dom_content_loaded", failureCode: "dom_content_loaded_not_reached", contractCode: null },
      { captureId: "load1_load_plus_2s", failureCode: "capture_failed", contractCode: null },
    ]);
  });

  it("registers a screenshot failure as capture_failed and keeps going", async () => {
    const { port } = fakePort({ captureFails: [1] });

    const result = await captureLunaVisionLoadV1({ page: FAKE_PAGE, load: "load1", loadReached: true, port, signal: signal() });

    expect(result.failures).toEqual([{ captureId: "load1_load_plus_2s", failureCode: "capture_failed", contractCode: null }]);
    expect(result.captures).toHaveLength(2);
  });

  it("rejects an image over 512 KiB with its contract code and never substitutes it", async () => {
    const { port } = fakePort({ image: (index) => (index === 2 ? syntheticJpeg(1024, 713, 524_300) : VALID_JPEG()) });

    const result = await captureLunaVisionLoadV1({ page: FAKE_PAGE, load: "load1", loadReached: true, port, signal: signal() });

    expect(result.captures.map((capture) => capture.captureId)).toEqual(["load1_dom_content_loaded", "load1_load_plus_2s"]);
    expect(result.failures).toEqual([
      { captureId: "load1_load_plus_5s", failureCode: "capture_rejected", contractCode: "luna_vision_input_jpeg_size" },
    ]);
  });

  it("rejects an image whose dimensions are outside the 1024 px contract", async () => {
    const { port } = fakePort({ image: () => syntheticJpeg(1350, 940) });

    const result = await captureLunaVisionLoadV1({ page: FAKE_PAGE, load: "load1", loadReached: true, port, signal: signal() });

    expect(result.status).toBe("incomplete");
    expect(result.captures).toEqual([]);
    expect(result.failures.map((failure) => failure.contractCode)).toEqual([
      "luna_vision_input_jpeg_dimensions",
      "luna_vision_input_jpeg_dimensions",
      "luna_vision_input_jpeg_dimensions",
    ]);
  });

  it("stops as observation_aborted when the signal is aborted", async () => {
    const controller = new AbortController();
    controller.abort();
    const { port } = fakePort();

    await expect(
      captureLunaVisionLoadV1({ page: FAKE_PAGE, load: "load1", loadReached: true, port, signal: controller.signal }),
    ).rejects.toMatchObject({ failureCode: "observation_aborted" });
    await expect(
      captureLunaVisionLoadV1({ page: FAKE_PAGE, load: "load1", loadReached: true, port, signal: controller.signal }),
    ).rejects.toBeInstanceOf(BrowserObservationError);
  });

  it("turns an abort during the wait into observation_aborted", async () => {
    const controller = new AbortController();
    const { port } = fakePort();
    port.delay = async () => {
      controller.abort();
      throw new Error("aborted");
    };

    await expect(
      captureLunaVisionLoadV1({ page: FAKE_PAGE, load: "load1", loadReached: true, port, signal: controller.signal }),
    ).rejects.toMatchObject({ failureCode: "observation_aborted" });
  });
});
