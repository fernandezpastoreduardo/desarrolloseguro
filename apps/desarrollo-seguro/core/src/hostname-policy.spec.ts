import { describe, expect, it } from "vitest";
import { HOSTNAME_RESERVED_SUFFIX_MESSAGE, normalizePublicAuditHostname } from "./hostname-policy.js";
import { normalizeHostname } from "./scan-policy.js";

const VALID_HOSTNAMES = [
  "  WWW.Example.COM.  ",
  "mañana.es",
  `${"a".repeat(63)}.example.com`,
];

const INVALID_HOSTNAMES: unknown[] = [
  "https://example.com",
  "example.com/path",
  "user@example.com",
  "example.com:443",
  "127.0.0.1",
  "127.1",
  "0x7f.1",
  "2130706433",
  "2001:db8::1",
  "example.com?next=other.example",
  "example.com#fragment",
  "example.com..",
  "a..example.com",
  "-label.example.com",
  "label-.example.com",
  "under_score.example.com",
  `${"a".repeat(64)}.example.com`,
  `${"a".repeat(250)}.com`,
  null,
  undefined,
  1,
  {},
  [],
  "",
  "   ",
];

// Sufijos y nombres reservados (lista cerrada de hostname-policy.ts, especificación H6). Código propio en V2;
// la política V1 (scan-policy) no cambia y sigue devolviendo invalid_hostname.
const RESERVED_HOSTNAMES: unknown[] = [
  "localhost",
  "LOCALHOST.",
  "example.com.localhost",
  "service.local",
  "printer.local",
  "app.internal",
  "x.test",
  "example.invalid",
  "example.example",
  "hidden.onion",
  "router.home.arpa",
  // Dictamen 34 (prevalece, norma 32): el apex «home.arpa» también se rechaza, en cualquier mayúscula y con punto final.
  "home.arpa",
  "HOME.ARPA.",
  // Decisión del desarrollador (H-1, 2026-12-24): sufijos privados añadidos a la lista cerrada.
  "printer.lan",
  "nas.home",
  "srv.corp",
  "wiki.intranet",
  "nas.localdomain",
  // Casos límite: subdominios, mayúsculas y punto final.
  "a.b.office.lan",
  "PRINTER.LAN",
  "Printer.Lan.",
  "NAS.HOME.",
  "deep.sub.domain.corp",
];

// Dictamen 34 (2026-12-24): texto visible literal que sustituye al del dictamen 29 en V2.
const DICTAMEN_34_MESSAGE =
  "Este nombre pertenece a un espacio reservado, especial o destinado a redes internas y no puede utilizarse para una auditoría pública.";

// Mínimo exigido por el dictamen 29: localhost, .localhost, .test, .invalid y .example.
const REQUIRED_RESERVED_SAMPLES = ["localhost", "x.localhost", "tienda.test", "x.invalid", "tienda.example"];

// Etiquetas que solo se parecen a un sufijo reservado: deben seguir aceptándose.
const RESERVED_LOOKALIKES = [
  "local.example.com",
  "testsite.com",
  "notlocalhost.com",
  "invalid-site.org",
  "example.net",
  // H-1: la palabra como etiqueta intermedia de un dominio legítimo no es sufijo reservado.
  "home.example.com",
  "intranet.example.com",
  "corp.example.com",
  "lan.example.com",
  "localdomain.example.net",
  "homeoffice.example.com",
  "mylan.com",
  "corporate.com",
  "localdomain.com",
  // .arpa no está reservado (solo home.arpa, ya listado).
  "1.0.0.10.in-addr.arpa",
];

describe("texto visible de nombres reservados (dictamen 34)", () => {
  it("usa el texto literal aprobado por el abogado", () => {
    expect(HOSTNAME_RESERVED_SUFFIX_MESSAGE).toBe(DICTAMEN_34_MESSAGE);
  });
});

describe("public audit hostname policy parity", () => {
  it.each(REQUIRED_RESERVED_SAMPLES)("rechaza el mínimo reservado del dictamen 29 con hostname_reserved_suffix: %s", (hostname) => {
    expect(() => normalizePublicAuditHostname(hostname)).toThrow("hostname_reserved_suffix");
  });

  it.each(RESERVED_HOSTNAMES)("rechaza el nombre o sufijo reservado con hostname_reserved_suffix (V2): %s", (hostname) => {
    expect(() => normalizePublicAuditHostname(hostname)).toThrow("hostname_reserved_suffix");
    expect(() => normalizeHostname(hostname)).toThrow("invalid_hostname");
  });

  it.each(RESERVED_LOOKALIKES)("no confunde una etiqueta parecida con un sufijo reservado: %s", (hostname) => {
    expect(normalizePublicAuditHostname(hostname)).toBe(hostname);
  });

  it.each(VALID_HOSTNAMES)("canonicalizes public hostnames like the shared policy: %s", (hostname) => {
    expect(normalizePublicAuditHostname(hostname)).toBe(normalizeHostname(hostname));
  });

  it.each(INVALID_HOSTNAMES)("rejects invalid input like the shared policy: %s", (hostname) => {
    expect(() => normalizePublicAuditHostname(hostname)).toThrow("invalid_hostname");
    expect(() => normalizeHostname(hostname)).toThrow("invalid_hostname");
  });

  it.each(["127.000.0.1", "999.999.999.999"])(
    "rejects ambiguous numeric host input without changing the shared hostname policy: %s",
    (hostname) => {
      expect(() => normalizePublicAuditHostname(hostname)).toThrow("invalid_hostname");
    },
  );
});
