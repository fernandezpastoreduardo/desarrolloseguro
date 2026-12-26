import type { PublicAuditV2TransparencyUnmeasured } from "./public-audit-v2-transparency-causes.js";
import type { PublicAuditV2BeforeChoiceStored } from "./public-audit-v2-before-choice-stored.js";
import type { PublicAuditBeforeChoiceConnectionsV1 } from "@desarrolloseguro/core/public-audit-before-choice-connections-v1";
import type { PublicAuditV2ClarityEvidence } from "./public-audit-v2-clarity-evidence.js";
import type { PublicAuditAttemptedCategoryV1 } from "@desarrolloseguro/core";
import { PRIVACY_BROWSER_BUDGET, type PublicAuditTransparencyMeasurementV1 } from "@desarrolloseguro/core";
import type { NavigationCauseCode } from "./public-audit-v2-browser-navigation-cause.js";
import type { PublicAuditV2RejectAmbiguityDetail } from "./public-audit-v2-consent-reject-ambiguity.js";
import type { PublicAuditV2LiPanelReading } from "./public-audit-v2-li-options-types.js";
import type { PublicAuditV2ConsentStageCapture } from "./public-audit-v2-consent-stage-transport.js";

/** Límites de cada lista del resultado. Superarlos produce un fallo cerrado, nunca un recorte silencioso. */
export const MAX_COOKIES = 400;
export const MAX_STORAGE_KEYS = 400;
export const MAX_THIRD_PARTY_REQUESTS = 400;

/** Presupuestos de navegación idénticos a V1 (`PRIVACY_BROWSER_BUDGET`): V2 nunca los supera. */
export const MAX_OBSERVATION_DURATION_MS = PRIVACY_BROWSER_BUDGET.durationMs;
export const MAX_OBSERVATION_REQUESTS = PRIVACY_BROWSER_BUDGET.requests;
export const MAX_OBSERVATION_RECEIVED_BYTES = PRIVACY_BROWSER_BUDGET.receivedBytes;

export const PUBLIC_AUDIT_V2_BROWSER_FAILURE_CODES = [
  "invalid_target",
  "invalid_proxy",
  "browser_launch_failed",
  "navigation_failed",
  "navigation_timeout",
  "navigation_no_response",
  "request_budget_exceeded",
  "observation_aborted",
  "observation_read_failed",
] as const;

export type PublicAuditV2BrowserFailureCode = (typeof PUBLIC_AUDIT_V2_BROWSER_FAILURE_CODES)[number];

export type PublicAuditV2BrowserCookie = {
  name: string;
  /** Dominio sin punto inicial y en minúsculas. */
  domain: string;
  secure: boolean;
  httpOnly: boolean;
  sameSite: "strict" | "lax" | "none" | "unspecified";
  session: boolean;
  setBy: "unknown";
};

export type PublicAuditV2BrowserWebStorageEntry = {
  storageKind: "local_storage" | "session_storage" | "indexed_db";
  keyName: string;
  hostname: string;
};

export type PublicAuditV2BrowserThirdPartyRequest = {
  hostname: string;
  resourceType: string;
  statusCode: number | null;
  outcome: "completed" | "failed" | "blocked" | "pending";
  hasIdentifierParam: boolean;
  documentedEndpoint?: "clarity_collect";
  attemptedCategories?: PublicAuditAttemptedCategoryV1[];
};

/** Carga de la portada: completa si llegó `load`, la red quedó en reposo y el documento principal respondió con código < 400. */
export type PublicAuditV2BrowserPageLoad = "complete" | "incomplete";

/**
 * Resultado de observar una portada antes de cualquier elección del usuario.
 * Cuando status es "failed", las listas van vacías, failureCode indica el motivo y pageLoad y pendingRequestCount son null.
 */
