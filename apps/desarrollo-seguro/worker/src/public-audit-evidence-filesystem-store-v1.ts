import { createHash, randomUUID } from "node:crypto";
import { chmod, lstat, mkdir, open, readFile, readdir, rename, rm, rmdir } from "node:fs/promises";
import { isAbsolute, join, resolve } from "node:path";
import {
  PUBLIC_AUDIT_EVIDENCE_MAX_ARTIFACT_BYTES,
  PUBLIC_AUDIT_EVIDENCE_ARTIFACT_POLICY_VERSION,
} from "./public-audit-evidence-artifact-policy-v1.js";
import {
  applyEvidenceHoldLiftedV1,
  applyEvidenceHoldPlacedV1,
  applyEvidencePublicationV1,
  applyEvidenceWithdrawalV1,
  createEvidenceRetentionRecordV1,
  effectiveEvidenceExpiryV1,
  isEvidenceExpiredAtV1,
  parseEvidenceRetentionRecordV1,
  PUBLIC_AUDIT_EVIDENCE_RETENTION_RECORD_FILE_V1,
  PublicAuditEvidenceRetentionRecordErrorV1,
  serializeEvidenceRetentionRecordV1,
  type PublicAuditEvidencePublicationV1,
  type PublicAuditEvidenceRetentionRecordV1,
} from "./public-audit-evidence-retention-record-v1.js";

export const PUBLIC_AUDIT_EVIDENCE_OBJECT_VERSION = "public-audit-evidence-object-v1" as const;
export const PUBLIC_AUDIT_EVIDENCE_MAX_RUN_BYTES = 16 * 1024 * 1024;
export const PUBLIC_AUDIT_EVIDENCE_OBJECT_RETENTION_MS = 30 * 24 * 60 * 60 * 1_000;

const ROOT_MODE = 0o700;
const DIRECTORY_MODE = 0o700;
const FILE_MODE = 0o600;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu;
const HASH = /^[0-9a-f]{64}$/u;
const PHASES = ["before_consent", "rejected", "accepted", "withdrawn"] as const;
const KINDS = ["http_request_body", "http_response_body", "websocket_frame", "send_beacon_body"] as const;
const MEDIA_TYPES = new Set([
  "text/html", "text/css", "text/plain", "application/json", "application/javascript", "text/javascript",
  "application/x-www-form-urlencoded",
]);
const FORMATS = {
  http_request_body: "http-request-body-v1",
  http_response_body: "http-response-body-v1",
  websocket_frame: "websocket-frame-v1",
  send_beacon_body: "send-beacon-body-v1",
} as const;

type ArtifactKind = (typeof KINDS)[number];
type ConsentPhase = (typeof PHASES)[number];
type EvidenceObjectMetadata = {
  policyVersion: typeof PUBLIC_AUDIT_EVIDENCE_OBJECT_VERSION;
  runId: string;
  evidenceRef: string;
  artifactKind: ArtifactKind;
  mediaType: string;
  consentPhase: ConsentPhase;
  capturedAt: string;
  expiresAt: string;
  sha256: string;
  byteLength: number;
  formatVersion: string;
  collectorVersion: string;
};

type StoreFailureCode = "duplicate_evidence_ref" | "run_quota_exceeded" | "storage_integrity_failed" | "storage_unavailable";
export type PublicAuditEvidencePurgeResultV1 =
  | { status: "purged"; deletedArtifacts: number; retainedArtifacts: number; deletedRuns: number }
  | { status: "rejected"; reasonCode: "invalid_time" | "storage_integrity_failed" | "storage_unavailable" };
export type PublicAuditEvidenceFilesystemStoreResultV1 =
  | { status: "stored"; metadata: EvidenceObjectMetadata }
  | { status: "rejected"; reasonCode: StoreFailureCode | "candidate_invalid" };

