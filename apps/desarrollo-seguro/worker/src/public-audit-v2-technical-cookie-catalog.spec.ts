import { describe, expect, it } from "vitest";
import { readConsentStageKeys } from "./public-audit-v2-consent-stage-key-reading.js";
import { cookie, FIXTURE_SITE, observedBrowser } from "./public-audit-v2-consent-stage-observation-fixtures.js";
import { INTEGRATED_TRACKER_COOKIE_RECOGNIZER } from "./privacy-tracker-catalog.js";
import type { PublicAuditV2BrowserCookie, PublicAuditV2BrowserWebStorageEntry } from "./public-audit-v2-browser-observation-types.js";

const read = (cookies: PublicAuditV2BrowserCookie[], webStorage: PublicAuditV2BrowserWebStorageEntry[] = []) =>
  readConsentStageKeys(observedBrowser({ cookies, webStorage }), { state: "disabled" }, INTEGRATED_TRACKER_COOKIE_RECOGNIZER);
const own = (name: string, extra: Partial<PublicAuditV2BrowserCookie> = {}): PublicAuditV2BrowserCookie =>
  ({ ...cookie(name, FIXTURE_SITE), httpOnly: false, session: false, ...extra });
const unrecognized = (cookies: PublicAuditV2BrowserCookie[], webStorage: PublicAuditV2BrowserWebStorageEntry[] = []) =>
  read(cookies, webStorage).unrecognizedKeys.length;
const hex = "0123456789abcdef0123456789abcdef";

describe("CLAVES: catálogo técnico con fuente oficial", () => {
  it.each([
    "XSRF-TOKEN", "laravel_session", "PHPSESSID", "JSESSIONID", "csrftoken",
    ".AspNetCore.Session", ".AspNetCore.Antiforgery.9TtSrW0hzOs", ".AspNetCore.Identity.Application",
    "wordpress_test_cookie", "wp_woocommerce_session_abc", "woocommerce_cart_hash", "woocommerce_items_in_cart",
    `PrestaShop-${hex}`, "X-Magento-Vary", "private_content_version", "mage-messages", "_shopify_essential",
    "AWSALB", "AWSALBCORS", "__cf_bm", "cf_clearance", "_GRECAPTCHA",
    "CookieConsent", "OptanonConsent", "didomi_token", "euconsent-v2", "cmplz_banner-status", "cookieyes-consent",
    "cookielawinfo-checkbox-necessary", "cookie_notice_accepted", "borlabs-cookie", "moove_gdpr_popup",
  ])("%s del propio sitio deja de ser «sin catalogar»", (name) => {
    expect(unrecognized([own(name)])).toBe(0);
  });

  it.each([
    ["sessionid", { httpOnly: true }], ["_miapp_session", { httpOnly: true }], [`SSESS${hex}`, { httpOnly: true }],
    ["SESSION", { session: true }],
  ] as const)("nombre genérico %s solo con HttpOnly o de sesión", (name, guard) => {
    expect(unrecognized([own(name, guard)])).toBe(0);
    expect(unrecognized([own(name)])).toBe(1);
  });

  it.each([["cart", "_shopify_essential"], ["form_key", "mage-messages"]])(
    "%s solo con otra clave de su plataforma", (name, marker) => {
      expect(unrecognized([own(name)])).toBe(1);
      expect(unrecognized([own(name), own(marker)])).toBe(0);
    });

  it("claves de almacenamiento documentadas", () => {
    const entry = (keyName: string): PublicAuditV2BrowserWebStorageEntry =>
      ({ storageKind: "local_storage", keyName, hostname: FIXTURE_SITE });
    expect(unrecognized([], ["uc_settings", "didomi_token", "_grecaptcha", "mage-cache-storage"].map(entry))).toBe(0);
  });

  it("_GRECAPTCHA en google.com es del proveedor; __cf_bm en un dominio ajeno sigue sin catalogar", () => {
    expect(unrecognized([cookie("_GRECAPTCHA", "www.google.com")])).toBe(0);
    expect(unrecognized([cookie("__cf_bm", "tercero.test")])).toBe(1);
  });

  it.each(["ServerID", "SERVERID", "SESSabc", "sessionid_tracking", "theme", `_session_${hex}`])(
    "%s no se reconoce por el nombre", (name) => {
      expect(unrecognized([own(name, { session: true, httpOnly: true })])).toBe(1);
    });

  it.each(["_ga", "_ga_ABC123", "_gid", "_fbp", "_fbc", "_clck", "_clsk", "IDE", "_gcl_au", "_ttp", "_pk_id.1.abcd",
    "_hjSessionUser_1", "li_gc", "_shopify_y", "_uetsid"])(
    "el rastreador %s nunca queda como técnico, ni HttpOnly ni de sesión", (name) => {
      for (const domain of [FIXTURE_SITE, "tercero.test", "doubleclick.net"]) {
        const reading = read([{ ...cookie(name, domain), httpOnly: true, session: true }, own("_shopify_essential"), own("mage-messages")]);
        expect(reading.nonExempt.total + reading.unrecognizedKeys.length).toBeGreaterThan(0);
      }
    });
});
