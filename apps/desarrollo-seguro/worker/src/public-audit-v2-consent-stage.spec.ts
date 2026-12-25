import { describe, expect, it } from "vitest";
import { countNonExemptCookies } from "./public-audit-non-exempt-cookies-classifier.js";
import { decideConsentStage } from "./public-audit-v2-consent-stage.js";
import type { UnrecognizedKeyDeclaration } from "./public-audit-v2-consent-stage-types.js";
import {
  cleanLoad,
  desarrolloseguroInput,
  desarrolloseguroWithUndeclaredCookieInput,
  grumphyaInput,
  nonExemptWith,
  withLoads,
} from "./public-audit-v2-consent-stage-fixtures.js";
import { INTEGRATED_TRACKER_COOKIE_RECOGNIZER } from "./privacy-tracker-catalog.js";

const SITE = "www.desarrolloseguro.org";

/** Dos cargas concordantes con una cookie desconocida de la declaración indicada en cada una. */
const bothLoadsWithUnrecognized = (declaration: UnrecognizedKeyDeclaration) => {
  const keys = [{ declaration }];
  return withLoads(cleanLoad({ unrecognizedKeys: keys }), cleanLoad({ unrecognizedKeys: keys }));
};

describe("etapa de consentimiento «no aplica» (NA1): escenarios de referencia", () => {
  it("criterio 1: grumphya.com con solo cookies exentas y aviso informativo da no aplica con su motivo", () => {
    expect(decideConsentStage(grumphyaInput())).toEqual({
      status: "not_applicable",
      motive: "no_unexempt_cookies_two_loads",
      detail: null,
    });
  });

  it("desarrolloseguro.org con solo cookies propias técnicas exentas da no aplica", () => {
    expect(decideConsentStage(desarrolloseguroInput())).toEqual({
      status: "not_applicable",
      motive: "no_unexempt_cookies_two_loads",
      detail: null,
    });
  });

  it("desarrolloseguro.org con una cookie propia no reconocida y no declarada da indeterminate, nunca no aplica", () => {
    expect(decideConsentStage(desarrolloseguroWithUndeclaredCookieInput())).toEqual({
      status: "indeterminate",
      motive: "unrecognized_undeclared",
      detail: null,
    });
  });

  it("una cookie técnica propia que el clasificador no cuenta como no exenta no impide no aplicar", () => {
    const technical = countNonExemptCookies([{ name: "PHPSESSID", domain: SITE }], SITE, INTEGRATED_TRACKER_COOKIE_RECOGNIZER);
    expect(technical.total).toBe(0);
    const result = decideConsentStage(withLoads(cleanLoad({ nonExempt: technical }), cleanLoad({ nonExempt: technical })));
    expect(result.status).toBe("not_applicable");
  });

  it("política no localizada con solo cookies no exentas (recuento vacío de D5) da no aplica", () => {
    const technical = countNonExemptCookies([{ name: "PHPSESSID", domain: SITE }], SITE, INTEGRATED_TRACKER_COOKIE_RECOGNIZER);
    const result = decideConsentStage(
      withLoads(cleanLoad({ nonExempt: technical }), cleanLoad({ nonExempt: technical }), { cookiePolicy: "not_located" }),
    );
    expect(result).toEqual({ status: "not_applicable", motive: "no_unexempt_cookies_two_loads", detail: null });
  });
});

describe("caso A: controles de consentimiento (D8)", () => {
  it("criterio 5: un control de aceptar, rechazar o configurar en ambas cargas lleva al flujo normal", () => {
    for (const kind of ["accept", "reject", "configure", "save_preferences"] as const) {
      const result = decideConsentStage(withLoads(cleanLoad({ consentControls: [kind] }), cleanLoad({ consentControls: [kind] })));
      expect(result).toEqual({ status: "applicable", motive: "consent_control_located", detail: null });
    }
  });

  it("un control en una sola carga también lleva al flujo normal", () => {
    const result = decideConsentStage(withLoads(cleanLoad({ consentControls: ["reject"] }), cleanLoad()));
    expect(result.motive).toBe("consent_control_located");
  });

  it("criterio 6: un CMP reconocido con controles se evalúa con el flujo normal (caso B)", () => {
    const controls = ["accept", "reject"] as const;
    const result = decideConsentStage(withLoads(cleanLoad({ consentControls: controls }), cleanLoad({ consentControls: controls })));
    expect(result.status).toBe("applicable");
  });

  it("caso E antes que A: cargas discordantes con control siguen incompletas", () => {
    const result = decideConsentStage(
      withLoads(cleanLoad({ consentControls: ["accept"], nonExempt: nonExemptWith("analytics") }), cleanLoad()),
    );
    expect(result.motive).toBe("loads_discordant");
  });
});

