import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { COOKIE_CATEGORY_LABELS } from "./public-audit-v2-cookie-policy-copy-labels.js";
import { COOKIE_OMISSION_TEXTS, type CookieOmissionId } from "./public-audit-v2-cookie-policy-copy-omissions.js";
import type {
  CookiePolicyCopy,
  CookiePolicyCopyBlock,
  CookiePolicyCopyRequest,
  CookiePolicyCopyText,
} from "./public-audit-v2-cookie-policy-copy-types.js";
import {
  ACCESS_RESTRICTED_COPY_TEXTS,
  COOKIE_POLICY_COPY_TEXTS,
  COOKIE_POLICY_TABLE_TEXTS,
} from "./public-audit-v2-cookie-policy-copy-texts.js";
import { cookiePolicyCopyFor } from "./public-audit-v2-cookie-policy-copy.js";
import { cookiePolicyTableHeader, cookiePolicyTableRow } from "./public-audit-v2-cookie-policy-copy-table.js";
import { catalogDifferenceCopy } from "./public-audit-v2-cookie-policy-copy-catalog-difference.js";

const DICTAMEN_11 = "../../../../agentic-guidelines/desarrollo-seguro/legal-dictamen-cookie-policy-not-applicable.md";
const DICTAMEN_12 = "../../../../agentic-guidelines/desarrollo-seguro/legal-dictamen-cookies-unrecognized-and-evidence.md";
/* Los literales del dictamen n.º 13 se comprueban contra este archivo, que debe existir (sin omisiones silenciosas). */
const DICTAMEN_13 = "../../../../agentic-guidelines/desarrollo-seguro/legal-dictamen-texts-controls-evidence.md";
/* Dictamen n.º 14 (1.a a 1.d y 2): los literales nuevos se comprueban contra este archivo. */
const DICTAMEN_14 = "../../../../agentic-guidelines/desarrollo-seguro/legal-dictamen-14-texts-catalog-luna.md";

/** Líneas del dictamen sin marcas de cita (`>`) ni negritas, sin líneas vacías, en orden de aparición. */
function dictamenLines(relativePath: string): string[] {
  return readFileSync(new URL(relativePath, import.meta.url), "utf8")
    .split("\n")
    .map((line) => line.replace(/^>\s?/u, "").replace(/\*\*/gu, "").trim())
    .filter((line) => line.length > 0);
}

/** Párrafos (texto) de un texto publicable, en orden. */
function paragraphsOf(copy: CookiePolicyCopy | null): string[] {
  return (copy?.blocks ?? []).flatMap((block) => (block.kind === "paragraph" ? [block.text] : []));
}

/** Viñetas de un texto publicable, en orden de aparición (todas las listas). */
function bulletsOf(copy: CookiePolicyCopy | null): string[] {
  return (copy?.blocks ?? []).flatMap((block) => (block.kind === "bullets" ? [...block.items] : []));
}