export type PublicAuditV2BrowserObservation = {
  status: "observed" | "failed";
  failureCode: PublicAuditV2BrowserFailureCode | null;
  requestedHostname: string;
  observedAt: string;
  /** Solo en "observed". "incomplete" marca que los datos reflejan la portada hasta el cierre, no la carga completa. */
  pageLoad: PublicAuditV2BrowserPageLoad | null;
  /** Peticiones abiertas al cerrar la observación: 0 si pageLoad es "complete". Solo un recuento, sin URLs. */
  pendingRequestCount: number | null;
  cookies: PublicAuditV2BrowserCookie[];
  webStorage: PublicAuditV2BrowserWebStorageEntry[];
  thirdPartyRequests: PublicAuditV2BrowserThirdPartyRequest[];
  /** Solo en la etapa de consentimiento: toda petición anterior a la elección, sin URLs ni valores. */
  beforeChoiceConnections?: PublicAuditBeforeChoiceConnectionsV1;
  /** Solo en la etapa de consentimiento: lo guardado antes de elegir y reCAPTCHA, sin valores. */
  beforeChoiceStored?: PublicAuditV2BeforeChoiceStored;
  /**
   * Entradas descartadas (no incluidas en las listas): hostname inválido, duplicadas o peticiones bloqueadas por
   * la puerta de peticiones. Una petición bloqueada nunca se observa como hecho.
   */
  discardedEntries: number;
  /**
   * Solo en "observed": cookies y entradas de almacenamiento que no se pudieron leer o representar (dominio no normalizable,
   * frame sin almacenamiento legible, IndexedDB sin nombre). No incluye duplicados ni peticiones bloqueadas por la puerta.
   * Ausente en observaciones antiguas: la completitud de D4 lo trata como no completa.
   */
  unreadEntries?: number;
  /**
   * Solo en "observed" y solo la pone el coordinador: faltan las estadísticas del proxy de egreso, así que no consta que
   * no cortara la carga. Ver `public-audit-v2-unverified-egress.ts`.
   */
  egressUnverified?: true;
  /**
   * Solo en "observed" con `pageLoad` "incomplete": la carga se agotó esperando (`load` o el reposo de red) con un código
   * HTTP menor que 400. Ausente en una portada de error, aunque también cuente como incompleta.
   */
  loadTimedOut?: true;
  /**
   * Solo en "failed" con navegación sin respuesta HTTP: causa interna cerrada que el ejecutor transporta al worker
   * para el diagnóstico interno. Nunca forma parte del informe publicado.
   */
  navigationCauseCode?: NavigationCauseCode;
  /**
   * Solo si se pidió `afterReject` en la entrada: lectura posterior al clic de rechazo (paso de consentimiento).
   * Ausente cuando no se pidió; nunca contiene textos, URLs ni valores.
   */
  afterReject?: PublicAuditV2AfterReject;
  /**
   * Solo si se pidió la medición sin cookies (C2a) y la observación fue `observed`. Solo categórico: proveedores con
   * prueba «almacenado». Nunca valores, huellas, sal, nombres de parámetro ni URLs.
   */
  cookielessIdentifier?: PublicAuditV2CookielessIdentifier;
  /**
   * Solo si se pidieron las opciones de interés legítimo (pieza A) y la observación fue `observed`: lectura del panel
   * visible antes de elegir (F0). Solo semántica y estado; nunca etiquetas, textos ni valores.
   */
  legitimateInterestOptions?: PublicAuditV2LiPanelReading;
  /** Solo en "observed" y si se pidió: medición de Transparencia. Contrato cerrado de core, solo estados y recuentos. */
  transparency?: PublicAuditTransparencyMeasurementV1;
  /** Solo junto a `transparency`: causa cerrada de cada señal sin medir. Solo para el diagnóstico interno. */
  transparencyUnmeasured?: PublicAuditV2TransparencyUnmeasured[];
  /**
   * Solo en "observed": captura previa a elegir para la etapa de consentimiento (T2b, tarea 1). Snapshot acotado y nodos de
   * control de la carga. Ausente en cualquier otro caso. Nunca se publica: solo alimenta la etapa.
   */
  consentStageCapture?: PublicAuditV2ConsentStageCapture;
  /** Solo si se pidió y hubo envíos abortados a Clarity antes de elegir. Nunca se publica: se cifra en el worker. */
  clarityEvidence?: PublicAuditV2ClarityEvidence[];
};

