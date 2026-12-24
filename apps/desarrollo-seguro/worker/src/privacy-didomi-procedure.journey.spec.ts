import { describe, expect, it } from "vitest";
import { classifyDidomiDcs } from "./privacy-didomi-dcs.js";
import { buildDidomiEvidenceRecord } from "./privacy-didomi-evidence.js";
import { detectDidomi } from "./privacy-didomi-detection.js";
import { classifyDidomiSdkOrigin } from "./privacy-didomi-sdk-origin.js";

// Recorrido: página con SDK en dominio propio. Orden: origen → detección → evidencia → didomi_dcs.
describe("procedimiento Didomi con dominio propio (recorrido)", () => {
  it("detecta Didomi en dominio propio, conserva evidencia y clasifica didomi_dcs", () => {
    const pageHost = "www.ejemplo.es";
    const sdkUrl = "https://consent.ejemplo.es/sdk/loader.js";

    const origin = classifyDidomiSdkOrigin({ sdkHost: new URL(sdkUrl).hostname, pageHost });
    expect(origin).toBe("first_party_custom_domain");

    const detection = detectDidomi([
      { kind: "sdk_global" },
      { kind: "cookie_created_after_init", afterSdkInit: true, cookieName: "didomi_token" },
    ]);
    expect(detection.status).toBe("detected");

    const evidence = buildDidomiEvidenceRecord({
      url: sdkUrl,
      initiator: `https://${pageHost}/`,
      responseStatus: 200,
      configPresent: true,
      capturedAt: "2026-12-23T22:15:00.000Z",
    });
    expect(evidence.ok).toBe(true);

    const dcs = classifyDidomiDcs({
      contentLimitedToConsentState: true,
      usedOnlyByCmp: true,
      advertisingAnalyticsOrTracking: false,
      sharedWithThirdParties: false,
      correlatesUsersAcrossSites: false,
    });
    expect(dcs).toBe("technical_consent_management");
  });

  it("una sola señal en dominio propio queda indeterminada y no produce evidencia completa", () => {
    const detection = detectDidomi([{ kind: "cookie_created_after_init", afterSdkInit: true, cookieName: "didomi_token" }]);
    expect(detection.status).toBe("indeterminate");

    const evidence = buildDidomiEvidenceRecord({ url: "https://consent.ejemplo.es/x.js", initiator: "https://www.ejemplo.es/" });
    expect(evidence).toEqual({ ok: false, code: "missing_field:responseStatus" });
  });

  it("dominio propio con cookie previa a init y nombre ajeno no alcanza detección", () => {
    const detection = detectDidomi([
      { kind: "sdk_global" },
      { kind: "cookie_created_after_init", afterSdkInit: false, cookieName: "didomi_token" },
      { kind: "cookie_created_after_init", afterSdkInit: true, cookieName: "didomi_token2" },
    ]);
    expect(detection).toEqual({ status: "indeterminate", distinctSignalKinds: ["sdk_global"] });
  });

  it("sitio en dominio de dos etiquetas (co.uk): el SDK de tercero no se trata como dominio propio", () => {
    const pageHost = "www.empresa.co.uk";
    expect(classifyDidomiSdkOrigin({ sdkHost: "consent.tercero.co.uk", pageHost })).toBe("other");
    expect(classifyDidomiSdkOrigin({ sdkHost: "consent.empresa.co.uk", pageHost })).toBe("first_party_custom_domain");
  });
});
