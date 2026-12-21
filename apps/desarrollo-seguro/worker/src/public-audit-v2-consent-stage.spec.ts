import { describe, expect, it } from "vitest";
import { countNonExemptCookies } from "./public-audit-non-exempt-cookies-classifier.js";
import { decideConsentStage } from "./public-audit-v2-consent-stage.js";
import {
  cleanLoad,
  desarrolloseguroInput,
  grumphyaInput,
  nonExemptWith,
  withLoads,
} from "./public-audit-v2-consent-stage-fixtures.js";

const SITE = "www.desarrolloseguro.org";

describe("etapa de consentimiento «no aplica» (NA1): escenarios de referencia", () => {
  it("criterio 1: grumphya.com con D1 a D11 cumplidos da no aplica con su motivo", () => {
    expect(decideConsentStage(grumphyaInput())).toEqual({
      status: "not_applicable",
      motive: "no_unexempt_cookies_two_loads",
      detail: null,
    });
  });

  it("desarrolloseguro.org con solo cookies propias técnicas da no aplica", () => {
    expect(decideConsentStage(desarrolloseguroInput()).status).toBe("not_applicable");
  });

  it("criterio 13: una cookie que el catálogo reconoce como técnica no cuenta, aunque la política la declare de seguimiento", () => {
    const technical = countNonExemptCookies([{ name: "PHPSESSID", domain: SITE }], SITE);
    expect(technical.total).toBe(0);
    const result = decideConsentStage(withLoads(cleanLoad({ nonExempt: technical }), cleanLoad({ nonExempt: technical })));
    expect(result.status).toBe("not_applicable");
  });
});

describe("caso A: controles de consentimiento (D8)", () => {
  it("criterio 5: un control de aceptar, rechazar o configurar en una carga lleva al flujo normal aunque no haya cookies", () => {
    for (const kind of ["accept", "reject", "configure"] as const) {
      const result = decideConsentStage(withLoads(cleanLoad({ consentControls: [kind] }), cleanLoad({ consentControls: [kind] })));
      expect(result).toEqual({ status: "applicable", motive: "consent_control_located", detail: null });
    }
  });

  it("un control en una sola carga también lleva al flujo normal", () => {
    const result = decideConsentStage(withLoads(cleanLoad({ consentControls: ["reject"] }), cleanLoad()));
    expect(result.motive).toBe("consent_control_located");
  });

  it("criterio 6: un CMP reconocido con controles se evalúa con el flujo normal (caso B)", () => {
    const result = decideConsentStage(withLoads(cleanLoad({ consentControls: ["accept", "reject"] }), cleanLoad({ consentControls: ["accept", "reject"] })));
    expect(result.status).toBe("applicable");
  });

  it("caso E antes que A: cargas discordantes con control siguen incompletas", () => {
    const result = decideConsentStage(
      withLoads(cleanLoad({ consentControls: ["accept"], nonExempt: nonExemptWith("analytics") }), cleanLoad()),
    );
    expect(result.motive).toBe("loads_discordant");
  });
});

describe("caso D: cookies no exentas reconocidas o de tercero declarado de seguimiento (D5, D10)", () => {
  it("cookie reconocida de analítica en ambas cargas concordantes: flujo normal", () => {
    const analytics = nonExemptWith("analytics");
    const result = decideConsentStage(withLoads(cleanLoad({ nonExempt: analytics }), cleanLoad({ nonExempt: analytics })));
    expect(result).toEqual({ status: "applicable", motive: "unexempt_cookies_normal_flow", detail: null });
  });

  it("criterio 4: dos cargas con cookies no exentas que no concuerdan dan incompleto, nunca no aplica", () => {
    const result = decideConsentStage(
      withLoads(cleanLoad({ nonExempt: nonExemptWith("advertising", 1) }), cleanLoad({ nonExempt: nonExemptWith("advertising", 2) })),
    );
    expect(result).toEqual({ status: "indeterminate", motive: "loads_discordant", detail: null });
  });

  it("D2: una carga con cookie reconocida y la otra sin ella no concuerdan (E5): incompleto", () => {
    const result = decideConsentStage(withLoads(cleanLoad({ nonExempt: nonExemptWith("social") }), cleanLoad()));
    expect(result.motive).toBe("loads_discordant");
    expect(result.status).not.toBe("not_applicable");
  });

  it("criterio 12: tercero no reconocido declarado de seguimiento impide no aplica y sigue el flujo normal", () => {
    const keys = [{ declaredAsTracking: true }];
    const result = decideConsentStage(withLoads(cleanLoad({ unrecognizedThirdPartyKeys: keys }), cleanLoad({ unrecognizedThirdPartyKeys: keys })));
    expect(result).toEqual({ status: "applicable", motive: "unexempt_cookies_normal_flow", detail: null });
  });
});

