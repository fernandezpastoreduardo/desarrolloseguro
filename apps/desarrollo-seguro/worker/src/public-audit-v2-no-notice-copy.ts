/**
 * Textos publicables de la regla de ausencia de aviso (`no_notice_unexempt_cookies_before_choice`).
 * El párrafo jurídico es el literal aprobado por el abogado (dictamen 37 §6, AMT1; copia en
 * agentic-guidelines/desarrollo-seguro/legal-dictamen-37-2026-12-24.md). No se reescribe ni se parafrasea.
 */

export type PublicAuditV2NoNoticeCopy = {
  title: string;
  legalDescription: readonly string[];
  specificDisclaimer: readonly string[];
};

export const PUBLIC_AUDIT_V2_NO_NOTICE_COPY: PublicAuditV2NoNoticeCopy = {
  title: "Instalación de cookies no exentas sin mecanismo visible de consentimiento",
  legalDescription: [
    "Durante la primera carga de la página analizada, realizada en un navegador sin cookies ni preferencias de consentimiento previamente almacenadas, se acreditó la instalación de cookies no exentas antes de una elección del usuario. Durante el periodo de observación no se identificó un mecanismo visible que permitiera manifestar el consentimiento antes de dicha instalación. Estos hechos pueden ser incompatibles con las obligaciones previstas en el artículo 22.2 de la Ley 34/2002, de servicios de la sociedad de la información y de comercio electrónico. La calificación administrativa de los hechos y la eventual imposición de medidas o sanciones corresponden a la autoridad competente.",
  ],
  specificDisclaimer: [
    "El resultado se fundamenta en las evidencias obtenidas durante una auditoría automatizada realizada sobre la página analizada, bajo las condiciones técnicas y temporales de la sesión de navegación.",
    "La identificación de mecanismos visibles de información y consentimiento se encuentra limitada a los elementos accesibles y observables durante dicha sesión, mediante técnicas de inspección automatizada y reconocimiento visual asistido por inteligencia artificial.",
    "El resultado no implica que dichos mecanismos sean inexistentes en otras páginas, dispositivos, ubicaciones geográficas o condiciones de navegación.",
    "La calificación de severidad y su repercusión sobre la puntuación corresponden a la metodología de evaluación de DesarrolloSeguro y no constituyen una calificación administrativa oficial ni una resolución sancionadora.",
  ],
};
