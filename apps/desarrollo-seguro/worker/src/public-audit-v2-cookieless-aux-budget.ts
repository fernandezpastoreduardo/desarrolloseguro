import type { AuxiliaryRequestCounter } from "./privacy-browser-request-gate.js";

/**
 * Presupuesto propio de cada carga auxiliar sin cookies: la recarga de «almacenado»/«repetido», el contexto limpio de
 * «repetido» y la recarga de «almacenado» tras rechazar. Cada etapa tiene su cupo nuevo: una etapa agotada no consume
 * el de las demás. Es independiente del presupuesto principal de la observación: sus peticiones y bytes no suman al
 * contador principal, y su agotamiento solo degrada la prueba que la usa (`budget`). Spec:
 * agentic-guidelines/desarrollo-seguro/public-audit-v2-cookieless-identifier-tracking.md, «Presupuesto de las pruebas auxiliares».
 */

/**
 * Peticiones que admite cada etapa auxiliar. Dato medido en un sitio real (producción y laboratorio local): una carga hace unas 225
 * peticiones, y con un cupo compartido de 300 la recarga consumía 225 y el contexto limpio se cortaba en 76. Una web
 * real puede llegar a 225–300 peticiones por carga; el tope absoluto de la observación sigue siendo de 1000.
 */
export const COOKIELESS_AUX_MAX_REQUESTS = 500;
/** Bytes de cabeceras y cuerpo que admite cada etapa auxiliar (24 MiB). */
export const COOKIELESS_AUX_MAX_RECEIVED_BYTES = 24 * 1024 * 1024;
/**
 * Tope agregado por observación para la suma de todas las etapas auxiliares (recarga, contexto limpio y recarga tras
 * rechazar). Sin él, tres etapas de cupo propio podrían admitir hasta 1500 peticiones y 72 MiB. Cuando se alcanza, la
 * etapa en curso sale en `budget` y las siguientes no se ejecutan; el contador principal no cambia.
 */
export const COOKIELESS_AUX_TOTAL_MAX_REQUESTS = 1000;
/** Bytes agregados de todas las etapas auxiliares de una observación (48 MiB). */
export const COOKIELESS_AUX_TOTAL_MAX_RECEIVED_BYTES = 48 * 1024 * 1024;
/**
 * Tope duro desde el inicio de la observación para todas las pruebas auxiliares juntas. Ninguna prueba auxiliar puede
 * terminar después de este instante; si ya no queda tiempo, la prueba no se ejecuta y sale en `budget`.
 */
export const COOKIELESS_AUX_HARD_DEADLINE_MS = 100_000;

/**
 * Suma de todas las etapas auxiliares de una observación. Lo comparten las etapas abiertas por el mismo
 * `CookielessAuxStages`. Una vez agotada, ninguna petición ni byte adicional se admite en ninguna etapa.
 */
export class CookielessAuxTotals {
  private requests = 0;
  private receivedBytes = 0;
  private exhaustedFlag = false;

  constructor(
    private readonly maxRequests: number = COOKIELESS_AUX_TOTAL_MAX_REQUESTS,
    private readonly maxReceivedBytes: number = COOKIELESS_AUX_TOTAL_MAX_RECEIVED_BYTES,
  ) {}

  get exhausted(): boolean {
    return this.exhaustedFlag;
  }

  /** `false` si la petición agota el tope agregado o ya estaba agotado. */
  countRequest(): boolean {
    if (this.exhaustedFlag) return false;
    this.requests += 1;
    if (this.requests > this.maxRequests) this.exhaustedFlag = true;
    return !this.exhaustedFlag;
  }

  /** `false` si los bytes agotan el tope agregado o ya estaba agotado. */
  addReceivedBytes(bytes: number): boolean {
    if (this.exhaustedFlag) return false;
    this.receivedBytes += bytes;
    if (this.receivedBytes > this.maxReceivedBytes) this.exhaustedFlag = true;
    return !this.exhaustedFlag;
  }
}