describe("clases del detector en la etapa (dictamen #13, 2)", () => {
  it("informational y dismiss nunca cuentan como control", () => {
    for (const kind of ["informational", "dismiss"] as const) {
      const result = decideConsentStage(withLoads(cleanLoad({ consentControls: [kind] }), cleanLoad({ consentControls: [kind] })));
      expect(result).toEqual({ status: "not_applicable", motive: "no_unexempt_cookies_two_loads", detail: null });
    }
  });

  it("un ambiguous sin corroboración como único candidato da indeterminate, nunca no aplica", () => {
    const result = decideConsentStage(withLoads(cleanLoad({ consentControls: ["ambiguous"] }), cleanLoad({ consentControls: ["ambiguous"] })));
    expect(result).toEqual({ status: "indeterminate", motive: "ambiguous_consent_control", detail: null });
  });

  it("un ambiguous con corroboración de la carga cuenta como control", () => {
    const result = decideConsentStage(
      withLoads(cleanLoad({ consentControls: ["ambiguous"], ambiguousCorroborated: true }), cleanLoad({ consentControls: ["ambiguous"] })),
    );
    expect(result).toEqual({ status: "applicable", motive: "consent_control_located", detail: null });
  });

  it("un ambiguous sin corroboración no tapa un control contado en la otra carga", () => {
    const result = decideConsentStage(withLoads(cleanLoad({ consentControls: ["ambiguous"] }), cleanLoad({ consentControls: ["reject"] })));
    expect(result.motive).toBe("consent_control_located");
  });

  it("un ambiguous sin corroboración no impide el flujo normal de cookies no exentas", () => {
    const analytics = nonExemptWith("analytics");
    const result = decideConsentStage(
      withLoads(cleanLoad({ consentControls: ["ambiguous"], nonExempt: analytics }), cleanLoad({ nonExempt: analytics })),
    );
    expect(result).toEqual({ status: "applicable", motive: "unexempt_cookies_normal_flow", detail: null });
  });

  it("un ambiguous sin corroboración gana sobre las cookies desconocidas", () => {
    const keys = [{ declaration: "undeclared" as const }];
    const result = decideConsentStage(
      withLoads(cleanLoad({ consentControls: ["ambiguous"], unrecognizedKeys: keys }), cleanLoad({ unrecognizedKeys: keys })),
    );
    expect(result.motive).toBe("ambiguous_consent_control");
  });
});

describe("caso D: cookies no exentas reconocidas por el catálogo (D5)", () => {
  it("cookie reconocida de analítica en ambas cargas concordantes: flujo normal", () => {
    const analytics = nonExemptWith("analytics");
    const result = decideConsentStage(withLoads(cleanLoad({ nonExempt: analytics }), cleanLoad({ nonExempt: analytics })));
    expect(result).toEqual({ status: "applicable", motive: "unexempt_cookies_normal_flow", detail: null });
  });

  it("criterio 4: recuentos distintos de cookies no exentas (publicidad) concuerdan; hay o no hay cookies es lo que decide", () => {
    const result = decideConsentStage(
      withLoads(cleanLoad({ nonExempt: nonExemptWith("advertising", 1) }), cleanLoad({ nonExempt: nonExemptWith("advertising", 2) })),
    );
    expect(result.motive).not.toBe("loads_discordant");
    expect(result.status).toBe("applicable");
    const presence = decideConsentStage(withLoads(cleanLoad({ nonExempt: nonExemptWith("advertising", 1) }), cleanLoad()));
    expect(presence).toEqual({ status: "indeterminate", motive: "loads_discordant", detail: null });
  });

  it("D2: una carga con cookie reconocida y la otra sin ella no concuerdan (E5): incompleto", () => {
    const result = decideConsentStage(withLoads(cleanLoad({ nonExempt: nonExemptWith("social") }), cleanLoad()));
    expect(result.motive).toBe("loads_discordant");
    expect(result.status).not.toBe("not_applicable");
  });

  it("caso D gana sobre el caso I: cookie reconocida no exenta y cookie desconocida no declarada dan flujo normal", () => {
    const result = decideConsentStage(
      withLoads(
        cleanLoad({ nonExempt: nonExemptWith("analytics"), unrecognizedKeys: [{ declaration: "undeclared" }] }),
        cleanLoad({ nonExempt: nonExemptWith("analytics"), unrecognizedKeys: [{ declaration: "undeclared" }] }),
      ),
    );
    expect(result).toEqual({ status: "applicable", motive: "unexempt_cookies_normal_flow", detail: null });
  });
});

