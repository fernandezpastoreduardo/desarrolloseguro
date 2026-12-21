import { CMP_SIGNATURE_CATALOG_VERSION } from "./public-audit-v2-cmp-signature-catalog.js";
import { classifyNoticeSignals } from "./public-audit-v2-notice-classifier.js";
import { PUBLIC_AUDIT_V2_NOTICE_DETECTOR_VERSION, type PublicAuditV2NoticeDetection } from "./public-audit-v2-notice-result.js";
import type { PublicAuditV2NoticeSnapshot } from "./public-audit-v2-notice-snapshot.js";
import { collectNoticeSignals } from "./public-audit-v2-notice-walker.js";

/**
 * Detector negativo de aviso de consentimiento (V2, T1). Módulo puro: recibe un snapshot ya capturado y devuelve
 * un estado cerrado, sin valores de cookies, URLs ni textos de página.
 */
export function detectPublicAuditV2Notice(snapshot: PublicAuditV2NoticeSnapshot): PublicAuditV2NoticeDetection {
  const signals = collectNoticeSignals(snapshot);
  const verdict = classifyNoticeSignals(signals, snapshot.truncation);
  return {
    state: verdict.state,
    reasons: verdict.reasons,
    recognizedCmpIds: verdict.recognizedCmpIds,
    detectorVersion: PUBLIC_AUDIT_V2_NOTICE_DETECTOR_VERSION,
    catalogVersion: CMP_SIGNATURE_CATALOG_VERSION,
    counts: {
      scopesWalked: signals.scopesWalked,
      nodesWalked: signals.nodesWalked,
      inaccessibleFrames: signals.inaccessibleFrames,
    },
  };
}
