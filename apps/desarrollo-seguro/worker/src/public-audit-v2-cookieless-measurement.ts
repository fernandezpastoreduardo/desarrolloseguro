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
import { runRepeatedIdentifierProbe, type RepeatProbeDeps } from "./public-audit-v2-cookieless-repeat.js";
import type { RepeatProofOutcome, StoredProofOutcome } from "./public-audit-v2-cookieless-result.js";
import type { PublicAuditTrackerCatalogV2 } from "./public-audit-v2-tracker-recognition-annotator.js";

export type { PublicAuditV2CookielessDiagnostic, PublicAuditV2CookielessDiagnosticWriter } from "./public-audit-v2-cookieless-diagnostics.js";

/**
 * Medición sin cookies (spec: agentic-guidelines/desarrollo-seguro/public-audit-v2-cookieless-identifier-tracking.md).
 * Coordina una observación: el generador de huellas (una sal por observación), el registro de la primera carga y la
 * prueba «almacenado» (C2a). La prueba «repetido» (C2b) usa el mismo generador a través de `createLoadRecorder`.
 *
 * Privacidad: valores y URLs no salen de este módulo; solo huellas HMAC y códigos de diagnóstico cerrados.
 */

export type PublicAuditV2CookielessOptions = {
  catalog: PublicAuditTrackerCatalogV2;
  writeDiagnostic?: PublicAuditV2CookielessDiagnosticWriter;
};

/** Lector de valores guardados, inyectable: en producción lee la página y las cookies; en pruebas, una lista fija. */
export type StoredValuesReader = () => Promise<string[]>;

/** Entrada de la prueba «repetido» desde la observación: la página, sus peticiones de la primera carga y el contexto limpio. */
export type RepeatMeasurementInput = {
  page: Page;
  requestedHostname: string;
  /** Peticiones de la primera carga, en el orden del tracker. */
  entries: readonly PublicAuditV2BrowserThirdPartyRequest[];
  /** Fábrica de contexto limpio con la misma política de red; el llamador lo registra para cerrarlo siempre. */
  openCleanContext: () => Promise<BrowserContext>;
  signal: AbortSignal;
  quietWindowMs: number;
  quietMaxWaitMs: number;
  budgetMs?: number;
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
  createLoadRecorder(): CookielessLoadRecorder {
    return new CookielessLoadRecorder({ catalog: this.options.catalog, fingerprinter: this.fingerprinter, emit: this.emit });
  }

  /** Registra la primera carga: la petición viva solo aporta huellas y proveedor. */
  recordTrackedRequest(request: Request, entry: PublicAuditV2BrowserThirdPartyRequest): void {
    this.firstLoad.recordTrackedRequest(request, entry);
  }

  recordTrackedResponse(response: Response, entry: PublicAuditV2BrowserThirdPartyRequest): void {
    this.firstLoad.recordTrackedResponse(response, entry);
  }

  /** Huellas de la primera carga por proveedor: entrada de la prueba «repetido». */
  firstLoadFingerprints(entries: readonly PublicAuditV2BrowserThirdPartyRequest[]): Map<string, string[]> {
    return this.firstLoad.fingerprintsByProvider(entries);
  }

  /** Prueba «repetido» (C2b). Si la primera carga no es fiable, no se intenta: el resultado es `failed`. */
  async measureRepeated(input: RepeatMeasurementInput): Promise<RepeatProofOutcome> {
    if (this.firstLoad.failed) return { status: "failed" };
    const deps: RepeatProbeDeps = {
      page: input.page,
      requestedHostname: input.requestedHostname,
      firstLoad: this.firstLoadFingerprints(input.entries),
      createRecorder: () => this.createLoadRecorder(),
      openCleanContext: input.openCleanContext,
      signal: input.signal,
      emit: this.emit,
      quietWindowMs: input.quietWindowMs,
      quietMaxWaitMs: input.quietMaxWaitMs,
      ...(input.budgetMs === undefined ? {} : { budgetMs: input.budgetMs }),
    };
    return runRepeatedIdentifierProbe(deps);
  }

  /**
   * Prueba «almacenado» (C2a): proveedores cuya petición válida de la primera carga lleva un identificador igual a un
   * valor guardado. Un fallo de lectura o de huellas da `failed`, sin proveedores.
   */
  async measureStored(
    readStoredValues: StoredValuesReader,
    entries: readonly PublicAuditV2BrowserThirdPartyRequest[],
  ): Promise<StoredProofOutcome> {
    if (this.firstLoad.failed) return { status: "failed" };
    let stored: string[];
    try {
      stored = fingerprintStoredValues(await readStoredValues(), this.fingerprinter);
    } catch {
      this.emit("stored_values", "stored_values_read_failed");
      return { status: "failed" };
    }
    if (this.firstLoad.failed) return { status: "failed" };
    const fingerprintsByProvider = this.firstLoad.storedMatchesByProvider(entries, stored);
    return { status: "completed", providerIds: Object.keys(fingerprintsByProvider), fingerprintsByProvider };
  }
}

