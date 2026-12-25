import type { PublicAuditConsentControlPageV1 } from "./public-audit-consent-control-action-v1.js";
import type { PublicAuditCdpSessionV1 } from "./public-audit-cdp-network-interceptor-v1.js";
import { readPublicAuditV2ControlReadings } from "./public-audit-v2-consent-control-measure.js";
import {
  isPublicAuditV2ConsentControlVisible,
  type PublicAuditV2RejectControlMeasure,
  type PublicAuditV2Viewport,
} from "./public-audit-v2-consent-reject-visibility.js";
import { clickAtCenter } from "./public-audit-v2-div-control-reader.js";

/**
 * Un botón de un shadow root cerrado aparece en el árbol de accesibilidad, pero el localizador por rol no lo alcanza. Solo
 * en ese caso se usa su nodo: se revalida que siga visible y sin cubrir y se hace un clic de ratón del CDP en su centro.
 */
type ConsentLocator = ReturnType<PublicAuditConsentControlPageV1["getByRole"]>;

export type ClosedShadowFallbackInput = {
  session: PublicAuditCdpSessionV1;
  viewport: () => PublicAuditV2Viewport | null;
  selectedBackendNodeId: () => number | null;
};

const IN_CLOSED_ROOT = `function () {
  for (let root = this.getRootNode(); root && root.host; root = root.host.getRootNode()) {
    if (root.mode === "closed") return true;
  }
  return false;
}`;

export function withClosedShadowFallback(base: ConsentLocator, input: ClosedShadowFallbackInput): ConsentLocator {
  let fallback: PublicAuditV2RejectControlMeasure | null = null;
  return {
    count: async () => {
      const found = await base.count();
      if (found !== 0) return found;
      fallback = await readClosedShadowControl(input);
      return fallback === null ? 0 : 1;
    },
    isVisible: async () => fallback !== null || base.isVisible(),
    isEnabled: async () => fallback !== null || base.isEnabled(),
    click: async (options) => {
      if (fallback === null) return base.click(options);
      const current = await readClosedShadowControl(input);
      if (current === null) throw new Error("closed_shadow_control_not_actionable");
      await clickAtCenter(input.session, current.box);
    },
  };
}

/** Medición del control si está en un shadow root cerrado y es visible; `null` en cualquier otro caso o fallo. */
async function readClosedShadowControl(input: ClosedShadowFallbackInput): Promise<PublicAuditV2RejectControlMeasure | null> {
  const backendNodeId = input.selectedBackendNodeId();
  if (backendNodeId === null || !await isInClosedRoot(input.session, backendNodeId)) return null;
  const measure = (await readPublicAuditV2ControlReadings(input.session, [{ index: 0, backendNodeId }])).get(0)?.measure;
  return measure !== undefined && isPublicAuditV2ConsentControlVisible(measure, input.viewport()) ? measure : null;
}

async function isInClosedRoot(session: PublicAuditCdpSessionV1, backendNodeId: number): Promise<boolean> {
  try {
    const resolved = await session.send("DOM.resolveNode", { backendNodeId }) as { object?: { objectId?: unknown } };
    const objectId = resolved.object?.objectId;
    if (typeof objectId !== "string") return false;
    const called = await session.send("Runtime.callFunctionOn", {
      objectId,
      functionDeclaration: IN_CLOSED_ROOT,
      returnByValue: true,
    }) as { result?: { value?: unknown } };
    await session.send("Runtime.releaseObject", { objectId }).catch(() => undefined);
    return called.result?.value === true;
  } catch {
    return false;
  }
}
