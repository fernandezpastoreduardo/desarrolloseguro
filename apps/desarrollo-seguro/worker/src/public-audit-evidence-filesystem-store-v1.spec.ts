import { chmod, mkdir, mkdtemp, readFile, readdir, rm, stat, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  evaluatePublicAuditEvidenceArtifactCandidateV1,
  PUBLIC_AUDIT_EVIDENCE_ARTIFACT_POLICY_VERSION,
} from "./public-audit-evidence-artifact-policy-v1.js";
import { PublicAuditEvidenceFilesystemStoreV1 } from "./public-audit-evidence-filesystem-store-v1.js";

const RUN_ID = "123e4567-e89b-42d3-a456-426614174000";
const EVIDENCE_REF_START = 100;
const roots: string[] = [];

function admittedArtifact(index: number, bytes = new TextEncoder().encode(`<main>Evidence ${index}</main>`), capturedAt = "2026-12-09T10:00:00.000Z") {
  const suffix = (EVIDENCE_REF_START + index).toString(16).padStart(12, "0");
  const evidenceRef = `123e4567-e89b-42d3-a456-${suffix}`;
  const decision = evaluatePublicAuditEvidenceArtifactCandidateV1({
    policyVersion: PUBLIC_AUDIT_EVIDENCE_ARTIFACT_POLICY_VERSION,
    runId: RUN_ID,
    evidenceRef,
    consentPhase: "before_consent",
    capturedAt,
    artifactKind: "http_response_body",
    mediaType: "text/html; charset=utf-8",
    formatVersion: "http-response-body-v1",
    collectorVersion: "browser-collector-1",
    provenance: "site_observed",
    directlyRelevant: true,
    bytes,
  }, { runId: RUN_ID, evidenceRefs: [evidenceRef] });
  if (decision.decision !== "retain_candidate") throw new Error("fixture_admission_failed");
  return decision;
}

async function createRoot(mode = 0o700): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), "ds-public-evidence-"));
  roots.push(root);
  await chmod(root, mode);
  return root;
}

afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

/** Sin fila en el registro de retención: el purgado usa el plazo de 30 días del sidecar. */
const NO_RETENTION_ROW = async () => null;

