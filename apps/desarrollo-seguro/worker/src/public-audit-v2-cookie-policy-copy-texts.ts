/**
 * Textos publicables sobre cookies y política de cookies (CP5). Son literales de los dictámenes del abogado, sin
 * reescribir ni parafrasear:
 * - dictamen #11 (`agentic-guidelines/desarrollo-seguro/legal-dictamen-cookie-policy-not-applicable.md`), secciones 1 a 3;
 * - dictamen #12 (`agentic-guidelines/desarrollo-seguro/legal-dictamen-cookies-unrecognized-and-evidence.md`), secciones 1 a 3.
 *
 * La prueba `public-audit-v2-cookie-policy-copy.spec.ts` lee esos dictámenes y comprueba cada título y párrafo.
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
      "La tecnología ha sido detectada sin que durante la sesión analizada se haya registrado una acción afirmativa de consentimiento. La finalidad declarada por el titular constituye un indicio relevante para su evaluación conforme al artículo 22.2 de la LSSI, sin que este resultado permita acreditar por sí solo un incumplimiento.",
    ],
  },
  documentedDiscrepancy: {
    title: "Discrepancia entre la información declarada y el comportamiento observado",
    paragraphs: [
      "El titular del sitio web clasifica esta tecnología como técnica o necesaria. Sin embargo, su identificación coincide con una tecnología asociada en el catálogo de referencia de DesarrolloSeguro a una finalidad de [categoría].",
      "Esta diferencia constituye una discrepancia entre la información declarada y la clasificación de referencia, sin que permita determinar por sí sola la finalidad efectiva de la tecnología ni su régimen jurídico.",
    ],
  },
  provenDiscrepancy: {
    title: "Discrepancia entre la información declarada y el comportamiento observado",
    paragraphs: [
      "La información publicada por el titular del sitio web atribuye a esta tecnología una finalidad técnica o necesaria. No obstante, las evidencias obtenidas durante la auditoría permiten acreditar un comportamiento asociado a una finalidad no exenta de la obligación de obtener el consentimiento.",
      "La información facilitada al usuario resulta incompatible con el comportamiento acreditado de la tecnología, lo que constituye una deficiencia del deber de información establecido en el artículo 22.2 de la LSSI.",
    ],
  },
  insufficientInformationProven: {
    title: "Información insuficiente sobre tecnologías sujetas a consentimiento",
    paragraphs: [
      "Durante la auditoría se ha acreditado la utilización de tecnologías de almacenamiento o acceso a información del terminal sujetas a la obligación de obtener el consentimiento del usuario.",
      "Tras examinar los mecanismos de información accesibles durante la sesión analizada, se ha acreditado la ausencia de información suficiente relativa a [información concreta omitida].",
      "Esta deficiencia resulta incompatible con el deber de información clara y completa establecido en el artículo 22.2 de la Ley 34/2002, de servicios de la sociedad de la información y de comercio electrónico.",
      "Esta conducta puede constituir una infracción administrativa leve conforme al artículo 38.4.g de dicha ley, sancionable con una multa de hasta 30.000 euros de acuerdo con su artículo 39.1.c.",
      "Corresponde a la Agencia Española de Protección de Datos determinar la existencia de una infracción administrativa y, en su caso, imponer la sanción correspondiente.",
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
