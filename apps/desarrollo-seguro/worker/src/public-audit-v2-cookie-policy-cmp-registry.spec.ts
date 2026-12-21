import { describe, expect, it } from "vitest";
import { RECOGNIZED_COOKIE_POLICY_CMPS } from "./public-audit-v2-cookie-policy-cmp-registry.js";

describe("lista cerrada de CMP reconocidos", () => {
  it("contiene exactamente Cookiebot e Iubenda con sus dominios oficiales", () => {
    expect(RECOGNIZED_COOKIE_POLICY_CMPS.map((cmp) => [cmp.id, cmp.hostname])).toEqual([
      ["cookiebot", "consent.cookiebot.com"],
      ["iubenda", "www.iubenda.com"],
    ]);
  });

  it("cada entrada indica fuente y fecha de aprobación en formato AAAA-MM-DD", () => {
    for (const cmp of RECOGNIZED_COOKIE_POLICY_CMPS) {
      expect(cmp.source.length).toBeGreaterThan(0);
      expect(cmp.verifiedOn).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
  });

  it("los dominios son nombres de host en minúsculas sin esquema ni ruta", () => {
    for (const cmp of RECOGNIZED_COOKIE_POLICY_CMPS) {
      expect(cmp.hostname).toBe(cmp.hostname.toLowerCase());
      expect(cmp.hostname).not.toMatch(/[/:]/);
    }
  });
});