type RetentionReferenceV1 = { runId: string; evidenceRef: string };
export type PublicAuditEvidenceRecordPublicationInputV1 = RetentionReferenceV1 & {
  clase: PublicAuditEvidencePublicationV1["clase"];
  publishedAt: string;
};
export type PublicAuditEvidenceRecordWithdrawalInputV1 = RetentionReferenceV1 & { withdrawnAt: string };
export type PublicAuditEvidencePlaceLegalHoldInputV1 = RetentionReferenceV1 & { placedAt: string };
export type PublicAuditEvidenceLiftLegalHoldInputV1 = RetentionReferenceV1 & {
  liftedAt: string;
  reason: string;
  legalReviewDate: string;
};
export type PublicAuditEvidenceRetentionWriteResultV1 =
  | { status: "recorded" }
  | {
      status: "rejected";
      reasonCode: StoreFailureCode | "invalid_reference" | "evidence_not_found" | "storage_unavailable" | "invalid_transition"
        | "already_published" | "not_published" | "already_withdrawn" | "hold_already_recorded" | "hold_not_active"
        | "invalid_record";
    };

/** Local write-only adapter for the isolated custody process; it never returns bodies or paths. */
export class PublicAuditEvidenceFilesystemStoreV1 {
  private readonly runTails = new Map<string, Promise<void>>();
  private purgeTail: Promise<void> = Promise.resolve();

  constructor(private readonly rootDirectory: string) {}

  async store(input: unknown): Promise<PublicAuditEvidenceFilesystemStoreResultV1> {
    const parsed = parseAdmittedArtifact(input);
    if (!parsed) return { status: "rejected", reasonCode: "candidate_invalid" };

    return this.withRunLock(parsed.runId, async () => {
      try {
        await this.assertRoot();
        const runDirectory = join(this.rootDirectory, parsed.runId);
        await ensureDirectory(runDirectory, DIRECTORY_MODE);
        const inventory = await readRunInventory(runDirectory, parsed.runId);
        if (inventory.artifactRefs.has(parsed.evidenceRef)) {
          return { status: "rejected", reasonCode: "duplicate_evidence_ref" };
        }
        if (inventory.byteLength + parsed.byteLength > PUBLIC_AUDIT_EVIDENCE_MAX_RUN_BYTES) {
          return { status: "rejected", reasonCode: "run_quota_exceeded" };
        }

        const metadata = toMetadata(parsed);
        const targetDirectory = join(runDirectory, parsed.evidenceRef);
        const stagingDirectory = join(runDirectory, `.pending-${randomUUID()}`);
        await mkdir(stagingDirectory, { mode: DIRECTORY_MODE });
        await chmod(stagingDirectory, DIRECTORY_MODE);
        try {
          await writePrivateFile(join(stagingDirectory, "body"), parsed.bytes);
          await writePrivateFile(join(stagingDirectory, "metadata.json"), Buffer.from(JSON.stringify(metadata), "utf8"));
          await rename(stagingDirectory, targetDirectory);
        } catch (error) {
          await rm(stagingDirectory, { recursive: true, force: true }).catch(() => undefined);
          if (isAlreadyExists(error)) return { status: "rejected", reasonCode: "duplicate_evidence_ref" };
          throw error;
        }
        return { status: "stored", metadata };
      } catch (error) {
        if (error instanceof StoreFailure) return { status: "rejected", reasonCode: error.reasonCode };
        return { status: "rejected", reasonCode: "storage_unavailable" };
      }
    });
  }

