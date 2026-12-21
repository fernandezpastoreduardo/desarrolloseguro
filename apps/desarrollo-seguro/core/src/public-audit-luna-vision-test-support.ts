/**
 * Fixtures sintéticos del contrato de Luna visual. Los JPEG son estructuras mínimas (SOI, SOF y segmentos COM), sin
 * imágenes reales: sirven solo para ejercitar firma, dimensiones y tamaño. No se usan en producción.
 */
import {
  PUBLIC_AUDIT_LUNA_VISION_INSTANTS_V1,
  type PublicAuditLunaVisionLoadV1,
} from "./public-audit-luna-vision-captures-v1.js";

export const LUNA_VISION_AT = "2026-12-19T10:00:00.000Z";
export const LUNA_VISION_JPEG_WIDTH = 1024;
export const LUNA_VISION_JPEG_HEIGHT = 713;

const COM_MAX_SEGMENT = 65535;

/** JPEG sintético con SOF de `width`×`height`. Si `totalSize` se indica, rellena con segmentos COM hasta ese tamaño. */
export function syntheticJpeg(width: number, height: number, totalSize?: number): Buffer {
  const header = Buffer.from([
    0xff, 0xd8, // SOI
    0xff, 0xc0, 0x00, 0x11, 0x08, // SOF0, longitud 17, precisión 8
    height >> 8, height & 0xff,
    width >> 8, width & 0xff,
    0x03, 0x01, 0x22, 0x00, 0x02, 0x11, 0x00, 0x03, 0x11, 0x00, // tres componentes
  ]);
  const eoi = Buffer.from([0xff, 0xd9]);
  const segments: Buffer[] = [];
  if (totalSize !== undefined) {
    let remaining = totalSize - header.length - eoi.length;
    while (remaining > 0) {
      let chunk = Math.min(remaining, COM_MAX_SEGMENT);
      if (remaining - chunk > 0 && remaining - chunk < 4) chunk = remaining - 4;
      if (chunk < 4) throw new Error("fixture_padding_unreachable");
      const payload = Buffer.alloc(chunk - 4, 0x41);
      segments.push(Buffer.from([0xff, 0xfe, (chunk - 2) >> 8, (chunk - 2) & 0xff]), payload);
      remaining -= chunk;
    }
  }
  return Buffer.concat([header, ...segments, eoi]);
}

export function jpegDataUrl(width = LUNA_VISION_JPEG_WIDTH, height = LUNA_VISION_JPEG_HEIGHT, totalSize?: number): string {
  return `data:image/jpeg;base64,${syntheticJpeg(width, height, totalSize).toString("base64")}`;
}

export function lunaVisionInputFixture(load: PublicAuditLunaVisionLoadV1 = "load1"): Record<string, unknown> {
  return {
    schemaVersion: "luna-vision-input-v1",
    criteriaVersion: "v1",
    viewport: "desktop_1350x940",
    captures: PUBLIC_AUDIT_LUNA_VISION_INSTANTS_V1.map((instant) => ({
      captureId: `${load}_${instant}`,
      imageJpeg: jpegDataUrl(),
    })),
  };
}

export function lunaVisionCaptureOutputFixtures(load: PublicAuditLunaVisionLoadV1): Record<string, unknown>[] {
  return PUBLIC_AUDIT_LUNA_VISION_INSTANTS_V1.map((instant) => ({
    schemaVersion: "luna-vision-output-v1",
    captureId: `${load}_${instant}`,
    state: "absent",
    reasonCode: "no_consent_mechanism_visible",
  }));
}
