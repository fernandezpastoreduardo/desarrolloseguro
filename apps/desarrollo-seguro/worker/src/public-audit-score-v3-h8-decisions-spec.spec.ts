import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/*
 * Consistencia de las decisiones H8 (dictámenes 30 y 31) en las specs de puntuación y de seguridad.
 * Son comprobaciones de texto sobre la especificación: fijan que el tope de redirección queda retirado,
 * que los literales TLS y DNS son los del dictamen 31 y que la fórmula de crédito parcial y el número de
 * controles de seguridad figuran como propuesta pendiente del abogado.
 */
const SCORING_PATH = new URL(
  "../../../../agentic-guidelines/desarrollo-seguro/public-audit-v2-scoring-dimensions.md",
  import.meta.url,
);
const SECURITY_PATH = new URL(
  "../../../../agentic-guidelines/desarrollo-seguro/public-audit-v2-security-dimension.md",
  import.meta.url,
);

const scoring = readFileSync(SCORING_PATH, "utf8");
const security = readFileSync(SECURITY_PATH, "utf8");

const TLS_LITERAL =
  "La evaluación global está limitada a un máximo de 50 sobre 100 porque el certificado TLS del host examinado no pudo validarse correctamente durante la conexión observada.";
const DNS_LITERAL =
  "No se pudo resolver el nombre del servidor durante la observación. La comprobación no permite determinar si el sitio estaba disponible desde otra red.";

function linesMatching(text: string, pattern: RegExp): string[] {
  return text.split(/\r?\n/).filter((line) => pattern.test(line));
}

describe("decisiones H8: tope de redirección retirado", () => {
  it("la spec de puntuación registra el retiro del tope de redirección HTTP→HTTPS por el dictamen 31 §3", () => {
    expect(scoring).toMatch(/Tope de redirección HTTP→HTTPS retirado/);
    expect(scoring).toMatch(/dictamen 31 §3/);
  });

  it("la spec de puntuación no deja abierta la pregunta J3 como tope pendiente", () => {
    expect(scoring).not.toMatch(/\*\*J3 \(tope de redirección HTTP→HTTPS\)\.\*\* Sin tope aprobado/);
    expect(scoring).not.toMatch(/queda pendiente \(pregunta J3\)/);
  });

  it("la fila de redirección de la spec de seguridad no conserva el tope de 50 ni la pregunta J3", () => {
    const rows = linesMatching(security, /^\| Sin redirección a HTTPS \|/);
    expect(rows.length).toBeGreaterThan(0);
    for (const row of rows) {
      expect(row).not.toMatch(/Sin tope aprobado|pregunta J3|Pregunta J3/);
    }
    const penaltyRows = linesMatching(security, /^\| Sin redirección a HTTPS \(variante/);
    for (const row of penaltyRows) {
      expect(row).not.toMatch(/pregunta J3/);
    }
  });
});

describe("decisiones H8: literales del dictamen 31", () => {
  it("el tope TLS usa el literal del dictamen 31 completo", () => {
    expect(scoring).toContain(TLS_LITERAL);
  });

  it("la composición del tope TLS ya no figura como duda abierta", () => {
    expect(scoring).not.toMatch(/Esta composición se anota como duda/);
    expect(scoring).not.toMatch(/\*\*J-doc-1 \(composición del tope TLS\)\.\*\* Se compone/);
  });

  it("el literal DNS del dictamen 31 prevalece sobre el dictamen 26-27-28 §27.6", () => {
    expect(scoring).toContain(DNS_LITERAL);
    expect(scoring).toMatch(/prevalece sobre el dictamen 26-27-28 §27\.6/);
  });
});

describe("dictámenes 33 y C.bis: rúbrica aprobada", () => {
  it("la fórmula de crédito parcial figura como aprobada por el dictamen 33, sin «propuesta pendiente»", () => {
    expect(security).toMatch(/Fórmula aprobada por el dictamen 33/);
    expect(scoring).not.toMatch(/propuesta pendiente del abogado[^\n]*fórmula/i);
    expect(security).not.toMatch(/propuesta pendiente del abogado[^\n]*fórmula/i);
  });

  it("ninguna spec presenta la rúbrica como aprobada solo en principio", () => {
    expect(scoring).not.toMatch(/aprobad[ao]s? en principio/i);
    expect(security).not.toMatch(/aprobad[ao]s? en principio/i);
  });

  it("los seis controles de seguridad figuran como congelados por el dictamen 33", () => {
    const sixControlLines = linesMatching(security, /Seis controles obligatorios/);
    expect(sixControlLines.length).toBeGreaterThan(0);
    for (const line of sixControlLines) {
      expect(line).toMatch(/dictamen 33/);
      expect(line).not.toMatch(/propuesta pendiente/i);
    }
  });

  it("HSTS tiene control propio C4 y no figura en C5, que son cuatro cabeceras", () => {
    const c5 = linesMatching(security, /^\| C5 /);
    expect(c5.length).toBeGreaterThan(0);
    for (const line of c5) {
      expect(line).toMatch(/Cuatro cabeceras/);
      expect(line).not.toMatch(/Cabeceras de seguridad[^|]*HSTS/);
    }
    const c5Evidence = linesMatching(security, /^\| C5 \| Cabeceras de seguridad/);
    expect(c5Evidence.length).toBe(1);
    expect(c5Evidence[0]).toMatch(/Cuatro cabeceras de la respuesta HTTPS final, una a una: CSP, X-Content-Type-Options/);
  });

  it("CSP ausente es leve, 5, con el texto de clasificación del dictamen C.bis", () => {
    expect(security).toContain("Deficiencia técnica leve: no se observó una política CSP aplicable en la respuesta examinada.");
    const csp = linesMatching(security, /^\| Cabecera CSP ausente/);
    expect(csp.length).toBe(1);
    expect(csp[0]).toMatch(/\| leve \| 5 \|/);
    expect(csp[0]).not.toMatch(/moderada/i);
  });

  it("la spec de seguridad incluye el Anexo A con los controles C1 a C6", () => {
    expect(security).toMatch(/^## Anexo A\b/m);
    for (const control of ["C1", "C2", "C3", "C4", "C5", "C6"]) {
      expect(linesMatching(security, new RegExp(`^\\| ${control} \\|`)).length, control).toBe(1);
    }
  });
});
