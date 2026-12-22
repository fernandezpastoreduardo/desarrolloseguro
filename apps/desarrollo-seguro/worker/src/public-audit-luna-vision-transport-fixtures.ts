/**
 * Fixtures sintéticos del transporte de Luna visual (solo tests; excluidos del build por `*-fixtures.ts`). Los JPEG son
 * estructuras mínimas con SOF de 1024×713; no contienen imágenes reales.
 */
import type { PublicAuditLunaVisionLoadV1 } from "@desarrolloseguro/core";

export const LUNA_VISION_TEST_API_KEY = "sk-test-luna-vision-never-log";
export const LUNA_VISION_TEST_START = Date.parse("2026-12-21T10:00:00.000Z");

const INSTANTS = ["dom_content_loaded", "load_plus_2s", "load_plus_5s"] as const;

function syntheticJpeg(width: number, height: number): Buffer {
  return Buffer.from([
    0xff, 0xd8,
    0xff, 0xc0, 0x00, 0x11, 0x08,
    height >> 8, height & 0xff,
    width >> 8, width & 0xff,
    0x03, 0x01, 0x22, 0x00, 0x02, 0x11, 0x00, 0x03, 0x11, 0x00,
    0xff, 0xd9,
  ]);
}

/** JPEG sintético de tamaño exacto (en bruto), con segmentos COM de relleno. Para probar el tope de 512 KiB. */
export function lunaVisionJpegOfSizeDataUrl(totalSize: number): string {
  const full = syntheticJpeg(1024, 713);
  const head = full.subarray(0, full.length - 2);
  const eoi = full.subarray(full.length - 2);
  const segments: Buffer[] = [];
  let remaining = totalSize - head.length - eoi.length;
  while (remaining > 0) {
    let chunk = Math.min(remaining, 65_537);
    if (remaining - chunk > 0 && remaining - chunk < 4) chunk = remaining - 4;
    if (chunk < 4) throw new Error("fixture_padding_unreachable");
    segments.push(Buffer.from([0xff, 0xfe, (chunk - 2) >> 8, (chunk - 2) & 0xff]), Buffer.alloc(chunk - 4, 0x41));
    remaining -= chunk;
  }
  return `data:image/jpeg;base64,${Buffer.concat([head, ...segments, eoi]).toString("base64")}`;
}

export function lunaVisionJpegDataUrl(): string {
  return `data:image/jpeg;base64,${syntheticJpeg(1024, 713).toString("base64")}`;
}

/** Entrada válida de una carga: tres capturas ordenadas con sus JPEG sintéticos. */
export function lunaVisionInputFor(load: PublicAuditLunaVisionLoadV1, imageJpeg: string = lunaVisionJpegDataUrl()): Record<string, unknown> {
  return {
    schemaVersion: "luna-vision-input-v1",
    criteriaVersion: "v1",
    viewport: "desktop_1350x940",
    captures: INSTANTS.map((instant) => ({
      captureId: `${load}_${instant}`,
      imageJpeg,
    })),
  };
}

/** Salida del modelo para una carga: sobre `{ captures }` con estado `absent` en cada captura. */
export function lunaVisionModelTextFor(load: PublicAuditLunaVisionLoadV1, state: "absent" | "present" = "absent"): string {
  return JSON.stringify({
    captures: INSTANTS.map((instant) => ({
      schemaVersion: "luna-vision-output-v1",
      captureId: `${load}_${instant}`,
      state,
      reasonCode: state === "absent" ? "no_consent_mechanism_visible" : "consent_mechanism_visible",
    })),
  });
}

/** Sobre de Responses completado con un único `output_text`. */
export function responsesEnvelope(text: string, overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    model: "gpt-6-luna",
    status: "completed",
    output: [{
      type: "message",
      role: "assistant",
      content: [{ type: "output_text", text }],
    }],
    ...overrides,
  };
}

export function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}
