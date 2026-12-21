import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { COOKIE_CATEGORY_LABELS } from "./public-audit-v2-cookie-policy-copy-labels.js";
import { COOKIE_OMISSION_TEXTS, type CookieOmissionId } from "./public-audit-v2-cookie-policy-copy-omissions.js";
import type { CookiePolicyCopyRequest, CookiePolicyCopyText } from "./public-audit-v2-cookie-policy-copy-types.js";
import {
  COOKIE_POLICY_COPY_TEXTS,
  COOKIE_POLICY_TABLE_TEXTS,
  UNREAD_POLICY_COPY_TEXTS,
} from "./public-audit-v2-cookie-policy-copy-texts.js";
import { cookiePolicyCopyFor } from "./public-audit-v2-cookie-policy-copy.js";
import { cookiePolicyTableHeader, cookiePolicyTableRow } from "./public-audit-v2-cookie-policy-copy-table.js";

const DICTAMEN_11 = "../../../../agentic-guidelines/desarrollo-seguro/legal-dictamen-cookie-policy-not-applicable.md";
const DICTAMEN_12 = "../../../../agentic-guidelines/desarrollo-seguro/legal-dictamen-cookies-unrecognized-and-evidence.md";
/*
 * TODO(dictamen #13): el dictamen n.º 13 aún no está en el repositorio. Cuando se incorpore a
 * `agentic-guidelines/desarrollo-seguro/legal-dictamen-texts-controls-evidence.md`, el bloque «literales del
 * dictamen n.º 13» se comprueba también contra ese archivo (`dictamen13Exists`). Los literales de abajo son copia
 * byte a byte del dictamen y siguen siendo la referencia de igualdad mientras tanto.
 */
const DICTAMEN_13 = "../../../../agentic-guidelines/desarrollo-seguro/legal-dictamen-texts-controls-evidence.md";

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

/** Título y párrafos aparecen literalmente en uno de los dictámenes (párrafos como bloque contiguo). */
function literalOriginFound(text: CookiePolicyCopyText, documents: readonly (readonly string[])[]): boolean {
  const paragraphsFound = documents.some((lines) => containsSequence(lines, text.paragraphs));
  const titleFound = text.title === null || documents.some((lines) => lines.includes(text.title ?? ""));
  return paragraphsFound && titleFound;
}

