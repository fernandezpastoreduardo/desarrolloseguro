/**
 * Captura de la etapa de consentimiento en el ejecutor, antes de elegir (T2b, tarea 2). Se ejecuta dentro de la observación
 * solo si la entrada pide `consentStage`.
 *
 * - El snapshot del aviso llega ya capturado por la observación. Aquí se capturan los nodos de control con la misma captura
 *   de accesibilidad que el paso de rechazo (proyección `reject_controls`, con identificadores DOM, sin pantalla).
 * - Cualquier fallo de lectura de esta captura (sin snapshot, captura no completa, excepción del navegador o rol fuera de
 *   la proyección) se devuelve como `{ readFailure: "observation_read_failed" }`. No falla la observación ni publica nodos
 *   parciales: la etapa lo recibe como fallo de lectura y el informe sigue.
 * - La cancelación externa sí se propaga: no es un fallo de lectura de la etapa.
 * - `consentContainer` se deriva aquí con el criterio Q13 (contenedor de CMP del catálogo o diálogo con «cookie(s)»,
 *   `public-audit-v2-consent-container-context.ts`). Sin contexto demostrable queda `null` o `false`: no cuenta. Un control
 *   de consentimiento sin identificador DOM se localiza por su nodo de accesibilidad (`...-context-by-node.ts`).
 */
import type { BrowserContext, Page } from "playwright";
import { collapseCapturedWhitespace } from "./public-audit-v2-captured-text.js";
import { capturePublicAuditConsentUiV1, type PublicAuditConsentUiCaptureV1 } from "./public-audit-consent-ui-capture-v1.js";
import { PUBLIC_AUDIT_V2_CONSENT_CONTROL_ROLES, type PublicAuditV2ConsentControlNode } from "./public-audit-v2-consent-control-candidates.js";
import {
  hasConsentContainerContext,
  listConsentContainerDomIds,
  readConsentAncestorsByDomId,
} from "./public-audit-v2-consent-container-context.js";
import { readConsentAncestorsByBackendNodeId } from "./public-audit-v2-consent-container-context-by-node.js";
import { isPublicAuditV2PayControlNode } from "./public-audit-v2-consent-pay-vocabulary.js";
import { isPublicAuditV2PartnersLabel } from "./public-audit-v2-first-layer-offer.js";
import { analyzePublicAuditV2ConsentControls } from "./public-audit-v2-consent-control-detector.js";
import type { PublicAuditCdpSessionV1 } from "./public-audit-cdp-network-interceptor-v1.js";
import {
  MAX_POLICY_LINK_CANDIDATES,
  MAX_POLICY_LINK_HREF_CHARS,
  MAX_POLICY_LINK_TEXT_CHARS,
  type PublicAuditV2ConsentStageCapture,
  type PublicAuditV2PolicyLinkCandidate,
  type PublicAuditV2PolicyLinkLocation,
} from "./public-audit-v2-consent-stage-transport.js";
import { hasFloatingCookieNotice } from "./public-audit-v2-floating-notice.js";
import { NOTICE_CONSENT_ATTRIBUTE_PATTERN } from "./public-audit-v2-notice-vocabulary.js";
import type { PublicAuditV2NoticeSnapshot } from "./public-audit-v2-notice-snapshot.js";

export type ConsentStageCaptureInput = {
  page: Page;
  context: BrowserContext;
  /** Snapshot del aviso ya capturado por la observación, o `undefined` si no se pudo capturar. */
  snapshot: PublicAuditV2NoticeSnapshot | undefined;
  signal: AbortSignal;
};

export async function captureConsentStageForLoad(input: ConsentStageCaptureInput): Promise<PublicAuditV2ConsentStageCapture> {
  const readFailure = { readFailure: "observation_read_failed" } as const;
  if (input.snapshot === undefined) return readFailure;
  try {
    const controlNodes = await captureControlNodes(input.page, input.context);
    if (controlNodes === null) return readFailure;
    const policyLinks = await capturePolicyLinksOrAbsent(input.page, input.signal);
    const floatingNotice = await hasFloatingCookieNotice(input.page);
    return {
      snapshot: input.snapshot,
      controlNodes,
      ...(floatingNotice ? { floatingCookieNotice: true as const } : {}),
      ...(policyLinks === undefined ? {} : { policyLinks }),
    };
  } catch (error) {
    if (input.signal.aborted) throw error;
    return readFailure;
  }
}

/**
 * Los enlaces no son parte del fallo de la etapa: si su lectura falla, el campo queda ausente (= no leído) y los nodos y el
 * snapshot siguen. La cancelación sí se propaga.
 */
async function capturePolicyLinksOrAbsent(page: Page, signal: AbortSignal): Promise<PublicAuditV2PolicyLinkCandidate[] | undefined> {
  try {
    return await capturePolicyLinks(page);
  } catch (error) {
    if (signal.aborted) throw error;
    return undefined;
  }
}

/**
 * Enlaces http(s) de la portada renderizada, con ubicación (`notice`, `footer` u `other`). Solo el documento principal.
 * Devuelve `undefined` (no leídos) si hay más enlaces que el tope o un enlace que supera la longitud permitida: no se
 * recorta en silencio. Elimina consulta, fragmento y credenciales de cada href antes de salir del ejecutor.
 */
