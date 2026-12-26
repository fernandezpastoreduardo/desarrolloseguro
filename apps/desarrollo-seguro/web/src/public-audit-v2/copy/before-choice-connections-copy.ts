/**
 * Textos de las comunicaciones anteriores a la elección. Literales: intento bloqueado (dictamen 52), envío completado y
 * hecho no concluyente (criterios del dictamen 51), reCAPTCHA (decisión del usuario, 2026-12-25). El resto son
 * provisionales y están anotados en `textos-a-comprobar-por-el-abogado.md`.
 */
export const TITLE = "Comunicaciones anteriores a tu elección";

export const PRECEPTS = "Preceptos potencialmente aplicables: artículo 22.2 de la LSSI y artículo 6 del RGPD. Autoridad: Agencia Española de Protección de Datos (AEPD).";

export const blockedAttempt = (recipient: string, content: string): string =>
  `Antes de cualquier interacción, la página generó una petición dirigida a ${recipient} que contenía ${content}. El análisis bloqueó la comunicación antes de su entrega. Este resultado acredita un intento de transmisión, pero no confirma la recepción efectiva por el tercero en esta observación.`;

export const failedAttempt = (recipient: string, content: string): string =>
  `Antes de cualquier elección, la página intentó enviar a ${recipient} ${content}.`;

export const sent = (recipient: string, withData: boolean): string =>
  `Antes de cualquier elección, se observó el envío a un tercero de un identificador${withData ? " y datos de navegación o del dispositivo" : ""} con una finalidad no estrictamente necesaria para mostrar la página o prestar el servicio solicitado. Destinatario: ${recipient}.`;

/** Provisional (P6-1): lo observado que ayuda a entender la resta. Nunca afirma lo que no se comprobó. */
export const sendingTraits = (recipient: string, sent: boolean, cookieless: boolean, notPersisted: boolean): string => {
  const traits = [
    ...(cookieless ? ["sin cookies del proveedor"] : []),
    ...(notPersisted ? ["con un identificador no persistente (distinto en cada carga y no encontrado guardado en el navegador)"] : []),
  ].join(" y ");
  return `${recipient}: en las dos cargas analizadas, el envío se ${sent ? "hizo" : "intentó"} ${traits}.`;
};

export const OWN_MEASUREMENT_SENT = "Antes de cualquier elección, la página envió al propio sitio un identificador de medición.";

export const ownMeasurementAttempt = (blocked: boolean): string =>
  `Antes de cualquier elección, la página intentó enviar al propio sitio un identificador de medición.${blocked ? " El análisis bloqueó el envío." : ""}`;

export const stored = (provider: string, purpose: "analytics" | "advertising"): string =>
  `Antes de cualquier elección, quedó guardado en el navegador un identificador persistente de ${provider} con finalidad de ${purpose === "analytics" ? "analítica" : "publicidad"}.`;

export const recaptchaUnprotected = (persistentCookie: boolean): string =>
  `Antes de cualquier interacción, se cargó reCAPTCHA${persistentCookie ? " y se observó una cookie persistente" : ""}. En la vista analizada no había ningún formulario ni campo de entrada que requiriera esa protección.`;

export const RECAPTCHA_PROTECTED = "Antes de cualquier interacción, se cargó reCAPTCHA en una vista con un formulario o un campo de entrada que puede requerir esa protección.";
export const RECAPTCHA_UNKNOWN = "Antes de cualquier interacción, se cargó reCAPTCHA. El análisis no pudo determinar si la vista tenía un formulario que requiriera esa protección.";
export const RECAPTCHA_WITHOUT_IDENTIFIER = "Antes de cualquier interacción, se cargó reCAPTCHA. No se observó que guardara ni enviara un identificador.";

export const RECAPTCHA_NOT_CONFIRMED = "Antes de cualquier interacción, se cargó reCAPTCHA y se observó que guardaba o enviaba un identificador. El análisis no pudo confirmar en las dos cargas que la vista careciera de un formulario que requiriera esa protección.";

export const OBSERVED_SUMMARY = "Otras comunicaciones observadas";

export const OBSERVED = {
  purpose_undetermined: "Antes de cualquier interacción con la página o con su aviso de consentimiento, se observó una comunicación a un tercero no identificado por nuestro catálogo que incluía un identificador y datos de navegación o del dispositivo. No se ha podido determinar si la comunicación era estrictamente necesaria para la seguridad o para un servicio solicitado, ni cuál era su finalidad.",
  purpose_undetermined_without_data: "Antes de cualquier interacción con la página o con su aviso de consentimiento, se observó una comunicación a un tercero no identificado por nuestro catálogo que incluía un identificador. No se ha podido determinar si la comunicación era estrictamente necesaria para la seguridad o para un servicio solicitado, ni cuál era su finalidad.",
  purpose_undetermined_identified: "Antes de cualquier interacción con la página o con su aviso de consentimiento, se observó una comunicación a un tercero que incluía un identificador y datos de navegación o del dispositivo. No se ha podido determinar si la comunicación era estrictamente necesaria para la seguridad o para un servicio solicitado, ni cuál era su finalidad.",
  purpose_undetermined_identified_without_data: "Antes de cualquier interacción con la página o con su aviso de consentimiento, se observó una comunicación a un tercero que incluía un identificador. No se ha podido determinar si la comunicación era estrictamente necesaria para la seguridad o para un servicio solicitado, ni cuál era su finalidad.",
  unvarying_identifier: "comunicación con un identificador que fue el mismo en las dos cargas; no se ha podido determinar que identifique al visitante.",
  own_host_identifier: "comunicación al propio sitio con un identificador; no se ha podido determinar su finalidad.",
  content_not_decoded: "comunicación con un contenido que no se pudo leer.",
  antifraud_service: "comunicación de reCAPTCHA con un identificador; se valora en la regla de reCAPTCHA.",
  data_without_identifier: "comunicación con datos, sin identificador reconocido.",
} as const;

export const ANONYMOUS_MEASUREMENT = "Se observó una medición propia sin identificadores en la petición, sin almacenamiento en el navegador asociado a ella ni envío a terceros. El análisis no puede comprobar cómo trata el servidor esos datos.";
export const RESOURCE_WITHOUT_DATA = "recurso sin datos añadidos.";

const CONTENT = {
  user: "un identificador de usuario",
  session: "un identificador de sesión",
  device: "un identificador del dispositivo",
  click: "un identificador de clic publicitario",
  stored_value: "un valor guardado en el navegador",
  hostname: "un identificador en el nombre del servidor",
  page_url: "la dirección de la página",
  page_title: "el título de la página",
  browser_device: "datos del navegador o del dispositivo",
} as const;

export function contentList(kinds: readonly (keyof typeof CONTENT)[]): string {
  const parts = kinds.map((kind) => CONTENT[kind]);
  return parts.length < 2 ? parts.join("") : `${parts.slice(0, -1).join(", ")} y ${parts.at(-1)}`;
}

/** Literal de reserva de P5 a P7 cuando no hay evidencia guardada. */
export const EVIDENCE_NOT_STORED = "Se observó este hecho antes de cualquier elección, pero no se pudo conservar la evidencia que lo acredita, así que no resta puntos.";
