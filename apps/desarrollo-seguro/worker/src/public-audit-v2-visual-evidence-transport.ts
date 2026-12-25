/**
 * Bloque opcional `visualEvidence` de la captura de consentimiento (spec `public-audit-v2-visual-evidence.md` §2): los dos
 * recortes de una carga sin aviso, del ejecutor al worker. Todo acotado; un valor fuera de forma se rechaza entero.
 */
import {
  PUBLIC_AUDIT_VISUAL_EVIDENCE_REGIONS_V1,
  type PublicAuditVisualEvidenceRegionV1,
} from "@desarrolloseguro/core/public-audit-visual-evidence-v1";

export const MAX_VISUAL_EVIDENCE_JPEG_BYTES = 100_000;
const MAX_BASE64_CHARS = Math.ceil(MAX_VISUAL_EVIDENCE_JPEG_BYTES / 3) * 4;
const MAX_URL_CHARS = 2048;
const BASE64 = /^\/9j\/[A-Za-z0-9+/]*={0,2}$/u;

export type PublicAuditV2VisualEvidenceCapture = {
  /** Origen y ruta, sin consulta, fragmento ni credenciales. */
  url: string;
  capturedAt: string;
  equivalentLayer: boolean;
  images: Array<{ region: PublicAuditVisualEvidenceRegionV1; jpegBase64: string }>;
};

export function isVisualEvidenceCapture(value: unknown): value is PublicAuditV2VisualEvidenceCapture {
  if (!hasKeys(value, ["url", "capturedAt", "equivalentLayer", "images"])) return false;
  const { url, capturedAt, equivalentLayer, images } = value;
  return isCleanUrl(url) && isInstant(capturedAt) && typeof equivalentLayer === "boolean" &&
    Array.isArray(images) && images.length === PUBLIC_AUDIT_VISUAL_EVIDENCE_REGIONS_V1.length &&
    images.every((image, index) => hasKeys(image, ["region", "jpegBase64"]) &&
      image.region === PUBLIC_AUDIT_VISUAL_EVIDENCE_REGIONS_V1[index] && typeof image.jpegBase64 === "string" &&
      image.jpegBase64.length <= MAX_BASE64_CHARS && image.jpegBase64.length % 4 === 0 && BASE64.test(image.jpegBase64));
}

function isCleanUrl(value: unknown): boolean {
  if (typeof value !== "string" || value.length > MAX_URL_CHARS) return false;
  try {
    const url = new URL(value);
    return (url.protocol === "http:" || url.protocol === "https:") && value === `${url.origin}${url.pathname}`;
  } catch {
    return false;
  }
}

function isInstant(value: unknown): boolean {
  return typeof value === "string" && !Number.isNaN(Date.parse(value)) && new Date(value).toISOString() === value;
}

function hasKeys(value: unknown, keys: readonly string[]): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value) &&
    Object.keys(value).length === keys.length && keys.every((key) => Object.hasOwn(value, key));
}
