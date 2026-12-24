import type {
  PublishedConsentStageMotiveV2,
  PublishedConsentStageStatusV2,
} from "@desarrolloseguro/core/public-audit-published-consent-stage-v2";

/**
 * Textos de la etapa de consentimiento, literales del dictamen n.º 16 (apartados A, B y C), versionados y nunca
 * generados (dictamen 16, requisito 3.1). La fuente de cada motivo va en `source`.
 *
 * `Record` sobre el tipo cerrado de motivos: un motivo nuevo sin texto rompe la compilación.
 */
export type ConsentStageMotiveCopy = {
  /** Estado de la etapa con el que se emite el motivo (coherencia comprobada por el presentador). */
  readonly status: PublishedConsentStageStatusV2;
  /** Apartado del dictamen n.º 16 del que procede el literal. */
  readonly source: string;
  /** Párrafos literales propios del motivo, en orden. */
  readonly paragraphs: readonly string[];
  /** Etiqueta pública propia del motivo, si no es la del estado («No evaluada», dictamen 37, punto 3). */
  readonly label?: string;
};

/** Etiquetas públicas por estado (dictamen 16, apartado B, tabla; apartado C, etiqueta única). */
export const CONSENT_STAGE_STATUS_LABELS: Readonly<Record<PublishedConsentStageStatusV2, string>> = {
  not_applicable: "No aplica",
  applicable: "Evaluada",
  indeterminate: "No concluyente",
};

/** Texto común de «No concluyente» (dictamen 16, C): va antes de la frase específica de cada motivo. */
export const CONSENT_STAGE_INDETERMINATE_COMMON =
  "No ha sido posible completar esta comprobación con la información obtenida. No se dispone de evidencia suficiente para emitir una conclusión sobre los aspectos pendientes de evaluación.";

/** Etiqueta «No evaluada» (dictamen 37, punto 3): la comprobación no llegó a ejecutarse. Distinta de «No concluyente». */
export const CONSENT_STAGE_NOT_EVALUATED_LABEL = "No evaluada";

/** Literal de «No evaluada» (dictamen 37, punto 3). La nota global, si se muestra, es provisional. */
export const CONSENT_STAGE_NOT_EVALUATED_TEXT =
  "No se realizó esta comprobación y no existe resultado para esta etapa. La nota global, si se muestra, es provisional y no incorpora esta comprobación.";