describe("caso I: terceros no reconocidos no declarados como seguimiento (D10)", () => {
  it("criterio 11: tercero no reconocido y no declarado en la política deja incompleto", () => {
    const keys = [{ declaredAsTracking: false }];
    const result = decideConsentStage(withLoads(cleanLoad({ unrecognizedThirdPartyKeys: keys }), cleanLoad({ unrecognizedThirdPartyKeys: keys })));
    expect(result).toEqual({ status: "indeterminate", motive: "third_party_undeclared", detail: null });
  });

  it("criterio 11: tercero no reconocido declarado como técnico (no de seguimiento) también deja incompleto", () => {
    const keys = [{ declaredAsTracking: false }, { declaredAsTracking: false }];
    const result = decideConsentStage(withLoads(cleanLoad({ unrecognizedThirdPartyKeys: keys }), cleanLoad({ unrecognizedThirdPartyKeys: keys })));
    expect(result.motive).toBe("third_party_undeclared");
  });
});

describe("caso H y caso J: política de cookies (D11)", () => {
  it("criterio 14: política no localizada con el resto cumplido da hallazgo, no no aplica", () => {
    const result = decideConsentStage(withLoads(cleanLoad(), cleanLoad(), { cookiePolicy: "not_located" }));
    expect(result).toEqual({ status: "applicable", motive: "cookie_policy_not_located", detail: null });
  });

  it("criterio 15: política localizada pero no leída da incompleto provisional", () => {
    const result = decideConsentStage(withLoads(cleanLoad(), cleanLoad(), { cookiePolicy: "located_unread" }));
    expect(result).toEqual({ status: "indeterminate", motive: "cookie_policy_located_unread", detail: null });
  });

  it("I antes que J: un tercero no declarado con política no leída queda en el caso I", () => {
    const keys = [{ declaredAsTracking: false }];
    const result = decideConsentStage(
      withLoads(cleanLoad({ unrecognizedThirdPartyKeys: keys }), cleanLoad({ unrecognizedThirdPartyKeys: keys }), {
        cookiePolicy: "located_unread",
      }),
    );
    expect(result.motive).toBe("third_party_undeclared");
  });

  it("H no se produce si además hay control de consentimiento: el caso A prevalece", () => {
    const result = decideConsentStage(withLoads(cleanLoad({ consentControls: ["reject"] }), cleanLoad(), { cookiePolicy: "not_located" }));
    expect(result.motive).toBe("consent_control_located");
  });
});

describe("casos F: observación no completa (D1, D3, D4, D7, D9)", () => {
  it("criterio 8: truncado por tree, dom, budget o time deja incompleto con el límite como detalle", () => {
    for (const reason of ["tree", "dom", "budget", "time"] as const) {
      const result = decideConsentStage(withLoads(cleanLoad({ truncation: reason }), cleanLoad()));
      expect(result).toEqual({ status: "indeterminate", motive: "observation_truncated", detail: reason });
    }
  });

  it("criterio 8: observation_read_failed deja incompleto y nunca no aplica", () => {
    const result = decideConsentStage(withLoads(cleanLoad(), cleanLoad({ observationFailure: "observation_read_failed" })));
    expect(result).toEqual({ status: "indeterminate", motive: "observation_failed", detail: "observation_read_failed" });
  });

  it("criterio 8: carga incompleta (no llega a load o a la ventana) deja incompleto", () => {
    const result = decideConsentStage(withLoads(cleanLoad({ pageLoad: "incomplete" }), cleanLoad()));
    expect(result.motive).toBe("page_load_incomplete");
  });

  it("criterio 9: lista vacía sin marca de completitud de almacenamiento no produce no aplica", () => {
    const result = decideConsentStage(withLoads(cleanLoad({ storageReadComplete: false }), cleanLoad()));
    expect(result).toEqual({ status: "indeterminate", motive: "storage_read_incomplete", detail: null });
  });

  it("D1: perfil no limpio o con interacción deja incompleto", () => {
    expect(decideConsentStage(withLoads(cleanLoad({ cleanProfile: false }), cleanLoad())).motive).toBe("clean_profile_not_observed");
    expect(decideConsentStage(withLoads(cleanLoad(), cleanLoad({ passiveObservation: false }))).motive).toBe("interaction_observed");
  });

  it("D7: sin ubicación EU declarada no hay no aplica", () => {
    const result = decideConsentStage(withLoads(cleanLoad(), cleanLoad(), { captureLocation: null }));
    expect(result).toEqual({ status: "indeterminate", motive: "location_not_declared", detail: null });
  });

  it("el primer problema gana: la carga 1 con truncado se reporta aunque la carga 2 también tenga otro problema", () => {
    const result = decideConsentStage(
      withLoads(cleanLoad({ truncation: "tree" }), cleanLoad({ observationFailure: "observation_read_failed" })),
    );
    expect(result.detail).toBe("tree");
  });
});

describe("regla de suficiencia y no inferencia", () => {
  it("la decisión es inmutable y no contiene valores de cookies", () => {
    const result = decideConsentStage(grumphyaInput());
    expect(Object.isFrozen(result)).toBe(true);
    expect(Object.keys(result).sort()).toEqual(["detail", "motive", "status"]);
  });
});