/**
 * Cupo de una etapa auxiliar. Cuenta peticiones (gate) y bytes recibidos (trackers auxiliares). Al agotarse aborta su
 * señal para que la prueba termine cooperativamente; nunca toca el contador principal. Si se le pasa el agregado de la
 * observación, también debe respetar su tope; si el agregado ya está agotado, la etapa nace agotada.
 */
export class CookielessAuxBudget implements AuxiliaryRequestCounter {
  private requests = 0;
  private receivedBytes = 0;
  private exhaustedFlag = false;
  private readonly controller = new AbortController();

  constructor(
    private readonly maxRequests: number = COOKIELESS_AUX_MAX_REQUESTS,
    private readonly maxReceivedBytes: number = COOKIELESS_AUX_MAX_RECEIVED_BYTES,
    private readonly totals?: CookielessAuxTotals,
  ) {
    if (totals?.exhausted) this.exhaust();
  }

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
    const withinTotals = this.totals?.countRequest() ?? true;
    if (!withinTotals || this.requests > this.maxRequests) {
      this.exhaust();
      return false;
    }
    return true;
  }

  /** Suma bytes recibidos por una petición terminada durante la prueba. */
  addReceivedBytes(bytes: number): void {
    if (this.exhaustedFlag) return;
    this.receivedBytes += bytes;
    const withinTotals = this.totals?.addReceivedBytes(bytes) ?? true;
    if (!withinTotals || this.receivedBytes > this.maxReceivedBytes) this.exhaust();
  }

  private exhaust(): void {
    this.exhaustedFlag = true;
    this.controller.abort();
  }
}

/**
 * Contador que la puerta de peticiones activa durante una prueba auxiliar. Cada etapa abre su cupo nuevo con
 * `openStage`, y todas comparten el tope agregado de la observación. Una vez abierta una etapa, queda activa: las
 * peticiones que lleguen después de cerrarla (p. ej. entre dos etapas) cuentan contra esa última etapa, y si esta
 * está agotada se bloquean. Antes de la primera etapa no hay cupo y todas se bloquean. Nunca cuentan en el principal.
 */
export class CookielessAuxStages implements AuxiliaryRequestCounter {
  private active: CookielessAuxBudget | undefined;
  private readonly opened: CookielessAuxBudget[] = [];
  private readonly totals: CookielessAuxTotals;

  /** Por defecto, los cupos de producción; las pruebas pueden fijar otros límites. */
  constructor(
    private readonly maxRequests: number = COOKIELESS_AUX_MAX_REQUESTS,
    private readonly maxReceivedBytes: number = COOKIELESS_AUX_MAX_RECEIVED_BYTES,
    totalMaxRequests: number = COOKIELESS_AUX_TOTAL_MAX_REQUESTS,
    totalMaxReceivedBytes: number = COOKIELESS_AUX_TOTAL_MAX_RECEIVED_BYTES,
  ) {
    this.totals = new CookielessAuxTotals(totalMaxRequests, totalMaxReceivedBytes);
  }

  /**
   * Abre el cupo de una etapa nueva y lo deja activo. Si el tope agregado ya está agotado, la etapa nace agotada y sus
   * probes no deben ejecutar trabajo.
   */
  openStage(): CookielessAuxBudget {
    const budget = new CookielessAuxBudget(this.maxRequests, this.maxReceivedBytes, this.totals);
    this.active = budget;
    this.opened.push(budget);
    return budget;
  }

  /** `true` si alguna etapa de esta prueba ha agotado su cupo. */
  get exhausted(): boolean {
    return this.opened.some((budget) => budget.exhausted);
  }

  countRequest(): boolean {
    return this.active !== undefined && this.active.countRequest();
  }
}

/**
 * Milisegundos que puede durar una prueba auxiliar: el menor entre su tope propio y lo que queda hasta el tope duro desde
 * el inicio de la observación. `0` significa que no debe ejecutarse.
 */
export function auxProbeBudgetMs(probeBudgetMs: number, elapsedMs: number): number {
  return Math.max(0, Math.floor(Math.min(probeBudgetMs, COOKIELESS_AUX_HARD_DEADLINE_MS - elapsedMs)));
}
