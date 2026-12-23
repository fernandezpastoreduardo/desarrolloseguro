import { chmod, mkdtemp, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { PublicAuditEvidenceRetentionRowV1 } from "@desarrolloseguro/persistence/public-audit-evidence-retention-store";
import { afterEach, describe, expect, it } from "vitest";
import {
  evaluatePublicAuditEvidenceArtifactCandidateV1,
  PUBLIC_AUDIT_EVIDENCE_ARTIFACT_POLICY_VERSION,
} from "./public-audit-evidence-artifact-policy-v1.js";
import { PublicAuditEvidenceFilesystemStoreV1 } from "./public-audit-evidence-filesystem-store-v1.js";

const RUN_ID = "123e4567-e89b-42d3-a456-426614174000";
const CAPTURED_AT = "2026-12-09T10:00:00.000Z";
const SIDECAR_EXPIRES_AT = "2027-01-08T10:00:00.000Z";
const roots: string[] = [];

/**
 * Tabla `ds_public_audit_evidence_retention` en memoria, con la forma de `ds_read_public_audit_evidence_retention_v1`.
 * Las pruebas de SQL real están en `public-audit-evidence-retention-store.postgres.spec.ts`.
 */
function retentionTable() {
  const rows = new Map<string, PublicAuditEvidenceRetentionRowV1>();
  const key = (runId: string, evidenceRef: string) => `${runId}/${evidenceRef}`;
  return {
    rows,
    lookup: async (runId: string, evidenceRef: string) => rows.get(key(runId, evidenceRef)) ?? null,
    publish(index: number, clase: "candidato_publicado" | "acreditado_publicado", publishedAt: string) {
      rows.set(key(RUN_ID, evidenceRefFor(index)), emptyRow(index, { clase, publishedAt, withdrawnAt: null }));
    },
    withdraw(index: number, withdrawnAt: string) {
      const row = rows.get(key(RUN_ID, evidenceRefFor(index)));
      if (!row) throw new Error("fixture_row_missing");
      rows.set(key(RUN_ID, evidenceRefFor(index)), { ...row, withdrawnAt });
    },
    hold(index: number, placedAt: string) {
      const current = rows.get(key(RUN_ID, evidenceRefFor(index))) ?? emptyRow(index, null);
      rows.set(key(RUN_ID, evidenceRefFor(index)), { ...current, holdStatus: "active", holdPlacedAt: placedAt });
    },
    lift(index: number, liftedAt: string, legalReviewDate: string) {
      const row = rows.get(key(RUN_ID, evidenceRefFor(index)));
      if (!row) throw new Error("fixture_row_missing");
      rows.set(key(RUN_ID, evidenceRefFor(index)), {
        ...row, holdStatus: "lifted", holdLiftedAt: liftedAt, holdReason: "revisión jurídica", holdLegalReviewDate: legalReviewDate,
      });
    },
  };
}

function emptyRow(index: number, publication: { clase: "candidato_publicado" | "acreditado_publicado"; publishedAt: string; withdrawnAt: string | null } | null) {
  return {
    runId: RUN_ID,
    evidenceRef: evidenceRefFor(index),
    reportId: publication ? "123e4567-e89b-42d3-a456-426614174900" : null,
    clase: publication?.clase ?? null,
    publishedAt: publication?.publishedAt ?? null,
    withdrawnAt: publication?.withdrawnAt ?? null,
    holdStatus: null,
    holdPlacedAt: null,
    holdLiftedAt: null,
    holdReason: null,
    holdLegalReviewDate: null,
  } satisfies PublicAuditEvidenceRetentionRowV1;
}

function evidenceRefFor(index: number): string {
  return `123e4567-e89b-42d3-a456-${(100 + index).toString(16).padStart(12, "0")}`;
}

function admitted(index: number, capturedAt = CAPTURED_AT) {
  const evidenceRef = evidenceRefFor(index);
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
    bytes: new TextEncoder().encode(`<main>Evidence ${index}</main>`),
  }, { runId: RUN_ID, evidenceRefs: [evidenceRef] });
  if (decision.decision !== "retain_candidate") throw new Error("fixture_admission_failed");
  return decision;
}

async function createStore(table = retentionTable()) {
  const root = await mkdtemp(join(tmpdir(), "ds-retention-purge-"));
  roots.push(root);
  await chmod(root, 0o700);
  return { root, table, store: new PublicAuditEvidenceFilesystemStoreV1(root, table.lookup) };
}

async function purgeOk(store: PublicAuditEvidenceFilesystemStoreV1, now: string) {
  const result = await store.purgeExpired(now);
  if (result.status !== "purged") throw new Error(result.reasonCode);
  return result;
}

function artifactDir(root: string, index: number): string {
  return join(root, RUN_ID, evidenceRefFor(index));
}

async function exists(path: string): Promise<boolean> {
  return stat(path).then(() => true, () => false);
}

afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

