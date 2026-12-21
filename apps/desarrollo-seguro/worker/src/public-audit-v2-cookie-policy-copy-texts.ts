/**
 * Textos publicables sobre cookies y política de cookies (CP5). Son literales de los dictámenes del abogado, sin
 * reescribir ni parafrasear:
 * - dictamen #11 (`agentic-guidelines/desarrollo-seguro/legal-dictamen-cookie-policy-not-applicable.md`), secciones 1 a 3;
 * - dictamen #12 (`agentic-guidelines/desarrollo-seguro/legal-dictamen-cookies-unrecognized-and-evidence.md`), secciones 1 a 3;
 * - dictamen #13 (`agentic-guidelines/desarrollo-seguro/legal-dictamen-texts-controls-evidence.md`, pendiente de
 *   incorporarse al repositorio; mientras tanto sus literales están en `public-audit-v2-cookie-policy-copy.spec.ts`),
 *   apartados 1.b, 1.c, 1.d y 1.e. El dictamen #13 sustituye el texto de discrepancia del #11 y la variante sin
 *   acción afirmativa del #12.
 *
 * La prueba `public-audit-v2-cookie-policy-copy.spec.ts` comprueba cada título y párrafo.
 * Los marcadores entre corchetes se sustituyen solo en `public-audit-v2-cookie-policy-copy.ts`.
 */
import type { CookiePolicyCopyText } from "./public-audit-v2-cookie-policy-copy-types.js";

