/**
 * Textos publicables sobre cookies y política de cookies (CP5). Son literales de los dictámenes del abogado, sin
 * reescribir ni parafrasear:
 * - dictamen #11 (`agentic-guidelines/desarrollo-seguro/legal-dictamen-cookie-policy-not-applicable.md`), secciones 1 a 3;
 * - dictamen #12 (`agentic-guidelines/desarrollo-seguro/legal-dictamen-cookies-unrecognized-and-evidence.md`), secciones 1 a 3;
 * - dictamen #13 (`agentic-guidelines/desarrollo-seguro/legal-dictamen-texts-controls-evidence.md`, pendiente de
 *   incorporarse al repositorio; mientras tanto sus literales están en `public-audit-v2-cookie-policy-copy.spec.ts`),
 *   apartados 1.b, 1.c, 1.d y 1.e. El dictamen #13 sustituye el texto de discrepancia del #11 y la variante sin
 *   acción afirmativa del #12;
 * - dictamen #14 (`agentic-guidelines/desarrollo-seguro/legal-dictamen-14-texts-catalog-luna.md`), apartados 1.a a 1.d
 *   y 2. El dictamen #14 sustituye el texto genérico de documento no procesable del #12, el texto neutro de acceso
 *   restringido del #13, las atribuciones sin dos puntos de la tabla y el formato en párrafos de las omisiones.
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
  unsupportedFormat: {
    title: null,
    paragraphs: [
      "Se ha localizado un documento potencialmente relacionado con la información sobre cookies del sitio web. Aunque ha sido posible acceder a él, su formato no ha permitido completar la lectura mediante el procedimiento automatizado de auditoría.",
      "La comprobación de las obligaciones informativas ha quedado incompleta. Este resultado no acredita por sí mismo un incumplimiento normativo.",
    ],
  },
  catalogDifference: {
    title: "Diferencia entre la finalidad declarada y la clasificación de referencia",
    paragraphs: [
      "El titular del sitio web atribuye a esta tecnología una finalidad técnica o necesaria. Sin embargo, su identificación coincide con una tecnología asociada en el catálogo de referencia de DesarrolloSeguro a una finalidad de [categoría de referencia].",
      "Esta diferencia no permite determinar por sí sola la finalidad efectiva de la tecnología utilizada por el sitio ni acreditar un incumplimiento de las obligaciones de información o consentimiento.",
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
 * Marco del texto «Información insuficiente…» (dictamen #13, 1.a; formato de omisiones en viñetas y cierre del
 * dictamen #14, 1.d). La lista de omisiones acreditadas se intercala entre `before` y `after`, en viñetas, en el orden
 * del vocabulario cerrado de `copy-omissions.ts`. El cierre de la sanción procede del dictamen #13.
 */
export const INSUFFICIENT_INFORMATION_COPY = Object.freeze({
  title: "Información insuficiente sobre tecnologías sujetas a consentimiento",
  before: [
    "Durante la auditoría se ha acreditado la utilización de tecnologías de almacenamiento o acceso a información del terminal sujetas a la obligación de obtener el consentimiento del usuario.",
    "Tras examinar los mecanismos de información accesibles durante la sesión analizada, se han acreditado las siguientes omisiones informativas:",
  ] as readonly string[],
  after: [
    "Estas deficiencias resultan incompatibles con el deber de información clara y completa establecido en el artículo 22.2 de la LSSI.",
    "Esta conducta puede constituir una infracción administrativa leve conforme al artículo 38.4.g de dicha ley, sancionable con una multa de hasta 30.000 euros de acuerdo con su artículo 39.1.c.",
    "Corresponde a la Agencia Española de Protección de Datos determinar la existencia de una infracción administrativa y, en su caso, imponer la sanción correspondiente.",
  ] as readonly string[],
});

/** Estados de política localizada pero no leída (dictamen #13, 1.b; dictamen #14, 1.a y 1.b). Sin penalización. */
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
 * Textos de cada estado salvo `unsupported_format` (en `COOKIE_POLICY_COPY_TEXTS`) y `access_restricted` (en
 * `ACCESS_RESTRICTED_COPY_TEXTS`).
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
} satisfies Record<Exclude<UnreadPolicyState, "unsupported_format" | "access_restricted">, CookiePolicyCopyText>);

/**
 * Acceso restringido (dictamen #14, 1.b). Dos textos según se pueda atribuir la restricción al sitio o a su
 * infraestructura. Ninguno afirma un bloqueo deliberado del titular.
 */
export const ACCESS_RESTRICTED_COPY_TEXTS = Object.freeze({
  attributable: {
    title: null,
    paragraphs: [
      "Se ha localizado una referencia a un documento potencialmente relacionado con la información sobre cookies del sitio web.",
      "Las respuestas obtenidas durante la auditoría permiten atribuir la restricción de acceso al sitio web o a su infraestructura de prestación del servicio.",
      "No ha sido posible examinar el contenido del documento ni determinar si dicha restricción afecta a otros usuarios. Este resultado no acredita por sí mismo un incumplimiento normativo.",
    ],
  },
  indeterminate: {
    title: null,
    paragraphs: [
      "Se ha localizado una referencia a un documento potencialmente relacionado con la información sobre cookies del sitio web. Durante la auditoría no ha sido posible acceder a su contenido debido a una restricción cuyo origen no se ha podido determinar.",
      "La comprobación ha quedado incompleta. Este resultado no acredita por sí mismo un incumplimiento normativo.",
    ],
  },
} satisfies Record<"attributable" | "indeterminate", CookiePolicyCopyText>);

/**
 * Textos de tabla (dictamen #13, 1.c; atribuciones con dos puntos del dictamen #14, 1.c y 17.2 de la spec). La
 * atribución por fila añade la etiqueta cerrada de la categoría tras las fórmulas; el descargo es único de la tabla.
 */
export const COOKIE_POLICY_TABLE_TEXTS = Object.freeze({
  declaredPurposeColumn: "Finalidad declarada por el sitio",
  attributionCookiePolicy: "Según la política de cookies del sitio:",
  attributionPrivacyPolicy: "Según la política de privacidad del sitio:",
  attributionConsentManager: "Según el gestor de consentimiento del sitio:",
  attributionGeneric: "Según la información publicada por el sitio:",
  verificationStatus: "Finalidad no verificada independientemente.",
  source: "Documento informativo del sitio web.",
  disclaimer:
    "Las finalidades identificadas como declaradas proceden de la información publicada por el titular del sitio web. Su inclusión no implica que DesarrolloSeguro haya verificado independientemente su finalidad efectiva ni su clasificación jurídica.",
});