describe("evidence retention purge integration v1", () => {
  it("without a row purges exactly at the sidecar expiry", async () => {
    const { root, store } = await createStore();
    await store.store(admitted(0));

    expect(await store.purgeExpired("2027-01-08T09:59:59.999Z")).toEqual({
      status: "purged", deletedArtifacts: 0, retainedArtifacts: 1, deletedRuns: 0,
    });
    expect(await store.purgeExpired(SIDECAR_EXPIRES_AT)).toEqual({
      status: "purged", deletedArtifacts: 1, retainedArtifacts: 0, deletedRuns: 1,
    });
    expect(await exists(join(root, RUN_ID))).toBe(false);
  });

  it("a published evidence without withdrawal is kept past its sidecar expiry", async () => {
    const { root, table, store } = await createStore();
    await store.store(admitted(0));
    table.publish(0, "candidato_publicado", "2026-12-10T00:00:00.000Z");

    expect(await store.purgeExpired("2030-01-01T00:00:00.000Z")).toEqual({
      status: "purged", deletedArtifacts: 0, retainedArtifacts: 1, deletedRuns: 0,
    });
    expect(await exists(artifactDir(root, 0))).toBe(true);
  });

  it("purges a withdrawn candidate only at withdrawal plus 12 months, instant included", async () => {
    const { root, table, store } = await createStore();
    await store.store(admitted(0));
    table.publish(0, "candidato_publicado", "2026-12-10T00:00:00.000Z");
    table.withdraw(0, "2027-02-01T10:00:00.000Z");

    expect((await purgeOk(store, "2028-01-31T23:59:59.999Z")).deletedArtifacts).toBe(0);
    expect((await purgeOk(store, "2028-02-01T10:00:00.000Z")).deletedArtifacts).toBe(1);
    expect(await exists(artifactDir(root, 0))).toBe(false);
  });

  it("purges a withdrawn accredited finding only at withdrawal plus 36 months", async () => {
    const { table, store } = await createStore();
    await store.store(admitted(0));
    table.publish(0, "acreditado_publicado", "2026-12-10T00:00:00.000Z");
    table.withdraw(0, "2027-02-01T10:00:00.000Z");

    expect((await purgeOk(store, "2030-01-31T23:59:59.999Z")).deletedArtifacts).toBe(0);
    expect((await purgeOk(store, "2030-02-01T10:00:00.000Z")).deletedArtifacts).toBe(1);
  });

  it("never purges while a legal hold is active, even far past the sidecar expiry", async () => {
    const { table, store } = await createStore();
    await store.store(admitted(0));
    table.hold(0, "2026-12-12T00:00:00.000Z");

    expect((await purgeOk(store, "2040-01-01T00:00:00.000Z")).deletedArtifacts).toBe(0);
  });

  it("after a lift purges only at the later of the ordinary expiry and the legal review date", async () => {
    const { table, store } = await createStore();
    await store.store(admitted(0));
    table.hold(0, "2026-12-12T00:00:00.000Z");
    table.lift(0, "2026-12-20T00:00:00.000Z", "2027-06-01");

    expect((await purgeOk(store, "2027-05-31T23:59:59.999Z")).deletedArtifacts).toBe(0);
    expect((await purgeOk(store, "2027-06-01T00:00:00.000Z")).deletedArtifacts).toBe(1);
  });

  it("a corrupt row fails closed and deletes nothing from the same run", async () => {
    const { root, table, store } = await createStore();
    await store.store(admitted(0));
    await store.store(admitted(1));
    table.rows.set(`${RUN_ID}/${evidenceRefFor(1)}`, { ...emptyRow(1, null), clase: "candidato_publicado", reportId: "123e4567-e89b-42d3-a456-426614174900" });

    expect(await store.purgeExpired("2027-06-01T00:00:00.000Z")).toEqual({ status: "rejected", reasonCode: "storage_integrity_failed" });
    expect(await exists(artifactDir(root, 0))).toBe(true);
    expect(await exists(artifactDir(root, 1))).toBe(true);
  });

  it("a lookup failure is reported as storage_unavailable and deletes nothing", async () => {
    const root = await mkdtemp(join(tmpdir(), "ds-retention-purge-"));
    roots.push(root);
    await chmod(root, 0o700);
    const store = new PublicAuditEvidenceFilesystemStoreV1(root, async () => { throw new Error("connection_lost"); });
    await store.store(admitted(0));

    expect(await store.purgeExpired(SIDECAR_EXPIRES_AT)).toEqual({ status: "rejected", reasonCode: "storage_unavailable" });
    expect(await exists(artifactDir(root, 0))).toBe(true);
  });

  it("is idempotent: a second purge after deletion returns zero deletions", async () => {
    const { store } = await createStore();
    await store.store(admitted(0));
    await store.purgeExpired(SIDECAR_EXPIRES_AT);

    expect(await store.purgeExpired(SIDECAR_EXPIRES_AT)).toEqual({
      status: "purged", deletedArtifacts: 0, retainedArtifacts: 0, deletedRuns: 0,
    });
  });
});
