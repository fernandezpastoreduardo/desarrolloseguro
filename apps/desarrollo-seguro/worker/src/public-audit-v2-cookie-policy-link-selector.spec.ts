import { describe, expect, it } from "vitest";
import {
  selectCookiePolicyLink,
  type PolicyPageLink,
} from "./public-audit-v2-cookie-policy-link-selector.js";
import type { RecognizedCmp } from "./public-audit-v2-cookie-policy-cmp-registry.js";

const SITE = "tienda.example.es";
const CMP: RecognizedCmp = { id: "cmp-demo", hostname: "cmp.example", source: "prueba", verifiedOn: "2026-12-21" };
const CMP_LIST = [CMP];

function link(href: string, text: string, location: PolicyPageLink["location"] = "other"): PolicyPageLink {
  return { href, text, location };
}

describe("selector de enlaces a la política de cookies", () => {
  it("devuelve none cuando no hay ningún candidato", () => {
    const selection = selectCookiePolicyLink({
      siteHostname: SITE,
      recognizedCmps: CMP_LIST,
      links: [link("https://tienda.example.es/aviso-legal", "Aviso legal", "footer")],
    });
    expect(selection).toEqual({ status: "none" });
  });

  it("prioriza la declaración del CMP reconocido (prioridad 1) sobre un enlace de aviso", () => {
    const selection = selectCookiePolicyLink({
      siteHostname: SITE,
      recognizedCmps: CMP_LIST,
      links: [
        link("https://tienda.example.es/configurar-cookies", "Cookies", "notice"),
        link("https://cmp.example/declaracion/cookies", "Declaración de cookies", "other"),
      ],
    });
    expect(selection).toMatchObject({
      status: "selected",
      url: "https://cmp.example/declaracion/cookies",
      priority: 1,
      tieBreak: false,
      otherCandidatesCount: 1,
    });
  });

  it("prioriza un enlace con cookies en aviso o pie (prioridad 2) sobre otro del mismo sitio", () => {
    const selection = selectCookiePolicyLink({
      siteHostname: SITE,
      recognizedCmps: CMP_LIST,
      links: [
        link("https://tienda.example.es/ayuda/cookies", "Ayuda", "other"),
        link("https://tienda.example.es/pie/cookies", "Política de cookies", "footer"),
      ],
    });
    expect(selection).toMatchObject({ status: "selected", url: "https://tienda.example.es/pie/cookies", priority: 2 });
  });

  it("acepta cookies en aviso o en pie como prioridad 2 y cualquier otro candidato como 3", () => {
    const fromNotice = selectCookiePolicyLink({
      siteHostname: SITE,
      recognizedCmps: CMP_LIST,
      links: [link("https://tienda.example.es/c", "Cookies", "notice")],
    });
    expect(fromNotice).toMatchObject({ priority: 2 });

    const fromOther = selectCookiePolicyLink({
      siteHostname: SITE,
      recognizedCmps: CMP_LIST,
      links: [link("https://tienda.example.es/politica-cookies", "Información", "other")],
    });
    expect(fromOther).toMatchObject({ priority: 3, url: "https://tienda.example.es/politica-cookies" });
  });

  it("reconoce «cookies» en el texto sin distinguir mayúsculas y en la ruta", () => {
    const selection = selectCookiePolicyLink({
      siteHostname: SITE,
      recognizedCmps: CMP_LIST,
      links: [link("https://tienda.example.es/info", "Política de COOKIES", "footer")],
    });
    expect(selection).toMatchObject({ status: "selected", url: "https://tienda.example.es/info", priority: 2 });
  });

  it("ignora enlaces a otros dominios que no son el CMP oficial", () => {
    const selection = selectCookiePolicyLink({
      siteHostname: SITE,
      recognizedCmps: CMP_LIST,
      links: [link("https://terceros.example/cookies", "Cookies", "notice")],
    });
    expect(selection).toEqual({ status: "none" });
  });

  it("ignora subdominios del sitio y dominios que solo comparten sufijo", () => {
    const selection = selectCookiePolicyLink({
      siteHostname: SITE,
      recognizedCmps: CMP_LIST,
      links: [
        link("https://blog.tienda.example.es/cookies", "Cookies", "footer"),
        link("https://xtienda.example.es/cookies", "Cookies", "footer"),
      ],
    });
    expect(selection).toEqual({ status: "none" });
  });

  it("ignora enlaces sin «cookies» en texto ni ruta y enlaces que no son HTTPS", () => {
    const selection = selectCookiePolicyLink({
      siteHostname: SITE,
      recognizedCmps: CMP_LIST,
      links: [
        link("https://tienda.example.es/aviso-legal", "Aviso legal", "footer"),
        link("http://tienda.example.es/cookies", "Cookies", "footer"),
        link("no es una url", "Cookies", "footer"),
      ],
    });
    expect(selection).toEqual({ status: "none" });
  });

  it("en empate gana el primero del documento y anota los otros candidatos", () => {
    const selection = selectCookiePolicyLink({
      siteHostname: SITE,
      recognizedCmps: CMP_LIST,
      links: [
        link("https://tienda.example.es/cookies-a", "Cookies A", "footer"),
        link("https://tienda.example.es/cookies-b", "Cookies B", "notice"),
        link("https://tienda.example.es/cookies-c", "Cookies C", "other"),
      ],
    });
    expect(selection).toEqual({
      status: "selected",
      url: "https://tienda.example.es/cookies-a",
      priority: 2,
      tieBreak: true,
      otherCandidatesCount: 2,
    });
  });

  it("cuenta como otros candidatos también los de menor prioridad", () => {
    const selection = selectCookiePolicyLink({
      siteHostname: SITE,
      recognizedCmps: CMP_LIST,
      links: [
        link("https://tienda.example.es/otro-cookies", "Cookies", "other"),
        link("https://tienda.example.es/pie-cookies", "Cookies", "footer"),
      ],
    });
    expect(selection).toMatchObject({
      url: "https://tienda.example.es/pie-cookies",
      priority: 2,
      tieBreak: false,
      otherCandidatesCount: 1,
    });
  });

  it("no aplica el empate a candidatos de prioridades distintas", () => {
    const selection = selectCookiePolicyLink({
      siteHostname: SITE,
      recognizedCmps: CMP_LIST,
      links: [
        link("https://cmp.example/cookies-1", "Cookies", "footer"),
        link("https://cmp.example/cookies-2", "Cookies", "footer"),
      ],
    });
    expect(selection).toMatchObject({ priority: 1, tieBreak: true, otherCandidatesCount: 1 });
  });

  it("sin CMP reconocidos no admite enlaces de CMP", () => {
    const selection = selectCookiePolicyLink({
      siteHostname: SITE,
      recognizedCmps: [],
      links: [link("https://cmp.example/cookies", "Cookies", "notice")],
    });
    expect(selection).toEqual({ status: "none" });
  });
});
