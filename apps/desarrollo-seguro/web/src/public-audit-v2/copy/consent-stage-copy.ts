import type {
  PublishedConsentStageMotiveV2,
  PublishedConsentStageNoteV2,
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

/** Dictamen n.º 43, literal recibido de la central. */
export const RECOGNIZED_EXEMPTION_UNDETERMINED_LITERAL =
  "Tecnología reconocida; no se ha podido determinar su exención con la información observada.";

export const CONSENT_STAGE_MOTIVE_COPY: Readonly<Record<PublishedConsentStageMotiveV2, ConsentStageMotiveCopy>> = {
  no_unexempt_cookies_two_loads: {
    status: "not_applicable",
    source: "Dictamen n.º 16, A1 (redacción autónoma)",
    paragraphs: [
      "Durante las dos cargas independientes realizadas no se han identificado tecnologías sujetas a consentimiento ni mecanismos destinados a gestionarlo. Esta comprobación no resulta aplicable dentro del alcance del análisis realizado.",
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
    source: "Dictamen n.º 16, B3 (redacción autónoma)",
    paragraphs: [
      "No se ha localizado información específica sobre el uso de cookies y tecnologías similares en los elementos examinados durante el análisis. Este resultado no permite determinar si dicha información está disponible por otros medios.",
      "La información puede estar incorporada a una política de privacidad u otro documento accesible. No es jurídicamente imprescindible que exista una página independiente denominada «Política de cookies».",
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
    source: "Dictamen n.º 16, C12",
    paragraphs: ["Se localizó una referencia a la información sobre cookies del sitio, pero no fue posible consultar su contenido."],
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
  recognized_exemption_undetermined: {
    status: "indeterminate",
    source: "Dictamen n.º 43 (literal recibido de la central)",
    paragraphs: [RECOGNIZED_EXEMPTION_UNDETERMINED_LITERAL],
  },
  third_party_unresponsive: {
    status: "indeterminate",
    source: "PROVISIONAL, pendiente del abogado (mac/tercero, paso 3)",
    paragraphs: [
      "Un servicio externo no respondió y, por ello, no se ha podido comprobar si el sitio muestra un aviso de cookies ni si instala seguimiento antes de que el visitante elija. Lo que sí se detectó se ha tenido en cuenta. Es un problema de ese servicio en ese momento, no un hallazgo sobre el sitio.",
    ],
  },
};

/**
 * Qué servicios no respondieron (PROVISIONAL, pendiente del abogado). Los dominios se escriben tal como llegan del
 * informe, entre comillas; nunca se interpretan como enlaces.
 */
export function unresponsiveThirdPartiesParagraph(hosts: readonly string[]): string {
  const names = hosts.map((host) => `«${host}»`).join(", ");
  return hosts.length === 1
    ? `Mientras cargaba la página, el servicio ${names} no respondió durante más de 10 segundos, ni al repetir la carga.`
    : `Mientras cargaba la página, los servicios ${names} no respondieron durante más de 10 segundos, ni al repetir la carga.`;
}

/**
 * «No aplica» cuando se vio un aviso o una preferencia (CLAVES, PROVISIONAL): el literal A1 solo vale si no se vio nada.
 * Frases que acompañan a las notas y sustituyen a A1.
 */
export const CONSENT_STAGE_NOT_APPLICABLE_PARTS = {
  preferenceAmongOthers: "Observamos una preferencia de la web, que no identifica a nadie.",
  noSubjectTechnologies: "No se han identificado tecnologías sujetas a consentimiento.",
  closing: "Esta comprobación no resulta aplicable dentro del alcance del análisis realizado.",
} as const;

/**
 * Claves con nombre de preferencia (CLAVES): lo comprobado o lo que faltó. Textos PROVISIONALES, sin dictamen: pendientes
 * del abogado. No las llaman exentas ni técnicas.
 */
export const CONSENT_STAGE_NOTE_COPY: Readonly<Record<PublishedConsentStageNoteV2, string>> = {
  preference_value_not_preference:
    "Al menos una clave con nombre de preferencia sigue sin reconocerse: su valor no se limita a una preferencia conocida.",
  preference_not_first_party:
    "Al menos una clave con nombre de preferencia sigue sin reconocerse: no está asociada al dominio del propio sitio.",
  preference_sent_in_request:
    "Al menos una clave con nombre de preferencia sigue sin reconocerse: se observó enviada en una petición o no se pudo descartar.",
  preference_no_visible_match:
    "Al menos una clave con nombre de preferencia sigue sin reconocerse: no se pudo relacionar su valor con nada visible en la página.",
  preference_not_stable_between_loads:
    "Al menos una clave con nombre de preferencia sigue sin reconocerse: cambió entre las dos cargas o no se pudo comparar.",
  web_preference_observed:
    "Al menos una clave es una preferencia de la web, según lo observado: valor de una lista cerrada de preferencias, sin identificador, visible en la página e igual en las dos cargas.",
  web_preference_storage_not_sent:
    "Esa preferencia está en el almacenamiento del navegador y no se observó en ninguna petición.",
  web_preference_cookie_sent_to_own_site:
    "Esa preferencia es una cookie: se envía al propio sitio, como todas las cookies, y no se observó enviada a terceros.",
  web_preference_no_expiry: "Esa preferencia se guarda en el almacenamiento local, sin caducidad.",
  web_preference_session: "Esa preferencia se conserva mientras dura la sesión del navegador.",
  web_preference_expires_within_year: "Esa preferencia se guarda en una cookie que caduca en un año o antes.",
  web_preference_expires_over_year: "Esa preferencia se guarda en una cookie que tarda más de un año en caducar.",
  // Dictamen n.º 12: 1.a (literal), 1.b (literal con la categoría «preferencias») y 1.c (adaptado: provisional).
  site_declares_technical:
    "El titular del sitio web declara que esta tecnología tiene una finalidad técnica o necesaria. Durante la auditoría no se ha podido verificar de manera independiente su finalidad efectiva ni determinar si concurren las condiciones de exención previstas en el artículo 22.2 de la LSSI.",
  site_declares_preferences:
    "Según la información publicada por el titular del sitio web, esta tecnología tiene una finalidad de preferencias. Su presencia ha sido detectada durante la sesión analizada, si bien no se ha podido verificar de manera independiente su finalidad efectiva ni determinar de forma concluyente su régimen de consentimiento.",
  site_technical_contradicts_catalog:
    "El titular del sitio web clasifica como técnica o necesaria una tecnología cuya identificación coincide con una tecnología asociada en el catálogo de referencia de DesarrolloSeguro a una finalidad no exenta. Esta diferencia constituye una discrepancia entre la información declarada y la clasificación de referencia, sin que permita determinar por sí sola la finalidad efectiva de la tecnología ni su régimen jurídico.",
  // Dictamen n.º 43 (literal).
  web_preference_is_only_key:
    "Solo se observó una preferencia de interfaz de la web. En las observaciones realizadas no se identificó un valor que identifique al usuario ni su envío a terceros.",
  recaptcha_exemption_undetermined:
    "Se detectaron claves que atribuimos a reCAPTCHA, de Google, un servicio que según su proveedor se usa contra abusos.",
  // Dictamen n.º 43 (literal).
  informational_notice_observed:
    "Durante las dos cargas independientes realizadas no se identificaron tecnologías sujetas a consentimiento. La web muestra un aviso informativo, sin opciones para elegir. Esta comprobación no resulta aplicable dentro del alcance del análisis realizado.",
  consent_notice_signals_observed: "Se detectaron indicios de un aviso; no se localizaron opciones para elegir.",
};

/** Textos de interfaz del detalle técnico de la cabecera (registro técnico, D-UI-6). */
export const CONSENT_STAGE_TECHNICAL_COPY = {
  summary: "Detalle técnico: estado y motivo de la etapa de consentimiento",
  statusTerm: "Estado de la etapa",
  motiveTerm: "Motivo",
} as const;
