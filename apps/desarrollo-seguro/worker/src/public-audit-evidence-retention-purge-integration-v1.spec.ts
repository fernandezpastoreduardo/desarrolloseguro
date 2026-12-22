import { chmod, mkdtemp, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  evaluatePublicAuditEvidenceArtifactCandidateV1,
  PUBLIC_AUDIT_EVIDENCE_ARTIFACT_POLICY_VERSION,
} from "./public-audit-evidence-artifact-policy-v1.js";
import { PublicAuditEvidenceFilesystemStoreV1 } from "./public-audit-evidence-filesystem-store-v1.js";

const RUN_ID = "123e4567-e89b-42d3-a456-426614174000";
const OTHER_RUN_ID = "123e4567-e89b-42d3-a456-426614174777";
const CAPTURED_AT = "2026-12-09T10:00:00.000Z";
const SIDECAR_EXPIRES_AT = "2027-01-08T10:00:00.000Z";
const roots: string[] = [];

function evidenceRefFor(index: number): string {
  return `123e4567-e89b-42d3-a456-${(100 + index).toString(16).padStart(12, "0")}`;
}

function admitted(runId: string, index: number, capturedAt = CAPTURED_AT) {
  const evidenceRef = evidenceRefFor(index);
  const decision = evaluatePublicAuditEvidenceArtifactCandidateV1({
    policyVersion: PUBLIC_AUDIT_EVIDENCE_ARTIFACT_POLICY_VERSION,
    runId,
    evidenceRef,
    consentPhase: "before_consent",
    capturedAt,
    artifactKind: "http_response_body",
    mediaType: "text/html; charset=utf-8",
    formatVersion: "http-response-body-v1",
    collectorVersion: "browser-collector-1",
    provenance: "site_observed",
    directlyRelevant: true,
    bytes: new TextEncoder().encode(`<main>Evidence ${index}</main>`),
  }, { runId, evidenceRefs: [evidenceRef] });
  if (decision.decision !== "retain_candidate") throw new Error("fixture_admission_failed");
  return decision;
}

async function createStore(): Promise<{ root: string; store: PublicAuditEvidenceFilesystemStoreV1 }> {
  const root = await mkdtemp(join(tmpdir(), "ds-retention-purge-"));
  roots.push(root);
  await chmod(root, 0o700);
  return { root, store: new PublicAuditEvidenceFilesystemStoreV1(root) };
}

async function purgeOk(store: PublicAuditEvidenceFilesystemStoreV1, now: string) {
  const result = await store.purgeExpired(now);
  if (result.status !== "purged") throw new Error(result.reasonCode);
  return result;
}

function artifactDir(root: string, runId: string, index: number): string {
  return join(root, runId, evidenceRefFor(index));
}

async function exists(path: string): Promise<boolean> {
  return stat(path).then(() => true, () => false);
}

afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