describe("cookies no reconocidas por el catálogo (D10, dictamen #12 secciones 1 y 3.b)", () => {
  it("criterio 11 y 3.b: cookie propia desconocida y no declarada es indeterminate y no permite no aplica", () => {
    expect(decideConsentStage(bothLoadsWithUnrecognized("undeclared"))).toEqual({
      status: "indeterminate",
      motive: "unrecognized_undeclared",
      detail: null,
    });
  });

  it("criterio 11 y 1.a: cookie desconocida declarada técnica o necesaria es indeterminate; no exime", () => {
    expect(decideConsentStage(bothLoadsWithUnrecognized("declared_technical"))).toEqual({
      status: "indeterminate",
      motive: "unrecognized_declared_technical",
      detail: null,
    });
  });

  it("criterio 12 y 1.b: cookie desconocida declarada de analítica, publicidad o seguimiento es indeterminate con indicio", () => {
    expect(decideConsentStage(bothLoadsWithUnrecognized("declared_tracking"))).toEqual({
      status: "indeterminate",
      motive: "unrecognized_declared_tracking",
      detail: null,
    });
  });

  it("discordancia de cookies desconocidas entre cargas da loads_discordant", () => {
    const result = decideConsentStage(withLoads(cleanLoad({ unrecognizedKeys: [{ declaration: "undeclared" }] }), cleanLoad()));
    expect(result).toEqual({ status: "indeterminate", motive: "loads_discordant", detail: null });
  });

  it("prioridad de indicio: si coexisten declaraciones desconocidas, gana la de seguimiento declarado", () => {
    const keys = [{ declaration: "undeclared" as const }, { declaration: "declared_tracking" as const }];
    const result = decideConsentStage(withLoads(cleanLoad({ unrecognizedKeys: keys }), cleanLoad({ unrecognizedKeys: keys })));
    expect(result.motive).toBe("unrecognized_declared_tracking");
  });
});

describe("política de cookies (D11, caso H y caso J)", () => {
  it("criterio 14 (revisado, dictamen #11 y #12 4.b): política no localizada con solo cookies exentas da no aplica", () => {
    const result = decideConsentStage(withLoads(cleanLoad(), cleanLoad(), { cookiePolicy: "not_located" }));
    expect(result).toEqual({ status: "not_applicable", motive: "no_unexempt_cookies_two_loads", detail: null });
  });

  it("política no localizada con tecnología de finalidad desconocida da indeterminate", () => {
    const keys = [{ declaration: "undeclared" as const }];
    const result = decideConsentStage(
      withLoads(cleanLoad({ unrecognizedKeys: keys }), cleanLoad({ unrecognizedKeys: keys }), { cookiePolicy: "not_located" }),
    );
    expect(result.status).toBe("indeterminate");
  });

  it("política no localizada con cookie no exenta reconocida da el hallazgo candidato (applicable, cookie_policy_not_located)", () => {
    const result = decideConsentStage(
      withLoads(cleanLoad({ nonExempt: nonExemptWith("heatmap") }), cleanLoad({ nonExempt: nonExemptWith("heatmap") }), {
        cookiePolicy: "not_located",
      }),
    );
    expect(result).toEqual({ status: "applicable", motive: "cookie_policy_not_located", detail: null });
  });

  it("política localizada con cookie no exenta reconocida sigue el flujo normal", () => {
    const result = decideConsentStage(
      withLoads(cleanLoad({ nonExempt: nonExemptWith("heatmap") }), cleanLoad({ nonExempt: nonExemptWith("heatmap") })),
    );
    expect(result).toEqual({ status: "applicable", motive: "unexempt_cookies_normal_flow", detail: null });
  });

  it("criterio 15: política localizada pero no leída da incompleto provisional", () => {
    const result = decideConsentStage(withLoads(cleanLoad(), cleanLoad(), { cookiePolicy: "located_unread" }));
    expect(result).toEqual({ status: "indeterminate", motive: "cookie_policy_located_unread", detail: null });
  });

  it("desconocida antes que J: una cookie no declarada con política no leída queda en su motivo propio", () => {
    const keys = [{ declaration: "undeclared" as const }];
    const result = decideConsentStage(
      withLoads(cleanLoad({ unrecognizedKeys: keys }), cleanLoad({ unrecognizedKeys: keys }), { cookiePolicy: "located_unread" }),
    );
    expect(result.motive).toBe("unrecognized_undeclared");
  });

  it("el caso A prevalece sobre la política no localizada", () => {
    const result = decideConsentStage(withLoads(cleanLoad({ consentControls: ["reject"] }), cleanLoad(), { cookiePolicy: "not_located" }));
    expect(result.motive).toBe("consent_control_located");
  });
});

