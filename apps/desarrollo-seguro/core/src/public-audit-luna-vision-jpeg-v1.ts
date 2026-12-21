import {
  PUBLIC_AUDIT_LUNA_VISION_JPEG_HEIGHT_RANGE_V1,
  PUBLIC_AUDIT_LUNA_VISION_JPEG_MAX_BYTES_V1,
  PUBLIC_AUDIT_LUNA_VISION_JPEG_WIDTH_RANGE_V1,
} from "./public-audit-luna-vision-limits-v1.js";
import { lunaVisionInvalid } from "./public-audit-luna-vision-primitives-v1.js";

const DATA_URL_PREFIX = "data:image/jpeg;base64,";
const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/u;

/** Marcadores SOF (excluidos DHT, JPG y DAC, que no son de cuadro). */
function isStartOfFrameMarker(marker: number): boolean {
  return marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
}

function readUint16(bytes: Uint8Array, at: number): number {
  if (at < 0 || at + 1 >= bytes.length) lunaVisionInvalid("luna_vision_input_jpeg_structure");
  return (bytes[at] << 8) | bytes[at + 1];
}

/** Lee las dimensiones del primer marcador SOF recorriendo los segmentos desde SOI. Sin dependencias. */
export function readLunaVisionJpegDimensionsV1(bytes: Uint8Array): { width: number; height: number } {
  let offset = 2;
  while (offset < bytes.length) {
    if (bytes[offset] !== 0xff) lunaVisionInvalid("luna_vision_input_jpeg_structure");
    offset += 1;
    while (bytes[offset] === 0xff) offset += 1;
    const marker = bytes[offset];
    offset += 1;
    if (marker === undefined || marker === 0xd9 || marker === 0xda) lunaVisionInvalid("luna_vision_input_jpeg_structure");
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;
    const length = readUint16(bytes, offset);
    if (length < 2) lunaVisionInvalid("luna_vision_input_jpeg_structure");
    if (isStartOfFrameMarker(marker)) {
      if (length < 8) lunaVisionInvalid("luna_vision_input_jpeg_structure");
      return { height: readUint16(bytes, offset + 3), width: readUint16(bytes, offset + 5) };
    }
    offset += length;
  }
  return lunaVisionInvalid("luna_vision_input_jpeg_structure");
}

/**
 * Decodifica un JPEG recibido como data URL base64 y valida base64 canónico, tamaño, firma y dimensiones. Devuelve los
 * bytes del JPEG para calcular su hash. Cualquier incumplimiento lanza un código cerrado de entrada.
 */
export function decodeLunaVisionJpegDataUrlV1(input: unknown): Uint8Array {
  if (typeof input !== "string" || !input.startsWith(DATA_URL_PREFIX)) lunaVisionInvalid("luna_vision_input_jpeg_format");
  const base64 = input.slice(DATA_URL_PREFIX.length);
  if (base64.length === 0 || base64.length % 4 !== 0 || !BASE64.test(base64)) {
    lunaVisionInvalid("luna_vision_input_jpeg_format");
  }
  const bytes = new Uint8Array(Buffer.from(base64, "base64"));
  if (Buffer.from(bytes).toString("base64") !== base64) lunaVisionInvalid("luna_vision_input_jpeg_format");
  if (bytes.length > PUBLIC_AUDIT_LUNA_VISION_JPEG_MAX_BYTES_V1) lunaVisionInvalid("luna_vision_input_jpeg_size");
  if (bytes.length < 3 || bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) {
    lunaVisionInvalid("luna_vision_input_jpeg_signature");
  }
  const { width, height } = readLunaVisionJpegDimensionsV1(bytes);
  const widthOk = width >= PUBLIC_AUDIT_LUNA_VISION_JPEG_WIDTH_RANGE_V1.minimum &&
    width <= PUBLIC_AUDIT_LUNA_VISION_JPEG_WIDTH_RANGE_V1.maximum;
  const heightOk = height >= PUBLIC_AUDIT_LUNA_VISION_JPEG_HEIGHT_RANGE_V1.minimum &&
    height <= PUBLIC_AUDIT_LUNA_VISION_JPEG_HEIGHT_RANGE_V1.maximum;
  if (!widthOk || !heightOk) lunaVisionInvalid("luna_vision_input_jpeg_dimensions");
  return bytes;
}