async function capturePolicyLinks(page: Page): Promise<PublicAuditV2PolicyLinkCandidate[] | undefined> {
  const raw = await page.evaluate(
    ({ limit, hrefChars, textChars, pattern }) => {
      const consentPattern = new RegExp(pattern, "iu");
      const classify = (anchor: HTMLAnchorElement): "notice" | "footer" | "other" => {
        for (let element: Element | null = anchor; element !== null; element = element.parentElement) {
          const className = typeof element.className === "string" ? element.className : "";
          const isDialog = element.getAttribute("role") === "dialog" || element.getAttribute("role") === "alertdialog";
          if (isDialog || consentPattern.test(`${element.id} ${className}`)) return "notice";
        }
        if (anchor.closest("footer, [role='contentinfo']") !== null) return "footer";
        return "other";
      };
      const anchors = Array.from(document.querySelectorAll<HTMLAnchorElement>("a[href]"));
      const links: { href: string; text: string; location: "notice" | "footer" | "other" }[] = [];
      for (const anchor of anchors) {
        const href = anchor.href;
        if (!/^https?:\/\//iu.test(href)) continue;
        if (href.length > hrefChars) return null;
        links.push({
          href,
          text: (anchor.textContent ?? "").replace(/\s+/gu, " ").trim().slice(0, textChars),
          location: classify(anchor),
        });
        if (links.length > limit) return null;
      }
      return links;
    },
    {
      limit: MAX_POLICY_LINK_CANDIDATES,
      hrefChars: MAX_POLICY_LINK_HREF_CHARS,
      textChars: MAX_POLICY_LINK_TEXT_CHARS,
      pattern: NOTICE_CONSENT_ATTRIBUTE_PATTERN.source,
    },
  );
  if (raw === null) return undefined;
  return raw.map(toCleanCandidate);
}

/** Quita consulta, fragmento y credenciales; un href que no se puede normalizar no se recoge. */
function toCleanCandidate(link: { href: string; text: string; location: PublicAuditV2PolicyLinkLocation }): PublicAuditV2PolicyLinkCandidate {
  const url = new URL(link.href);
  url.search = "";
  url.hash = "";
  url.username = "";
  url.password = "";
  return { href: url.href, text: link.text, location: link.location };
}

/** Nodos de control con identificador DOM; `null` si la captura no está completa o trae un rol fuera de la proyección. */
async function captureControlNodes(page: Page, context: BrowserContext): Promise<PublicAuditV2ConsentControlNode[] | null> {
  const session = await context.newCDPSession(page);
  try {
    const capture: PublicAuditConsentUiCaptureV1 = await capturePublicAuditConsentUiV1({
      page,
      session,
      phase: "before_consent",
      includeDomIds: true,
      includeBackendNodeIds: true,
      includeScreenshot: false,
      projection: "reject_controls",
    });
    if (capture.status !== "complete") return null;
    const nodes: PublicAuditV2ConsentControlNode[] = [];
    const backendNodeIds: Array<number | null> = [];
    for (const node of capture.nodes) {
      if (!(PUBLIC_AUDIT_V2_CONSENT_CONTROL_ROLES as readonly string[]).includes(node.role)) return null;
      nodes.push({ role: node.role as PublicAuditV2ConsentControlNode["role"], text: collapseCapturedWhitespace(node.text), domId: node.domId ?? null });
      backendNodeIds.push(node.backendNodeId ?? null);
    }
    await attachConsentContainerContext(page, nodes);
    await attachContextWithoutDomId(session, nodes, backendNodeIds);
    return nodes;
  } finally {
    await session.detach();
  }
}

/**
 * Criterio Q13: fija `consentContainer` en cada control con identificador DOM. Sin identificador único en el documento
 * principal queda `null` (sin contexto). Un fallo de lectura lanza y lo recoge `captureConsentStageForLoad` como fallo de
 * lectura de la etapa: nunca se publica un contexto inventado.
 */
async function attachConsentContainerContext(page: Page, nodes: PublicAuditV2ConsentControlNode[]): Promise<void> {
  const domIds = nodes.flatMap((node) => (node.domId ? [node.domId] : []));
  if (domIds.length === 0) return;
  const ancestorsByDomId = await readConsentAncestorsByDomId(page, domIds);
  const containerDomIds = listConsentContainerDomIds();
  for (const node of nodes) {
    const ancestors = node.domId ? (ancestorsByDomId[node.domId] ?? null) : null;
    node.consentContainer = ancestors === null ? null : hasConsentContainerContext(ancestors, containerDomIds);
  }
}

/** Mismo criterio para los controles sin identificador DOM cuyo texto es de consentimiento (el resto no necesita contexto). */
async function attachContextWithoutDomId(
  session: PublicAuditCdpSessionV1,
  nodes: PublicAuditV2ConsentControlNode[],
  backendNodeIds: ReadonlyArray<number | null>,
): Promise<void> {
  const pending = nodes.flatMap((node, index) => {
    const backendNodeId = backendNodeIds[index] ?? null;
    return !node.domId && backendNodeId !== null && needsConsentContext(node) ? [{ node, backendNodeId }] : [];
  });
  const ancestors = await readConsentAncestorsByBackendNodeId(session, pending.map(({ backendNodeId }) => backendNodeId));
  const containerDomIds = listConsentContainerDomIds();
  pending.forEach(({ node }, index) => {
    const own = ancestors[index] ?? null;
    node.consentContainer = own === null ? null : hasConsentContainerContext(own, containerDomIds);
  });
}

/** `true` si con contexto el control pertenecería a algún vocabulario de consentimiento, es de pago o declara socios. */
function needsConsentContext(node: PublicAuditV2ConsentControlNode): boolean {
  return analyzePublicAuditV2ConsentControls([{ ...node, consentContainer: true }]).classes.length > 0
    || isPublicAuditV2PayControlNode(node)
    || isPublicAuditV2PartnersLabel(node.text);
}