describe("observación no completa (D1, D3, D4, D7, D9)", () => {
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

  it("mac/tercero: un tercero colgado concluye la etapa con los hosts de las dos cargas, sin afirmar ausencias", () => {
    const first = cleanLoad({ pageLoad: "incomplete", hungThirdPartyHosts: ["cmp.consent-manager.example.net"] });
    const second = cleanLoad({ pageLoad: "incomplete", hungThirdPartyHosts: ["ads.network.example.org", "cmp.consent-manager.example.net"] });

    expect(decideConsentStage(withLoads(first, second))).toEqual({
      status: "indeterminate", motive: "third_party_unresponsive", detail: null,
      unresponsiveThirdParties: ["cmp.consent-manager.example.net", "ads.network.example.org"],
    });
  });

  it("mac/tercero: una carga incompleta sin tercero colgado sigue siendo page_load_incomplete", () => {
    expect(decideConsentStage(withLoads(cleanLoad({ pageLoad: "incomplete" }), cleanLoad())).motive).toBe("page_load_incomplete");
  });

  it("mac/tercero: lo que el propio sitio hace imposible (truncado, fallo) gana al tercero colgado", () => {
    const hung = cleanLoad({ pageLoad: "incomplete", hungThirdPartyHosts: ["ads.network.example.org"] });
    expect(decideConsentStage(withLoads(cleanLoad({ truncation: "tree" }), hung)).motive).toBe("observation_truncated");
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

describe("forma de la decisión", () => {
  it("la decisión es inmutable y solo contiene estado, motivo y detalle", () => {
    const result = decideConsentStage(grumphyaInput());
    expect(Object.isFrozen(result)).toBe(true);
    expect(Object.keys(result).sort()).toEqual(["detail", "motive", "status"]);
  });
});

describe("controles sin contexto (dictamen #14, 14.1)", () => {
  const contextless = (count: number) => withLoads(cleanLoad({ contextlessConsentControls: count }), cleanLoad({ contextlessConsentControls: count }));

  it("un control sin contexto y ningún otro con contexto: indeterminate, nunca no aplica", () => {
    expect(decideConsentStage(contextless(1))).toEqual({
      status: "indeterminate",
      motive: "consent_control_without_context",
      detail: null,
    });
  });

  it("el control sin contexto solo en una de las cargas también es no concluyente", () => {
    const result = decideConsentStage(withLoads(cleanLoad({ contextlessConsentControls: 2 }), cleanLoad()));
    expect(result).toEqual({ status: "indeterminate", motive: "consent_control_without_context", detail: null });
  });

  it("un control con contexto en cualquier carga gana: applicable con consent_control_located", () => {
    const result = decideConsentStage(
      withLoads(cleanLoad({ contextlessConsentControls: 1 }), cleanLoad({ consentControls: ["reject"] })),
    );
    expect(result).toEqual({ status: "applicable", motive: "consent_control_located", detail: null });
  });

  it("las cookies no exentas siguen dando el flujo normal aunque haya un control sin contexto", () => {
    const result = decideConsentStage(
      withLoads(cleanLoad({ contextlessConsentControls: 1, nonExempt: nonExemptWith("analytics") }), cleanLoad({ contextlessConsentControls: 1, nonExempt: nonExemptWith("analytics") })),
    );
    expect(result).toEqual({ status: "applicable", motive: "unexempt_cookies_normal_flow", detail: null });
  });

  it("sin controles sin contexto la decisión no cambia: no aplica si no hay nada más", () => {
    expect(decideConsentStage(contextless(0)).status).toBe("not_applicable");
  });
});