/** Literales del dictamen n.º 13 (apartados 1.a a 1.e), copiados byte a byte. Ver TODO arriba. */
const DICTAMEN_13_LITERALS = {
  omissions: {
    purpose: "La finalidad de las tecnologías utilizadas.",
    duration: "El periodo durante el cual permanecen activas las cookies.",
    publisher_identity: "La identidad del editor del sitio web responsable de la utilización de las tecnologías.",
    third_party_identity: "La identidad de los terceros que utilizan las tecnologías, cuando corresponda.",
    third_party_use: "La información sobre si las tecnologías son utilizadas por el editor o por terceros.",
    reject_mechanism: "La información sobre cómo rechazar las tecnologías sujetas a consentimiento.",
    withdraw_mechanism: "La información sobre cómo retirar el consentimiento previamente otorgado.",
    manage_mechanism: "La información sobre cómo gestionar las preferencias de consentimiento.",
    international_transfers:
      "La información exigible sobre las transferencias internacionales de datos personales asociadas a su utilización.",
    automated_decisions:
      "La información exigible sobre decisiones automatizadas, incluida la elaboración de perfiles, cuando concurran los requisitos legales correspondientes.",
  } satisfies Record<CookieOmissionId, string>,
  insufficientInformation: {
    title: "Información insuficiente sobre tecnologías sujetas a consentimiento",
    before: [
      "Durante la auditoría se ha acreditado la utilización de tecnologías de almacenamiento o acceso a información del terminal sujetas a la obligación de obtener el consentimiento del usuario.",
      "Tras examinar los mecanismos de información accesibles durante la sesión analizada, se han acreditado las siguientes omisiones informativas:",
    ],
    after: [
      "Estas deficiencias resultan incompatibles con el deber de información clara y completa establecido en el artículo 22.2 de la Ley 34/2002, de servicios de la sociedad de la información y de comercio electrónico.",
      "Esta conducta puede constituir una infracción administrativa leve conforme al artículo 38.4.g de dicha ley, sancionable con una multa de hasta 30.000 euros de acuerdo con su artículo 39.1.c.",
      "Corresponde a la Agencia Española de Protección de Datos determinar la existencia de una infracción administrativa y, en su caso, imponer la sanción correspondiente.",
    ],
  },
  unread: {
    timeout: [
      "Se ha localizado un documento potencialmente relacionado con la información sobre cookies del sitio web. No obstante, no ha sido posible completar su lectura dentro del tiempo máximo establecido por el procedimiento de auditoría.",
      "La comprobación de sus obligaciones informativas ha quedado incompleta. Este resultado no acredita por sí mismo un incumplimiento normativo.",
    ],
    request_limit: [
      "Se ha localizado información potencialmente relacionada con la utilización de cookies del sitio web. No obstante, su comprobación no ha podido completarse dentro del límite de peticiones establecido por el procedimiento de auditoría.",
      "Este resultado responde a una limitación del alcance de la comprobación y no acredita por sí mismo un incumplimiento normativo.",
    ],
    document_too_large: [
      "Se ha localizado un documento potencialmente relacionado con la información sobre cookies del sitio web cuyo tamaño supera el límite de procesamiento establecido por el procedimiento de auditoría.",
      "No ha sido posible examinar íntegramente su contenido. Este resultado no acredita por sí mismo un incumplimiento normativo.",
    ],
    network_error: [
      "Se ha localizado una referencia a un documento potencialmente relacionado con la información sobre cookies del sitio web. Sin embargo, un error de comunicación ha impedido acceder a su contenido durante la auditoría.",
      "No se ha podido determinar si la información facilitada resulta suficiente. Este resultado no acredita por sí mismo un incumplimiento normativo.",
    ],
    access_restricted: [
      "Se ha localizado una referencia a un documento potencialmente relacionado con la información sobre cookies del sitio web. Durante la auditoría, su acceso ha quedado restringido en las condiciones de navegación utilizadas.",
      "No ha sido posible examinar su contenido ni determinar si dicha restricción afecta a otros usuarios. Este resultado no acredita por sí mismo un incumplimiento normativo.",
    ],
  },
  declaredPurposeWithoutAffirmativeConsent: [
    "Según la información publicada por el titular del sitio web, esta tecnología tiene una finalidad de [categoría declarada].",
    "Su presencia ha sido detectada durante la sesión analizada sin que se haya registrado una acción afirmativa de consentimiento previa a su instalación.",
    "La finalidad declarada constituye un indicio relevante para su evaluación conforme al artículo 22.2 de la LSSI. No obstante, no se ha podido verificar independientemente su finalidad efectiva ni determinar de forma concluyente su régimen de consentimiento.",
    "Este resultado no acredita por sí mismo un incumplimiento normativo.",
  ],
  discrepancyTitle: "Discrepancia entre la información declarada y el comportamiento acreditado",
  table: {
    column: "Finalidad declarada por el sitio",
    attributionCookiePolicy: "Según la política de cookies del sitio:",
    attributionGeneric: "Según la información publicada por el sitio:",
    verificationStatus: "Finalidad no verificada independientemente.",
    source: "Documento informativo del sitio web.",
    disclaimer:
      "Las finalidades identificadas como declaradas proceden de la información publicada por el titular del sitio web. Su inclusión no implica que DesarrolloSeguro haya verificado independientemente su finalidad efectiva ni su clasificación jurídica.",
  },
} as const;

const LABELS = {
  analytics: "analítica",
  advertising: "publicidad",
  tracking: "seguimiento",
  heatmap: "mapa de calor",
  social: "redes sociales",
} as const;

