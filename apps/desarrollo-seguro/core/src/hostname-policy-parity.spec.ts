import { describe, expect, it } from "vitest";
import { normalizePublicAuditHostname } from "./hostname-policy.js";
import { normalizeHostname } from "./scan-policy.js";

// Paridad entre la política V1 legacy (scan-policy.normalizeHostname) y la canónica V2
// (hostname-policy.normalizePublicAuditHostname). Desde H1–H6 y lote B, toda la V2 usa la
// canónica: admisión, job store, lectura, web y el productor de navegación del worker
// (public-audit-browser-navigation-producer-v1.ts). Esta prueba sigue existiendo mientras
// scan-policy exista (V1 y persistence/scan-hostname.ts), para detectar divergencias.
// Las pruebas de paridad NO fijan como deseada la decodificación de «%»: ese caso se
// expresa abajo como regla pendiente, y scan-policy (V1) la sigue decodificando.

type Outcome = { ok: true; value: string } | { ok: false; error: string };

function outcomeOf(normalize: (input: unknown) => string, input: unknown): Outcome {
  try {
    return { ok: true, value: normalize(input) };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}

const CANONICAL_CASES: ReadonlyArray<readonly [input: string, canonical: string]> = [
  ["example.com", "example.com"],
  ["  WWW.Example.COM.  ", "www.example.com"],
  ["example.com.", "example.com"],
  ["bücher.de", "xn--bcher-kva.de"],
  ["example。com", "example.com"],
  [`${"a".repeat(63)}.example.com`, `${"a".repeat(63)}.example.com`],
];

const REJECTED_CASES: unknown[] = [
  "https://example.com",
  "example.com/path",
  "user@example.com",
  "example.com:443",
  "example.com?next=other.example",
  "example.com#fragment",
  "127.0.0.1",
  "127.1",
  "0x7f.1",
  "2130706433",
  "2001:db8::1",
  "example.com..",
  "a..example.com",
  "-bad.example.com",
  "a_b.example.com",
  "exam\u0020ple.com",
  `${"a".repeat(64)}.example.com`,
  null,
  undefined,
  1,
  {},
  [],
  "",
  "   ",
];

// Generador determinista (LCG con semilla fija): el barrido es reproducible.
function seededStrings(seed: number, count: number): string[] {
  const alphabet = [
    "a", "z", "0", "9", "-", "_", ".", " ", "/", ":", "@", "#", "?", "\\",
    "\u00df", "\u0130", "\ufb01", "\u3002", "\u00ad", "\u200b", "\u00fc", "E", "W",
  ];
  let state = seed >>> 0;
  const next = (): number => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 0x100000000;
  };
  const out: string[] = [];
  for (let i = 0; i < count; i += 1) {
    const length = 1 + Math.floor(next() * 12);
    let text = "";
    for (let j = 0; j < length; j += 1) {
      text += alphabet[Math.floor(next() * alphabet.length)];
    }
    out.push(text);
  }
  return out;
}

describe("hostname policy parity: admisión V2 frente a lectura V2", () => {
  it.each(CANONICAL_CASES)("acepta y canonicaliza igual: %s -> %s", (input, canonical) => {
    expect(normalizeHostname(input)).toBe(canonical);
    expect(normalizePublicAuditHostname(input)).toBe(canonical);
  });

  it.each(REJECTED_CASES)("rechaza igual con invalid_hostname: %s", (input) => {
    expect(() => normalizeHostname(input)).toThrow("invalid_hostname");
    expect(() => normalizePublicAuditHostname(input)).toThrow("invalid_hostname");
  });

  // Nombres y sufijos reservados (lista cerrada, H6): la política V2 usa su código propio; V1 no cambia.
  it.each(["localhost", "x.test", "service.local", "example.com.localhost", "x.example", "x.home.arpa"])(
    "reserva %s con hostname_reserved_suffix en V2 y sigue en invalid_hostname en V1",
    (input) => {
      expect(() => normalizePublicAuditHostname(input)).toThrow("hostname_reserved_suffix");
      expect(() => normalizeHostname(input)).toThrow("invalid_hostname");
    },
  );

  it("produce el mismo resultado en un barrido determinista de 4000 cadenas (semilla fija)", () => {
    const divergences: Array<{ input: string; admission: Outcome; read: Outcome }> = [];
    for (const input of seededStrings(0x5eed, 4000)) {
      const admission = outcomeOf(normalizeHostname, input);
      const read = outcomeOf(normalizePublicAuditHostname, input);
      if (JSON.stringify(admission) !== JSON.stringify(read)) {
        divergences.push({ input, admission, read });
      }
    }
    expect(divergences).toEqual([]);
  });

  // Regla nueva (decidida 2026-12-24). PROVISIONAL: pendiente del abogado.
  // Se verifica contra el módulo canónico V2 (hostname-policy). La política V1
  // (scan-policy) no cambia y sigue decodificando «%»: por eso no se compara aquí.
  it("PROVISIONAL: rechaza «ex%41mple.com» con hostname_percent_encoding (no decodifica en silencio)", () => {
    expect(() => normalizePublicAuditHostname("ex%41mple.com")).toThrow("hostname_percent_encoding");
  });

  it("PROVISIONAL: rechaza «example%2Ecom» con hostname_percent_encoding (no decodifica en silencio)", () => {
    expect(() => normalizePublicAuditHostname("example%2Ecom")).toThrow("hostname_percent_encoding");
  });
});
