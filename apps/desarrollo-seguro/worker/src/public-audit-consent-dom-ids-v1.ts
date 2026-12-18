import type { PublicAuditCdpSessionV1 } from "./public-audit-cdp-network-interceptor-v1.js";

/**
 * Lector de identificadores DOM para la captura de consentimiento. Dado el `backendDOMNodeId` de cada nodo del árbol AX,
 * lee el atributo `id` con `DOM.describeNode`. Fallo seguro: una consulta fallida, expirada o malformada deja `null`
 * en ese nodo y no aborta nada. Los identificadores solo sirven para localizar; nunca se publican.
 */

const MAX_LOOKUPS = 64;
const LOOKUP_TIMEOUT_MS = 1_000;
const TOTAL_BUDGET_MS = 3_000;
const MAX_ID_LENGTH = 128;
const DOM_ID_PATTERN = /^[A-Za-z][A-Za-z0-9_-]*$/u;

export type PublicAuditConsentDomIdReadV1 = {
  /** Un valor por cada entrada de `backendNodeIds`, en el mismo orden. */
  ids: Array<string | null>;
  /** Consultas que fallaron, expiraron o devolvieron una forma inesperada. */
  failedLookups: number;
  /** Consultas no realizadas por agotar el presupuesto o el máximo de consultas. */
  skippedLookups: number;
};

type LookupOutcome = { status: "read"; id: string | null } | { status: "failed" };

export async function readPublicAuditConsentDomIdsV1(options: {
  session: PublicAuditCdpSessionV1;
  backendNodeIds: ReadonlyArray<number | null>;
}): Promise<PublicAuditConsentDomIdReadV1> {
  const deadline = performance.now() + TOTAL_BUDGET_MS;
  const ids: Array<string | null> = [];
  let failedLookups = 0;
  let skippedLookups = 0;
  let lookups = 0;
  for (const backendNodeId of options.backendNodeIds) {
    if (backendNodeId === null || !Number.isSafeInteger(backendNodeId) || backendNodeId <= 0) {
      ids.push(null);
      continue;
    }
    const remainingMs = Math.min(LOOKUP_TIMEOUT_MS, deadline - performance.now());
    if (lookups >= MAX_LOOKUPS || remainingMs <= 0) {
      ids.push(null);
      skippedLookups += 1;
      continue;
    }
    lookups += 1;
    const outcome = await lookupId(options.session, backendNodeId, remainingMs);
    if (outcome.status === "failed") {
      ids.push(null);
      failedLookups += 1;
      continue;
    }
    ids.push(outcome.id);
  }
  return { ids, failedLookups, skippedLookups };
}

async function lookupId(session: PublicAuditCdpSessionV1, backendNodeId: number, timeoutMs: number): Promise<LookupOutcome> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const response = await Promise.race([
      session.send("DOM.describeNode", { backendNodeId, depth: 0 }),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error("dom_describe_timeout")), timeoutMs);
      }),
    ]);
    return { status: "read", id: readIdAttribute(response) };
  } catch {
    return { status: "failed" };
  } finally {
    clearTimeout(timer);
  }
}

/** Extrae `id` de la lista plana `[nombre, valor, nombre, valor…]`. Lanza si la forma no es la esperada. */
function readIdAttribute(response: unknown): string | null {
  if (!isRecord(response) || !isRecord(response.node) || !Array.isArray(response.node.attributes)) {
    throw new Error("dom_describe_shape_invalid");
  }
  const attributes = response.node.attributes;
  if (attributes.length % 2 !== 0) throw new Error("dom_describe_shape_invalid");
  for (let index = 0; index < attributes.length; index += 2) {
    if (attributes[index] !== "id") continue;
    const value = attributes[index + 1];
    if (typeof value !== "string") throw new Error("dom_describe_shape_invalid");
    return isAcceptableId(value) ? value : null;
  }
  return null;
}

function isAcceptableId(value: string): boolean {
  return value.length <= MAX_ID_LENGTH && DOM_ID_PATTERN.test(value);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