const ALL_ENABLED: readonly Exclude<CookieOmissionId, "international_transfers" | "automated_decisions">[] = [
  "purpose",
  "duration",
  "publisher_identity",
  "third_party_identity",
  "third_party_use",
  "reject_mechanism",
  "withdraw_mechanism",
  "manage_mechanism",
];

describe("textos publicables de cookies (CP5): origen en dictámenes #11 y #12", () => {
  const lines11 = dictamenLines(DICTAMEN_11);
  const lines12 = dictamenLines(DICTAMEN_12);

  it.each([
    "informationNotLocated",
    "notApplicable",
    "declaredInformation",
    "declaredTechnical",
    "declaredPurpose",
    "policyNotProcessable",
    "ownCookieUnknown",
    "domainClassificationDisclaimer",
  ] as const)("«%s» coincide literalmente con un bloque de los dictámenes #11 o #12", (id) => {
    expect(literalOriginFound(COOKIE_POLICY_COPY_TEXTS[id], [lines11, lines12]), `sin origen literal: ${id}`).toBe(
      true,
    );
  });

  it("la etiqueta cerrada de cada categoría coincide con los sinónimos de R1", () => {
    expect(COOKIE_CATEGORY_LABELS).toEqual(LABELS);
  });
});

describe("textos publicables de cookies (CP5): literales del dictamen n.º 13", () => {
  it("cada omisión del vocabulario coincide byte a byte con el dictamen", () => {
    expect(COOKIE_OMISSION_TEXTS).toEqual(DICTAMEN_13_LITERALS.omissions);
  });

  it("«Información insuficiente…» compone título, introducción, omisiones acreditadas y cierre literales", () => {
    const copy = cookiePolicyCopyFor({ kind: "insufficient_information_proven", omissions: ["duration", "purpose"] });
    expect(copy).toEqual({
      title: DICTAMEN_13_LITERALS.insufficientInformation.title,
      paragraphs: [
        ...DICTAMEN_13_LITERALS.insufficientInformation.before,
        DICTAMEN_13_LITERALS.omissions.purpose,
        DICTAMEN_13_LITERALS.omissions.duration,
        ...DICTAMEN_13_LITERALS.insufficientInformation.after,
      ],
    });
  });

  it("los cinco textos de política no leída y el de documento no procesable (#12) coinciden con el dictamen", () => {
    for (const state of ["timeout", "request_limit", "document_too_large", "network_error"] as const) {
      expect(cookiePolicyCopyFor({ kind: "policy_unread", state })).toEqual({
        title: null,
        paragraphs: DICTAMEN_13_LITERALS.unread[state],
      });
    }
    expect(cookiePolicyCopyFor({ kind: "policy_unread", state: "access_restricted", attributableToSite: false })).toEqual({
      title: null,
      paragraphs: DICTAMEN_13_LITERALS.unread.access_restricted,
    });
    expect(cookiePolicyCopyFor({ kind: "policy_unread", state: "unsupported_format" })).toEqual(
      COOKIE_POLICY_COPY_TEXTS.policyNotProcessable,
    );
  });

  it("la variante sin acción afirmativa coincide byte a byte con el dictamen (categoría sustituida)", () => {
    const copy = cookiePolicyCopyFor({
      kind: "declared_purpose",
      category: "tracking",
      withoutAffirmativeConsent: true,
      temporalSequenceProven: true,
    });
    expect(copy).toEqual({
      title: null,
      paragraphs: DICTAMEN_13_LITERALS.declaredPurposeWithoutAffirmativeConsent.map((paragraph) =>
        paragraph.replace("[categoría declarada]", "seguimiento"),
      ),
    });
  });

  it("el título de la discrepancia y sus párrafos (#12) coinciden con el dictamen n.º 13", () => {
    const copy = cookiePolicyCopyFor({ kind: "proven_discrepancy", additionalEvidenceProven: true });
    expect(copy?.title).toBe(DICTAMEN_13_LITERALS.discrepancyTitle);
    expect(literalOriginFound({ title: null, paragraphs: copy?.paragraphs ?? [] }, [dictamenLines(DICTAMEN_12)])).toBe(
      true,
    );
  });

  it("los textos de tabla (1.c) coinciden byte a byte con el dictamen", () => {
    expect(COOKIE_POLICY_TABLE_TEXTS).toEqual({
      declaredPurposeColumn: DICTAMEN_13_LITERALS.table.column,
      attributionCookiePolicy: DICTAMEN_13_LITERALS.table.attributionCookiePolicy,
      attributionGeneric: DICTAMEN_13_LITERALS.table.attributionGeneric,
      verificationStatus: DICTAMEN_13_LITERALS.table.verificationStatus,
      source: DICTAMEN_13_LITERALS.table.source,
      disclaimer: DICTAMEN_13_LITERALS.table.disclaimer,
    });
  });

  it.runIf(existsSync(new URL(DICTAMEN_13, import.meta.url)))(
    "cada literal del dictamen n.º 13 aparece en su archivo en agentic-guidelines",
    () => {
      const lines13 = dictamenLines(DICTAMEN_13);
      const literals = [
        ...Object.values(DICTAMEN_13_LITERALS.omissions),
        ...DICTAMEN_13_LITERALS.insufficientInformation.before,
        ...DICTAMEN_13_LITERALS.insufficientInformation.after,
        ...Object.values(DICTAMEN_13_LITERALS.unread).flat(),
        ...DICTAMEN_13_LITERALS.declaredPurposeWithoutAffirmativeConsent,
        DICTAMEN_13_LITERALS.table.disclaimer,
      ];
      for (const literal of literals) {
        expect(lines13, `sin origen en el dictamen n.º 13: ${literal}`).toContain(literal);
      }
    },
  );
});