  async purgeExpired(now: string): Promise<PublicAuditEvidencePurgeResultV1> {
    if (!isCanonicalUtcInstant(now)) return { status: "rejected", reasonCode: "invalid_time" };
    let release: () => void = () => {};
    const previous = this.purgeTail;
    this.purgeTail = new Promise<void>((resolveCurrent) => { release = resolveCurrent; });
    await previous;
    try {
      await this.assertRoot();
      const rootEntries = await readdir(this.rootDirectory, { withFileTypes: true });
      if (rootEntries.some((entry) => !UUID.test(entry.name) || !entry.isDirectory() || entry.isSymbolicLink())) {
        throw new StoreFailure("storage_integrity_failed");
      }
      let deletedArtifacts = 0;
      let retainedArtifacts = 0;
      let deletedRuns = 0;
      for (const entry of rootEntries) {
        const runResult = await this.withRunLock(entry.name, async () => {
          const runDirectory = join(this.rootDirectory, entry.name);
          await ensureDirectory(runDirectory, DIRECTORY_MODE);
          const inventory = await readRunInventory(runDirectory, entry.name);
          // Primera pasada: decidir sobre todo el run sin borrar nada. Un registro corrupto aborta el run entero.
          const expired: string[] = [];
          let retainedInRun = 0;
          for (const evidenceRef of inventory.artifactRefs) {
            const artifactDirectory = join(runDirectory, evidenceRef);
            const metadataText = await readFileText(join(artifactDirectory, "metadata.json"));
            const metadata = parseStoredMetadata(metadataText);
            if (!metadata || metadata.runId !== entry.name || metadata.evidenceRef !== evidenceRef) {
              throw new StoreFailure("storage_integrity_failed");
            }
            const record = await readRetentionRecord(artifactDirectory, entry.name, evidenceRef, metadata.capturedAt);
            const expiresAt = effectiveEvidenceExpiryV1({ sidecarExpiresAt: metadata.expiresAt, capturedAt: metadata.capturedAt, record });
            if (!isEvidenceExpiredAtV1(expiresAt, now)) {
              retainedInRun += 1;
              continue;
            }
            expired.push(evidenceRef);
          }
          // Segunda pasada: borrado solo de lo decidido.
          let deletedInRun = 0;
          for (const evidenceRef of expired) {
            const artifactDirectory = join(runDirectory, evidenceRef);
            await rm(artifactDirectory, { recursive: true, force: false });
            if (await lstat(artifactDirectory).then(() => true).catch(() => false)) {
              throw new StoreFailure("storage_integrity_failed");
            }
            deletedInRun += 1;
          }
          const remaining = await readdir(runDirectory);
          if (remaining.length === 0) {
            await rmdir(runDirectory);
            if (await lstat(runDirectory).then(() => true).catch(() => false)) {
              throw new StoreFailure("storage_integrity_failed");
            }
            return { deletedInRun, retainedInRun, deletedRun: true };
          }
          return { deletedInRun, retainedInRun, deletedRun: false };
        });
        deletedArtifacts += runResult.deletedInRun;
        retainedArtifacts += runResult.retainedInRun;
        if (runResult.deletedRun) deletedRuns += 1;
      }
      return { status: "purged", deletedArtifacts, retainedArtifacts, deletedRuns };
    } catch (error) {
      const reasonCode = error instanceof StoreFailure ? error.reasonCode : "storage_unavailable";
      return { status: "rejected", reasonCode };
    } finally {
      release();
    }
  }

  /** Publica una evidencia y escribe su registro de retención de forma atómica. */
  async recordPublication(input: PublicAuditEvidenceRecordPublicationInputV1): Promise<PublicAuditEvidenceRetentionWriteResultV1> {
    return this.updateRetentionRecord(input, (current, capturedAt) =>
      applyEvidencePublicationV1(current, capturedAt, { clase: input.clase, publishedAt: input.publishedAt }));
  }

  /** Retira la publicación vigente de una evidencia. */
  async recordWithdrawal(input: PublicAuditEvidenceRecordWithdrawalInputV1): Promise<PublicAuditEvidenceRetentionWriteResultV1> {
    return this.updateRetentionRecord(input, (current, capturedAt) =>
      applyEvidenceWithdrawalV1(current, capturedAt, input.withdrawnAt));
  }

  /** Coloca una conservación excepcional sobre una evidencia. */
  async placeLegalHold(input: PublicAuditEvidencePlaceLegalHoldInputV1): Promise<PublicAuditEvidenceRetentionWriteResultV1> {
    return this.updateRetentionRecord(input, (current, capturedAt) =>
      applyEvidenceHoldPlacedV1(current, capturedAt, input.placedAt));
  }

