import type { Pool } from "pg";
import {
  createPublicAuditCausalValidationV1,
  parsePublicAuditCaptureDeterministicFactsV2,
  parsePublicAuditPublishedReportV2,
  parsePublicAuditRunV2,
  type PublicAuditCausalGroupValidationContextV2,
} from "@desarrolloseguro/core";

const MAX_STORED_AGGREGATE_BYTES = 16 * 1024 * 1024;
const MAX_AGGREGATE_DEPTH = 128;
const MAX_AGGREGATE_NODES = 100_000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;

type RequestedUrl404Context = NonNullable<PublicAuditCausalGroupValidationContextV2["requestedUrl404Context"]>;
const CAUSAL_VALIDATION = createPublicAuditCausalValidationV1();

/**
 * Publishes a fully validated ReportV2 using the database's atomic, lease-fenced C4 operation.
 * The report and its evidence retention records (migration 095) commit in one transaction.
 */
/** Fila de evidencia visual ya cifrada (`public-audit-v2-visual-evidence.md` §4). Binarios en base64. */
export type PublicAuditSealedVisualEvidenceV1 = {
  readonly evidenceRef: string;
  readonly load: 1 | 2;
  readonly region: "bottom" | "center";
  readonly url: string;
  readonly capturedAt: string;
  readonly sha256: string;
  readonly iv: string;
  readonly authTag: string;
  readonly ciphertext: string;
};

/** Registro cifrado de un envío abortado a Clarity (dictamen 49 §4). Binarios en base64. */
export type PublicAuditSealedClarityEvidenceV1 = {
  readonly evidenceRef: string;
  readonly load: 1 | 2;
  readonly sequence: number;
  readonly observedAt: string;
  readonly bodySha256: string;
  readonly result: "failed" | "not_evaluated";
  readonly iv: string;
  readonly authTag: string;
  readonly ciphertext: string;
  /** Ausente: Clarity (P5). */
  readonly control?: "P6" | "P7";
};

export class PostgresPublicAuditV2ReportStore {
  constructor(private readonly pool: Pick<Pool, "connect">) {}

  async publishV2UnderLease(
    jobId: string,
    leaseToken: string,
    input: unknown,
    requestedUrl404Context: RequestedUrl404Context,
    evidenceRefs: readonly string[],
    visualEvidence: readonly PublicAuditSealedVisualEvidenceV1[] = [],
    clarityEvidence: readonly PublicAuditSealedClarityEvidenceV1[] = [],
  ): Promise<string> {
    if (!isUuid(jobId) || !isUuid(leaseToken)) throw new Error("invalid_public_audit_lease_identity");
    if (!Array.isArray(evidenceRefs) || !evidenceRefs.every(isUuid) || new Set(evidenceRefs).size !== evidenceRefs.length) {
      throw new Error("public_audit_evidence_publication_invalid");
    }
    const serialized = serializeBoundedAggregate(input);
    const aggregateInput = JSON.parse(serialized) as { run: unknown; captureFacts: unknown; report: unknown };
    const captureFacts = parsePublicAuditCaptureDeterministicFactsV2(aggregateInput.captureFacts);
    const run = parsePublicAuditRunV2(aggregateInput.run, { facts: captureFacts });
    const report = parsePublicAuditPublishedReportV2(aggregateInput.report, {
      run,
      causalRuleRefs: CAUSAL_VALIDATION.causalRuleRefs,
      validateCausalGroup: CAUSAL_VALIDATION.validateCausalGroup,
      requestedUrl404Context,
    });
    if (report.reportId === report.runId || !isUuid(report.reportId) || report.runId !== run.runId) {
      throw new Error("public_audit_published_report_v2_invalid");
    }
    assertVisualEvidenceMatches(report.visualEvidence?.images ?? [], visualEvidence);
    if (clarityEvidence.length > 0 && (report.clarityBeforeChoice === undefined && report.beforeChoiceConnections === undefined ||
        !clarityEvidence.every(({ evidenceRef }) => isUuid(evidenceRef)))) {
      throw new Error("public_audit_clarity_evidence_invalid");
    }
    const storedAggregate = serializeBoundedAggregate({ run, captureFacts, report });

    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const result = await client.query<{ report_id: unknown }>(
        "SELECT public.ds_publish_public_audit_report_v2_under_lease($1, $2, $3::jsonb) AS report_id",
        [jobId, leaseToken, storedAggregate],
      );
      if (result.rows[0]?.report_id !== report.reportId) throw new Error("public_audit_report_write_failed");
      await client.query("SELECT public.ds_record_public_audit_evidence_publication_v1($1, $2::uuid[])", [
        report.reportId,
        [...evidenceRefs],
      ]);
      // Las imágenes se guardan en la misma transacción que el informe que solo lleva sus hashes.
      if (visualEvidence.length > 0) {
        await client.query("SELECT public.ds_store_public_audit_visual_evidence_v1($1, $2, $3::jsonb)", [
          report.reportId, report.runId, JSON.stringify(visualEvidence),
        ]);
      }
      if (clarityEvidence.length > 0) {
        await client.query("SELECT public.ds_store_public_audit_before_choice_evidence_v1($1, $2, $3::jsonb)", [
          report.reportId, report.runId, JSON.stringify(clarityEvidence),
        ]);
      }
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
    return report.reportId;
  }
}