describe("public audit evidence filesystem store v1", () => {
  it("atomically writes exact bytes and safe metadata with restricted modes", async () => {
    const root = await createRoot();
    const candidate = admittedArtifact(0);
    const result = await new PublicAuditEvidenceFilesystemStoreV1(root, NO_RETENTION_ROW).store(candidate);

    expect(result).toMatchObject({ status: "stored", metadata: {
      runId: RUN_ID,
      evidenceRef: candidate.artifact.evidenceRef,
      byteLength: candidate.artifact.bytes.byteLength,
      sha256: candidate.artifact.sha256,
      expiresAt: "2027-01-08T10:00:00.000Z",
    } });
    const artifactPath = join(root, RUN_ID, candidate.artifact.evidenceRef);
    expect(Uint8Array.from(await readFile(join(artifactPath, "body")))).toEqual(candidate.artifact.bytes);
    const sidecar = await readFile(join(artifactPath, "metadata.json"), "utf8");
    expect(sidecar).not.toContain("<main>");
    expect(JSON.parse(sidecar)).toMatchObject({ artifactKind: "http_response_body", mediaType: "text/html" });
    expect((await stat(root)).mode & 0o777).toBe(0o700);
    expect((await stat(artifactPath)).mode & 0o777).toBe(0o700);
    expect((await stat(join(artifactPath, "body"))).mode & 0o777).toBe(0o600);
    expect((await stat(join(artifactPath, "metadata.json"))).mode & 0o777).toBe(0o600);
  });

  it("rejects relative, missing, symlinked, or insecure roots", async () => {
    const insecureRoot = await createRoot(0o710);
    const missingRoot = join(insecureRoot, "missing");
    const symlinkRoot = join(tmpdir(), `ds-public-evidence-link-${Date.now()}`);
    roots.push(symlinkRoot);
    await symlink(insecureRoot, symlinkRoot);

    await expect(new PublicAuditEvidenceFilesystemStoreV1("relative/path", NO_RETENTION_ROW).store(admittedArtifact(0)))
      .resolves.toMatchObject({ status: "rejected", reasonCode: "storage_unavailable" });
    await expect(new PublicAuditEvidenceFilesystemStoreV1(missingRoot, NO_RETENTION_ROW).store(admittedArtifact(1)))
      .resolves.toMatchObject({ status: "rejected", reasonCode: "storage_unavailable" });
    await expect(new PublicAuditEvidenceFilesystemStoreV1(symlinkRoot, NO_RETENTION_ROW).store(admittedArtifact(2)))
      .resolves.toMatchObject({ status: "rejected", reasonCode: "storage_unavailable" });
    await expect(new PublicAuditEvidenceFilesystemStoreV1(insecureRoot, NO_RETENTION_ROW).store(admittedArtifact(3)))
      .resolves.toMatchObject({ status: "rejected", reasonCode: "storage_unavailable" });
  });

  it("rejects an unadmitted value and does not overwrite an existing reference", async () => {
    const root = await createRoot();
    const store = new PublicAuditEvidenceFilesystemStoreV1(root, NO_RETENTION_ROW);
    const candidate = admittedArtifact(0);
    const tampered = structuredClone(candidate);
    tampered.artifact.bytes[0] = 0x78;

    await expect(store.store({ decision: "metadata_only" }))
      .resolves.toMatchObject({ status: "rejected", reasonCode: "candidate_invalid" });
    await expect(store.store(tampered))
      .resolves.toMatchObject({ status: "rejected", reasonCode: "candidate_invalid" });
    expect((await store.store(candidate)).status).toBe("stored");
    await expect(store.store(candidate))
      .resolves.toMatchObject({ status: "rejected", reasonCode: "duplicate_evidence_ref" });
    expect(Uint8Array.from(await readFile(join(root, RUN_ID, candidate.artifact.evidenceRef, "body"))))
      .toEqual(candidate.artifact.bytes);
  });

  it("reconstructs run usage after restart and enforces the 16 MiB quota concurrently", async () => {
    const root = await createRoot();
    const store = new PublicAuditEvidenceFilesystemStoreV1(root, NO_RETENTION_ROW);
    const oneMiB = new Uint8Array(1024 * 1024).fill(0x61);
    const candidates = Array.from({ length: 17 }, (_, index) => admittedArtifact(index, oneMiB));

    const results = await Promise.all(candidates.slice(0, 16).map((candidate) => store.store(candidate)));
    expect(results.every(({ status }) => status === "stored")).toBe(true);

    const restartedStore = new PublicAuditEvidenceFilesystemStoreV1(root, NO_RETENTION_ROW);
    await expect(restartedStore.store(candidates[16]))
      .resolves.toMatchObject({ status: "rejected", reasonCode: "run_quota_exceeded" });
    expect(await readdir(join(root, RUN_ID))).toHaveLength(16);
  }, 30_000);

  it("fails closed when an existing object is corrupt or uses a symlink", async () => {
    const root = await createRoot();
    const store = new PublicAuditEvidenceFilesystemStoreV1(root, NO_RETENTION_ROW);
    const first = admittedArtifact(0);
    const next = admittedArtifact(1);
    expect((await store.store(first)).status).toBe("stored");
    const bodyPath = join(root, RUN_ID, first.artifact.evidenceRef, "body");
    await writeFile(bodyPath, "tampered-body");
    await expect(store.store(next))
      .resolves.toMatchObject({ status: "rejected", reasonCode: "storage_integrity_failed" });
    await rm(bodyPath);
    await symlink(join(root, "missing-target"), bodyPath);

    await expect(store.store(next))
      .resolves.toMatchObject({ status: "rejected", reasonCode: "storage_integrity_failed" });
    expect(await readdir(join(root, RUN_ID))).toHaveLength(1);
  });

  it("fails closed on malformed sidecar metadata and invalid candidates", async () => {
    const root = await createRoot();
    const store = new PublicAuditEvidenceFilesystemStoreV1(root, NO_RETENTION_ROW);
    const first = admittedArtifact(0);
    const next = admittedArtifact(1);
    expect((await store.store(first)).status).toBe("stored");
    await mkdir(join(root, RUN_ID, next.artifact.evidenceRef), { mode: 0o700 });
    await writeMetadata(join(root, RUN_ID, next.artifact.evidenceRef, "metadata.json"), "{broken");

    await expect(store.store(next))
      .resolves.toMatchObject({ status: "rejected", reasonCode: "storage_integrity_failed" });
  });

  it("retains evidence before its exact expiry and purges it at expiry", async () => {
    const root = await createRoot();
    const store = new PublicAuditEvidenceFilesystemStoreV1(root, NO_RETENTION_ROW);
    const expired = admittedArtifact(0, undefined, "2026-11-01T10:00:00.000Z");
    expect((await store.store(expired)).status).toBe("stored");
    const expiresAt = "2026-12-01T10:00:00.000Z";

    await expect(store.purgeExpired("2026-12-01T09:59:59.999Z"))
      .resolves.toMatchObject({ status: "purged", deletedArtifacts: 0, retainedArtifacts: 1, deletedRuns: 0 });
    await expect(store.purgeExpired(expiresAt))
      .resolves.toMatchObject({ status: "purged", deletedArtifacts: 1, retainedArtifacts: 0, deletedRuns: 1 });
    await expect(readdir(root)).resolves.toEqual([]);
  });

  it("purges idempotently and keeps the run for unexpired evidence", async () => {
    const root = await createRoot();
    const store = new PublicAuditEvidenceFilesystemStoreV1(root, NO_RETENTION_ROW);
    await store.store(admittedArtifact(0, undefined, "2026-11-01T10:00:00.000Z"));
    await store.store(admittedArtifact(1, undefined, "2026-12-08T10:00:00.000Z"));

    await expect(store.purgeExpired("2026-12-09T10:00:00.000Z"))
      .resolves.toMatchObject({ status: "purged", deletedArtifacts: 1, retainedArtifacts: 1, deletedRuns: 0 });
    await expect(store.purgeExpired("2026-12-09T10:00:00.000Z"))
      .resolves.toMatchObject({ status: "purged", deletedArtifacts: 0, retainedArtifacts: 1, deletedRuns: 0 });
    await expect(readdir(join(root, RUN_ID))).resolves.toHaveLength(1);
  });

  it("rejects invalid time and does not delete corrupted objects", async () => {
    const root = await createRoot();
    const store = new PublicAuditEvidenceFilesystemStoreV1(root, NO_RETENTION_ROW);
    const evidence = admittedArtifact(0, undefined, "2026-11-01T10:00:00.000Z");
    await store.store(evidence);
    await writeFile(join(root, RUN_ID, evidence.artifact.evidenceRef, "body"), "tampered");

    await expect(store.purgeExpired("not-a-date"))
      .resolves.toMatchObject({ status: "rejected", reasonCode: "invalid_time" });
    await expect(store.purgeExpired("2027-01-01T00:00:00.000Z"))
      .resolves.toMatchObject({ status: "rejected", reasonCode: "storage_integrity_failed" });
    await expect(readdir(join(root, RUN_ID))).resolves.toHaveLength(1);
  });
});

async function writeMetadata(path: string, value: string): Promise<void> {
  await writeFile(path, value, { mode: 0o600 });
}