  /** Levanta una conservación activa con motivo y fecha de revisión jurídica. */
  async liftLegalHold(input: PublicAuditEvidenceLiftLegalHoldInputV1): Promise<PublicAuditEvidenceRetentionWriteResultV1> {
    return this.updateRetentionRecord(input, (current, capturedAt) => applyEvidenceHoldLiftedV1(current, capturedAt, {
      liftedAt: input.liftedAt,
      reason: input.reason,
      legalReviewDate: input.legalReviewDate,
    }));
  }

  private async updateRetentionRecord(
    reference: { runId: string; evidenceRef: string },
    transition: (current: PublicAuditEvidenceRetentionRecordV1, capturedAt: string) => PublicAuditEvidenceRetentionRecordV1,
  ): Promise<PublicAuditEvidenceRetentionWriteResultV1> {
    if (!isUuid(reference.runId) || !isUuid(reference.evidenceRef)) return { status: "rejected", reasonCode: "invalid_reference" };
    return this.withRunLock(reference.runId, async () => {
      try {
        await this.assertRoot();
        const runDirectory = join(this.rootDirectory, reference.runId);
        const inventory = await readRunInventory(runDirectory, reference.runId).catch((error: unknown) => {
          if (isMissingEntry(error)) return null;
          throw error;
        });
        if (!inventory || !inventory.artifactRefs.has(reference.evidenceRef)) {
          return { status: "rejected", reasonCode: "evidence_not_found" } as const;
        }
        const artifactDirectory = join(runDirectory, reference.evidenceRef);
        const metadata = parseStoredMetadata(await readFileText(join(artifactDirectory, "metadata.json")));
        if (!metadata || metadata.runId !== reference.runId || metadata.evidenceRef !== reference.evidenceRef) {
          throw new StoreFailure("storage_integrity_failed");
        }
        const existing = await readRetentionRecord(artifactDirectory, reference.runId, reference.evidenceRef, metadata.capturedAt);
        const next = transition(existing ?? createEvidenceRetentionRecordV1(reference.runId, reference.evidenceRef), metadata.capturedAt);
        await writeRetentionRecord(artifactDirectory, next);
        return { status: "recorded" } as const;
      } catch (error) {
        if (error instanceof StoreFailure) return { status: "rejected", reasonCode: error.reasonCode } as const;
        if (error instanceof PublicAuditEvidenceRetentionRecordErrorV1) return { status: "rejected", reasonCode: error.code } as const;
        return { status: "rejected", reasonCode: "storage_unavailable" } as const;
      }
    });
  }

  private async assertRoot(): Promise<void> {
    if (!isAbsolute(this.rootDirectory)) throw new StoreFailure("storage_unavailable");
    const rootPath = resolve(this.rootDirectory);
    const rootInfo = await lstat(rootPath).catch(() => null);
    if (!rootInfo?.isDirectory() || rootInfo.isSymbolicLink() || (rootInfo.mode & 0o777) !== ROOT_MODE) {
      throw new StoreFailure("storage_unavailable");
    }
  }

  private async withRunLock<T>(runId: string, operation: () => Promise<T>): Promise<T> {
    const previous = this.runTails.get(runId) ?? Promise.resolve();
    let release: () => void = () => {};
    const current = new Promise<void>((resolveCurrent) => { release = resolveCurrent; });
    const tail = previous.then(() => current);
    this.runTails.set(runId, tail);
    await previous;
    try {
      return await operation();
    } finally {
      release();
      if (this.runTails.get(runId) === tail) this.runTails.delete(runId);
    }
  }
}

type ParsedArtifact = {
  runId: string;
  evidenceRef: string;
  artifactKind: ArtifactKind;
  mediaType: string;
  consentPhase: ConsentPhase;
  capturedAt: string;
  sha256: string;
  byteLength: number;
  formatVersion: string;
  collectorVersion: string;
  bytes: Uint8Array;
};

