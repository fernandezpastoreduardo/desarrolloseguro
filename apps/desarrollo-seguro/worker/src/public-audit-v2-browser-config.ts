/**
 * Bandera del procesador V2 con navegador (W5). Apagada por defecto. Solo tiene efecto junto con
 * `DS_PUBLIC_AUDIT_V2_WORKER_ENABLED=true`: sin consumidor no se abre ninguna conexión al coordinador.
 * Cualquier valor distinto de `true`/`false` aborta el arranque antes de abrir recursos.
 */
export function resolvePublicAuditV2BrowserEnabled(environment: NodeJS.ProcessEnv): boolean {
  const value = environment.DS_PUBLIC_AUDIT_V2_BROWSER_ENABLED;
  if (value === undefined || value === "false") return false;
  if (value === "true") return true;
  throw new Error("public_audit_v2_browser_flag_invalid");
}

/**
 * Bandera del paso 2a de la observación posterior al rechazo. Apagada por defecto. Solo tiene efecto si
 * `DS_PUBLIC_AUDIT_V2_BROWSER_ENABLED=true`: sin navegador V2 no se pide ninguna observación de rechazo.
 * Cualquier valor distinto de `true`/`false` aborta el arranque antes de abrir recursos.
 */
export function resolvePublicAuditV2BrowserRejectEnabled(environment: NodeJS.ProcessEnv): boolean {
  const value = environment.DS_PUBLIC_AUDIT_V2_BROWSER_REJECT_ENABLED;
  if (value === undefined || value === "false") return false;
  if (value === "true") return true;
  throw new Error("public_audit_v2_browser_reject_flag_invalid");
}

/**
 * Bandera de la medición sin cookies (C2a): identificadores transmitidos a proveedores y valores guardados. Apagada por
 * defecto. Solo tiene efecto si `DS_PUBLIC_AUDIT_V2_BROWSER_ENABLED=true`; el coordinador la comprueba también.
 * Cualquier valor distinto de `true`/`false` aborta el arranque antes de abrir recursos.
 */
export function resolvePublicAuditV2BrowserCookielessEnabled(environment: NodeJS.ProcessEnv): boolean {
  const value = environment.DS_PUBLIC_AUDIT_V2_BROWSER_COOKIELESS_ENABLED;
  if (value === undefined || value === "false") return false;
  if (value === "true") return true;
  throw new Error("public_audit_v2_browser_cookieless_flag_invalid");
}

/**
 * Bandera de las opciones de interés legítimo (pieza A): hecho medido antes de elegir y tras rechazar. Apagada por
 * defecto. Solo tiene efecto junto con `DS_PUBLIC_AUDIT_V2_BROWSER_ENABLED=true`; sin ella no se lee ningún panel LI.
 * Cualquier valor distinto de `true`/`false` aborta el arranque antes de abrir recursos.
 */
export function resolvePublicAuditV2BrowserLiOptionsEnabled(environment: NodeJS.ProcessEnv): boolean {
  const value = environment.DS_PUBLIC_AUDIT_V2_BROWSER_LI_OPTIONS_ENABLED;
  if (value === undefined || value === "false") return false;
  if (value === "true") return true;
  throw new Error("public_audit_v2_browser_li_options_flag_invalid");
}

/**
 * Bandera de la captura previa a elegir para la etapa de consentimiento (T2b, tarea 2): snapshot del aviso y nodos de
 * control de cada carga. Apagada por defecto. Solo tiene efecto junto con `DS_PUBLIC_AUDIT_V2_BROWSER_ENABLED=true`: con
 * ella apagada la entrada no pide captura y la observación no cambia. Cualquier valor distinto de `true`/`false` aborta el arranque.
 */
export function resolvePublicAuditV2ConsentStageEnabled(environment: NodeJS.ProcessEnv): boolean {
  const value = environment.DS_PUBLIC_AUDIT_V2_CONSENT_STAGE_ENABLED;
  if (value === undefined || value === "false") return false;
  if (value === "true") return true;
  throw new Error("public_audit_v2_consent_stage_flag_invalid");
}

/**
 * Bandera de la sonda de aviso de consentimiento visible (spec `public-audit-v2-consent-notice-visibility.md`). Apagada
 * por defecto. La lee el ejecutor del navegador (el coordinador la reenvía al contenedor) y solo tiene efecto junto con la
 * captura de la etapa de consentimiento. Cualquier valor distinto de `true`/`false` aborta el arranque.
 */
export function resolvePublicAuditV2ConsentNoticeEnabled(environment: NodeJS.ProcessEnv): boolean {
  const value = environment.DS_PUBLIC_AUDIT_V2_CONSENT_NOTICE_ENABLED;
  if (value === undefined || value === "false") return false;
  if (value === "true") return true;
  throw new Error("public_audit_v2_consent_notice_flag_invalid");
}

/**
 * Bandera de la lectura pasiva de la política de cookies (3b-5a). Apagada por defecto. Con ella apagada no se recogen
 * los enlaces de la portada para la política y no se lee ninguna página de política. Cualquier valor distinto de
 * `true`/`false` aborta el arranque.
 */
export function resolvePublicAuditV2CookiePolicyReadEnabled(environment: NodeJS.ProcessEnv): boolean {
  const value = environment.DS_PUBLIC_AUDIT_V2_COOKIE_POLICY_READ_ENABLED;
  if (value === undefined || value === "false") return false;
  if (value === "true") return true;
  throw new Error("public_audit_v2_cookie_policy_read_flag_invalid");
}

