/**
 * De las dos cargas de consentimiento a la evidencia de ausencia (spec `public-audit-v2-visual-evidence.md` §1). Solo hay
 * evidencia si las dos cargas traen sus recortes; el aviso «no» concordante lo comprueba el llamador.
 */
import { createHash } from "node:crypto";
import type { PublicAuditVisualAbsenceEvidenceV1 } from "@desarrolloseguro/core/public-audit-visual-evidence-v1";
import type { PublicAuditV2BrowserObservation } from "./public-audit-v2-browser-observation-types.js";
import type { PublicAuditVisualEvidenceImage } from "./public-audit-visual-evidence-seal.js";

export type CollectedVisualEvidence = {
  readonly absence: PublicAuditVisualAbsenceEvidenceV1;
  /** En claro y solo en memoria, hasta cifrarse. En el orden de los hashes publicados. */
  readonly images: readonly PublicAuditVisualEvidenceImage[];
};

export function collectVisualEvidence(
  loads: readonly [PublicAuditV2BrowserObservation, PublicAuditV2BrowserObservation],
): CollectedVisualEvidence | undefined {
  const images: PublicAuditVisualEvidenceImage[] = [];
  const evidence: Array<PublicAuditVisualAbsenceEvidenceV1["loads"][number]> = [];
  for (const [index, browser] of loads.entries()) {
    const capture = browser.consentStageCapture;
    const visual = capture !== undefined && "snapshot" in capture ? capture.visualEvidence : undefined;
    if (visual === undefined) return undefined;
    const load = index === 0 ? 1 as const : 2 as const;
    const decoded = visual.images.map(({ region, jpegBase64 }) =>
      ({ load, region, url: visual.url, capturedAt: visual.capturedAt, jpeg: Buffer.from(jpegBase64, "base64") }));
    images.push(...decoded);
    evidence.push({
      load, equivalentLayer: visual.equivalentLayer,
      images: decoded.map(({ region, jpeg }) => ({ region, sha256: createHash("sha256").update(jpeg).digest("hex") })),
    });
  }
  return { absence: { loads: evidence }, images };
}