/**
 * Estados de la medición sin cookies. `not_measured_disabled` queda reservado: con la bandera apagada el campo no aparece.
 * `measured` solo si la prueba «almacenado» y la prueba «repetido» se completaron (spec C2b).
 */
export const PUBLIC_AUDIT_V2_COOKIELESS_STATUSES = [
  "measured",
  "not_measured_disabled",
  "not_measured_budget",
  "not_measured_failed",
] as const;

export type PublicAuditV2CookielessStatus = (typeof PUBLIC_AUDIT_V2_COOKIELESS_STATUSES)[number];

/** Pruebas que se completaron. `stored` aparece aunque «repetido» no se haya podido medir, y viceversa. */
export const PUBLIC_AUDIT_V2_COOKIELESS_COMPLETED_PROOFS = ["stored", "repeated"] as const;

export type PublicAuditV2CookielessCompletedProof = (typeof PUBLIC_AUDIT_V2_COOKIELESS_COMPLETED_PROOFS)[number];

/** Pruebas que acreditan un proveedor: «almacenado», «repetido» o ambas (solo posible en `measured`). */
export const PUBLIC_AUDIT_V2_COOKIELESS_PROOFS = ["stored", "repeated", "both"] as const;

export type PublicAuditV2CookielessProof = (typeof PUBLIC_AUDIT_V2_COOKIELESS_PROOFS)[number];

/** Proveedor del catálogo curado con una petición válida que lleva un identificador que cumple una prueba. */
export type PublicAuditV2CookielessProvider = {
  providerId: string;
  proof: PublicAuditV2CookielessProof;
};

/**
 * Resultado categórico. `completedProofs` dice qué pruebas se completaron (en orden canónico); `measured` exige las dos
 * y, sin «almacenado» completada, no hay `measured`. `providers` va ordenado por `providerId`, sin duplicados. Cada
 * proveedor solo lleva pruebas completadas: son evidencia positiva independiente y no convierten la medición en `measured`.
 */
export type PublicAuditV2CookielessIdentifier = {
  status: PublicAuditV2CookielessStatus;
  completedProofs: PublicAuditV2CookielessCompletedProof[];
  providers: PublicAuditV2CookielessProvider[];
};

/** Estados cerrados del rechazo. Una incertidumbre nunca es una fase observada: solo `applied` incluye lecturas. */
export const PUBLIC_AUDIT_V2_AFTER_REJECT_NON_APPLIED_STATUSES = [
  "control_not_found",
  "control_ambiguous",
  "click_not_applied",
  "click_uncertain",
  "capture_failed",
  "reading_failed",
] as const;

export type PublicAuditV2AfterRejectNonAppliedStatus = (typeof PUBLIC_AUDIT_V2_AFTER_REJECT_NON_APPLIED_STATUSES)[number];

/**
 * Motivo cerrado por el que una acción de clic no se aplicó o quedó incierta (INCREJ). Es la misma lista que la causa
 * de la acción de consentimiento; sirve al rechazo y a aceptar/retirar. Nunca contiene textos, etiquetas ni dominios.
 */
export const PUBLIC_AUDIT_V2_CONTROL_ACTION_CAUSES = [
  "consent_action_cancelled",
  "consent_action_input_invalid",
  "consent_capture_unavailable",
  "consent_control_stale",
  "consent_control_not_actionable",
  "consent_action_outcome_uncertain",
] as const;

export type PublicAuditV2ControlActionCause = (typeof PUBLIC_AUDIT_V2_CONTROL_ACTION_CAUSES)[number];

export function isPublicAuditV2ControlActionCause(value: unknown): value is PublicAuditV2ControlActionCause {
  return typeof value === "string" && (PUBLIC_AUDIT_V2_CONTROL_ACTION_CAUSES as readonly string[]).includes(value);
}

