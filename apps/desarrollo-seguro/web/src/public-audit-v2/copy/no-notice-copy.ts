/**
 * Textos y códigos de la presentación del hallazgo de ausencia de aviso con cookies no exentas
 * (spec `public-audit-v2-no-notice-cookies.md`, T5). El título y la descripción jurídica viven en el catálogo de core
 * (`resolvePublicAuditFindingCopyV1`); aquí están el descargo específico (R8) y los textos propios de la presentación.
 * El web no importa el worker: la prueba `no-notice-copy.spec.ts` compara estos textos con el dictamen y estos códigos
 * con los de core.
 */

/** Código del hallazgo y de la conducta. Una prueba los compara con los de core. */
export const NO_NOTICE_FINDING_CODE = "no_notice_unexempt_cookies_before_choice";
export const NO_NOTICE_CONDUCT_CODE = "unexempt_cookies_without_visible_consent";
/** Hallazgo de la regla A con el que convive: si está y el de ausencia no, la ausencia no está acreditada. */
export const TRACKER_STORAGE_FINDING_CODE = "tracking_storage_before_choice";

/**
 * Descargo específico, literal del dictamen n.º 10 (2026-12-21), sección 4, R8. Un párrafo por elemento. No se
 * reescribe ni se parafrasea: la prueba lo compara con `legal-dictamen-no-notice-cookies.md`.
 */
export const NO_NOTICE_SPECIFIC_DISCLAIMER: readonly string[] = [
  "El resultado se fundamenta en las evidencias obtenidas durante una auditoría automatizada realizada sobre la página analizada, bajo las condiciones técnicas y temporales de la sesión de navegación.",
  "La identificación de mecanismos visibles de información y consentimiento se encuentra limitada a los elementos accesibles y observables durante dicha sesión, mediante técnicas de inspección automatizada y reconocimiento visual asistido por inteligencia artificial.",
  "El resultado no implica que dichos mecanismos sean inexistentes en otras páginas, dispositivos, ubicaciones geográficas o condiciones de navegación.",
  "La calificación de severidad y su repercusión sobre la puntuación corresponden a la metodología de evaluación de DesarrolloSeguro y no constituyen una calificación administrativa oficial ni una resolución sancionadora.",
];

/** Dictamen n.º 19, T5-1 (sustituye al texto previo): literal; solo con los requisitos de acreditación del dictamen n.º 10. */
export const NO_NOTICE_CONDUCT_LABEL =
  "Cookies sujetas a consentimiento instaladas antes de cualquier elección, sin que se haya localizado un mecanismo visible de consentimiento durante la navegación analizada.";

/** Rótulo recomendado por el dictamen n.º 19 en lugar de «Conducta» (solo en la tarjeta de ausencia de aviso). */
export const NO_NOTICE_CONDUCT_HEADING = "Hecho observado";

/** Dictamen n.º 19, T5-2 (sustituye al texto previo): literal. */
export const NO_NOTICE_QUALIFIED_NOTE =
  "Este hallazgo incorpora, además de la instalación previa de las cookies, la falta de localización de un mecanismo visible de consentimiento durante la navegación analizada. La instalación de las mismas cookies no se penaliza dos veces.";

/** Dictamen n.º 19, T5-3: aprobado literal. El descargo específico va siempre visible junto a la tarjeta. */
export const NO_NOTICE_DISCLAIMER_HEADING = "Alcance de este resultado";

/**
 * La activa T8 cuando el informe publique la ejecución de la comprobación de ausencia. El DTO publicado no trae hoy
 * ningún dato fiable de que se ejecutara (la etapa `absence_notice_rule` no se publica), así que, hasta entonces, la
 * nota «No concluyente» (R10) no se muestra: afirmaría una comprobación que aún no existe.
 */
export const NO_NOTICE_ABSENCE_CHECK_PUBLISHED = false;

/** Etiqueta del estado de la comprobación cuando no se acredita la ausencia (dictamen n.º 16, apartado C). */
export const NO_NOTICE_INCONCLUSIVE_LABEL = "No concluyente";

/** Dictamen n.º 19, T5-4 (sustituye al texto previo): literal que sigue a la etiqueta «No concluyente». */
export const NO_NOTICE_INCONCLUSIVE_TEXT =
  "No se ha podido determinar si existía un mecanismo visible de consentimiento durante la navegación analizada. Esta comprobación adicional no genera una penalización propia.";

/** Dictamen n.º 43 §2: informes anteriores con cookies antes de elegir y sin medición del aviso. Literal. */
export const BEFORE_CHOICE_UNCHECKED_TEXT =
  "Se observaron tecnologías sujetas a consentimiento antes de una elección, pero el análisis no incluyó la comprobación necesaria sobre la visibilidad del mecanismo de consentimiento. No se aplica el tope de 50.";
