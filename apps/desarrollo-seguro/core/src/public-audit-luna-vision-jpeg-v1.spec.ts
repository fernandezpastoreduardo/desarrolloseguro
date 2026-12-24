import { describe, expect, it } from "vitest";
import {
  decodeLunaVisionJpegDataUrlV1,
  readLunaVisionJpegDimensionsV1,
} from "./public-audit-luna-vision-jpeg-v1.js";
import { syntheticJpeg } from "./public-audit-luna-vision-test-support.js";

/** Segmento JPEG con marcador y longitud (incluida en la longitud, como exige el formato). */
function segment(marker: number, payload: number[]): number[] {
  const length = payload.length + 2;
  return [0xff, marker, length >> 8, length & 0xff, ...payload];
}

/** Segmento SOF0 de 8 bits con `width`×`height` y tres componentes. */
function sof0(width: number, height: number): number[] {
  return segment(0xc0, [0x08, height >> 8, height & 0xff, width >> 8, width & 0xff, 0x03, 0x01, 0x22, 0x00, 0x02, 0x11, 0x00, 0x03, 0x11, 0x00]);
}

const SOI = [0xff, 0xd8];
const EOI = [0xff, 0xd9];

function codeOf(fn: () => unknown): string | undefined {
  try {
    fn();
  } catch (error) {
    return (error as { code?: string }).code;
  }
  return undefined;
}

function dataUrl(bytes: number[] | Buffer): string {
  return `data:image/jpeg;base64,${Buffer.from(bytes).toString("base64")}`;
}

describe("readLunaVisionJpegDimensionsV1", () => {
  it("reads height and width from the SOF0 segment in that order", () => {
    const bytes = Uint8Array.from([...SOI, ...sof0(1024, 713), ...EOI]);
    expect(readLunaVisionJpegDimensionsV1(bytes)).toEqual({ width: 1024, height: 713 });
  });

  it("skips quantization and Huffman tables before the frame, even when their payload looks like a SOF marker", () => {
    // El payload de la DHT contiene la secuencia FF C0 con bytes que simulan dimensiones falsas.
    const fakeFrame = [0xff, 0xc0, 0x00, 0x11, 0x08, 0x01, 0x00, 0x01, 0x00];
    const bytes = Uint8Array.from([
      ...SOI,
      ...segment(0xdb, [0x00, ...new Array(64).fill(0x10)]),
      ...segment(0xc4, fakeFrame),
      ...sof0(1350, 940),
      ...EOI,
    ]);
    expect(readLunaVisionJpegDimensionsV1(bytes)).toEqual({ width: 1350, height: 940 });
  });

  it("does not treat the reserved JPG (0xC8) or DAC (0xCC) markers as frame markers", () => {
    const bytes = Uint8Array.from([
      ...SOI,
      ...segment(0xcc, [0x00, 0x01, 0x02, 0x03, 0x04, 0x05]),
      ...segment(0xc8, [0x00, 0x01, 0x02, 0x03, 0x04, 0x05]),
      ...sof0(1000, 680),
      ...EOI,
    ]);
    expect(readLunaVisionJpegDimensionsV1(bytes)).toEqual({ width: 1000, height: 680 });
  });

  it("accepts fill bytes before a marker and standalone RST markers between segments", () => {
    const bytes = Uint8Array.from([
      ...SOI,
      0xff, 0xd3, // RST3 sin longitud
      0xff, 0xff, 0xff, // bytes de relleno antes del marcador
      ...sof0(1040, 700),
      ...EOI,
    ]);
    expect(readLunaVisionJpegDimensionsV1(bytes)).toEqual({ width: 1040, height: 700 });
  });

  it("rejects a segment whose declared length runs past the end of the data", () => {
    const bytes = Uint8Array.from([...SOI, 0xff, 0xdb, 0x01, 0x00, 0x00]);
    expect(codeOf(() => readLunaVisionJpegDimensionsV1(bytes))).toBe("luna_vision_input_jpeg_structure");
  });

  it("rejects an end-of-image marker before any frame", () => {
    const bytes = Uint8Array.from([...SOI, ...segment(0xdb, [0x00]), ...EOI, ...sof0(1024, 713)]);
    expect(codeOf(() => readLunaVisionJpegDimensionsV1(bytes))).toBe("luna_vision_input_jpeg_structure");
  });

  it("rejects a start-of-scan marker before any frame", () => {
    const bytes = Uint8Array.from([...SOI, 0xff, 0xda, 0x00, 0x02, ...sof0(1024, 713)]);
    expect(codeOf(() => readLunaVisionJpegDimensionsV1(bytes))).toBe("luna_vision_input_jpeg_structure");
  });

  it("rejects a segment length below 2, which would not advance the parser", () => {
    const bytes = Uint8Array.from([...SOI, 0xff, 0xdb, 0x00, 0x01, ...sof0(1024, 713)]);
    expect(codeOf(() => readLunaVisionJpegDimensionsV1(bytes))).toBe("luna_vision_input_jpeg_structure");
  });

  it("rejects a SOF segment too short to contain the dimensions", () => {
    const bytes = Uint8Array.from([...SOI, 0xff, 0xc0, 0x00, 0x06, 0x08, 0x02, 0xd0, 0x04, 0x00, 0xff, 0xd9]);
    expect(codeOf(() => readLunaVisionJpegDimensionsV1(bytes))).toBe("luna_vision_input_jpeg_structure");
  });

  it("rejects a byte that should be a marker prefix but is not 0xFF", () => {
    const bytes = Uint8Array.from([...SOI, 0x00, 0x00, ...sof0(1024, 713)]);
    expect(codeOf(() => readLunaVisionJpegDimensionsV1(bytes))).toBe("luna_vision_input_jpeg_structure");
  });

  it("rejects data that ends without any frame marker", () => {
    const bytes = Uint8Array.from([...SOI, ...segment(0xdb, [0x00, 0x01])]);
    expect(codeOf(() => readLunaVisionJpegDimensionsV1(bytes))).toBe("luna_vision_input_jpeg_structure");
  });
});

