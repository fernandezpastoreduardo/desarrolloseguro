/**
 * Textos publicables de la regla de ausencia de aviso (`no_notice_unexempt_cookies_before_choice`).
 * Son literales del dictamen #10 (2026-12-21), sección 4 de
 * agentic-guidelines/desarrollo-seguro/legal-dictamen-no-notice-cookies.md; los párrafos de calificación y sanción se
 * sustituyen por el literal prudente del dictamen 39, p.2. No se reescriben ni se parafrasean:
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
    "La evidencia conservada permite describir un hecho concreto y relacionarlo con el requisito jurídico indicado. La calificación administrativa definitiva corresponde, en su caso, a la autoridad competente.",
  ],
  specificDisclaimer: [
    "El resultado se fundamenta en las evidencias obtenidas durante una auditoría automatizada realizada sobre la página analizada, bajo las condiciones técnicas y temporales de la sesión de navegación.",
    "La identificación de mecanismos visibles de información y consentimiento se encuentra limitada a los elementos accesibles y observables durante dicha sesión, mediante técnicas de inspección automatizada y reconocimiento visual asistido por inteligencia artificial.",
    "El resultado no implica que dichos mecanismos sean inexistentes en otras páginas, dispositivos, ubicaciones geográficas o condiciones de navegación.",
    "La calificación de severidad y su repercusión sobre la puntuación corresponden a la metodología de evaluación de DesarrolloSeguro y no constituyen una calificación administrativa oficial ni una resolución sancionadora.",
  ],
};