export const CONSENT_STAGE_MOTIVE_COPY: Readonly<Record<PublishedConsentStageMotiveV2, ConsentStageMotiveCopy>> = {
  no_unexempt_cookies_two_loads: {
    status: "not_applicable",
    source: "Dictamen n.º 37, punto 3 (texto «No aplica»)",
    paragraphs: [
      "Durante las dos cargas independientes realizadas no se identificaron tecnologías sujetas a consentimiento ni mecanismos destinados a gestionarlo. Esta comprobación no resulta aplicable dentro del alcance del análisis realizado.",
    ],
  },
  consent_control_located: {
    status: "applicable",
    source: "Dictamen n.º 16, B1",
    paragraphs: [
      "Se ha localizado al menos un control relacionado con la gestión del consentimiento. La evaluación se basa en los elementos identificados y en el comportamiento observado durante las comprobaciones realizadas.",
    ],
  },
  unexempt_cookies_normal_flow: {
    status: "applicable",
    source: "Dictamen n.º 16, B2",
    paragraphs: [
      "Se han identificado tecnologías sujetas a consentimiento previo durante la navegación analizada, antes de que se realizara ninguna elección. Su comportamiento se evalúa mediante las comprobaciones de consentimiento correspondientes.",
      "La afirmación de que una tecnología está sujeta a consentimiento requiere evidencia suficiente de su finalidad y de la operación observada. Una identificación meramente nominal o una declaración del sitio no bastan necesariamente.",
    ],
  },
  cookie_policy_not_located: {
    status: "applicable",
    source: "Dictamen n.º 37, punto 3 (texto «Evaluada» B3)",
    paragraphs: [
      "No se localizó información específica sobre el uso de cookies y tecnologías similares en los elementos examinados durante el análisis. Este resultado no permite determinar si dicha información está disponible por otros medios.",
    ],
  },
  location_not_declared: {
    status: "indeterminate",
    source: "Dictamen n.º 16, C1 (primer literal, decisión MVP)",
    paragraphs: ["No se ha podido confirmar que la observación se realizara desde la ubicación geográfica prevista para el análisis."],
  },
  clean_profile_not_observed: {
    status: "indeterminate",
    source: "Dictamen n.º 16, C2",
    paragraphs: ["No se pudo garantizar que la navegación partiera de un navegador sin preferencias guardadas."],
  },
  interaction_observed: {
    status: "indeterminate",
    source: "Dictamen n.º 16, C3",
    paragraphs: ["Se detectó una interacción durante una carga que debía observarse sin intervenir."],
  },
  page_load_incomplete: {
    status: "indeterminate",
    source: "Dictamen n.º 16, C4",
    paragraphs: ["No se pudo completar la observación de la carga de la página dentro del tiempo previsto para el análisis."],
  },
  observation_truncated: {
    status: "indeterminate",
    source: "Dictamen n.º 16, C5",
    paragraphs: ["La observación se interrumpió al alcanzar un límite técnico del análisis."],
  },
  observation_failed: {
    status: "indeterminate",
    source: "Dictamen n.º 16, C6",
    paragraphs: ["No se pudo capturar o leer la página analizada."],
  },
  storage_read_incomplete: {
    status: "indeterminate",
    source: "Dictamen n.º 16, C7",
    paragraphs: ["No se pudo leer por completo el almacenamiento del navegador antes de cualquier elección."],
  },
  loads_discordant: {
    status: "indeterminate",
    source: "Dictamen n.º 16, C8",
    paragraphs: ["Las dos cargas independientes de la página ofrecieron resultados distintos en elementos relevantes para esta comprobación."],
  },
  unrecognized_declared_tracking: {
    status: "indeterminate",
    source: "Dictamen n.º 16, C9",
    paragraphs: [
      "Se detectaron tecnologías no identificadas por nuestro catálogo que la política de cookies del sitio describe con finalidades que podrían requerir consentimiento. No se ha acreditado su finalidad efectiva.",
    ],
  },
  unrecognized_undeclared: {
    status: "indeterminate",
    source: "Dictamen n.º 16, C10",
    paragraphs: ["Se detectaron tecnologías no identificadas por nuestro catálogo cuya finalidad no ha podido determinarse."],
  },
  unrecognized_declared_technical: {
    status: "indeterminate",
    source: "Dictamen n.º 16, C11",
    paragraphs: [
      "Se detectaron tecnologías no identificadas por nuestro catálogo que la política de cookies del sitio describe como técnicas. No se ha podido verificar esa clasificación.",
    ],
  },
  cookie_policy_located_unread: {
    status: "indeterminate",
    source: "Dictamen n.º 37, punto 3 (C12: cierre aprobado; resto del literal, dictamen n.º 16)",
    paragraphs: ["Se localizó una referencia a la información sobre cookies del sitio, pero no fue posible acceder a su contenido."],
  },
  ambiguous_consent_control: {
    status: "indeterminate",
    source: "Dictamen n.º 16, C13",
    paragraphs: ["Se localizó un control cuyo texto no permite determinar si sirve para gestionar el consentimiento."],
  },
  consent_control_without_context: {
    status: "indeterminate",
    source: "Dictamen n.º 16, C14",
    paragraphs: [
      "Se localizaron controles cuyo texto podría estar relacionado con el consentimiento, pero no se pudo establecer su relación con el uso de cookies o tecnologías similares.",
    ],
  },
  // CAP4 (dictamen 37, punto 3): rechazo no observado con control localizado. La comprobación no llegó a ejecutarse:
  // «No evaluada» con su literal propio, sin el texto común de «No concluyente».
  reject_observation_not_evaluated: {
    status: "indeterminate",
    source: "Dictamen n.º 37, punto 3 (CAP4)",
    label: CONSENT_STAGE_NOT_EVALUATED_LABEL,
    paragraphs: [CONSENT_STAGE_NOT_EVALUATED_TEXT],
  },
};

/** Textos de interfaz del detalle técnico de la cabecera (registro técnico, D-UI-6). */
export const CONSENT_STAGE_TECHNICAL_COPY = {
  summary: "Detalle técnico: estado y motivo de la etapa de consentimiento",
  statusTerm: "Estado de la etapa",
  motiveTerm: "Motivo",
} as const;