/**
 * Bandera de la etapa de rendimiento (tarea 7b de la spec de rendimiento). Apagada por defecto. Solo tiene efecto
 * junto con `DS_PUBLIC_AUDIT_V2_BROWSER_ENABLED=true`: con ella apagada no se abre ningún contexto de rendimiento y el
 * informe no cambia. La etapa viaja en la petición (`performance`).
 * Cualquier valor distinto de `true`/`false` aborta el arranque antes de abrir recursos.
 */
export function resolvePublicAuditV2BrowserPerformanceEnabled(environment: NodeJS.ProcessEnv): boolean {
  const value = environment.DS_PUBLIC_AUDIT_V2_BROWSER_PERFORMANCE_ENABLED;
  if (value === undefined || value === "false") return false;
  if (value === "true") return true;
  throw new Error("public_audit_v2_browser_performance_flag_invalid");
}

/**
 * Bandera del localizador de consentimiento V2 (CUB2): medir la visibilidad de los botones de rechazo y asignarles
 * . Apagada por defecto y no se enciende en ningún despliegue hasta aprobación expresa. Cualquier valor
 * distinto de / aborta el arranque.
 */
export function resolvePublicAuditV2ConsentLocatorV2Enabled(environment: NodeJS.ProcessEnv): boolean {
  const value = environment.DS_PUBLIC_AUDIT_V2_CONSENT_LOCATOR_V2_ENABLED;
  if (value === undefined || value === "false") return false;
  if (value === "true") return true;
  throw new Error("public_audit_v2_consent_locator_v2_flag_invalid");
}

/**
 * Bandera de la medición de accesibilidad (ACC1, tarjeta «Accesibilidad»). Apagada por defecto y encendida en
 * `compose.production.yaml`. Solo tiene efecto junto con `DS_PUBLIC_AUDIT_V2_BROWSER_ENABLED=true`: con ella apagada no se
 * pide ninguna medición y el informe no cambia. La etapa viaja en la petición (`accessibility`).
 * Cualquier valor distinto de `true`/`false` aborta el arranque antes de abrir recursos.
 */
export function resolvePublicAuditV2BrowserAccessibilityEnabled(environment: NodeJS.ProcessEnv): boolean {
  const value = environment.DS_PUBLIC_AUDIT_V2_BROWSER_ACCESSIBILITY_ENABLED;
  if (value === undefined || value === "false") return false;
  if (value === "true") return true;
  throw new Error("public_audit_v2_browser_accessibility_flag_invalid");
}

/** Todas las banderas de navegador de este fichero. `public-audit-v2-browser-flags-wiring.spec.ts` exige que no falte ninguna. */
const BROWSER_FLAGS: ReadonlyArray<readonly [string, (environment: NodeJS.ProcessEnv) => boolean]> = [
  ["DS_PUBLIC_AUDIT_V2_BROWSER_ENABLED", resolvePublicAuditV2BrowserEnabled],
  ["DS_PUBLIC_AUDIT_V2_BROWSER_REJECT_ENABLED", resolvePublicAuditV2BrowserRejectEnabled],
  ["DS_PUBLIC_AUDIT_V2_BROWSER_COOKIELESS_ENABLED", resolvePublicAuditV2BrowserCookielessEnabled],
  ["DS_PUBLIC_AUDIT_V2_BROWSER_LI_OPTIONS_ENABLED", resolvePublicAuditV2BrowserLiOptionsEnabled],
  ["DS_PUBLIC_AUDIT_V2_CONSENT_STAGE_ENABLED", resolvePublicAuditV2ConsentStageEnabled],
  ["DS_PUBLIC_AUDIT_V2_COOKIE_POLICY_READ_ENABLED", resolvePublicAuditV2CookiePolicyReadEnabled],
  ["DS_PUBLIC_AUDIT_V2_BROWSER_PERFORMANCE_ENABLED", resolvePublicAuditV2BrowserPerformanceEnabled],
  ["DS_PUBLIC_AUDIT_V2_CONSENT_LOCATOR_V2_ENABLED", resolvePublicAuditV2ConsentLocatorV2Enabled],
  ["DS_PUBLIC_AUDIT_V2_BROWSER_ACCESSIBILITY_ENABLED", resolvePublicAuditV2BrowserAccessibilityEnabled],
  ["DS_PUBLIC_AUDIT_V2_CONSENT_NOTICE_ENABLED", resolvePublicAuditV2ConsentNoticeEnabled],
  ["DS_PUBLIC_AUDIT_V2_CONSENT_SECOND_LAYER_ENABLED", resolvePublicAuditV2ConsentSecondLayerEnabled],
];

/**
 * Nombres de las banderas de navegador encendidas, que el coordinador reenvía al contenedor del navegador. Una bandera
 * declarada solo en el worker no llega al navegador. Un valor inválido aborta el arranque.
 */
export function resolvePublicAuditV2BrowserForwardedFlags(environment: NodeJS.ProcessEnv): string[] {
  return BROWSER_FLAGS.filter(([, resolve]) => resolve(environment)).map(([name]) => name);
}

/**
 * Bandera de la segunda capa del rechazo: un clic en «Configurar» y rechazo global. Apagada por defecto; solo actúa con el
 * localizador V2 encendido. Apagada, el paso se comporta como antes de existir. Cualquier valor distinto de `true`/`false`
 * aborta el arranque.
 */
export function resolvePublicAuditV2ConsentSecondLayerEnabled(environment: NodeJS.ProcessEnv): boolean {
  const value = environment.DS_PUBLIC_AUDIT_V2_CONSENT_SECOND_LAYER_ENABLED;
  if (value === undefined || value === "false") return false;
  if (value === "true") return true;
  throw new Error("public_audit_v2_consent_second_layer_flag_invalid");
}
