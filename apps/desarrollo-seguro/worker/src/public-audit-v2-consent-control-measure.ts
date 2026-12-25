/**
 * Lectura en el navegador de la visibilidad, la cobertura y el mecanismo de los botones y enlaces candidatos a rechazo
 * (CUB2, bandera DS_PUBLIC_AUDIT_V2_CONSENT_LOCATOR_V2_ENABLED). Solo lee propiedades y mediciones del elemento; no
 * modifica la página. Fallo seguro: si la lectura de un objetivo falla o no tiene la forma esperada, el control cuenta
 * como NO visible y sin mecanismo, así que nunca se elige por defecto.
 *
 * La clave de mecanismo es la ruta de posiciones (etiqueta y orden entre hermanos) del contenedor de consentimiento más
 * cercano. No contiene texto, identificadores ni clases de la página y nunca se publica.
 */
import type { PublicAuditCdpSessionV1 } from "./public-audit-cdp-network-interceptor-v1.js";
import type { PublicAuditV2RejectControlMeasure } from "./public-audit-v2-consent-reject-visibility.js";
import { NOTICE_CONSENT_ATTRIBUTE_PATTERN } from "./public-audit-v2-notice-vocabulary.js";

export type PublicAuditV2ControlTarget = { index: number; backendNodeId: number };
export type PublicAuditV2ControlReading = { measure: PublicAuditV2RejectControlMeasure; mechanismKey: string | null };

const HIDDEN_MEASURE: PublicAuditV2RejectControlMeasure = {
  box: { x: 0, y: 0, width: 0, height: 0 },
  opacity: 0,
  visibility: "hidden",
  centerCovered: true,
};
const HIDDEN_READING: PublicAuditV2ControlReading = { measure: HIDDEN_MEASURE, mechanismKey: null };

/** Función que se ejecuta con `this` = elemento. Devuelve solo números, booleanos y la ruta de posiciones del contenedor. */
const MEASURE_FUNCTION = `function (cookiePatternSource) {
  const cookieRx = new RegExp(cookiePatternSource, "iu");
  const el = this;
  const r = el.getBoundingClientRect();
  // El árbol se recorre también a través de los anfitriones de shadow DOM.
  const up = (node) => node.parentElement || (node.parentNode && node.parentNode.host) || null;
  let opacity = 1;
  for (let a = el, depth = 0; a && depth < 64; a = up(a), depth++) {
    const value = Number(getComputedStyle(a).opacity);
    opacity = opacity * value;
  }
  // La cobertura se comprueba raíz a raíz: fuera de su shadow root el punto devuelve el anfitrión, no el control.
  let centerCovered = false;
  for (let node = el; node && !centerCovered;) {
    const root = node.getRootNode();
    const top = root.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
    centerCovered = !(top !== null && (top === node || node.contains(top)));
    node = root.host || null;
  }
  let container = null;
  for (let a = el, depth = 0; a && depth < 12; a = up(a), depth++) {
    const role = a.getAttribute("role");
    const cls = typeof a.className === "string" ? a.className : "";
    const isDialog = role === "dialog" || role === "alertdialog" || a.getAttribute("aria-modal") === "true";
    if (isDialog || cookieRx.test(a.id + " " + cls)) { container = a; break; }
  }
  let mechanismKey = null;
  if (container !== null) {
    const parts = [];
    for (let a = container; a && a.nodeType === 1; a = up(a)) {
      const parent = a.parentNode && a.parentNode.children ? a.parentNode : null;
      const siblings = parent ? Array.prototype.indexOf.call(parent.children, a) : 0;
      parts.unshift(a.tagName + ":" + siblings);
    }
    mechanismKey = parts.join("/");
  }
  return {
    box: { x: r.x, y: r.y, width: r.width, height: r.height },
    opacity: opacity,
    visibility: getComputedStyle(el).visibility,
    centerCovered: centerCovered,
    mechanismKey: mechanismKey,
  };
}`;

/** Mide cada objetivo (en orden de entrada). Un objetivo que no se puede leer queda como no visible y sin mecanismo. */
export async function readPublicAuditV2ControlReadings(
  session: PublicAuditCdpSessionV1,
  targets: ReadonlyArray<PublicAuditV2ControlTarget>,
): Promise<Map<number, PublicAuditV2ControlReading>> {
  const readings = new Map<number, PublicAuditV2ControlReading>();
  for (const target of targets) readings.set(target.index, await readOne(session, target));
  return readings;
}

async function readOne(session: PublicAuditCdpSessionV1, target: PublicAuditV2ControlTarget): Promise<PublicAuditV2ControlReading> {
  let objectId: string | null = null;
  try {
    const resolved = await session.send("DOM.resolveNode", { backendNodeId: target.backendNodeId });
    const object = isRecord(resolved) && isRecord(resolved.object) ? resolved.object : null;
    if (object === null || typeof object.objectId !== "string") return HIDDEN_READING;
    objectId = object.objectId;
    const called = await session.send("Runtime.callFunctionOn", {
      objectId,
      functionDeclaration: MEASURE_FUNCTION,
      arguments: [{ value: NOTICE_CONSENT_ATTRIBUTE_PATTERN.source }],
      returnByValue: true,
    });
    return parseReading(isRecord(called) && isRecord(called.result) ? called.result.value : undefined);
  } catch {
    return HIDDEN_READING;
  } finally {
    if (objectId !== null) await session.send("Runtime.releaseObject", { objectId }).catch(() => undefined);
  }
}

function parseReading(value: unknown): PublicAuditV2ControlReading {
  if (!isRecord(value) || !isRecord(value.box)) return HIDDEN_READING;
  const { x, y, width, height } = value.box;
  const numbers = [x, y, width, height, value.opacity];
  if (!numbers.every((n) => typeof n === "number" && Number.isFinite(n)) || typeof value.visibility !== "string" ||
      typeof value.centerCovered !== "boolean") return HIDDEN_READING;
  const mechanismKey = typeof value.mechanismKey === "string" && value.mechanismKey.length > 0 ? value.mechanismKey : null;
  return {
    measure: {
      box: { x: x as number, y: y as number, width: width as number, height: height as number },
      opacity: value.opacity as number,
      visibility: value.visibility,
      centerCovered: value.centerCovered,
    },
    mechanismKey,
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