describe("evidence retention purge integration v1", () => {
  it("without a record purges exactly at the sidecar expiry", async () => {
    const { root, store } = await createStore();
    await store.store(admitted(RUN_ID, 0));

    expect(await store.purgeExpired("2027-01-08T09:59:59.999Z")).toEqual({
      status: "purged", deletedArtifacts: 0, retainedArtifacts: 1, deletedRuns: 0,
    });
    expect(await store.purgeExpired(SIDECAR_EXPIRES_AT)).toEqual({
      status: "purged", deletedArtifacts: 1, retainedArtifacts: 0, deletedRuns: 1,
    });
    expect(await exists(join(root, RUN_ID))).toBe(false);
  });

  it("publishing writes the record atomically and keeps a published evidence past its sidecar expiry", async () => {
    const { root, store } = await createStore();
    await store.store(admitted(RUN_ID, 0));

    expect(await store.recordPublication({
      runId: RUN_ID, evidenceRef: evidenceRefFor(0), clase: "candidato_publicado", publishedAt: "2026-12-10T00:00:00.000Z",
    })).toEqual({ status: "recorded" });

    const recordPath = join(artifactDir(root, RUN_ID, 0), "retention.json");
    expect((await stat(recordPath)).mode & 0o777).toBe(0o600);
    expect(JSON.parse(await readFile(recordPath, "utf8"))).toMatchObject({
      publication: { clase: "candidato_publicado", publishedAt: "2026-12-10T00:00:00.000Z", withdrawnAt: null },
    });
    expect((await readdir(artifactDir(root, RUN_ID, 0))).sort()).toEqual(["body", "metadata.json", "retention.json"]);

    expect(await store.purgeExpired("2030-01-01T00:00:00.000Z")).toEqual({
      status: "purged", deletedArtifacts: 0, retainedArtifacts: 1, deletedRuns: 0,
    });
    expect(await exists(artifactDir(root, RUN_ID, 0))).toBe(true);
  });

  it("purges a withdrawn candidate only at withdrawal plus 12 months, instant included", async () => {
    const { root, store } = await createStore();
    await store.store(admitted(RUN_ID, 0));
    await store.recordPublication({ runId: RUN_ID, evidenceRef: evidenceRefFor(0), clase: "candidato_publicado", publishedAt: "2026-12-10T00:00:00.000Z" });
    await store.recordWithdrawal({ runId: RUN_ID, evidenceRef: evidenceRefFor(0), withdrawnAt: "2027-02-01T00:00:00.000Z" });

    expect((await purgeOk(store, "2028-01-31T23:59:59.999Z")).deletedArtifacts).toBe(0);
    expect((await purgeOk(store, "2028-02-01T00:00:00.000Z")).deletedArtifacts).toBe(1);
    expect(await exists(artifactDir(root, RUN_ID, 0))).toBe(false);
  });

  it("purges a withdrawn accredited finding only at withdrawal plus 36 months", async () => {
    const { store } = await createStore();
    await store.store(admitted(RUN_ID, 0));
    await store.recordPublication({ runId: RUN_ID, evidenceRef: evidenceRefFor(0), clase: "acreditado_publicado", publishedAt: "2026-12-10T00:00:00.000Z" });
    await store.recordWithdrawal({ runId: RUN_ID, evidenceRef: evidenceRefFor(0), withdrawnAt: "2027-02-01T00:00:00.000Z" });

    expect((await purgeOk(store, "2029-01-31T23:59:59.999Z")).deletedArtifacts).toBe(0);
    expect((await purgeOk(store, "2030-02-01T00:00:00.000Z")).deletedArtifacts).toBe(1);
  });

  it("never purges while a legal hold is active, even far past the sidecar expiry", async () => {
    const { root, store } = await createStore();
    await store.store(admitted(RUN_ID, 0));
    expect(await store.placeLegalHold({ runId: RUN_ID, evidenceRef: evidenceRefFor(0), placedAt: "2026-12-12T00:00:00.000Z" }))
      .toEqual({ status: "recorded" });

    expect((await purgeOk(store, "2040-01-01T00:00:00.000Z")).deletedArtifacts).toBe(0);
    expect(await exists(artifactDir(root, RUN_ID, 0))).toBe(true);
  });

  it("purges after a lift only at the later of the ordinary expiry and the legal review date", async () => {
    const { store } = await createStore();
    await store.store(admitted(RUN_ID, 0));
    await store.placeLegalHold({ runId: RUN_ID, evidenceRef: evidenceRefFor(0), placedAt: "2026-12-12T00:00:00.000Z" });
    expect(await store.liftLegalHold({
      runId: RUN_ID, evidenceRef: evidenceRefFor(0), liftedAt: "2027-01-02T00:00:00.000Z",
      reason: "revisión jurídica", legalReviewDate: "2029-01-01T00:00:00.000Z",
    })).toEqual({ status: "recorded" });

    expect((await purgeOk(store, "2028-12-31T23:59:59.999Z")).deletedArtifacts).toBe(0);
    expect((await purgeOk(store, "2029-01-01T00:00:00.000Z")).deletedArtifacts).toBe(1);
  });

  it("a corrupt record fails closed and deletes nothing from the same run", async () => {
    const { root, store } = await createStore();
    await store.store(admitted(RUN_ID, 0));
    await store.store(admitted(RUN_ID, 1));
    await store.recordPublication({ runId: RUN_ID, evidenceRef: evidenceRefFor(1), clase: "candidato_publicado", publishedAt: "2026-12-10T00:00:00.000Z" });
    await writeFile(join(artifactDir(root, RUN_ID, 1), "retention.json"), "{broken", { mode: 0o600 });

    expect(await store.purgeExpired("2027-06-01T00:00:00.000Z")).toEqual({ status: "rejected", reasonCode: "storage_integrity_failed" });
    expect(await exists(artifactDir(root, RUN_ID, 0))).toBe(true);
    expect(await exists(artifactDir(root, RUN_ID, 1))).toBe(true);
  });

  it("a record with insecure mode fails closed", async () => {
    const { root, store } = await createStore();
    await store.store(admitted(RUN_ID, 0));
    await store.recordPublication({ runId: RUN_ID, evidenceRef: evidenceRefFor(0), clase: "candidato_publicado", publishedAt: "2026-12-10T00:00:00.000Z" });
    await chmod(join(artifactDir(root, RUN_ID, 0), "retention.json"), 0o644);

    expect((await store.purgeExpired("2027-06-01T00:00:00.000Z")).status).toBe("rejected");
  });

  it("a leftover temporary record from an interrupted write fails closed", async () => {
    const { root, store } = await createStore();
    await store.store(admitted(RUN_ID, 0));
    await writeFile(join(artifactDir(root, RUN_ID, 0), "retention.json.00000000-0000-4000-8000-000000000000.tmp"), "{}", { mode: 0o600 });

    expect(await store.purgeExpired("2027-06-01T00:00:00.000Z")).toEqual({ status: "rejected", reasonCode: "storage_integrity_failed" });
  });

  it("rejects operations on unknown evidence, invalid references and invalid transitions without writing", async () => {
    const { root, store } = await createStore();
    await store.store(admitted(RUN_ID, 0));

    expect(await store.recordPublication({ runId: OTHER_RUN_ID, evidenceRef: evidenceRefFor(0), clase: "candidato_publicado", publishedAt: "2026-12-10T00:00:00.000Z" }))
      .toEqual({ status: "rejected", reasonCode: "evidence_not_found" });
    expect(await store.recordPublication({ runId: "not-a-uuid", evidenceRef: evidenceRefFor(0), clase: "candidato_publicado", publishedAt: "2026-12-10T00:00:00.000Z" }))
      .toEqual({ status: "rejected", reasonCode: "invalid_reference" });
    expect(await store.recordPublication({ runId: RUN_ID, evidenceRef: evidenceRefFor(0), clase: "candidato_publicado", publishedAt: "2026-12-08T00:00:00.000Z" }))
      .toEqual({ status: "rejected", reasonCode: "invalid_transition" });
    expect(await store.recordWithdrawal({ runId: RUN_ID, evidenceRef: evidenceRefFor(0), withdrawnAt: "2027-02-01T00:00:00.000Z" }))
      .toEqual({ status: "rejected", reasonCode: "not_published" });
    expect(await exists(join(artifactDir(root, RUN_ID, 0), "retention.json"))).toBe(false);
  });

  it("is idempotent: a second purge after deletion returns zero deletions", async () => {
    const { store } = await createStore();
    await store.store(admitted(RUN_ID, 0));
    await store.purgeExpired(SIDECAR_EXPIRES_AT);

    expect(await store.purgeExpired(SIDECAR_EXPIRES_AT)).toEqual({
      status: "purged", deletedArtifacts: 0, retainedArtifacts: 0, deletedRuns: 0,
    });
  });
});
