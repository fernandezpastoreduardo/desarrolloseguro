import type { PublicAuditCdpSessionV1 } from "./public-audit-cdp-network-interceptor-v1.js";
import type { PublicAuditV2RejectControlMeasure } from "./public-audit-v2-consent-reject-visibility.js";

/**
 * Medición de visibilidad de botones y enlaces de una captura de consentimiento (CAP2). Lectura pura por CDP: solo
 * propiedades calculadas, caja y el elemento superior en el centro; no modifica la página ni devuelve textos.
 * Fallo seguro: si un elemento no se puede medir, su medición es `null` y la captura sigue; el localizador no lo filtra.
 */

/**
 * Función ejecutada con `this` = elemento. La opacidad efectiva multiplica la de los ancestros (la opacidad calculada no se
 * hereda). `centerCovered` es true si, con el centro dentro del viewport, el elemento superior en ese punto no es el
 * elemento ni uno de sus descendientes. Con el centro fuera del viewport (bajo el pliegue) no se puede comprobar y es false.
 */
const MEASURE_FUNCTION = `function () {
  const el = this;
  const r = el.getBoundingClientRect();
  const cs = getComputedStyle(el);
  let opacity = 1;
  for (let a = el; a; a = a.parentElement) opacity *= Number(getComputedStyle(a).opacity);
  const cx = r.x + r.width / 2;
  const cy = r.y + r.height / 2;
  const inView = r.width > 0 && r.height > 0 && cx >= 0 && cy >= 0 && cx < window.innerWidth && cy < window.innerHeight;
  const top = inView ? document.elementFromPoint(cx, cy) : null;
  const centerCovered = top !== null && !(top === el || el.contains(top));
  return {
    box: { x: r.x, y: r.y, width: r.width, height: r.height },
    opacity: opacity,
    visibility: cs.visibility,
    centerCovered: centerCovered,
  };
}`;

/**
 * Devuelve, por cada `backendNodeId` (null = sin medición), la medición del elemento o `null` si no se pudo leer. El
 * orden es el de la entrada.
 */
export async function readPublicAuditConsentMeasuresV1(
  session: PublicAuditCdpSessionV1,
  backendNodeIds: ReadonlyArray<number | null>,
): Promise<Array<PublicAuditV2RejectControlMeasure | null>> {
  const out: Array<PublicAuditV2RejectControlMeasure | null> = [];
  for (const backendNodeId of backendNodeIds) {
    out.push(backendNodeId === null ? null : await measureOne(session, backendNodeId).catch(() => null));
  }
  return out;
}

async function measureOne(session: PublicAuditCdpSessionV1, backendNodeId: number): Promise<PublicAuditV2RejectControlMeasure | null> {
  const resolved = await session.send("DOM.resolveNode", { backendNodeId });
  const objectId = isRecord(resolved) && isRecord(resolved.object) ? resolved.object.objectId : undefined;
  if (typeof objectId !== "string") return null;
  try {
    const called = await session.send("Runtime.callFunctionOn", {
      objectId,
      functionDeclaration: MEASURE_FUNCTION,
      returnByValue: true,
    });
    return parseMeasure(isRecord(called) && isRecord(called.result) ? called.result.value : undefined);
  } finally {
    await session.send("Runtime.releaseObject", { objectId }).catch(() => undefined);
  }
}

function parseMeasure(value: unknown): PublicAuditV2RejectControlMeasure | null {
  if (!isRecord(value) || !isRecord(value.box)) return null;
  const { x, y, width, height } = value.box;
  if (![x, y, width, height].every((item) => typeof item === "number" && Number.isFinite(item))) return null;
  // Una opacidad no numérica se conserva como NaN: el predicado de visibilidad la trata como no visible (fail-closed).
  if (typeof value.opacity !== "number") return null;
  if (typeof value.visibility !== "string" || typeof value.centerCovered !== "boolean") return null;
  return {
    box: { x: x as number, y: y as number, width: width as number, height: height as number },
    opacity: value.opacity,
    visibility: value.visibility,
    centerCovered: value.centerCovered,
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}
