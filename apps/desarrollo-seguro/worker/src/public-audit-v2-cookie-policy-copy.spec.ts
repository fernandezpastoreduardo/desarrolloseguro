import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { COOKIE_CATEGORY_LABELS } from "./public-audit-v2-cookie-policy-copy-labels.js";
import type { CookiePolicyCopyRequest, CookiePolicyCopyText } from "./public-audit-v2-cookie-policy-copy-types.js";
import { COOKIE_POLICY_COPY_TEXTS, type CookiePolicyCopyTextId } from "./public-audit-v2-cookie-policy-copy-texts.js";
import { cookiePolicyCopyFor } from "./public-audit-v2-cookie-policy-copy.js";

const DICTAMEN_11 = "../../../../agentic-guidelines/desarrollo-seguro/legal-dictamen-cookie-policy-not-applicable.md";
const DICTAMEN_12 = "../../../../agentic-guidelines/desarrollo-seguro/legal-dictamen-cookies-unrecognized-and-evidence.md";

/** Líneas del dictamen sin marcas de cita (`>`) ni negritas, sin líneas vacías, en orden de aparición. */
function dictamenLines(relativePath: string): string[] {
  return readFileSync(new URL(relativePath, import.meta.url), "utf8")
    .split("\n")
    .map((line) => line.replace(/^>\s?/u, "").replace(/\*\*/gu, "").trim())
    .filter((line) => line.length > 0);
}

/** `true` si `sequence` aparece como bloque contiguo de líneas. */
function containsSequence(lines: readonly string[], sequence: readonly string[]): boolean {
  return lines.some((_, start) => sequence.every((text, offset) => lines[start + offset] === text));
}

/**
 * Comprueba un texto contra los dictámenes: sus párrafos aparecen como bloque contiguo literal en uno de ellos y,
 * si tiene título, el título aparece como línea literal en alguno de ellos (el título de la discrepancia viene del
 * dictamen #11 y sus párrafos del #12).
 */
function literalOriginFound(text: CookiePolicyCopyText, documents: readonly (readonly string[])[]): boolean {
  const paragraphsFound = documents.some((lines) => containsSequence(lines, text.paragraphs));
  const titleFound = text.title === null || documents.some((lines) => lines.includes(text.title ?? ""));
  return paragraphsFound && titleFound;
}

const LABELS = {
  analytics: "analítica",
  advertising: "publicidad",
  tracking: "seguimiento",
  heatmap: "mapa de calor",
  social: "redes sociales",
} as const;

describe("textos publicables de cookies (CP5)", () => {
  const lines11 = dictamenLines(DICTAMEN_11);
  const lines12 = dictamenLines(DICTAMEN_12);

  it.each(Object.keys(COOKIE_POLICY_COPY_TEXTS) as CookiePolicyCopyTextId[])(
    "«%s» coincide literalmente con un bloque de los dictámenes #11 o #12",
    (id) => {
      expect(literalOriginFound(COOKIE_POLICY_COPY_TEXTS[id], [lines11, lines12]), `sin origen literal: ${id}`).toBe(
        true,
      );
    },
  );

  it("las etiquetas cerradas coinciden con los sinónimos de R1", () => {
    expect(COOKIE_CATEGORY_LABELS).toEqual(LABELS);
  });
});

describe("selección de textos publicables de cookies (CP5)", () => {
  it("devuelve el texto aprobado sin marcadores de categoría para situaciones fijas", () => {
    expect(cookiePolicyCopyFor({ kind: "not_applicable" })).toEqual(COOKIE_POLICY_COPY_TEXTS.notApplicable);
    expect(cookiePolicyCopyFor({ kind: "information_not_located" })).toEqual(
      COOKIE_POLICY_COPY_TEXTS.informationNotLocated,
    );
    expect(cookiePolicyCopyFor({ kind: "declared_information" })).toEqual(COOKIE_POLICY_COPY_TEXTS.declaredInformation);
    expect(cookiePolicyCopyFor({ kind: "declared_technical" })).toEqual(COOKIE_POLICY_COPY_TEXTS.declaredTechnical);
    expect(cookiePolicyCopyFor({ kind: "proven_discrepancy" })).toEqual(COOKIE_POLICY_COPY_TEXTS.provenDiscrepancy);
    expect(cookiePolicyCopyFor({ kind: "policy_not_processable" })).toEqual(
      COOKIE_POLICY_COPY_TEXTS.policyNotProcessable,
    );
    expect(cookiePolicyCopyFor({ kind: "own_cookie_unknown" })).toEqual(COOKIE_POLICY_COPY_TEXTS.ownCookieUnknown);
    expect(cookiePolicyCopyFor({ kind: "domain_classification_disclaimer" })).toEqual(
      COOKIE_POLICY_COPY_TEXTS.domainClassificationDisclaimer,
    );
  });

  it("sustituye la categoría declarada por su etiqueta cerrada en cada grupo de R1", () => {
    for (const category of Object.keys(LABELS) as (keyof typeof LABELS)[]) {
      const copy = cookiePolicyCopyFor({ kind: "declared_purpose", category, withoutAffirmativeConsent: false });
      expect(copy?.paragraphs[0]).toContain(`una finalidad de ${LABELS[category]}.`);
      expect(copy?.paragraphs[0]).not.toContain("[categoría declarada]");
    }
  });

  it("elige la variante sin acción afirmativa si la instalación es previa a la elección o posterior al rechazo", () => {
    const request: CookiePolicyCopyRequest = {
      kind: "declared_purpose",
      category: "tracking",
      withoutAffirmativeConsent: true,
    };
    expect(cookiePolicyCopyFor(request)).toEqual(COOKIE_POLICY_COPY_TEXTS.declaredPurposeWithoutAffirmativeConsent);
  });

  it("sustituye la categoría del catálogo en la discrepancia documental", () => {
    const copy = cookiePolicyCopyFor({ kind: "documented_discrepancy", catalogCategory: "advertising" });
    expect(copy?.paragraphs[0]).toContain("a una finalidad de publicidad.");
    expect(copy?.paragraphs[0]).not.toContain("[categoría]");
    expect(copy?.title).toBe(COOKIE_POLICY_COPY_TEXTS.documentedDiscrepancy.title);
  });

  it("devuelve null para la información insuficiente, cuyo marcador no tiene lista cerrada aprobada", () => {
    expect(cookiePolicyCopyFor({ kind: "insufficient_information_proven" })).toBeNull();
    expect(COOKIE_POLICY_COPY_TEXTS.insufficientInformationProven.paragraphs.join(" ")).toContain(
      "[información concreta omitida]",
    );
  });

  it("no devuelve marcadores sin sustituir en ninguna situación que tiene texto", () => {
    const requests: CookiePolicyCopyRequest[] = [
      { kind: "information_not_located" },
      { kind: "not_applicable" },
      { kind: "declared_information" },
      { kind: "declared_technical" },
      { kind: "declared_purpose", category: "social", withoutAffirmativeConsent: false },
      { kind: "declared_purpose", category: "heatmap", withoutAffirmativeConsent: true },
      { kind: "documented_discrepancy", catalogCategory: "analytics" },
      { kind: "proven_discrepancy" },
      { kind: "policy_not_processable" },
      { kind: "own_cookie_unknown" },
      { kind: "domain_classification_disclaimer" },
    ];
    for (const request of requests) {
      const copy = cookiePolicyCopyFor(request);
      expect(copy, request.kind).not.toBeNull();
      expect(JSON.stringify(copy), request.kind).not.toMatch(/\[(categoría|información)/u);
    }
  });
});
