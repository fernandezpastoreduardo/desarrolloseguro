/**
 * Contratos de la lectura de la página de política de cookies (CP2, Q7 y R8).
 * Solo tipos y constantes: la red real (HTTP directo y navegador) se inyecta desde fuera.
 */

/** Límites de Q7 para la página adicional de política. */
export const COOKIE_POLICY_PAGE_LIMITS = {
  /** Tiempo total de la lectura, incluidas redirecciones y navegador. */
  timeMs: 10_000,
  /** Tamaño máximo del cuerpo leído, en bytes. */
  maxBytes: 1024 * 1024,
  /** Peticiones máximas, contando redirecciones. */
  maxRequests: 3,
} as const;

/**
 * Motivos cerrados de no lectura (R7 y criterio 11). `too_large` por exceso de tamaño;
 * `read_limit_exceeded` por exceso de tiempo o de peticiones (decisión del desarrollador, 2026-12-21).
 */
export type CookiePolicyNotReadReason =
  | "not_found"
  | "inaccessible"
  | "not_interpretable"
  | "too_large"
  | "read_limit_exceeded";

/** Texto del motivo `read_limit_exceeded` (decisión del desarrollador, 2026-12-21). */
export const READ_LIMIT_EXCEEDED_MESSAGE = "La lectura superó el tiempo o el número de peticiones permitidos";

export type CookiePolicyBodyFormat = "html" | "text";

export type PolicyPortOptions = {
  readonly signal: AbortSignal;
  readonly maxBytes: number;
};

/**
 * Respuesta HTTP de una única petición GET sin formularios, sin cookies y sin redirecciones seguidas
 * (las redirecciones las sigue el lector, que cuenta cada petición).
 * `body` llega truncado en `maxBytes` y `exceededLimit` indica que el cuerpo real era mayor.
 */
export type PolicyHttpResponse =
  | {
      readonly kind: "response";
      readonly status: number;
      readonly contentType: string;
      readonly location: string | undefined;
      readonly body: string;
      readonly exceededLimit: boolean;
    }
  | { readonly kind: "failed" };

export interface PolicyHttpPort {
  get(url: URL, options: PolicyPortOptions): Promise<PolicyHttpResponse>;
}

/** Resultado de renderizar la página en un navegador sin interacción. */
export type PolicyBrowserRender =
  | { readonly kind: "rendered"; readonly html: string; readonly exceededLimit: boolean }
  | { readonly kind: "failed" };

/** Puerto de navegador: no lo implementa CP2. Sin él, la lectura HTTP insuficiente termina como no interpretable. */
export interface PolicyBrowserPort {
  render(url: URL, options: PolicyPortOptions): Promise<PolicyBrowserRender>;
}

/** Temporizadores inyectables para poder simular el reloj en las pruebas. */
export interface PolicyTimers {
  setTimeout(callback: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
}

export const systemPolicyTimers: PolicyTimers = {
  setTimeout: (callback, ms) => globalThis.setTimeout(callback, ms),
  clearTimeout: (handle) => globalThis.clearTimeout(handle as ReturnType<typeof globalThis.setTimeout>),
};
