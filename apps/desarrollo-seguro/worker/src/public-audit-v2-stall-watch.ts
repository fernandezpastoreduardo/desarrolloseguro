/**
 * Tiempo máximo de un trabajo V2 sin avanzar: ni un evento de progreso ni el final de un paso interno.
 * Especificación: agentic-guidelines/desarrollo-seguro/public-audit-v2-stalled-job.md.
 */
export const PUBLIC_AUDIT_V2_STALL_TIMEOUT_MS = 300_000;

export type PublicAuditV2StallWatch = {
  /** Se resuelve si pasa el plazo entero sin ningún `touch`. */
  expired: Promise<void>;
  /** El trabajo ha avanzado: el plazo vuelve a empezar. */
  touch(): void;
  stop(): void;
};

export function createPublicAuditV2StallWatch(timeoutMs: number): PublicAuditV2StallWatch {
  let expire: () => void = () => undefined;
  const expired = new Promise<void>((resolve) => { expire = resolve; });
  let stopped = false;
  let timer = setTimeout(expire, timeoutMs);
  return {
    expired,
    touch() {
      if (stopped) return;
      clearTimeout(timer);
      timer = setTimeout(expire, timeoutMs);
    },
    stop() {
      stopped = true;
      clearTimeout(timer);
    },
  };
}
