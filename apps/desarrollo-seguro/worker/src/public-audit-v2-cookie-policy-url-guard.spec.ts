import { describe, expect, it } from "vitest";
import {
  checkPolicyUrl,
  hostnameOfOfficialUrl,
} from "./public-audit-v2-cookie-policy-url-guard.js";

const ALLOWED = new Set(["example.es", "cmp.example"]);

describe("validación de URL de la política de cookies", () => {
  it("acepta HTTPS en un host permitido", () => {
    const decision = checkPolicyUrl("https://example.es/politica-cookies", ALLOWED);
    expect(decision.ok).toBe(true);
  });

  it("resuelve rutas relativas contra la base y acepta el host CMP permitido", () => {
    const cmp = checkPolicyUrl("/cookies", ALLOWED, "https://cmp.example/declaracion/");
    expect(cmp.ok && cmp.url.href).toBe("https://cmp.example/cookies");
    const sameSite = checkPolicyUrl("/cookies", ALLOWED, "https://example.es/inicio");
    expect(sameSite.ok && sameSite.url.href).toBe("https://example.es/cookies");
  });

  it("rechaza esquemas distintos de HTTPS", () => {
    expect(checkPolicyUrl("http://example.es/cookies", ALLOWED)).toEqual({ ok: false, rejection: "scheme" });
  });

  it("rechaza credenciales embebidas", () => {
    expect(checkPolicyUrl("https://user:pw@example.es/", ALLOWED)).toEqual({ ok: false, rejection: "credentials" });
  });

  it("rechaza puertos distintos del 443 por defecto", () => {
    expect(checkPolicyUrl("https://example.es:8443/", ALLOWED)).toEqual({ ok: false, rejection: "port" });
  });

  it("acepta el puerto 443 explícito porque coincide con el predeterminado", () => {
    expect(checkPolicyUrl("https://example.es:443/cookies", ALLOWED).ok).toBe(true);
  });

  it.each([
    "https://127.0.0.1/",
    "https://169.254.169.254/latest/meta-data/",
    "https://10.0.0.5/",
    "https://0x7f000001/",
    "https://[::1]/",
    "https://[fd00::1]/",
    "https://localhost/",
    "https://api.localhost/",
    "https://metadata.google.internal/",
    "https://intranet/",
    "https://servicio.internal/",
    "https://router.lan/",
  ])("rechaza el destino interno %s", (url) => {
    expect(checkPolicyUrl(url, new Set(["127.0.0.1", "localhost", "example.es"]))).toEqual({
      ok: false,
      rejection: "private_address",
    });
  });

  it("rechaza hosts fuera de la lista permitida", () => {
    expect(checkPolicyUrl("https://otro-sitio.example/cookies", ALLOWED)).toEqual({
      ok: false,
      rejection: "domain",
    });
  });

  it("rechaza subdominios que no están en la lista", () => {
    expect(checkPolicyUrl("https://tienda.example.es/cookies", ALLOWED)).toEqual({
      ok: false,
      rejection: "domain",
    });
  });

  it("rechaza texto que no es URL", () => {
    expect(checkPolicyUrl("no es una url", ALLOWED)).toEqual({ ok: false, rejection: "invalid" });
  });

  it("obtiene el host de una URL oficial de CMP y rechaza una que no sea HTTPS", () => {
    expect(hostnameOfOfficialUrl("https://Cmp.Example/declaracion")).toBe("cmp.example");
    expect(() => hostnameOfOfficialUrl("http://cmp.example/")).toThrow("HTTPS");
  });
});