function parseAdmittedArtifact(input: unknown): ParsedArtifact | null {
  if (!isRecord(input) || !hasExactKeys(input, ["decision", "reasonCode", "artifact"]) ||
      input.decision !== "retain_candidate" || input.reasonCode !== "admission_rules_passed" || !isRecord(input.artifact)) return null;
  const artifact = input.artifact;
  if (!hasExactKeys(artifact, [
    "policyVersion", "runId", "evidenceRef", "consentPhase", "capturedAt", "artifactKind", "mediaType",
    "formatVersion", "collectorVersion", "byteLength", "sha256", "bytes",
  ]) || artifact.policyVersion !== PUBLIC_AUDIT_EVIDENCE_ARTIFACT_POLICY_VERSION ||
      !UUID.test(String(artifact.runId)) || !UUID.test(String(artifact.evidenceRef)) ||
      typeof artifact.consentPhase !== "string" || !PHASES.includes(artifact.consentPhase as ConsentPhase) ||
      typeof artifact.capturedAt !== "string" || !isCanonicalUtcInstant(artifact.capturedAt) ||
      typeof artifact.artifactKind !== "string" || !KINDS.includes(artifact.artifactKind as ArtifactKind) ||
      typeof artifact.mediaType !== "string" || !isAllowedMediaType(artifact.artifactKind as ArtifactKind, artifact.mediaType) ||
      typeof artifact.formatVersion !== "string" || artifact.formatVersion !== FORMATS[artifact.artifactKind as ArtifactKind] ||
      typeof artifact.collectorVersion !== "string" || !isVersion(artifact.collectorVersion) ||
      typeof artifact.byteLength !== "number" || !Number.isSafeInteger(artifact.byteLength) ||
      artifact.byteLength < 0 || artifact.byteLength > PUBLIC_AUDIT_EVIDENCE_MAX_ARTIFACT_BYTES ||
      typeof artifact.sha256 !== "string" || !HASH.test(artifact.sha256) ||
      !(artifact.bytes instanceof Uint8Array) || artifact.bytes.byteLength !== artifact.byteLength) return null;

  const bytes = Uint8Array.from(artifact.bytes);
  if (createHash("sha256").update(bytes).digest("hex") !== artifact.sha256) return null;
  return {
    runId: artifact.runId as string,
    evidenceRef: artifact.evidenceRef as string,
    artifactKind: artifact.artifactKind as ArtifactKind,
    mediaType: artifact.mediaType,
    consentPhase: artifact.consentPhase as ConsentPhase,
    capturedAt: artifact.capturedAt,
    sha256: artifact.sha256,
    byteLength: artifact.byteLength,
    formatVersion: artifact.formatVersion,
    collectorVersion: artifact.collectorVersion,
    bytes,
  };
}

function isAllowedMediaType(kind: ArtifactKind, mediaType: string): boolean {
  if (!MEDIA_TYPES.has(mediaType)) return false;
  if (kind === "http_request_body" || kind === "send_beacon_body") {
    return ["text/plain", "application/json", "application/x-www-form-urlencoded"].includes(mediaType);
  }
  if (kind === "websocket_frame") return ["text/plain", "application/json"].includes(mediaType);
  return true;
}

async function ensureDirectory(directory: string, mode: number): Promise<void> {
  let created = false;
  try {
    await mkdir(directory, { mode });
    created = true;
  } catch (error) {
    if (!isAlreadyExists(error)) throw error;
  }
  if (created) await chmod(directory, mode);
  const info = await lstat(directory).catch(() => null);
  if (!info?.isDirectory() || info.isSymbolicLink() || (info.mode & 0o777) !== mode) {
    throw new StoreFailure("storage_integrity_failed");
  }
}

