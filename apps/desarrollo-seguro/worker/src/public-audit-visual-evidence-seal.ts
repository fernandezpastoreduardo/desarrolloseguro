/**
 * Clave y cifrado de la evidencia visual (spec `public-audit-v2-visual-evidence.md` §3): AES-256-GCM con `node:crypto`.
 * La clave solo existe en un fichero montado en el worker. Ni la clave, ni la imagen, ni el texto cifrado se registran.
 */
import { createCipheriv, createDecipheriv, createHash, randomBytes, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import type { PublicAuditSealedVisualEvidenceV1 } from "@desarrolloseguro/persistence/public-audit-v2-report-store";

const KEY_PATTERN = /^[A-Za-z0-9+/]{43}=$/u;
const IV_BYTES = 12;

export type PublicAuditVisualEvidenceImage = Pick<PublicAuditSealedVisualEvidenceV1, "load" | "region" | "url" | "capturedAt"> & {
  readonly jpeg: Buffer;
};

export type PublicAuditVisualEvidenceSealer = (
  run: { readonly runId: string },
  images: readonly PublicAuditVisualEvidenceImage[],
) => PublicAuditSealedVisualEvidenceV1[];

/**
 * Sin variable, sin fichero o con el fichero vacío la evidencia visual está apagada (`null`): el análisis sigue. Una
 * clave mal formada también la apaga y deja el código cerrado en el registro. Cualquier otro error de lectura se lanza.
 */
export function loadVisualEvidenceKey(
  env: NodeJS.ProcessEnv,
  log: (code: "public_audit_visual_evidence_key_invalid") => void,
): Buffer | null {
  const path = env.DS_EVIDENCE_CAPTURE_KEY_FILE;
  if (path === undefined || path === "") return null;
  let content: string;
  try {
    content = readFileSync(path, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
  const line = content.endsWith("\n") ? content.slice(0, -1) : content;
  if (line === "") return null;
  if (!KEY_PATTERN.test(line)) {
    log("public_audit_visual_evidence_key_invalid");
    return null;
  }
  return Buffer.from(line, "base64");
}

export function createVisualEvidenceSealer(key: Buffer): PublicAuditVisualEvidenceSealer {
  return (run, images) => images.map(({ load, region, url, capturedAt, jpeg }) => {
    const identity = { evidenceRef: randomUUID(), load, region, sha256: createHash("sha256").update(jpeg).digest("hex") };
    const iv = randomBytes(IV_BYTES);
    const cipher = createCipheriv("aes-256-gcm", key, iv);
    cipher.setAAD(associatedData(run.runId, identity));
    const ciphertext = Buffer.concat([cipher.update(jpeg), cipher.final()]);
    return {
      ...identity, url, capturedAt,
      iv: iv.toString("base64"), authTag: cipher.getAuthTag().toString("base64"), ciphertext: ciphertext.toString("base64"),
    };
  });
}

export function openVisualEvidence(
  key: Buffer,
  runId: string,
  sealed: Pick<PublicAuditSealedVisualEvidenceV1, "evidenceRef" | "load" | "region" | "sha256" | "iv" | "authTag" | "ciphertext">,
): Buffer {
  const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(sealed.iv, "base64"), { authTagLength: 16 });
  decipher.setAAD(associatedData(runId, sealed));
  decipher.setAuthTag(Buffer.from(sealed.authTag, "base64"));
  return Buffer.concat([decipher.update(Buffer.from(sealed.ciphertext, "base64")), decipher.final()]);
}

/** Ata el texto cifrado a su fila: cambiar de ejecución, carga, región o hash impide abrirlo. */
function associatedData(
  runId: string,
  row: Pick<PublicAuditSealedVisualEvidenceV1, "evidenceRef" | "load" | "region" | "sha256">,
): Buffer {
  return Buffer.from(JSON.stringify([row.evidenceRef, runId, row.load, row.region, row.sha256]), "utf8");
}
