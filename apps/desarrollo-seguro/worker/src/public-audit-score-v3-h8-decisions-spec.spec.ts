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

describe("decisiones H8: fórmula y número de controles como propuesta pendiente", () => {
  it("la fórmula de crédito parcial se marca como propuesta pendiente del abogado, no como aprobada", () => {
    expect(scoring).not.toMatch(/Fórmula aprobada por el dictamen 31/);
    expect(scoring).toMatch(/Propuesta pendiente del abogado[^\n]*fórmula/i);
  });

  it("ninguna spec afirma que la fórmula está aprobada", () => {
    expect(scoring).not.toMatch(/fórmula (está )?aprobada/i);
    expect(security).not.toMatch(/fórmula (está )?aprobada/i);
    expect(security).not.toMatch(/Crédito parcial \(dictamen 31;/);
  });

  it("el número de controles de seguridad (seis) se marca como propuesta pendiente del abogado", () => {
    const sixControlLines = linesMatching(security, /Seis controles obligatorios/);
    expect(sixControlLines.length).toBeGreaterThan(0);
    for (const line of sixControlLines) {
      expect(line).toMatch(/propuesta pendiente del abogado/i);
    }
    const sixControlScoring = linesMatching(scoring, /Seis controles obligatorios/);
    expect(sixControlScoring.length).toBeGreaterThan(0);
    for (const line of sixControlScoring) {
      expect(line).toMatch(/propuesta pendiente del abogado/i);
    }
  });
});
