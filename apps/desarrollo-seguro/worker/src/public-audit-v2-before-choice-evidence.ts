/**
 * Sin evidencia guardada no se resta (decisión de la central, 2026-12-25). Antes de componer el informe se comprueba
 * que el registro de P5, P6 y P7 se puede cifrar; solo entonces lo publicado lleva `evidence: "stored"`. Se guarda en
 * la misma transacción que el informe. El registro de P6 y P7 son categorías por carga: ni valores ni cuerpos.
 */
import { createHash } from "node:crypto";
import { classifyBeforeChoiceConnectionV1 } from "@desarrolloseguro/core/public-audit-before-choice-connections-v1";
import type {
  PublicAuditBeforeChoiceLoadV1,
  PublicAuditPublishedBeforeChoiceV1,
} from "@desarrolloseguro/core/public-audit-before-choice-published-v1";
import type { PublicAuditPublishedClarityBeforeChoiceV1 } from "@desarrolloseguro/core/public-audit-clarity-before-choice-v1";
import type { beforeChoiceTracesOfLoads } from "./public-audit-v2-before-choice-loads.js";
import type { PublicAuditClarityEvidenceItem, PublicAuditClarityEvidenceSealer } from "./public-audit-clarity-evidence-seal.js";

/** El registro cifrado admite 8192 bytes. */
const MAX_DETAIL_BYTES = 7_000;
const PROBE_RUN_ID = "00000000-0000-4000-8000-000000000000";

export function recordBeforeChoiceEvidence(input: {
  seal: PublicAuditClarityEvidenceSealer | undefined;
  clarity: PublicAuditPublishedClarityBeforeChoiceV1 | undefined;
  clarityItems: readonly PublicAuditClarityEvidenceItem[];
  connections: PublicAuditPublishedBeforeChoiceV1 | undefined;
  observedAt: string;
  /** Nombres y momentos de cada carga, en el orden de lo publicado; solo van al registro cifrado. */
  traces?: ReturnType<typeof beforeChoiceTracesOfLoads>;
}): {
  clarityBeforeChoice?: PublicAuditPublishedClarityBeforeChoiceV1;
  beforeChoiceConnections?: PublicAuditPublishedBeforeChoiceV1;
  evidenceItems: PublicAuditClarityEvidenceItem[];
} {
  const { seal, clarity, clarityItems, connections, observedAt } = input;
  // P5 exige el registro de las dos cargas que concuerdan.
  const clarityStored = new Set(clarityItems.map(({ load }) => load)).size === 2 && sealable(seal, clarityItems);
  const items = connections === undefined ? [] : connectionItems(connections, observedAt, input.traces ?? []);
  const connectionsStored = items.length > 0 && sealable(seal, items);
  return {
    ...(clarity === undefined ? {} : { clarityBeforeChoice: clarityStored ? { ...clarity, evidence: "stored" as const } : clarity }),
    ...(connections === undefined ? {} : {
      beforeChoiceConnections: connectionsStored ? { ...connections, evidence: "stored" as const } : connections,
    }),
    // El de Clarity se guarda aunque solo lo haya de una carga, como hasta ahora.
    evidenceItems: [...(sealable(seal, clarityItems) ? clarityItems : []), ...(connectionsStored ? items : [])],
  };
}

function sealable(seal: PublicAuditClarityEvidenceSealer | undefined, items: readonly PublicAuditClarityEvidenceItem[]): boolean {
  if (seal === undefined || items.length === 0) return false;
  try {
    seal({ runId: PROBE_RUN_ID, result: "not_evaluated" }, items);
    return true;
  } catch {
    // Fallo de cifrado: el hecho se publica sin restar y queda en el log, sin datos.
    process.stderr.write(`${JSON.stringify({ type: "public_audit_before_choice_evidence_failed" })}\n`);
    return false;
  }
}

function connectionItems(
  published: PublicAuditPublishedBeforeChoiceV1,
  observedAt: string,
  traces: ReturnType<typeof beforeChoiceTracesOfLoads>,
): PublicAuditClarityEvidenceItem[] {
  return published.loads.flatMap((load, index) => {
    const number = index === 0 ? 1 as const : 2 as const;
    const trace = traces[index];
    const sent = load.rows.flatMap((row, at) => {
      if (classifyBeforeChoiceConnectionV1(row, row.purpose).kind !== "finding_a") return [];
      const of = trace?.rows[at];
      return [of === undefined ? row
        : { ...row, fields: of.fields, requestedAt: of.requestedAt, elapsedMs: of.elapsedMs }];
    });
    const kept = load.stored.length > 0 || load.recaptcha !== undefined;
    return [
      ...(sent.length === 0 ? [] : [item("P6", number, observedAt, { rows: sent })]),
      ...(kept ? [item("P7", number, observedAt, {
        ...storedDetail(load),
        ...(trace?.stored === undefined ? {} : {
          names: trace.stored.names, readAt: trace.stored.requestedAt, elapsedMs: trace.stored.elapsedMs,
        }),
      })] : []),
    ];
  });
}

function storedDetail({ stored, recaptcha }: PublicAuditBeforeChoiceLoadV1): { [key: string]: unknown } {
  return { stored, ...(recaptcha === undefined ? {} : { recaptcha }) };
}

function item(
  control: "P6" | "P7",
  load: 1 | 2,
  observedAt: string,
  content: { [key: string]: unknown },
): PublicAuditClarityEvidenceItem {
  const rows = Array.isArray(content.rows) ? [...content.rows] : undefined;
  let body = JSON.stringify(content);
  while (rows !== undefined && rows.length > 1 && Buffer.byteLength(body) > MAX_DETAIL_BYTES) {
    rows.pop();
    body = JSON.stringify({ ...content, rows, truncated: true });
  }
  return {
    load, sequence: 0, control,
    detail: { ...(JSON.parse(body) as object), requestedAt: observedAt, bodySha256: createHash("sha256").update(body).digest("hex") },
  };
}
