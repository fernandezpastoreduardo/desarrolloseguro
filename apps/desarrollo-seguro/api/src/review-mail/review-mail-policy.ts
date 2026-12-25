/*
 * Política de la cola de correo de solicitudes (spec §16.5). Valores PROPUESTOS, pendientes de aprobación del
 * desarrollador; deben figurar en la especificación aprobada antes de activar la bandera en producción.
 */
export const REVIEW_MAIL_RETRY_DELAYS_MINUTES: readonly number[] = [1, 5, 15, 60, 240];
export const REVIEW_MAIL_MAX_ATTEMPTS = 5;
/** Arrendamiento de una entrada reclamada: si el proceso cae a mitad, la entrada vuelve a estar disponible. */
export const REVIEW_MAIL_LEASE_SECONDS = 600;
export const REVIEW_MAIL_BATCH_SIZE = 10;
/** Frecuencia de la pasada periódica. Las solicitudes nuevas se intentan en el momento, sin esperar a esta pasada. */
export const REVIEW_MAIL_TICK_MS = 60_000;
