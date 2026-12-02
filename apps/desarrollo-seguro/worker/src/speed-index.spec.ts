import { afterEach, describe, expect, it, vi } from "vitest";
import type { Page } from "playwright";
import {
  estimateSpeedIndexMs,
  type SpeedIndexFrame,
} from "./speed-index.js";

type FakePixels = readonly [number, number, number, number];

interface FakePageOptions {
  pixelsByFrame: Record<string, FakePixels>;
  rejectedFrames?: string[];
  hasCanvasContext?: boolean;
  imageWidth?: number;
  imageHeight?: number;
}

function makePage({
  pixelsByFrame,
  rejectedFrames = [],
  hasCanvasContext = true,
  imageWidth = 1,
  imageHeight = 1,
}: FakePageOptions) {
  let currentPixels: FakePixels = [0, 0, 0, 0];
  class FakeImage {
    naturalWidth = imageWidth;
    naturalHeight = imageHeight;
    src = "";

    async decode() {
      const frameId = this.src.split(",").at(-1);
      if (frameId && rejectedFrames.includes(frameId)) throw new Error("image_decode_failed");
      if (frameId && pixelsByFrame[frameId]) currentPixels = pixelsByFrame[frameId]!;
    }
  }

  const context = {
    drawImage: vi.fn(),
    getImageData: vi.fn(() => ({ data: new Uint8ClampedArray(currentPixels) })),
  };
  const canvas = {
    width: 0,
    height: 0,
    getContext: vi.fn(() => hasCanvasContext ? context : null),
  };
  vi.stubGlobal("Image", FakeImage);
  vi.stubGlobal("document", { createElement: vi.fn(() => canvas) });

  const close = vi.fn().mockResolvedValue(undefined);
  const evaluate = vi.fn(async (
    callback: (capturedFrames: readonly SpeedIndexFrame[]) => Promise<number | null>,
    frames: readonly SpeedIndexFrame[],
  ) => callback(frames));
  const decoderPage = { evaluate, close };
  const newPage = vi.fn().mockResolvedValue(decoderPage);
  const page = { context: () => ({ newPage }) } as unknown as Page;

  return { page, close, evaluate, newPage, context, canvas };
}

describe("estimateSpeedIndexMs", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("returns null without opening a decoder page when fewer than two frames are supplied", async () => {
    const { page } = makePage({ pixelsByFrame: {} });

    await expect(estimateSpeedIndexMs(page, [{ data: "frame", timestamp: 0 }]))
      .resolves.toBeNull();
  });

  it("weights changed pixels by bounded frame duration and skips invalid or undecodable frames", async () => {
    const { page, close, newPage } = makePage({
      pixelsByFrame: {
        black: [0, 0, 0, 255],
        white: [255, 255, 255, 255],
      },
      rejectedFrames: ["broken"],
    });
    const frames = [
      { data: 4, timestamp: 0 },
      { data: "ignored", timestamp: Number.POSITIVE_INFINITY },
      { data: "broken", timestamp: 0.5 },
      { data: "black", timestamp: 1 },
      { data: "white", timestamp: 2 },
      { data: "white", timestamp: 5.5 },
    ] as unknown as SpeedIndexFrame[];

    await expect(estimateSpeedIndexMs(page, frames)).resolves.toBe(1_000);
    expect(newPage).toHaveBeenCalledOnce();
    expect(close).toHaveBeenCalledOnce();
  });

  it("returns null when the browser cannot create a 2D canvas context", async () => {
    const { page, close, context } = makePage({
      pixelsByFrame: { first: [0, 0, 0, 255], last: [255, 255, 255, 255] },
      hasCanvasContext: false,
    });

    await expect(estimateSpeedIndexMs(page, [
      { data: "first", timestamp: 0 },
      { data: "last", timestamp: 1 },
    ])).resolves.toBeNull();
    expect(context.drawImage).not.toHaveBeenCalled();
    expect(close).toHaveBeenCalledOnce();
  });

  it("returns null if too few frames decode or the decoded image has no dimensions", async () => {
    const { page: oneDecodedPage, close: oneDecodedClose } = makePage({
      pixelsByFrame: { first: [0, 0, 0, 255] },
      rejectedFrames: ["broken"],
    });
    await expect(estimateSpeedIndexMs(oneDecodedPage, [
      { data: "first", timestamp: 0 },
      { data: "broken", timestamp: 1 },
    ])).resolves.toBeNull();
    expect(oneDecodedClose).toHaveBeenCalledOnce();

    const { page: zeroSizePage, close: zeroSizeClose } = makePage({
      pixelsByFrame: { first: [0, 0, 0, 255], last: [255, 255, 255, 255] },
      imageWidth: 0,
      imageHeight: 0,
    });
    await expect(estimateSpeedIndexMs(zeroSizePage, [
      { data: "first", timestamp: 0 },
      { data: "last", timestamp: 1 },
    ])).resolves.toBeNull();
    expect(zeroSizeClose).toHaveBeenCalledOnce();
  });

  it("returns zero when pixels do not change and null when timestamps do not advance", async () => {
    const unchanged = [20, 20, 20, 255] as const;
    const { page: unchangedPage } = makePage({
      pixelsByFrame: { first: unchanged, last: unchanged },
    });
    await expect(estimateSpeedIndexMs(unchangedPage, [
      { data: "first", timestamp: 0 },
      { data: "last", timestamp: 1 },
    ])).resolves.toBe(0);

    const { page: sameTimePage } = makePage({
      pixelsByFrame: { first: unchanged, last: [255, 255, 255, 255] },
    });
    await expect(estimateSpeedIndexMs(sameTimePage, [
      { data: "first", timestamp: 1 },
      { data: "last", timestamp: 1 },
    ])).resolves.toBeNull();
  });

  it("keeps the result when closing the decoder page fails", async () => {
    const { page, close } = makePage({
      pixelsByFrame: { first: [0, 0, 0, 255], last: [255, 255, 255, 255] },
    });
    close.mockRejectedValueOnce(new Error("decoder_close_failed"));

    await expect(estimateSpeedIndexMs(page, [
      { data: "first", timestamp: 0 },
      { data: "last", timestamp: 1 },
    ])).resolves.toBe(1_000);
    expect(close).toHaveBeenCalledOnce();
  });
});