/** Expectativa de un texto aprobado sin marcadores: título y párrafos como bloques de párrafo. */
function expectedCopy(text: CookiePolicyCopyText): CookiePolicyCopy {
  return {
    title: text.title,
    blocks: text.paragraphs.map((paragraph): CookiePolicyCopyBlock => ({ kind: "paragraph", text: paragraph })),
  };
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

/** Cierre de la lista de omisiones del dictamen n.º 14, 1.d (la sanción procede del dictamen n.º 13). */
const DICTAMEN_14_INSUFFICIENT_CLOSING =
  "Estas deficiencias resultan incompatibles con el deber de información clara y completa establecido en el artículo 22.2 de la LSSI.";
/** Cierre aprobado por el abogado (dictamen 37 §6, AMT1): sustituye a las frases de multa y AEPD del dictamen 13. */
const AMT1_APPROVED_CLOSING_V1 =
  "La calificación administrativa de los hechos y la eventual imposición de medidas o sanciones corresponden a la autoridad competente.";

/** Literales del dictamen n.º 13 (apartados 1.a a 1.e), copiados byte a byte. El archivo se comprueba aparte. */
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

  it("«Información insuficiente…» compone título, párrafos, viñetas de omisiones y cierre literales", () => {
    const copy = cookiePolicyCopyFor({ kind: "insufficient_information_proven", omissions: ["duration", "purpose"] });
    expect(copy).toEqual({
      title: DICTAMEN_13_LITERALS.insufficientInformation.title,
      blocks: [
        ...DICTAMEN_13_LITERALS.insufficientInformation.before.map((text) => ({ kind: "paragraph", text })),
        { kind: "bullets", items: [DICTAMEN_13_LITERALS.omissions.purpose, DICTAMEN_13_LITERALS.omissions.duration] },
        { kind: "paragraph", text: DICTAMEN_14_INSUFFICIENT_CLOSING },
        { kind: "paragraph", text: AMT1_APPROVED_CLOSING_V1 },
      ],
    });
  });

  it("los textos de política no leída (#13, 1.b) coinciden con el dictamen; sin acceso restringido neutro", () => {
    for (const state of ["timeout", "request_limit", "document_too_large", "network_error"] as const) {
      expect(cookiePolicyCopyFor({ kind: "policy_unread", state })).toEqual({
        title: null,
        blocks: DICTAMEN_13_LITERALS.unread[state].map((text) => ({ kind: "paragraph", text })),
      });
    }
  });

  it("la variante sin acción afirmativa coincide byte a byte con el dictamen (categoría sustituida)", () => {
    const copy = cookiePolicyCopyFor({
      kind: "declared_purpose",
      category: "tracking",
      withoutAffirmativeConsent: true,
      temporalSequenceProven: true,
    });
    expect(paragraphsOf(copy)).toEqual(
      DICTAMEN_13_LITERALS.declaredPurposeWithoutAffirmativeConsent.map((paragraph) =>
        paragraph.replace("[categoría declarada]", "seguimiento"),
      ),
    );
  });

  it("el título de la discrepancia y sus párrafos (#12) coinciden con el dictamen n.º 13", () => {
    const copy = cookiePolicyCopyFor({ kind: "proven_discrepancy", additionalEvidenceProven: true });
    expect(copy?.title).toBe(DICTAMEN_13_LITERALS.discrepancyTitle);
    expect(literalOriginFound({ title: null, paragraphs: paragraphsOf(copy) }, [dictamenLines(DICTAMEN_12)])).toBe(true);
  });

  it("los textos de tabla no atribuibles (#13, 1.c) coinciden byte a byte con el dictamen", () => {
    expect(cookiePolicyTableHeader()).toEqual({
      column: DICTAMEN_13_LITERALS.table.column,
      disclaimer: DICTAMEN_13_LITERALS.table.disclaimer,
    });
    expect(COOKIE_POLICY_TABLE_TEXTS.verificationStatus).toBe(DICTAMEN_13_LITERALS.table.verificationStatus);
    expect(COOKIE_POLICY_TABLE_TEXTS.source).toBe(DICTAMEN_13_LITERALS.table.source);
  });

  it("cada literal del dictamen n.º 13 aparece byte a byte en su archivo en agentic-guidelines", () => {
    const raw = readFileSync(new URL(DICTAMEN_13, import.meta.url), "utf8");
    const literals = [
      ...Object.values(DICTAMEN_13_LITERALS.omissions),
      ...DICTAMEN_13_LITERALS.insufficientInformation.before,
      ...DICTAMEN_13_LITERALS.insufficientInformation.after,
      DICTAMEN_13_LITERALS.insufficientInformation.title,
      ...Object.values(DICTAMEN_13_LITERALS.unread).flat(),
      ...DICTAMEN_13_LITERALS.declaredPurposeWithoutAffirmativeConsent,
      DICTAMEN_13_LITERALS.discrepancyTitle,
      ...Object.values(DICTAMEN_13_LITERALS.table),
    ];
    for (const literal of literals) {
      expect(raw.includes(literal), `sin origen byte a byte en el dictamen n.º 13: ${literal}`).toBe(true);
    }
  });
});

