import type { Request, Response } from "playwright";
import type { PublicAuditV2BrowserThirdPartyRequest } from "./public-audit-v2-browser-observation-types.js";
import {
  createIdentifierFingerprinter,
  fingerprintStoredValues,
  type IdentifierFingerprinter,
} from "./public-audit-v2-identifier-fingerprints.js";
import {
  createCookielessDiagnosticEmitter,
  type CookielessDiagnosticEmitter,
  type PublicAuditV2CookielessDiagnosticWriter,
} from "./public-audit-v2-cookieless-diagnostics.js";
import { CookielessLoadRecorder } from "./public-audit-v2-cookieless-load-recorder.js";
import type { BrowserContext, Page } from "playwright";
import { runCookielessProofProbe, type RepeatProbeDeps } from "./public-audit-v2-cookieless-repeat.js";
import { afterRejectCookielessIdentifier, runStoredProofAfterReject } from "./public-audit-v2-cookieless-after-reject.js";
import type { PublicAuditV2AfterRejectMeasurement } from "./public-audit-v2-cookieless-after-reject.js";
import type { CookielessProofs } from "./public-audit-v2-cookieless-result.js";
import type { StoredValuesReader } from "./public-audit-v2-cookieless-stored-values.js";
import type { PublicAuditTrackerCatalogV2 } from "./public-audit-v2-tracker-recognition-annotator.js";
import type { CookielessAuxStages } from "./public-audit-v2-cookieless-aux-budget.js";

export type { PublicAuditV2CookielessDiagnostic, PublicAuditV2CookielessDiagnosticWriter } from "./public-audit-v2-cookieless-diagnostics.js";

/**
 * Medición sin cookies (spec: agentic-guidelines/desarrollo-seguro/public-audit-v2-cookieless-identifier-tracking.md).
 * Coordina una observación: el generador de huellas (una sal por observación), el registro de la primera carga y las
 * pruebas «almacenado» (con instantánea previa a la recarga) y «repetido», que comparten una única recarga.
 *
 * Privacidad: valores y URLs no salen de este módulo; solo huellas HMAC y códigos de diagnóstico cerrados.
 */

export type PublicAuditV2CookielessOptions = {
  catalog: PublicAuditTrackerCatalogV2;
  writeDiagnostic?: PublicAuditV2CookielessDiagnosticWriter;
};

/** Entrada de las pruebas sin cookies desde la observación: la página, sus peticiones de la primera carga y el contexto limpio. */
export type CookielessProofInput = {
  page: Page;
  requestedHostname: string;
  /** Peticiones de la primera carga, en el orden del tracker. */
  entries: readonly PublicAuditV2BrowserThirdPartyRequest[];
  /** Lector de valores guardados, llamado antes de la recarga (instantánea temporal de «almacenado»). */
  readStoredValues: StoredValuesReader;
  /** Fábrica de contexto limpio con la misma política de red; el llamador lo registra para cerrarlo siempre. */
  openCleanContext: () => Promise<BrowserContext>;
  signal: AbortSignal;
  quietWindowMs: number;
  quietMaxWaitMs: number;
  /** Tiempo de la prueba «repetido»/«almacenado» antes de elegir; `0` = no se ejecuta. */
  budgetMs?: number;
  /** Cupos de las cargas auxiliares de esta prueba: cada carga abre el suyo. */
  stages: CookielessAuxStages;
};

/** Entrada de la prueba «almacenado» tras rechazar: la página ya tras el clic verificado y sus límites de espera. */
export type CookielessAfterRejectInput = {
  /** Dice si el análisis bloqueó una petición de la recarga (intento). */
  wasBlocked?: (request: Request) => boolean;
  /** Valores de cookies de medición documentadas por nombre en el catálogo. */
  readMeasurementValues?: StoredValuesReader;
  page: Page;
  requestedHostname: string;
  readStoredValues: StoredValuesReader;
  signal: AbortSignal;
  quietWindowMs: number;
  quietMaxWaitMs: number;
  /** Presupuesto de la prueba; por defecto `COOKIELESS_AFTER_REJECT_BUDGET_MS`. `0` = no se ejecuta. */
  budgetMs?: number;
  /** Cupo propio de la recarga tras rechazar. */
  stages: CookielessAuxStages;
};