/** Cada hash del informe tiene su imagen cifrada y no sobra ninguna. */
function assertVisualEvidenceMatches(
  published: readonly { load: number; region: string; sha256: string }[],
  sealed: readonly PublicAuditSealedVisualEvidenceV1[],
): void {
  const key = ({ load, region, sha256 }: { load: number; region: string; sha256: string }) => `${load}:${region}:${sha256}`;
  if (published.length !== sealed.length || published.some((image, index) => key(image) !== key(sealed[index]!)) ||
      !sealed.every(({ evidenceRef }) => isUuid(evidenceRef)) || new Set(sealed.map(({ evidenceRef }) => evidenceRef)).size !== sealed.length) {
    throw new Error("public_audit_visual_evidence_invalid");
  }
}

function serializeBoundedAggregate(input: unknown): string {
  if (!isRecord(input) || !hasExactKeys(input, ["run", "captureFacts", "report"])) {
    throw new Error("public_audit_published_report_v2_invalid");
  }
  const state: JsonSizeState = { bytes: 0, nodes: 0, ancestors: new Set<object>() };
  const chunks: string[] = [];
  appendJsonValue(input, state, chunks, 0);
  return chunks.join("");
}

function appendJsonValue(value: unknown, state: JsonSizeState, chunks: string[], depth: number): void {
  state.nodes += 1;
  if (state.nodes > MAX_AGGREGATE_NODES || depth > MAX_AGGREGATE_DEPTH) invalidAggregate();

  if (value === null) return appendAscii(state, chunks, "null");
  if (typeof value === "boolean") return appendAscii(state, chunks, value ? "true" : "false");
  if (typeof value === "number") {
    const serialized = Number.isFinite(value) ? String(value) : "null";
    return appendAscii(state, chunks, serialized);
  }
  if (typeof value === "string") return appendJsonString(value, state, chunks);
  if (typeof value !== "object") invalidAggregate();
  if (state.ancestors.has(value)) invalidAggregate();
  state.ancestors.add(value);

  try {
    if (Array.isArray(value)) appendJsonArray(value, state, chunks, depth);
    else appendJsonObject(value, state, chunks, depth);
  } finally {
    state.ancestors.delete(value);
  }
}

type JsonSizeState = { bytes: number; nodes: number; ancestors: Set<object> };

