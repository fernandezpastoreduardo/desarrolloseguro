import { describe, expect, it } from "vitest";
import { selectCookiePolicyLink, type PolicyPageLink } from "./public-audit-v2-cookie-policy-link-selector.js";
import { readPassiveCookiePolicy } from "./public-audit-v2-cookie-policy-passive-read.js";
import { consentStageCookiePolicyOf } from "./public-audit-v2-consent-stage-cookie-policy.js";
import { publishConsentStage } from "./public-audit-v2-consent-stage-publication.js";
import { publicationInputOf } from "./public-audit-v2-consent-stage-publication-fixtures.js";
import { cleanObservedLoad, cookie, FIXTURE_SITE, observedBrowser } from "./public-audit-v2-consent-stage-observation-fixtures.js";
import { INTEGRATED_TRACKER_COOKIE_RECOGNIZER } from "./privacy-tracker-catalog.js";
import { readCookiePolicy } from "./public-audit-v2-cookie-policy-reader.js";

const SITE = "tienda.example.es";
const link = (path: string, text: string, location: PolicyPageLink["location"]): PolicyPageLink =>
  ({ href: `https://${SITE}${path}`, text, location });
const select = (links: PolicyPageLink[]) => selectCookiePolicyLink({ siteHostname: SITE, recognizedCmps: [], links });

describe("CLAVES: enlace a lo que explica el sitio", () => {
  it("sigue el enlace de privacidad del aviso aunque no diga «cookies»", () => {
    expect(select([
      link("/aviso-legal", "Aviso legal", "footer"),
      link("/politica-de-privacidad", "Leer la política de privacidad", "notice"),
    ])).toMatchObject({ status: "selected", url: `https://${SITE}/politica-de-privacidad`, priority: 2, privacyLink: true });
  });

  it("un enlace de cookies gana siempre al de privacidad", () => {
    expect(select([link("/privacidad", "Privacidad", "notice"), link("/ayuda/cookies", "Ayuda", "other")]))
      .toMatchObject({ url: `https://${SITE}/ayuda/cookies` });
  });

  it("no sigue la privacidad de otro sitio", () => {
    expect(select([{ href: "https://otro.example/privacy", text: "Privacy", location: "footer" }])).toEqual({ status: "none" });
  });
});

const dependencies = (html: string) => ({
  http: { get: async () => ({
    kind: "response" as const, status: 200, contentType: "text/html", location: undefined, body: html, exceededLimit: false,
  }) },
});

describe("CLAVES: lo que declara el sitio", () => {
  const table = (category: string, name = "zz_probe") =>
    `<h2>Cookies</h2><table><tr><th>Nombre</th><th>Finalidad</th></tr><tr><td>${name}</td><td>${category}</td></tr></table>`;

  it.each([["Técnicas", "technical"], ["Estrictamente necesarias", "technical"], ["Preferencias", "preferences"]])(
    "lee la categoría %s como declaración no verificada", (label, purpose) => {
      const reading = readCookiePolicy(table(label));
      expect(reading).toMatchObject({ status: "read", declarations: [], statedPurposes: [{ name: "zz_probe", purpose }] });
      expect(select([link("/cookies", "Cookies", "footer")])).not.toHaveProperty("privacyLink");
    });

  const publish = (html: string, name: string) => {
    const reading = readCookiePolicy(html);
    if (reading.status !== "read") throw new Error("no leída");
    const policy = consentStageCookiePolicyOf({ ...reading, source: { priority: 2, cmpId: null, tieBreak: false, otherCandidatesCount: 0 } });
    const load = cleanObservedLoad({ browser: observedBrowser({ cookies: [cookie(name, FIXTURE_SITE)] }) });
    return publishConsentStage(publicationInputOf({ loads: [load, load], cookiePolicy: policy }),
      INTEGRATED_TRACKER_COOKIE_RECOGNIZER).consentStage;
  };

  it("técnica según el sitio: no exime, se atribuye", () => {
    expect(publish(table("Técnicas"), "zz_probe")).toEqual({
      status: "indeterminate", motive: "unrecognized_declared_technical", notes: ["site_declares_technical"],
    });
  });

  it("de preferencias según el sitio: sigue como no declarada y se atribuye", () => {
    expect(publish(table("Preferencias"), "zz_probe")).toEqual({
      status: "indeterminate", motive: "unrecognized_undeclared", notes: ["site_declares_preferences"],
    });
  });

  it("si contradice lo observado, se dice y manda lo observado", () => {
    expect(publish(table("Necesarias", "_ga"), "_ga")).toMatchObject({
      status: "applicable", notes: ["site_technical_contradicts_catalog"],
    });
  });
});

describe("CLAVES: una privacidad que no habla de cookies no es información sobre cookies", () => {
  const read = (html: string) => readPassiveCookiePolicy(
    { siteHostname: SITE, links: [link("/privacidad", "Privacidad", "footer")] }, dependencies(html), { enabled: true });

  it("sin mención de cookies ni de almacenamiento queda como no localizada", async () => {
    expect(await read(`<p>${"Tratamos tus datos para responder a tu consulta. ".repeat(8)}</p>`))
      .toEqual({ status: "not_read", reason: "not_found" });
  });

  it("con mención de cookies se lee", async () => {
    expect((await read(`<p>${"Usamos cookies propias para recordar tu elección. ".repeat(8)}</p>`)).status).toBe("read");
  });
});