describe("textos publicables de cookies (CP5): literales del dictamen n.º 14", () => {
  const lines14 = dictamenLines(DICTAMEN_14);

  it("«Documento en formato no procesable» (1.a) coincide literalmente con el dictamen", () => {
    expect(COOKIE_POLICY_COPY_TEXTS.unsupportedFormat).toEqual({
      title: null,
      paragraphs: [
        "Se ha localizado un documento potencialmente relacionado con la información sobre cookies del sitio web. Aunque ha sido posible acceder a él, su formato no ha permitido completar la lectura mediante el procedimiento automatizado de auditoría.",
        "La comprobación de las obligaciones informativas ha quedado incompleta. Este resultado no acredita por sí mismo un incumplimiento normativo.",
      ],
    });
    expect(literalOriginFound(COOKIE_POLICY_COPY_TEXTS.unsupportedFormat, [lines14])).toBe(true);
    expect(cookiePolicyCopyFor({ kind: "policy_unread", state: "unsupported_format" })).toEqual(
      expectedCopy(COOKIE_POLICY_COPY_TEXTS.unsupportedFormat),
    );
  });

  it("el acceso restringido atribuible y de origen indeterminado (1.b) coinciden con el dictamen", () => {
    expect(literalOriginFound(ACCESS_RESTRICTED_COPY_TEXTS.attributable, [lines14])).toBe(true);
    expect(literalOriginFound(ACCESS_RESTRICTED_COPY_TEXTS.indeterminate, [lines14])).toBe(true);
    expect(
      cookiePolicyCopyFor({ kind: "policy_unread", state: "access_restricted", attributableToSite: true }),
    ).toEqual(expectedCopy(ACCESS_RESTRICTED_COPY_TEXTS.attributable));
    expect(
      cookiePolicyCopyFor({ kind: "policy_unread", state: "access_restricted", attributableToSite: false }),
    ).toEqual(expectedCopy(ACCESS_RESTRICTED_COPY_TEXTS.indeterminate));
  });

  it("las cuatro atribuciones con dos puntos (1.c y 17.2) coinciden literalmente con el dictamen", () => {
    const raw = readFileSync(new URL(DICTAMEN_14, import.meta.url), "utf8");
    const formulas = [
      COOKIE_POLICY_TABLE_TEXTS.attributionCookiePolicy,
      COOKIE_POLICY_TABLE_TEXTS.attributionPrivacyPolicy,
      COOKIE_POLICY_TABLE_TEXTS.attributionConsentManager,
      COOKIE_POLICY_TABLE_TEXTS.attributionGeneric,
    ];
    expect(formulas).toEqual([
      "Según la política de cookies del sitio:",
      "Según la política de privacidad del sitio:",
      "Según el gestor de consentimiento del sitio:",
      "Según la información publicada por el sitio:",
    ]);
    for (const formula of formulas) {
      expect(raw.includes(`${formula} finalidad.`), `sin origen literal: ${formula}`).toBe(true);
    }
  });

  it("las filas de tabla usan la fuente identificada y las etiquetas cerradas", () => {
    expect(cookiePolicyTableRow("cookie_policy", "heatmap").attribution).toBe(
      "Según la política de cookies del sitio: mapa de calor.",
    );
    expect(cookiePolicyTableRow("privacy_policy", "analytics").attribution).toBe(
      "Según la política de privacidad del sitio: analítica.",
    );
    expect(cookiePolicyTableRow("consent_manager", "advertising").attribution).toBe(
      "Según el gestor de consentimiento del sitio: publicidad.",
    );
    expect(cookiePolicyTableRow("other_document", "social").attribution).toBe(
      "Según la información publicada por el sitio: redes sociales.",
    );
  });

  it("el cierre de la omisión (1.d) coincide con el dictamen y la lista va en viñetas", () => {
    expect(literalOriginFound({ title: null, paragraphs: [DICTAMEN_14_INSUFFICIENT_CLOSING] }, [lines14])).toBe(true);
    const copy = cookiePolicyCopyFor({ kind: "insufficient_information_proven", omissions: ["withdraw_mechanism"] });
    expect(copy?.blocks[2]).toEqual({ kind: "bullets", items: [COOKIE_OMISSION_TEXTS.withdraw_mechanism] });
  });

  it("la diferencia con el catálogo (2) coincide literalmente con el dictamen", () => {
    expect(COOKIE_POLICY_COPY_TEXTS.catalogDifference.title).toBe(
      "Diferencia entre la finalidad declarada y la clasificación de referencia",
    );
    expect(literalOriginFound(COOKIE_POLICY_COPY_TEXTS.catalogDifference, [lines14])).toBe(true);
  });
});