describe("decodeLunaVisionJpegDataUrlV1", () => {
  it("returns the exact decoded bytes so the hash covers what was sent", () => {
    const original = syntheticJpeg(1024, 713);
    const decoded = decodeLunaVisionJpegDataUrlV1(dataUrl(original));
    expect(Buffer.from(decoded).equals(original)).toBe(true);
  });

  it("rejects non-canonical base64 whose trailing bits are not zero", () => {
    // "/w==" y "/x==" decodifican al mismo byte 0xFF; solo el primero es la codificación canónica.
    const nonCanonical = "/x==";
    expect(Buffer.from(nonCanonical, "base64")).toEqual(Buffer.from([0xff]));
    expect(codeOf(() => decodeLunaVisionJpegDataUrlV1(`data:image/jpeg;base64,${nonCanonical}`)))
      .toBe("luna_vision_input_jpeg_format");
  });

  it("rejects an empty payload and a prefix with different case", () => {
    expect(codeOf(() => decodeLunaVisionJpegDataUrlV1("data:image/jpeg;base64,"))).toBe("luna_vision_input_jpeg_format");
    expect(codeOf(() => decodeLunaVisionJpegDataUrlV1(dataUrl(syntheticJpeg(1024, 713)).replace("data:", "DATA:"))))
      .toBe("luna_vision_input_jpeg_format");
  });

  it("rejects a non-string input", () => {
    expect(codeOf(() => decodeLunaVisionJpegDataUrlV1(Buffer.from(syntheticJpeg(1024, 713))))).toBe("luna_vision_input_jpeg_format");
  });

  it.each([
    [1000, 680, true],
    [1048, 740, true],
    [999, 713, false],
    [1049, 713, false],
    [1024, 679, false],
    [1024, 741, false],
  ])("dimensions %i×%i accepted=%s at the approved range edges", (width, height, accepted) => {
    const result = codeOf(() => decodeLunaVisionJpegDataUrlV1(dataUrl(syntheticJpeg(width, height))));
    if (accepted) {
      expect(result).toBeUndefined();
    } else {
      expect(result).toBe("luna_vision_input_jpeg_dimensions");
    }
  });
});