/** Qué se pulsó en una carga: evidencia del hecho `consentChoice`. */
export type PublicAuditV2ClickEvidence = {
  label: string | null;
  mechanism: "first_layer" | "second_layer" | "frame";
  cmp: "cookiebot" | "cookieyes" | "onetrust" | null;
};

/**
 * Resultado de la observación posterior al rechazo. Solo `applied` trae lecturas: cookies y almacenamiento con los
 * mismos topes que la observación previa, peticiones de terceros posteriores al clic (delta) y carga tras el clic.
 */
export type PublicAuditV2AfterReject =
  | {
      status: "applied";
      /** Instante canónico ISO del fin de la lectura posterior al clic (mismo formato que `observedAt` de la observación). */
      observedAt: string;
      cookies: PublicAuditV2BrowserCookie[];
      webStorage: PublicAuditV2BrowserWebStorageEntry[];
      thirdPartyRequests: PublicAuditV2BrowserThirdPartyRequest[];
      pageLoad: PublicAuditV2BrowserPageLoad;
      pendingRequestCount: number;
      /** Ausente en productores anteriores. */
      clicked?: PublicAuditV2ClickEvidence;
      /**
       * Solo si se pidió la medición sin cookies y el rechazo quedó aplicado: prueba «almacenado» tras rechazar (una
       * recarga posterior al rechazo). Sin prueba «repetido» en esta fase. Solo categórico; nunca valores ni huellas.
       */
      cookielessIdentifier?: PublicAuditV2CookielessIdentifier;
      /**
       * Proveedores vistos tras rechazar solo por un intento bloqueado. Sin confirmar en otra carga no se publican.
       */
      cookielessAttemptedProviders?: string[];
      /** De los anteriores, los que no tienen ninguna petición respondida con el valor. */
      cookielessBlockedProviders?: string[];
      /**
       * Solo si se pidieron las opciones de interés legítimo: lectura del panel visible tras el rechazo (F1). Se mide y se
       * valida, pero no se publica: no hay texto aprobado para esta fase.
       */
      legitimateInterestOptions?: PublicAuditV2LiPanelReading;
    }
  /** `ambiguity` solo con `control_ambiguous` y solo si el paso pudo describirla (CUB2). Ausente en productores anteriores. */
  | {
      status: PublicAuditV2AfterRejectNonAppliedStatus;
      ambiguity?: PublicAuditV2RejectAmbiguityDetail;
      /** Solo con `click_not_applied` o `click_uncertain` (INCREJ): motivo cerrado de la acción de clic. */
      causeCode?: PublicAuditV2ControlActionCause;
      /**
       * Solo con `control_not_found` o `control_ambiguous`: sin rechazo, se seleccionó «solo técnicas» o «solo funcionales».
       * El estado no cambia: nunca es un rechazo aplicado.
       */
      equivalentOption?: PublicAuditV2EquivalentOption;
    };

/** Opción equivalente seleccionada y lo leído después. */
export type PublicAuditV2EquivalentOption = {
  kind: "necessary_only" | "technical_only" | "functional_only";
  buttonLabel: string;
  layer: "first" | "second";
  exclusionsExplained: "yes" | "no" | "undetermined";
  explanationText: string | null;
  /** El aviso dice expresamente que la opción excluye todo lo no necesario. */
  nonNecessaryExcluded: boolean;
  /** Lo que la configuración del CMP da por aceptado tras el clic; `null`: no se sabe. */
  cmpScope: "all_non_necessary" | "includes_optional" | null;
  outcome:
    | {
        status: "applied";
        observedAt: string;
        cookies: PublicAuditV2BrowserCookie[];
        webStorage: PublicAuditV2BrowserWebStorageEntry[];
        thirdPartyRequests: PublicAuditV2BrowserThirdPartyRequest[];
        pageLoad: PublicAuditV2BrowserPageLoad;
        pendingRequestCount: number;
        clicked?: PublicAuditV2ClickEvidence;
      }
    | { status: "click_not_applied" | "click_uncertain" | "reading_failed" };
};