describe("diferencia con el catálogo (dictamen n.º 14, 2)", () => {
  const specific = { matchBasis: "name_and_domain", matchStrength: "specific", referenceSourceVerified: true, declaredPurposeUnambiguous: true } as const;

  it("se publica con fuente verificable y finalidad inequívoca, con la categoría de referencia sustituida", () => {
    const result = catalogDifferenceCopy("analytics", specific);
    expect(result.disposition).toBe("publishable");
    expect(result.copy?.title).toBe("Diferencia entre la finalidad declarada y la clasificación de referencia");
    expect(paragraphsOf(result.copy)[0]).toContain("a una finalidad de analítica.");
    expect(JSON.stringify(result.copy)).not.toContain("[categoría de referencia]");
  });

  it("la coincidencia débil o genérica queda solo en registro interno, sin texto", () => {
    expect(catalogDifferenceCopy("tracking", { ...specific, matchStrength: "weak_or_generic" })).toEqual({
      disposition: "internal_only",
      copy: null,
    });
  });

  it("sin fuente verificable o sin finalidad inequívoca no se publica", () => {
    expect(catalogDifferenceCopy("social", { ...specific, referenceSourceVerified: false })).toEqual({
      disposition: "internal_only",
      copy: null,
    });
    expect(catalogDifferenceCopy("social", { ...specific, declaredPurposeUnambiguous: false })).toEqual({
      disposition: "internal_only",
      copy: null,
    });
  });

  it("la coincidencia solo por nombre no se admite como evidencia", () => {
    expect(catalogDifferenceCopy("analytics", { ...specific, matchBasis: "name_only" })).toEqual({
      disposition: "not_admitted",
      copy: null,
    });
  });
});

describe("selección de textos publicables de cookies (CP5)", () => {
  it("devuelve el texto aprobado sin marcadores para situaciones fijas", () => {
    expect(cookiePolicyCopyFor({ kind: "not_applicable" })).toEqual(expectedCopy(COOKIE_POLICY_COPY_TEXTS.notApplicable));
    expect(cookiePolicyCopyFor({ kind: "information_not_located" })).toEqual(
      expectedCopy(COOKIE_POLICY_COPY_TEXTS.informationNotLocated),
    );
    expect(cookiePolicyCopyFor({ kind: "declared_information" })).toEqual(
      expectedCopy(COOKIE_POLICY_COPY_TEXTS.declaredInformation),
    );
    expect(cookiePolicyCopyFor({ kind: "declared_technical" })).toEqual(expectedCopy(COOKIE_POLICY_COPY_TEXTS.declaredTechnical));
    expect(cookiePolicyCopyFor({ kind: "own_cookie_unknown" })).toEqual(expectedCopy(COOKIE_POLICY_COPY_TEXTS.ownCookieUnknown));
    expect(cookiePolicyCopyFor({ kind: "domain_classification_disclaimer" })).toEqual(
      expectedCopy(COOKIE_POLICY_COPY_TEXTS.domainClassificationDisclaimer),
    );
  });

  it("sustituye la categoría declarada por su etiqueta cerrada en el texto general", () => {
    for (const category of Object.keys(LABELS) as (keyof typeof LABELS)[]) {
      const copy = cookiePolicyCopyFor({ kind: "declared_purpose", category, withoutAffirmativeConsent: false });
      expect(paragraphsOf(copy)[0]).toContain(`una finalidad de ${LABELS[category]}.`);
      expect(paragraphsOf(copy)[0]).not.toContain("[categoría declarada]");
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
    expect(bulletsOf(copy)).toEqual([COOKIE_OMISSION_TEXTS.purpose, COOKIE_OMISSION_TEXTS.manage_mechanism]);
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
      { kind: "policy_unread", state: "access_restricted", attributableToSite: true },
      { kind: "policy_unread", state: "access_restricted", attributableToSite: false },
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