async function readRunInventory(runDirectory: string, runId: string): Promise<{ byteLength: number; artifactRefs: Set<string> }> {
  const entries = await readdir(runDirectory, { withFileTypes: true });
  let byteLength = 0;
  const artifactRefs = new Set<string>();
  for (const entry of entries) {
    if (!UUID.test(entry.name) || !entry.isDirectory() || entry.isSymbolicLink()) {
      throw new StoreFailure("storage_integrity_failed");
    }
    const artifactDirectory = join(runDirectory, entry.name);
    const children = await readdir(artifactDirectory).catch(() => null);
    if (!children || !children.includes("body") || !children.includes("metadata.json") ||
        children.some((name) => name !== "body" && name !== "metadata.json" && name !== PUBLIC_AUDIT_EVIDENCE_RETENTION_RECORD_FILE_V1)) {
      throw new StoreFailure("storage_integrity_failed");
    }
    const metadataPath = join(artifactDirectory, "metadata.json");
    const bodyPath = join(artifactDirectory, "body");
    const [directoryInfo, metadataInfo, bodyInfo] = await Promise.all([
      lstat(artifactDirectory).catch(() => null),
      lstat(metadataPath).catch(() => null),
      lstat(bodyPath).catch(() => null),
    ]);
    if (!directoryInfo || !metadataInfo || !bodyInfo ||
        !directoryInfo.isDirectory() || directoryInfo.isSymbolicLink() || (directoryInfo.mode & 0o777) !== DIRECTORY_MODE ||
        !metadataInfo.isFile() || metadataInfo.isSymbolicLink() || (metadataInfo.mode & 0o777) !== FILE_MODE ||
        !bodyInfo.isFile() || bodyInfo.isSymbolicLink() || (bodyInfo.mode & 0o777) !== FILE_MODE) {
      throw new StoreFailure("storage_integrity_failed");
    }
    const metadataText = await readFileText(metadataPath);
    const metadata = parseStoredMetadata(metadataText);
    const body = await readFileBytes(bodyPath);
    if (!metadata || metadata.runId !== runId || metadata.evidenceRef !== entry.name ||
        bodyInfo.size !== metadata.byteLength || body.byteLength !== metadata.byteLength ||
        createHash("sha256").update(body).digest("hex") !== metadata.sha256) {
      throw new StoreFailure("storage_integrity_failed");
    }
    byteLength += metadata.byteLength;
    if (byteLength > PUBLIC_AUDIT_EVIDENCE_MAX_RUN_BYTES) throw new StoreFailure("storage_integrity_failed");
    artifactRefs.add(entry.name);
  }
  return { byteLength, artifactRefs };
}

function toMetadata(artifact: ParsedArtifact): EvidenceObjectMetadata {
  return {
    policyVersion: PUBLIC_AUDIT_EVIDENCE_OBJECT_VERSION,
    runId: artifact.runId,
    evidenceRef: artifact.evidenceRef,
    artifactKind: artifact.artifactKind,
    mediaType: artifact.mediaType,
    consentPhase: artifact.consentPhase,
    capturedAt: artifact.capturedAt,
    expiresAt: new Date(Date.parse(artifact.capturedAt) + PUBLIC_AUDIT_EVIDENCE_OBJECT_RETENTION_MS).toISOString(),
    sha256: artifact.sha256,
    byteLength: artifact.byteLength,
    formatVersion: artifact.formatVersion,
    collectorVersion: artifact.collectorVersion,
  };
}

async function writePrivateFile(filePath: string, content: Uint8Array): Promise<void> {
  const handle = await open(filePath, "wx", FILE_MODE);
  try {
    await handle.writeFile(content);
    await handle.chmod(FILE_MODE);
    await handle.sync();
  } finally {
    await handle.close();
  }
}

async function readFileText(filePath: string): Promise<string> {
  return readFile(filePath, "utf8");
}

async function readFileBytes(filePath: string): Promise<Uint8Array> {
  return readFile(filePath);
}

