import type { AuxiliaryRequestCounter } from "./privacy-browser-request-gate.js";

/**
 * Presupuesto propio de cada prueba auxiliar sin cookies (recarga y contexto limpio de «repetido»/«almacenado»; recarga
 * de «almacenado» tras rechazar). Es independiente del presupuesto principal de la observación: sus peticiones y bytes
 * no suman al contador principal, y su agotamiento solo degrada la prueba que lo usa (`budget`). Spec:
 * agentic-guidelines/desarrollo-seguro/public-audit-v2-cookieless-identifier-tracking.md, «Presupuesto de las pruebas auxiliares».
 */

/** Peticiones que admite una prueba auxiliar. La número 301 se bloquea y la prueba queda en `budget`. */
export const COOKIELESS_AUX_MAX_REQUESTS = 300;
/** Bytes de cabeceras y cuerpo que admite una prueba auxiliar (16 MiB). */
export const COOKIELESS_AUX_MAX_RECEIVED_BYTES = 16 * 1024 * 1024;
/**
 * Tope duro desde el inicio de la observación para todas las pruebas auxiliares juntas. Ninguna prueba auxiliar puede
 * terminar después de este instante; si ya no queda tiempo, la prueba no se ejecuta y sale en `budget`.
 */
export const COOKIELESS_AUX_HARD_DEADLINE_MS = 100_000;

/**
 * Cupo de una prueba auxiliar. Cuenta peticiones (gate) y bytes recibidos (trackers auxiliares). Al agotarse aborta su
 * señal para que la prueba termine cooperativamente; nunca toca el contador principal.
 */
export class CookielessAuxBudget implements AuxiliaryRequestCounter {
  private requests = 0;
  private receivedBytes = 0;
  private exhaustedFlag = false;
  private readonly controller = new AbortController();

  constructor(
    private readonly maxRequests: number = COOKIELESS_AUX_MAX_REQUESTS,
    private readonly maxReceivedBytes: number = COOKIELESS_AUX_MAX_RECEIVED_BYTES,
  ) {}

  /** Se aborta en cuanto el cupo se agota. */
  get signal(): AbortSignal {
    return this.controller.signal;
  }

  get exhausted(): boolean {
    return this.exhaustedFlag;
  }

  get requestCount(): number {
    return this.requests;
  }

  get receivedByteCount(): number {
    return this.receivedBytes;
  }

  /** Cuenta una petición que llega a la puerta durante la prueba. `false` = bloqueada por cupo agotado. */
  countRequest(): boolean {
    if (this.exhaustedFlag) return false;
    this.requests += 1;
    if (this.requests > this.maxRequests) {
      this.exhaust();
      return false;
    }
    return true;
  }

  /** Suma bytes recibidos por una petición terminada durante la prueba. */
  addReceivedBytes(bytes: number): void {
    if (this.exhaustedFlag) return;
    this.receivedBytes += bytes;
    if (this.receivedBytes > this.maxReceivedBytes) this.exhaust();
  }

  private exhaust(): void {
    this.exhaustedFlag = true;
    this.controller.abort();
  }
}

/**
 * Milisegundos que puede durar una prueba auxiliar: el menor entre su tope propio y lo que queda hasta el tope duro desde
 * el inicio de la observación. `0` significa que no debe ejecutarse.
 */
export function auxProbeBudgetMs(probeBudgetMs: number, elapsedMs: number): number {
  return Math.max(0, Math.floor(Math.min(probeBudgetMs, COOKIELESS_AUX_HARD_DEADLINE_MS - elapsedMs)));
}