export const COOKIE_POLICY_COPY_TEXTS = Object.freeze({
  informationNotLocated: {
    title: "Información sobre cookies no localizada",
    paragraphs: [
      "Durante la auditoría automatizada se ha detectado el uso de tecnologías sujetas a la obligación de obtener el consentimiento del usuario, sin que se haya localizado información suficiente sobre su utilización en los elementos examinados.",
      "El artículo 22.2 de la Ley 34/2002 (LSSI) establece la obligación de facilitar información clara y completa sobre la utilización de estas tecnologías.",
      "Este resultado identifica una posible deficiencia de transparencia, pero no acredita por sí mismo la inexistencia de dicha información ni constituye una determinación de infracción administrativa.",
      "Este hallazgo puede publicarse como candidato a incumplimiento, pero no como infracción acreditada exclusivamente a partir de una búsqueda automatizada infructuosa.",
    ],
  },
  notApplicable: {
    title: "No aplica",
    paragraphs: [
      "Durante la sesión de navegación analizada no se han identificado tecnologías de almacenamiento o acceso a información del terminal sujetas a la obligación de obtener el consentimiento previo del usuario.",
      "Por este motivo, esta comprobación específica no resulta aplicable a las tecnologías identificadas durante la auditoría.",
      "Este resultado no acredita la inexistencia de dichas tecnologías en otras páginas, funcionalidades o condiciones de navegación, ni implica una declaración de cumplimiento general de la normativa de protección de datos.",
    ],
  },
  declaredInformation: {
    title: "Información declarada por el sitio web",
    paragraphs: [
      "La finalidad y clasificación indicadas proceden de la información publicada por el titular del sitio web en la documentación localizada durante la auditoría.",
      "Dicha información se reproduce como declaración del titular y no constituye una verificación independiente de la finalidad efectiva de las tecnologías identificadas ni de su posible exención de la obligación de obtener el consentimiento del usuario.",
    ],
  },
  declaredTechnical: {
    title: null,
    paragraphs: [
      "El titular del sitio web declara que esta tecnología tiene una finalidad técnica o necesaria. Durante la auditoría no se ha podido verificar de manera independiente su finalidad efectiva ni determinar si concurren las condiciones de exención previstas en el artículo 22.2 de la LSSI.",
    ],
  },
  declaredPurpose: {
    title: null,
    paragraphs: [
      "Según la información publicada por el titular del sitio web, esta tecnología tiene una finalidad de [categoría declarada]. Su presencia ha sido detectada durante la sesión analizada, si bien no se ha podido verificar de manera independiente su finalidad efectiva ni determinar de forma concluyente su régimen de consentimiento.",
    ],
  },
  declaredPurposeWithoutAffirmativeConsent: {
    title: null,
    paragraphs: [
      "Según la información publicada por el titular del sitio web, esta tecnología tiene una finalidad de [categoría declarada].",
      "Su presencia ha sido detectada durante la sesión analizada sin que se haya registrado una acción afirmativa de consentimiento previa a su instalación.",
      "La finalidad declarada constituye un indicio relevante para su evaluación conforme al artículo 22.2 de la LSSI. No obstante, no se ha podido verificar independientemente su finalidad efectiva ni determinar de forma concluyente su régimen de consentimiento.",
      "Este resultado no acredita por sí mismo un incumplimiento normativo.",
    ],
  },
  provenDiscrepancy: {
    title: "Discrepancia entre la información declarada y el comportamiento acreditado",
    paragraphs: [
      "La información publicada por el titular del sitio web atribuye a esta tecnología una finalidad técnica o necesaria. No obstante, las evidencias obtenidas durante la auditoría permiten acreditar un comportamiento asociado a una finalidad no exenta de la obligación de obtener el consentimiento.",
      "La información facilitada al usuario resulta incompatible con el comportamiento acreditado de la tecnología, lo que constituye una deficiencia del deber de información establecido en el artículo 22.2 de la LSSI.",
    ],
  },
  policyNotProcessable: {
    title: null,
    paragraphs: [
      "Se ha localizado un documento potencialmente relacionado con la información sobre cookies del sitio web. Sin embargo, no ha sido posible acceder a su contenido o procesarlo íntegramente durante la auditoría.",
      "Por este motivo, no se ha podido completar la comprobación de sus obligaciones informativas. Este resultado no acredita por sí mismo un incumplimiento normativo.",
    ],
  },
  ownCookieUnknown: {
    title: null,
    paragraphs: [
      "Durante la auditoría se ha identificado una tecnología asociada al dominio analizado cuya finalidad no ha podido determinarse mediante las evidencias disponibles.",
      "Su asociación al dominio del sitio web no permite establecer por sí sola si está exenta de la obligación de obtener el consentimiento del usuario.",
    ],
  },
  domainClassificationDisclaimer: {
    title: null,
    paragraphs: [
      "La clasificación por dominio se realiza atendiendo al ámbito técnico de las tecnologías identificadas. Esta clasificación no determina por sí misma la identidad jurídica de las entidades que intervienen en el tratamiento, su relación empresarial ni su condición de responsable, encargado o tercero.",
    ],
  },
} satisfies Record<string, CookiePolicyCopyText>);

export type CookiePolicyCopyTextId = keyof typeof COOKIE_POLICY_COPY_TEXTS;

/**
 * Marco del texto «Información insuficiente…» (dictamen #13, 1.a). La lista de omisiones acreditadas se intercala
 * entre `before` y `after`, un párrafo por omisión, en el orden del vocabulario cerrado de `copy-omissions.ts`.
 */
export const INSUFFICIENT_INFORMATION_COPY = Object.freeze({
  title: "Información insuficiente sobre tecnologías sujetas a consentimiento",
  before: [
    "Durante la auditoría se ha acreditado la utilización de tecnologías de almacenamiento o acceso a información del terminal sujetas a la obligación de obtener el consentimiento del usuario.",
    "Tras examinar los mecanismos de información accesibles durante la sesión analizada, se han acreditado las siguientes omisiones informativas:",
  ] as readonly string[],
  after: [
    "Estas deficiencias resultan incompatibles con el deber de información clara y completa establecido en el artículo 22.2 de la Ley 34/2002, de servicios de la sociedad de la información y de comercio electrónico.",
    "Esta conducta puede constituir una infracción administrativa leve conforme al artículo 38.4.g de dicha ley, sancionable con una multa de hasta 30.000 euros de acuerdo con su artículo 39.1.c.",
    "Corresponde a la Agencia Española de Protección de Datos determinar la existencia de una infracción administrativa y, en su caso, imponer la sanción correspondiente.",
  ] as readonly string[],
});

