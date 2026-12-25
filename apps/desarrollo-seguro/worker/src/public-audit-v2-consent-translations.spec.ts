import { describe, expect, it } from "vitest";
import {
  PUBLIC_AUDIT_V2_ACCEPT_CONTROL_NAMES,
  PUBLIC_AUDIT_V2_CONFIGURE_CONTROL_NAMES,
  PUBLIC_AUDIT_V2_SAVE_PREFERENCES_CONTROL_NAMES,
} from "./public-audit-v2-consent-control-vocabulary.js";
import { locatePublicAuditV2RejectControl, normalizePublicAuditV2ControlName } from "./public-audit-v2-consent-reject-locator.js";
import { PUBLIC_AUDIT_V2_REJECT_CONTROL_NAMES } from "./public-audit-v2-consent-reject-vocabulary.js";

const normalized = (names: readonly string[]): string[] => names.map(normalizePublicAuditV2ControlName);

describe("vocabulario de botones traducido", () => {
  it.each(["Rebutja-ho tot", "Rebutjar les galetes", "Rexeitar todo", "Dena ukatu", "Guztiak baztertu", "Só as necesarias",
    "Només les necessàries", "Reject non-essential cookies", "Tout refuser", "Rejeitar opcionais"])("lee «%s» como rechazo", (text) => {
    expect(locatePublicAuditV2RejectControl([{ role: "button", text }])).toMatchObject({ status: "found" });
  });

  it("ninguna expresión de rechazo coincide con una de aceptar, configurar o guardar", () => {
    const reject = new Set(normalized(PUBLIC_AUDIT_V2_REJECT_CONTROL_NAMES));
    const others = normalized([
      ...PUBLIC_AUDIT_V2_ACCEPT_CONTROL_NAMES,
      ...PUBLIC_AUDIT_V2_CONFIGURE_CONTROL_NAMES,
      ...PUBLIC_AUDIT_V2_SAVE_PREFERENCES_CONTROL_NAMES,
    ]);
    expect(others.filter((name) => reject.has(name))).toEqual([]);
  });
});
