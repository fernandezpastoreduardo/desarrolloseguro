import { describe, expect, it } from "vitest";
import { nonExemptCookiesBeforeChoiceOf } from "./public-audit-v2-consent-stage-absence-signal.js";
import { decideConsentStage } from "./public-audit-v2-consent-stage.js";
import {
  cleanLoad,
  grumphyaInput,
  nonExemptWith,
  withLoads,
} from "./public-audit-v2-consent-stage-fixtures.js";

describe("señal interna nonExemptCookiesBeforeChoice (spec T5c, «Señal interna»)", () => {
  it("false: dos cargas concordantes sin cookies no exentas", () => {
    expect(nonExemptCookiesBeforeChoiceOf(grumphyaInput())).toBe(false);
  });

  it("false: control de consentimiento sin cookies no exentas (la salida temprana no cambia el valor)", () => {
    const control = cleanLoad({ consentControls: ["accept"] });
    expect(nonExemptCookiesBeforeChoiceOf(withLoads(control, control))).toBe(false);
    expect(decideConsentStage(withLoads(control, control)).motive).toBe("consent_control_located");
  });

  it("true: cookies no exentas reconocidas en ambas cargas concordantes", () => {
    const load = cleanLoad({ nonExempt: nonExemptWith("analytics") });
    expect(nonExemptCookiesBeforeChoiceOf(withLoads(load, load))).toBe(true);
  });

  it("true: cookies no exentas con control de consentimiento presente", () => {
    const load = cleanLoad({ nonExempt: nonExemptWith("advertising"), consentControls: ["reject"] });
    expect(nonExemptCookiesBeforeChoiceOf(withLoads(load, load))).toBe(true);
  });

  it("false: cookie no reconocida (salida tardía), ambas cargas concordantes sin no exentas", () => {
    const keys = [{ declaration: "undeclared" as const }];
    const load = cleanLoad({ unrecognizedKeys: keys });
    expect(nonExemptCookiesBeforeChoiceOf(withLoads(load, load))).toBe(false);
  });

  it("false: política localizada sin leer (salida tardía), sin no exentas", () => {
    const load = cleanLoad();
    expect(nonExemptCookiesBeforeChoiceOf(withLoads(load, load, { cookiePolicy: "located_unread" }))).toBe(false);
  });

  it("null: cargas discordantes en cookies no exentas", () => {
    const withCookies = cleanLoad({ nonExempt: nonExemptWith("social") });
    expect(nonExemptCookiesBeforeChoiceOf(withLoads(withCookies, cleanLoad()))).toBeNull();
  });

  it("null: ubicación no declarada", () => {
    const load = cleanLoad({ nonExempt: nonExemptWith("analytics") });
    expect(nonExemptCookiesBeforeChoiceOf(withLoads(load, load, { captureLocation: "US" as never }))).toBeNull();
  });

  it("null: primera carga con problema de observación", () => {
    const load = cleanLoad({ nonExempt: nonExemptWith("analytics"), cleanProfile: false });
    expect(nonExemptCookiesBeforeChoiceOf(withLoads(load, load))).toBeNull();
  });

  it("null: segunda carga con problema de observación", () => {
    const good = cleanLoad({ nonExempt: nonExemptWith("analytics") });
    const bad = cleanLoad({ nonExempt: nonExemptWith("analytics"), pageLoad: "incomplete" as never });
    expect(nonExemptCookiesBeforeChoiceOf(withLoads(good, bad))).toBeNull();
  });
});
