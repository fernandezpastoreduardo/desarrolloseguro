import type { BrowserStatePhase } from "../report/blocks/browser-state-presenter.js";

/** Copy del bloque «Qué guarda tu navegador y con quién se conecta» (lámina UI-0, b60: copy nuevo aprobado). */
export const BROWSER_STATE_TITLE = "Qué guarda tu navegador y con quién se conecta";

export const BROWSER_STATE_MEANING =
  "Una cookie es un pequeño archivo que la web guarda en tu navegador. Un tercero es otra empresa a la que tu navegador llama mientras visitas la web.";

/** Textos de privacidad del bloque: literales, sin cambios respecto de la versión anterior de la sección. */
export const BROWSER_STATE_PUBLISHED_NOTE = "Se publican nombres de cookies, dominios y atributos. Nunca se publican sus valores.";

export const BROWSER_STATE_UNRECOGNIZED_KEYS_NOTE =
  "Por privacidad, no se publican los nombres de las claves de almacenamiento no reconocidas en nuestro catálogo. "
  + "Cada una aparece con una etiqueta numerada («clave no reconocida #1», «#2»…), que identifica la clave dentro de este informe.";

/** Literal del dictamen 49 (hecho observado, sin hallazgo). `clarity.ms/collect` va entre las dos partes. */
export const BROWSER_STATE_CLARITY_REQUEST_FACT = {
  beforeEndpoint: "Antes de cualquier elección en el aviso de consentimiento, se observó la carga de Microsoft Clarity y una petición a ",
  endpoint: "clarity.ms/collect",
  afterEndpoint: ". En esta observación no se ha podido determinar qué datos contenía la petición ni si implicaba acceso a información almacenada en el dispositivo.",
} as const;

/** Copy de cada fase: la misma estructura, con el texto del momento en que se observó el estado. */
export const BROWSER_STATE_PHASE_COPY: Readonly<Record<BrowserStatePhase, { id: string; eyebrow: string; intro: string }>> = {
  before_consent: {
    id: "public-audit-browser-state",
    eyebrow: "Estado observado antes de elegir",
    intro: "Estos elementos se observaron en el navegador antes de registrar cualquier elección de consentimiento.",
  },
  rejected: {
    id: "public-audit-browser-state-rejected",
    eyebrow: "Estado observado tras rechazar",
    intro: "Estos elementos se observaron en el navegador después de rechazar el consentimiento, con un único clic en el control de rechazo.",
  },
};

export const BROWSER_STATE_TECHNICAL_SUMMARY = "Detalle técnico: tabla de evidencias";
