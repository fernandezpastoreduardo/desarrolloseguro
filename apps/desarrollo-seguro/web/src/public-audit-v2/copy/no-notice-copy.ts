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

// PROVISIONAL: ver textos-a-comprobar-por-el-abogado.md (T5-1)
export const NO_NOTICE_CONDUCT_LABEL =
  "Cookies no exentas instaladas antes de cualquier elección, sin un mecanismo visible de consentimiento";

// PROVISIONAL: ver textos-a-comprobar-por-el-abogado.md (T5-2)
export const NO_NOTICE_QUALIFIED_NOTE =
  "Este hecho es una variante de «cookies de seguimiento antes de elegir»: además de la instalación previa, no se identificó ningún mecanismo visible de consentimiento. Las mismas cookies no se cuentan dos veces.";

// PROVISIONAL: ver textos-a-comprobar-por-el-abogado.md (T5-3)
export const NO_NOTICE_DISCLAIMER_HEADING = "Alcance de este resultado";

/**
 * La activa T8 cuando el informe publique la ejecución de la comprobación de ausencia. El DTO publicado no trae hoy
 * ningún dato fiable de que se ejecutara (la etapa `absence_notice_rule` no se publica), así que, hasta entonces, la
 * nota «No concluyente» (R10) no se muestra: afirmaría una comprobación que aún no existe.
 */
export const NO_NOTICE_ABSENCE_CHECK_PUBLISHED = false;

/** Etiqueta del estado de la comprobación cuando no se acredita la ausencia (dictamen n.º 16, apartado C). */
export const NO_NOTICE_INCONCLUSIVE_LABEL = "No concluyente";

// PROVISIONAL: ver textos-a-comprobar-por-el-abogado.md (T5-4)
export const NO_NOTICE_INCONCLUSIVE_TEXT =
  "En esta observación no se ha acreditado la ausencia de un aviso de consentimiento, así que esta comprobación concreta no se valora.";

/** Textos provisionales por Id de la lista del abogado. La prueba exige que la lista y estos textos coincidan. */
export const NO_NOTICE_PROVISIONAL_TEXTS: Readonly<Record<string, string>> = {
  "T5-1": NO_NOTICE_CONDUCT_LABEL,
  "T5-2": NO_NOTICE_QUALIFIED_NOTE,
  "T5-3": NO_NOTICE_DISCLAIMER_HEADING,
  "T5-4": NO_NOTICE_INCONCLUSIVE_TEXT,
};
