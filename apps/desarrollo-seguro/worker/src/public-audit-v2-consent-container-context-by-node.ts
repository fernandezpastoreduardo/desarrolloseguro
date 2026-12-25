/**
 * Ancestros de un control sin identificador DOM, localizado por el nodo de accesibilidad (`backendDOMNodeId`) en lugar de
 * por `id`. Muchos gestores de consentimiento pintan sus botones solo con clases: sin esta lectura quedaban sin contexto
 * aunque estuvieran dentro de su diálogo de cookies. El criterio (Q13) no cambia; solo cambia cómo se localiza el control.
 *
 * Fallo seguro: un nodo que no se puede leer, que no está en el documento principal (shadow DOM, iframe) o que queda
 * fuera del presupuesto de consultas devuelve `null` y el control sigue sin contexto. Lectura pura del DOM.
 */
import type { PublicAuditCdpSessionV1 } from "./public-audit-cdp-network-interceptor-v1.js";
import {
  CONSENT_CONTEXT_MAX_DEPTH,
  CONSENT_CONTEXT_TEXT_CHARS,
  type ConsentAncestorDescriptor,
} from "./public-audit-v2-consent-container-context.js";

const MAX_LOOKUPS = 64;
const TOTAL_BUDGET_MS = 3_000;

/** Se ejecuta en la página con `this` = el control. Texto fuente para que ningún transpilador la altere. */
const READ_ANCESTORS_FUNCTION = `function (textChars, maxDepth) {
  if (!(this instanceof Element) || this.getRootNode() !== document) return null;
  const ancestors = [];
  for (let element = this.parentElement; element !== null && ancestors.length < maxDepth; element = element.parentElement) {
    ancestors.push({
      tag: element.tagName.toLowerCase(),
      id: element.id,
      role: element.getAttribute("role"),
      classes: typeof element.className === "string" ? element.className : "",
      text: (element.textContent || "").replace(/\\s+/g, " ").trim().slice(0, textChars),
    });
  }
  return ancestors;
}`;

/** Un resultado por cada entrada, en el mismo orden. */
export async function readConsentAncestorsByBackendNodeId(
  session: PublicAuditCdpSessionV1,
  backendNodeIds: ReadonlyArray<number>,
): Promise<Array<ConsentAncestorDescriptor[] | null>> {
  const deadline = performance.now() + TOTAL_BUDGET_MS;
  const results: Array<ConsentAncestorDescriptor[] | null> = [];
  for (const [index, backendNodeId] of backendNodeIds.entries()) {
    const remainingMs = deadline - performance.now();
    results.push(index < MAX_LOOKUPS && remainingMs > 0 ? await readWithin(session, backendNodeId, remainingMs) : null);
  }
  return results;
}

async function readWithin(
  session: PublicAuditCdpSessionV1,
  backendNodeId: number,
  timeoutMs: number,
): Promise<ConsentAncestorDescriptor[] | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      readAncestors(session, backendNodeId),
      new Promise<null>((resolve) => {
        timer = setTimeout(() => resolve(null), timeoutMs);
      }),
    ]);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function readAncestors(
  session: PublicAuditCdpSessionV1,
  backendNodeId: number,
): Promise<ConsentAncestorDescriptor[] | null> {
  const resolved = (await session.send("DOM.resolveNode", { backendNodeId })) as { object?: { objectId?: string } };
  const objectId = resolved.object?.objectId;
  if (objectId === undefined) return null;
  const called = (await session.send("Runtime.callFunctionOn", {
    objectId,
    functionDeclaration: READ_ANCESTORS_FUNCTION,
    arguments: [{ value: CONSENT_CONTEXT_TEXT_CHARS }, { value: CONSENT_CONTEXT_MAX_DEPTH }],
    returnByValue: true,
  })) as { result?: { value?: unknown } };
  const value = called.result?.value;
  return Array.isArray(value) ? (value as ConsentAncestorDescriptor[]) : null;
}
