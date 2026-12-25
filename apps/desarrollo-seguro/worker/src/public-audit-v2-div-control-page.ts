import type { PublicAuditConsentControlPageV1 } from "./public-audit-consent-control-action-v1.js";
import type { PublicAuditCdpSessionV1 } from "./public-audit-cdp-network-interceptor-v1.js";
import {
  clickDivRejectControl,
  readDivRejectControlFacts,
  type DivRejectControlTarget,
} from "./public-audit-v2-div-control-reader.js";
import { withClosedShadowFallback } from "./public-audit-v2-closed-shadow-control.js";
import { isDivRejectControlCandidate } from "./public-audit-v2-div-control-decision.js";
import type { PublicAuditV2Viewport } from "./public-audit-v2-consent-reject-visibility.js";

/**
 * Adaptador de página para la acción de consentimiento V1. Si el nombre pedido corresponde a un control de rechazo sin rol
 * (DIV verificado), devuelve un localizador por CDP con la misma forma que el localizador por rol. Para el resto delega en la
 * página. Así la acción V1 se reutiliza sin cambios: revalida con `count`, `isVisible` e `isEnabled` y hace un único clic.
 */
export type DivAwareConsentControlPageInput = {
  page: PublicAuditConsentControlPageV1;
  session: PublicAuditCdpSessionV1;
  viewport: () => PublicAuditV2Viewport | null;
  /** Candidatos sin rol de la última captura. Se consultan en cada localización, así que siempre son los vigentes. */
  targets: () => ReadonlyArray<DivRejectControlTarget>;
  /** Nodo del control elegido en la última captura, por si está en un shadow root cerrado (fuera del localizador por rol). */
  selectedBackendNodeId: () => number | null;
};

export function createDivAwareConsentControlPage(input: DivAwareConsentControlPageInput): PublicAuditConsentControlPageV1 {
  return {
    getByRole(role, options) {
      const target = role === "button" ? input.targets().find((item) => item.label === options.name) : undefined;
      if (target === undefined) {
        return withClosedShadowFallback(input.page.getByRole(role, options), input);
      }
      return divLocator(input, target);
    },
  };
}

function divLocator(
  input: DivAwareConsentControlPageInput,
  target: DivRejectControlTarget,
): ReturnType<PublicAuditConsentControlPageV1["getByRole"]> {
  const stillValid = async (): Promise<boolean> => {
    const facts = await readDivRejectControlFacts(input.session, target);
    return facts !== null && isDivRejectControlCandidate(facts, input.viewport());
  };
  return {
    count: async () => (await stillValid() ? 1 : 0),
    isVisible: stillValid,
    isEnabled: stillValid,
    click: async () => {
      if (!await clickDivRejectControl(input.session, target, input.viewport())) {
        throw new Error("div_control_not_actionable");
      }
    },
  };
}