function appendJsonArray(value: unknown[], state: JsonSizeState, chunks: string[], depth: number): void {
  if (Object.getPrototypeOf(value) !== Array.prototype || value.length > MAX_AGGREGATE_NODES) invalidAggregate();
  const keys = Reflect.ownKeys(value);
  if (keys.length !== value.length + 1 || keys.some((key) => key !== "length" &&
      (typeof key !== "string" || !/^(?:0|[1-9][0-9]*)$/u.test(key) || Number(key) >= value.length))) {
    invalidAggregate();
  }
  appendAscii(state, chunks, "[");
  for (let index = 0; index < value.length; index += 1) {
    const descriptor = Object.getOwnPropertyDescriptor(value, String(index));
    if (!descriptor || !descriptor.enumerable || !("value" in descriptor)) invalidAggregate();
    if (index > 0) appendAscii(state, chunks, ",");
    appendJsonValue(descriptor.value, state, chunks, depth + 1);
  }
  appendAscii(state, chunks, "]");
}

function appendJsonObject(value: object, state: JsonSizeState, chunks: string[], depth: number): void {
  const prototype = Object.getPrototypeOf(value);
  if (prototype !== Object.prototype && prototype !== null) invalidAggregate();
  const keys = Reflect.ownKeys(value);
  if (keys.length > MAX_AGGREGATE_NODES || keys.some((key) => typeof key !== "string")) invalidAggregate();
  appendAscii(state, chunks, "{");
  for (let index = 0; index < keys.length; index += 1) {
    const key = keys[index];
    if (typeof key !== "string") invalidAggregate();
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    if (!descriptor || !descriptor.enumerable || !("value" in descriptor)) invalidAggregate();
    if (index > 0) appendAscii(state, chunks, ",");
    appendJsonString(key, state, chunks);
    appendAscii(state, chunks, ":");
    appendJsonValue(descriptor.value, state, chunks, depth + 1);
  }
  appendAscii(state, chunks, "}");
}

function appendJsonString(value: string, state: JsonSizeState, chunks: string[]): void {
  ensureCanAddBytes(state, measureJsonStringBytes(value));
  const serialized = JSON.stringify(value);
  if (serialized === undefined) invalidAggregate();
  const bytes = Buffer.byteLength(serialized, "utf8");
  addBytes(state, bytes);
  chunks.push(serialized);
}

function measureJsonStringBytes(value: string): number {
  let bytes = 2;
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    if (code === 0x22 || code === 0x5c || code === 0x08 || code === 0x09 || code === 0x0a || code === 0x0c || code === 0x0d) {
      bytes += 2;
    } else if (code < 0x20) {
      bytes += 6;
    } else if (code >= 0xd800 && code <= 0xdbff) {
      const next = value.charCodeAt(index + 1);
      if (next >= 0xdc00 && next <= 0xdfff) {
        bytes += 4;
        index += 1;
      } else {
        bytes += 6;
      }
    } else if (code >= 0xdc00 && code <= 0xdfff) {
      bytes += 6;
    } else if (code <= 0x7f) {
      bytes += 1;
    } else if (code <= 0x7ff) {
      bytes += 2;
    } else {
      bytes += 3;
    }
    if (bytes > MAX_STORED_AGGREGATE_BYTES) {
      throw new Error("public_audit_report_aggregate_too_large");
    }
  }
  return bytes;
}

function appendAscii(state: JsonSizeState, chunks: string[], value: string): void {
  addBytes(state, value.length);
  chunks.push(value);
}

function addBytes(state: JsonSizeState, bytes: number): void {
  state.bytes += bytes;
  if (state.bytes > MAX_STORED_AGGREGATE_BYTES) {
    throw new Error("public_audit_report_aggregate_too_large");
  }
}

function ensureCanAddBytes(state: JsonSizeState, bytes: number): void {
  if (state.bytes + bytes > MAX_STORED_AGGREGATE_BYTES) {
    throw new Error("public_audit_report_aggregate_too_large");
  }
}

function invalidAggregate(): never {
  throw new Error("public_audit_published_report_v2_invalid");
}

function isUuid(value: string): boolean {
  return value === value.toLowerCase() && UUID.test(value);
}
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function hasExactKeys(value: Record<string, unknown>, expected: readonly string[]): boolean {
  return Reflect.ownKeys(value).length === expected.length &&
    Reflect.ownKeys(value).every((key) => typeof key === "string" && expected.includes(key));
}