/** Estados de política localizada pero no leída (dictamen #13, 1.b). Sin penalización: solo cambian la completitud. */
export const UNREAD_POLICY_STATES = Object.freeze([
  "timeout",
  "request_limit",
  "document_too_large",
  "network_error",
  "access_restricted",
  "unsupported_format",
] as const);

export type UnreadPolicyState = (typeof UNREAD_POLICY_STATES)[number];

/**
 * Textos de cada estado, salvo `unsupported_format`, que reutiliza `policyNotProcessable` (dictamen #12) en `copy.ts`.
 * `access_restricted` tiene solo el texto neutro: el dictamen no aprueba un texto que atribuya la restricción al sitio.
 */
export const UNREAD_POLICY_COPY_TEXTS = Object.freeze({
  timeout: {
    title: null,
    paragraphs: [
      "Se ha localizado un documento potencialmente relacionado con la información sobre cookies del sitio web. No obstante, no ha sido posible completar su lectura dentro del tiempo máximo establecido por el procedimiento de auditoría.",
      "La comprobación de sus obligaciones informativas ha quedado incompleta. Este resultado no acredita por sí mismo un incumplimiento normativo.",
    ],
  },
  request_limit: {
    title: null,
    paragraphs: [
      "Se ha localizado información potencialmente relacionada con la utilización de cookies del sitio web. No obstante, su comprobación no ha podido completarse dentro del límite de peticiones establecido por el procedimiento de auditoría.",
      "Este resultado responde a una limitación del alcance de la comprobación y no acredita por sí mismo un incumplimiento normativo.",
    ],
  },
  document_too_large: {
    title: null,
    paragraphs: [
      "Se ha localizado un documento potencialmente relacionado con la información sobre cookies del sitio web cuyo tamaño supera el límite de procesamiento establecido por el procedimiento de auditoría.",
      "No ha sido posible examinar íntegramente su contenido. Este resultado no acredita por sí mismo un incumplimiento normativo.",
    ],
  },
  network_error: {
    title: null,
    paragraphs: [
      "Se ha localizado una referencia a un documento potencialmente relacionado con la información sobre cookies del sitio web. Sin embargo, un error de comunicación ha impedido acceder a su contenido durante la auditoría.",
      "No se ha podido determinar si la información facilitada resulta suficiente. Este resultado no acredita por sí mismo un incumplimiento normativo.",
    ],
  },
  access_restricted: {
    title: null,
    paragraphs: [
      "Se ha localizado una referencia a un documento potencialmente relacionado con la información sobre cookies del sitio web. Durante la auditoría, su acceso ha quedado restringido en las condiciones de navegación utilizadas.",
      "No ha sido posible examinar su contenido ni determinar si dicha restricción afecta a otros usuarios. Este resultado no acredita por sí mismo un incumplimiento normativo.",
    ],
  },
} satisfies Record<Exclude<UnreadPolicyState, "unsupported_format">, CookiePolicyCopyText>);

/**
 * Textos de tabla (dictamen #13, 1.c). La atribución por fila sustituye el marcador `[finalidad]` por la etiqueta
 * cerrada de la categoría; el descargo es único y va asociado a la tabla.
 */
export const COOKIE_POLICY_TABLE_TEXTS = Object.freeze({
  declaredPurposeColumn: "Finalidad declarada por el sitio",
  attributionCookiePolicy: "Según la política de cookies del sitio:",
  attributionGeneric: "Según la información publicada por el sitio:",
  verificationStatus: "Finalidad no verificada independientemente.",
  source: "Documento informativo del sitio web.",
  disclaimer:
    "Las finalidades identificadas como declaradas proceden de la información publicada por el titular del sitio web. Su inclusión no implica que DesarrolloSeguro haya verificado independientemente su finalidad efectiva ni su clasificación jurídica.",
});
