/**
 * Textos publicables de la regla de ausencia de aviso (`no_notice_unexempt_cookies_before_choice`).
 * Son literales del dictamen #10 (2026-12-21), sección 4 de
 * agentic-guidelines/desarrollo-seguro/legal-dictamen-no-notice-cookies.md. No se reescriben ni se parafrasean:
 * la prueba `public-audit-v2-no-notice-copy.spec.ts` lee ese archivo y compara cada párrafo.
 */

export type PublicAuditV2NoNoticeCopy = {
  title: string;
  legalDescription: readonly string[];
  specificDisclaimer: readonly string[];
};

export const PUBLIC_AUDIT_V2_NO_NOTICE_COPY: PublicAuditV2NoNoticeCopy = {
  title: "Instalación de cookies no exentas sin mecanismo visible de consentimiento",
  legalDescription: [
    "Durante la primera carga de la página analizada, en un navegador sin cookies ni preferencias de consentimiento previamente almacenadas, se ha acreditado la instalación de cookies no exentas de la obligación de obtener el consentimiento del usuario.",
    "Asimismo, durante el periodo de observación no se ha identificado un mecanismo visible que permita al usuario manifestar su consentimiento antes de dicha instalación.",
    "La instalación de estas cookies sin consentimiento previo resulta incompatible con las obligaciones establecidas en el artículo 22.2 de la Ley 34/2002, de servicios de la sociedad de la información y de comercio electrónico (LSSI).",
    "Esta conducta puede constituir una infracción administrativa leve conforme al artículo 38.4.g de la citada ley, sancionable con una multa de hasta 30.000 euros, de acuerdo con su artículo 39.1.c.",
    "La Agencia Española de Protección de Datos es el organismo competente para determinar la existencia de una infracción administrativa y, en su caso, imponer la sanción correspondiente, conforme al artículo 43.1 de la LSSI.",
  ],
  specificDisclaimer: [
    "El resultado se fundamenta en las evidencias obtenidas durante una auditoría automatizada realizada sobre la página analizada, bajo las condiciones técnicas y temporales de la sesión de navegación.",
    "La identificación de mecanismos visibles de información y consentimiento se encuentra limitada a los elementos accesibles y observables durante dicha sesión, mediante técnicas de inspección automatizada y reconocimiento visual asistido por inteligencia artificial.",
    "El resultado no implica que dichos mecanismos sean inexistentes en otras páginas, dispositivos, ubicaciones geográficas o condiciones de navegación.",
    "La calificación de severidad y su repercusión sobre la puntuación corresponden a la metodología de evaluación de DesarrolloSeguro y no constituyen una calificación administrativa oficial ni una resolución sancionadora.",
  ],
};