function parseStoredMetadata(value: string): EvidenceObjectMetadata | null {
  let input: unknown;
  try {
    input = JSON.parse(value);
  } catch {
    return null;
  }
  if (!isRecord(input) || !hasExactKeys(input, [
    "policyVersion", "runId", "evidenceRef", "artifactKind", "mediaType", "consentPhase", "capturedAt",
    "expiresAt", "sha256", "byteLength", "formatVersion", "collectorVersion",
  ]) || input.policyVersion !== PUBLIC_AUDIT_EVIDENCE_OBJECT_VERSION ||
      typeof input.runId !== "string" || !UUID.test(input.runId) ||
      typeof input.evidenceRef !== "string" || !UUID.test(input.evidenceRef) ||
      typeof input.artifactKind !== "string" || !KINDS.includes(input.artifactKind as ArtifactKind) ||
      typeof input.mediaType !== "string" || !MEDIA_TYPES.has(input.mediaType) ||
      typeof input.consentPhase !== "string" || !PHASES.includes(input.consentPhase as ConsentPhase) ||
      typeof input.capturedAt !== "string" || !isCanonicalUtcInstant(input.capturedAt) ||
      typeof input.expiresAt !== "string" || !isCanonicalUtcInstant(input.expiresAt) ||
      Date.parse(input.expiresAt) - Date.parse(input.capturedAt) !== PUBLIC_AUDIT_EVIDENCE_OBJECT_RETENTION_MS ||
      typeof input.sha256 !== "string" || !HASH.test(input.sha256) ||
      typeof input.byteLength !== "number" || !Number.isSafeInteger(input.byteLength) ||
      input.byteLength < 0 || input.byteLength > PUBLIC_AUDIT_EVIDENCE_MAX_ARTIFACT_BYTES ||
      typeof input.formatVersion !== "string" || input.formatVersion !== FORMATS[input.artifactKind as ArtifactKind] ||
      typeof input.collectorVersion !== "string" || !isVersion(input.collectorVersion)) return null;
  return input as EvidenceObjectMetadata;
}

function isCanonicalUtcInstant(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/u.test(value)) return false;
  const time = Date.parse(value);
  return Number.isFinite(time) && new Date(time).toISOString() === value;
}

function isVersion(value: string): boolean {
  return /^[A-Za-z0-9][A-Za-z0-9._+-]{0,63}$/u.test(value);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function hasExactKeys(value: Record<string, unknown>, expected: readonly string[]): boolean {
  return Object.keys(value).length === expected.length && expected.every((key) => Object.hasOwn(value, key));
}

function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID.test(value);
}

function isMissingEntry(error: unknown): boolean {
  return isRecord(error) && error.code === "ENOENT";
}

/** Lee `retention.json` de una evidencia. Ausente devuelve `null`; cualquier forma o permiso inválido es fallo de integridad. */
async function readRetentionRecord(
  artifactDirectory: string,
  runId: string,
  evidenceRef: string,
  capturedAt: string,
): Promise<PublicAuditEvidenceRetentionRecordV1 | null> {
  const recordPath = join(artifactDirectory, PUBLIC_AUDIT_EVIDENCE_RETENTION_RECORD_FILE_V1);
  const info = await lstat(recordPath).catch(() => null);
  if (!info) return null;
  if (!info.isFile() || info.isSymbolicLink() || (info.mode & 0o777) !== FILE_MODE) {
    throw new StoreFailure("storage_integrity_failed");
  }
  try {
    const record = parseEvidenceRetentionRecordV1(JSON.parse(await readFileText(recordPath)) as unknown, { runId, evidenceRef, capturedAt });
    if (!record) throw new StoreFailure("storage_integrity_failed");
    return record;
  } catch {
    throw new StoreFailure("storage_integrity_failed");
  }
}

/** Escribe el registro en un temporal de la misma carpeta y lo publica con `rename`; un fallo deja el registro anterior intacto. */
async function writeRetentionRecord(artifactDirectory: string, record: PublicAuditEvidenceRetentionRecordV1): Promise<void> {
  const temporary = join(artifactDirectory, `${PUBLIC_AUDIT_EVIDENCE_RETENTION_RECORD_FILE_V1}.${randomUUID()}.tmp`);
  try {
    await writePrivateFile(temporary, Buffer.from(serializeEvidenceRetentionRecordV1(record), "utf8"));
    await rename(temporary, join(artifactDirectory, PUBLIC_AUDIT_EVIDENCE_RETENTION_RECORD_FILE_V1));
  } catch (error) {
    await rm(temporary, { force: true }).catch(() => undefined);
    throw error;
  }
}

function isAlreadyExists(error: unknown): boolean {
  return isRecord(error) && (error.code === "EEXIST" || error.code === "ENOTEMPTY");
}

class StoreFailure extends Error {
  constructor(readonly reasonCode: "storage_integrity_failed" | "storage_unavailable") {
    super(reasonCode);
  }
}