export class CookielessIdentifierMeasurement {
  private readonly fingerprinter: IdentifierFingerprinter = createIdentifierFingerprinter();
  private readonly emit: CookielessDiagnosticEmitter;
  private readonly firstLoad: CookielessLoadRecorder;

  constructor(private readonly options: PublicAuditV2CookielessOptions) {
    this.emit = createCookielessDiagnosticEmitter(options.writeDiagnostic);
    this.firstLoad = this.createLoadRecorder();
  }

  /** Registro de una carga adicional (recarga o contexto limpio) que comparte la sal de la observación. */
  createLoadRecorder(
    wasBlocked?: (request: Request) => boolean, measurementFingerprints?: ReadonlySet<string>,
  ): CookielessLoadRecorder {
    return new CookielessLoadRecorder({
      catalog: this.options.catalog, fingerprinter: this.fingerprinter, emit: this.emit,
      ...(wasBlocked === undefined ? {} : { wasBlocked }),
      ...(measurementFingerprints === undefined ? {} : { measurementFingerprints }),
    });
  }

  /** Registra la primera carga: la petición viva solo aporta huellas y proveedor. */
  recordTrackedRequest(request: Request, entry: PublicAuditV2BrowserThirdPartyRequest): void {
    this.firstLoad.recordTrackedRequest(request, entry);
  }

  recordTrackedResponse(response: Response, entry: PublicAuditV2BrowserThirdPartyRequest): void {
    this.firstLoad.recordTrackedResponse(response, entry);
  }

  /**
   * Prueba «almacenado» tras rechazar (variante posterior al rechazo verificado). Misma prueba temporal que antes de elegir,
   * sin «repetido» ni contexto limpio, con presupuesto propio. Solo se llama cuando el rechazo quedó aplicado.
   */
  async measureAfterReject(input: CookielessAfterRejectInput): Promise<PublicAuditV2AfterRejectMeasurement> {
    const outcome = await runStoredProofAfterReject({
      page: input.page,
      requestedHostname: input.requestedHostname,
      readStoredFingerprints: async () => fingerprintStoredValues(await input.readStoredValues(), this.fingerprinter),
      readMeasurementFingerprints: async () =>
        fingerprintStoredValues(await input.readMeasurementValues?.() ?? [], this.fingerprinter),
      createRecorder: (measured) => this.createLoadRecorder(input.wasBlocked, measured),
      signal: input.signal,
      emit: this.emit,
      quietWindowMs: input.quietWindowMs,
      quietMaxWaitMs: input.quietMaxWaitMs,
      ...(input.budgetMs === undefined ? {} : { budgetMs: input.budgetMs }),
      stages: input.stages,
    });
    return afterRejectCookielessIdentifier(outcome);
  }

  /** Huellas de la primera carga por proveedor: entrada de la prueba «repetido». */
  firstLoadFingerprints(entries: readonly PublicAuditV2BrowserThirdPartyRequest[]): Map<string, string[]> {
    return this.firstLoad.fingerprintsByProvider(entries);
  }

  /**
   * Pruebas «almacenado» y «repetido» de la observación, con una sola recarga (spec: «Prueba almacenada: criterio
   * temporal»). Si la primera carga no es fiable, no se intenta nada: ambas pruebas son `failed`.
   */
  async measureProofs(input: CookielessProofInput): Promise<CookielessProofs> {
    if (this.firstLoad.failed) return { stored: { status: "failed" }, repeat: { status: "failed" } };
    const deps: RepeatProbeDeps = {
      page: input.page,
      requestedHostname: input.requestedHostname,
      firstLoad: this.firstLoadFingerprints(input.entries),
      readStoredFingerprints: async () => fingerprintStoredValues(await input.readStoredValues(), this.fingerprinter),
      createRecorder: () => this.createLoadRecorder(),
      openCleanContext: input.openCleanContext,
      signal: input.signal,
      emit: this.emit,
      quietWindowMs: input.quietWindowMs,
      quietMaxWaitMs: input.quietMaxWaitMs,
      ...(input.budgetMs === undefined ? {} : { budgetMs: input.budgetMs }),
      stages: input.stages,
    };
    return runCookielessProofProbe(deps);
  }
}