describe("selección de textos publicables de cookies (CP5)", () => {
  it("devuelve el texto aprobado sin marcadores para situaciones fijas", () => {
    expect(cookiePolicyCopyFor({ kind: "not_applicable" })).toEqual(COOKIE_POLICY_COPY_TEXTS.notApplicable);
    expect(cookiePolicyCopyFor({ kind: "information_not_located" })).toEqual(
      COOKIE_POLICY_COPY_TEXTS.informationNotLocated,
    );
    expect(cookiePolicyCopyFor({ kind: "declared_information" })).toEqual(COOKIE_POLICY_COPY_TEXTS.declaredInformation);
    expect(cookiePolicyCopyFor({ kind: "declared_technical" })).toEqual(COOKIE_POLICY_COPY_TEXTS.declaredTechnical);
    expect(cookiePolicyCopyFor({ kind: "own_cookie_unknown" })).toEqual(COOKIE_POLICY_COPY_TEXTS.ownCookieUnknown);
    expect(cookiePolicyCopyFor({ kind: "domain_classification_disclaimer" })).toEqual(
      COOKIE_POLICY_COPY_TEXTS.domainClassificationDisclaimer,
    );
  });

  it("sustituye la categoría declarada por su etiqueta cerrada en el texto general", () => {
    for (const category of Object.keys(LABELS) as (keyof typeof LABELS)[]) {
      const copy = cookiePolicyCopyFor({ kind: "declared_purpose", category, withoutAffirmativeConsent: false });
      expect(copy?.paragraphs[0]).toContain(`una finalidad de ${LABELS[category]}.`);
      expect(copy?.paragraphs[0]).not.toContain("[categoría declarada]");
    }
  });

  it("sin acción afirmativa sin secuencia temporal acreditada devuelve el texto general", () => {
    const copy = cookiePolicyCopyFor({
      kind: "declared_purpose",
      category: "tracking",
      withoutAffirmativeConsent: true,
      temporalSequenceProven: false,
    });
    expect(copy).toEqual(cookiePolicyCopyFor({ kind: "declared_purpose", category: "tracking", withoutAffirmativeConsent: false }));
  });

  it("la discrepancia no se activa sin evidencia adicional, aunque coincidan nombre y dominio", () => {
    expect(cookiePolicyCopyFor({ kind: "proven_discrepancy", additionalEvidenceProven: false })).toBeNull();
  });

  it("la información insuficiente sin omisiones no tiene texto", () => {
    expect(cookiePolicyCopyFor({ kind: "insufficient_information_proven", omissions: [] })).toBeNull();
  });

  it("la información insuficiente ordena las omisiones por el vocabulario y elimina duplicados", () => {
    const copy = cookiePolicyCopyFor({
      kind: "insufficient_information_proven",
      omissions: ["manage_mechanism", "purpose", "purpose"],
    });
    expect(copy?.paragraphs.slice(2, 4)).toEqual([COOKIE_OMISSION_TEXTS.purpose, COOKIE_OMISSION_TEXTS.manage_mechanism]);
  });

  it("rechaza las omisiones desactivadas (transferencias y decisiones automatizadas)", () => {
    expect(() =>
      cookiePolicyCopyFor({
        kind: "insufficient_information_proven",
        omissions: ["international_transfers"] as never,
      }),
    ).toThrow(RangeError);
    expect(() =>
      cookiePolicyCopyFor({ kind: "insufficient_information_proven", omissions: ["automated_decisions"] as never }),
    ).toThrow(/automated_decisions/u);
  });

  it("rechaza identificadores fuera del vocabulario cerrado", () => {
    expect(() =>
      cookiePolicyCopyFor({ kind: "insufficient_information_proven", omissions: ["cookie_name"] as never }),
    ).toThrow(RangeError);
  });

  it("el acceso restringido solo se atribuye al sitio con evidencia, y no hay texto aprobado para ello", () => {
    expect(
      cookiePolicyCopyFor({ kind: "policy_unread", state: "access_restricted", attributableToSite: true }),
    ).toBeNull();
    expect(
      cookiePolicyCopyFor({ kind: "policy_unread", state: "access_restricted", attributableToSite: false }),
    ).toEqual({ title: null, paragraphs: UNREAD_POLICY_COPY_TEXTS.access_restricted.paragraphs });
  });

  it("la tabla usa la atribución por fila y el descargo único con etiquetas cerradas", () => {
    expect(cookiePolicyTableHeader()).toEqual({
      column: DICTAMEN_13_LITERALS.table.column,
      disclaimer: DICTAMEN_13_LITERALS.table.disclaimer,
    });
    expect(cookiePolicyTableRow("cookie_policy", "heatmap")).toEqual({
      attribution: "Según la política de cookies del sitio: mapa de calor.",
      verificationStatus: DICTAMEN_13_LITERALS.table.verificationStatus,
      source: DICTAMEN_13_LITERALS.table.source,
    });
    expect(cookiePolicyTableRow("other_document", "social").attribution).toBe(
      "Según la información publicada por el sitio: redes sociales.",
    );
  });

  it("no devuelve marcadores sin sustituir en ninguna situación que tiene texto", () => {
    const requests: CookiePolicyCopyRequest[] = [
      { kind: "information_not_located" },
      { kind: "not_applicable" },
      { kind: "declared_information" },
      { kind: "declared_technical" },
      { kind: "declared_purpose", category: "social", withoutAffirmativeConsent: false },
      { kind: "declared_purpose", category: "heatmap", withoutAffirmativeConsent: true, temporalSequenceProven: true },
      { kind: "proven_discrepancy", additionalEvidenceProven: true },
      { kind: "insufficient_information_proven", omissions: ALL_ENABLED },
      { kind: "policy_unread", state: "timeout" },
      { kind: "policy_unread", state: "unsupported_format" },
      { kind: "own_cookie_unknown" },
      { kind: "domain_classification_disclaimer" },
    ];
    for (const request of requests) {
      const copy = cookiePolicyCopyFor(request);
      expect(copy, request.kind).not.toBeNull();
      expect(JSON.stringify(copy), request.kind).not.toMatch(/\[(categoría|información|finalidad)/u);
    }
  });
});
