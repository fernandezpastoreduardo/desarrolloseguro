// Captura del procedimiento Didomi durante la fase inicial de observación en navegador
// (especificación: agentic-guidelines/desarrollo-seguro/didomi-procedure-custom-domains-v1.md, sección 8).
// Opcional y aislado: un fallo de esta captura no altera el resto de la observación.

import type { BrowserContext, Page } from "playwright";
import { detectDidomi, type DidomiDetectionResult, type DidomiSignalObservation } from "./privacy-didomi-detection.js";
import type { DidomiSdkOriginKind } from "./privacy-didomi-sdk-origin.js";
import {
  buildDidomiEvidenceRecord,
  type DidomiEvidenceRecord,
} from "./privacy-didomi-evidence.js";
import { classifyDidomiDcs, DIDOMI_DCS_COOKIE_NAME, type DidomiDcsClassification } from "./privacy-didomi-dcs.js";
import {
  cookieSignalsCreatedAfterInit,
  interpretDidomiProbe,
  readCookieNames,
  readDidomiPageProbe,
  type DidomiResponseRecord,
} from "./privacy-didomi-browser-probe.js";

export { attachDidomiResponseRecorder } from "./privacy-didomi-browser-probe.js";

const SESSION_ID = "initial";
const INIT_WAIT_POLLS = 12;
const INIT_WAIT_POLL_MS = 250;

export type PrivacyDidomiEvidenceEntry =
  | { readonly ok: true; readonly record: DidomiEvidenceRecord }
  | { readonly ok: false; readonly code: string };

export interface PrivacyDidomiObservation {
  // "failed": la captura no pudo leerse; detection y el resto quedan a null (no es «no detectado»).
  readonly captureStatus: "complete" | "failed";
  readonly detection: DidomiDetectionResult | null;
  readonly sdkOrigin: DidomiSdkOriginKind | null;
  readonly sdkRequests: readonly PrivacyDidomiEvidenceEntry[];
  readonly cookiesCreatedAfterInit: readonly string[];
  readonly didomiDcs: DidomiDcsClassification | null;
}

// Devuelve null si no hay indicio de Didomi (ni SDK ni petición candidata): en ese caso el observador
// no añade initial.didomi y la salida es la de siempre. Un fallo de lectura sí devuelve captureStatus "failed".
export async function captureDidomiProcedure(input: {
  readonly context: BrowserContext;
  readonly page: Page;
  readonly responses: readonly DidomiResponseRecord[];
}): Promise<PrivacyDidomiObservation | null> {
  try {
    const baselineCookies = await readCookieNames(input.context, input.page.url());
    const baselineProbe = await readDidomiPageProbe(input.page);
    let probe = baselineProbe;
    // Solo se espera a que el SDK se inicialice si ya hay un indicio (SDK o petición candidata).
    const hasIndicio = (): boolean => probe.sdkGlobal || probe.configObject || input.responses.length > 0;
    if (!hasIndicio()) return null;
    for (let poll = 0; poll < INIT_WAIT_POLLS && !probe.sdkGlobal; poll += 1) {
      await input.page.waitForTimeout(INIT_WAIT_POLL_MS);
      probe = await readDidomiPageProbe(input.page);
    }
    if (!hasIndicio()) return null;
    const currentCookies = await readCookieNames(input.context, input.page.url());

    const cookieSignals = cookieSignalsCreatedAfterInit({
      baselineNames: baselineCookies,
      currentNames: currentCookies,
      sdkInitAtBaseline: baselineProbe.sdkGlobal,
    });
    const observations: DidomiSignalObservation[] = [...interpretDidomiProbe(probe), ...cookieSignals]
      .map((observation) => ({ ...observation, sessionId: SESSION_ID }));
    const detection = detectDidomi(observations);

    const sdkRequests = input.responses.map(toEvidenceEntry(probe.configObject));
    const [firstResponse] = input.responses;
    const sdkOrigin = firstResponse?.sdkOrigin ?? null;
    const cookiesCreatedAfterInit = cookieSignals
      .filter((signal) => signal.afterSdkInit === true && signal.cookieName !== undefined)
      .map((signal) => signal.cookieName as string);

    return {
      captureStatus: "complete",
      detection,
      sdkOrigin,
      sdkRequests,
      cookiesCreatedAfterInit,
      didomiDcs: currentCookies.includes(DIDOMI_DCS_COOKIE_NAME) ? classifyDidomiDcs({}) : null,
    };
  } catch {
    return {
      captureStatus: "failed",
      detection: null,
      sdkOrigin: null,
      sdkRequests: [],
      cookiesCreatedAfterInit: [],
      didomiDcs: null,
    };
  }
}

// configPresent = la configuración del SDK es visible en la página; el contenido no se guarda.
function toEvidenceEntry(configPresent: boolean) {
  return (response: DidomiResponseRecord): PrivacyDidomiEvidenceEntry => {
    const result = buildDidomiEvidenceRecord({
      url: response.url,
      initiator: response.initiator,
      responseStatus: response.responseStatus,
      configPresent,
      capturedAt: response.capturedAt,
    });
    return result.ok ? { ok: true, record: result.record } : { ok: false, code: result.code };
  };
}
