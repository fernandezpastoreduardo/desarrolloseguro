/**
 * Cifrado de la evidencia de Clarity (dictamen 49 §4): AES-256-GCM con una subclave HKDF, de contexto propio, de la clave
 * de la evidencia visual. Sin secreto nuevo. Ni la clave, ni el registro, ni el texto cifrado se escriben en ningún log.
 */
import { createCipheriv, createDecipheriv, hkdfSync, randomBytes, randomUUID } from "node:crypto";
import type { PublicAuditSealedClarityEvidenceV1 } from "@desarrolloseguro/persistence/public-audit-v2-report-store";
import type { PublicAuditV2ClarityEvidence } from "./public-audit-v2-clarity-evidence.js";

const CONTEXT = "ds/public-audit/clarity-evidence/v1";
export const CLARITY_EVIDENCE_ANALYSIS_VERSION = "public-audit-clarity-evidence-v1";

export type PublicAuditClarityEvidenceItem = {
  readonly load: 1 | 2;
  readonly sequence: number;
  /** Ausente: Clarity (P5). */
  readonly control?: "P6" | "P7";
  readonly detail: PublicAuditV2ClarityEvidence | { readonly requestedAt: string; readonly bodySha256: string };
};

export type PublicAuditClarityEvidenceSealer = (
  run: { readonly runId: string; readonly result: PublicAuditSealedClarityEvidenceV1["result"] },
  items: readonly PublicAuditClarityEvidenceItem[],
) => PublicAuditSealedClarityEvidenceV1[];

export function createClarityEvidenceSealer(visualEvidenceKey: Buffer): PublicAuditClarityEvidenceSealer {
  const key = subkey(visualEvidenceKey);
  return ({ runId, result }, items) => items.map(({ load, sequence, control, detail }) => {
    const row = {
      evidenceRef: randomUUID(), load, sequence, observedAt: detail.requestedAt, bodySha256: detail.bodySha256, result,
    };
    const iv = randomBytes(12);
    const cipher = createCipheriv("aes-256-gcm", key, iv);
    cipher.setAAD(associatedData(runId, row));
    const ciphertext = Buffer.concat([
      cipher.update(JSON.stringify({ analysisVersion: CLARITY_EVIDENCE_ANALYSIS_VERSION, ...detail }), "utf8"),
      cipher.final(),
    ]);
    return { ...row, ...(control === undefined ? {} : { control }), iv: iv.toString("base64"), authTag: cipher.getAuthTag().toString("base64"),
      ciphertext: ciphertext.toString("base64") };
  });
}

export function openClarityEvidence(
  visualEvidenceKey: Buffer,
  runId: string,
  sealed: Omit<PublicAuditSealedClarityEvidenceV1, "observedAt">,
): unknown {
  const decipher = createDecipheriv("aes-256-gcm", subkey(visualEvidenceKey), Buffer.from(sealed.iv, "base64"), { authTagLength: 16 });
  decipher.setAAD(associatedData(runId, sealed));
  decipher.setAuthTag(Buffer.from(sealed.authTag, "base64"));
  const text = Buffer.concat([decipher.update(Buffer.from(sealed.ciphertext, "base64")), decipher.final()]).toString("utf8");
  return JSON.parse(text) as unknown;
}

function subkey(visualEvidenceKey: Buffer): Buffer {
  return Buffer.from(hkdfSync("sha256", visualEvidenceKey, Buffer.alloc(0), CONTEXT, 32));
}

/** Ata el texto cifrado a su fila: cambiar de ejecución, carga, orden, hash o resultado impide abrirlo. */
function associatedData(
  runId: string,
  row: Pick<PublicAuditSealedClarityEvidenceV1, "evidenceRef" | "load" | "sequence" | "bodySha256" | "result">,
): Buffer {
  return Buffer.from(JSON.stringify([row.evidenceRef, runId, row.load, row.sequence, row.bodySha256, row.result]), "utf8");
}
