import type { Request, Response } from "playwright";
import { recognizedNonNecessaryProviderIdForRecognitionV1 } from "@desarrolloseguro/core";
import type { PublicAuditV2BrowserThirdPartyRequest } from "./public-audit-v2-browser-observation-types.js";
import { extractIdentifierFingerprints, type IdentifierFingerprinter } from "./public-audit-v2-identifier-fingerprints.js";
import { isRealNetworkResponse } from "./public-audit-v2-network-response.js";
import type { CookielessDiagnosticEmitter } from "./public-audit-v2-cookieless-diagnostics.js";
import { hostRecognition, type PublicAuditTrackerCatalogV2 } from "./public-audit-v2-tracker-recognition-annotator.js";

/**
 * Registro de huellas de UNA carga (primera carga, recarga o contexto limpio). Comparte el generador de huellas con el
 * resto de la observación, así que las huellas de distintas cargas son comparables.
 *
 * Criterio de petición válida (spec C2b): solo cuenta una petición a un proveedor del catálogo con respuesta real del
 * servidor (2xx/3xx). Las redirecciones internas de Chromium por HSTS (cabecera `non-authoritative-reason: HSTS`), las
 * peticiones fallidas, bloqueadas o pendientes no cuentan. Solo se guardan huellas y el proveedor, nunca la URL.
 */

export type CookielessLoadOptions = {
  catalog: PublicAuditTrackerCatalogV2;
  fingerprinter: IdentifierFingerprinter;
  emit: CookielessDiagnosticEmitter;
};

type LoadRecord = {
  providerId: string;
  fingerprints: string[];
  realResponse: boolean;
};

export class CookielessLoadRecorder {
  private readonly records = new Map<PublicAuditV2BrowserThirdPartyRequest, LoadRecord>();
  private requestFailed = false;

  constructor(private readonly options: CookielessLoadOptions) {}

  /** True si alguna huella de la carga no pudo calcularse: la carga no es fiable. */
  get failed(): boolean {
    return this.requestFailed;
  }

  /**
   * Registra las huellas de una petición de tercero si su host pertenece a un proveedor no necesario del catálogo
   * curado (con las exclusiones de GTM y Matomo Cloud). Cualquier fallo queda marcado y no se oculta.
   */
  recordTrackedRequest(request: Request, entry: PublicAuditV2BrowserThirdPartyRequest): void {
    if (this.requestFailed) return;
    try {
      const providerId = recognizedNonNecessaryProviderIdForRecognitionV1(hostRecognition(entry.hostname, this.options.catalog));
      if (providerId === null) return;
      const fingerprints = extractIdentifierFingerprints(request.url(), this.options.fingerprinter).map((item) => item.fingerprint);
      this.records.set(entry, { providerId, fingerprints, realResponse: false });
    } catch {
      this.requestFailed = true;
      this.options.emit("request_fingerprint", "fingerprint_failed");
    }
  }

  /** Marca si la respuesta de una petición registrada es real. Las respuestas de peticiones no registradas se ignoran. */
  recordTrackedResponse(response: Response, entry: PublicAuditV2BrowserThirdPartyRequest): void {
    const record = this.records.get(entry);
    if (record === undefined) return;
    record.realResponse = isRealNetworkResponse(response.status(), response.headers());
  }

  /** Proveedores cuya petición válida lleva una huella igual a una de `storedFingerprints` (prueba «almacenado»). */
  /** Proveedores con una petición válida cuya huella coincide con un valor guardado, y esas huellas por proveedor. */
  storedMatchesByProvider(
    entries: readonly PublicAuditV2BrowserThirdPartyRequest[],
    storedFingerprints: readonly string[],
  ): Record<string, string[]> {
    const matches: Record<string, string[]> = {};
    const stored = new Set(storedFingerprints);
    for (const record of this.validRecords(entries)) {
      const matched = record.fingerprints.filter((fingerprint) => stored.has(fingerprint));
      if (matched.length === 0) continue;
      matches[record.providerId] = [...new Set([...(matches[record.providerId] ?? []), ...matched])];
    }
    return matches;
  }

  /** Huellas de las peticiones válidas agrupadas por proveedor (entrada de la prueba «repetido»). */
  fingerprintsByProvider(entries: readonly PublicAuditV2BrowserThirdPartyRequest[]): Map<string, string[]> {
    const byProvider = new Map<string, string[]>();
    for (const record of this.validRecords(entries)) {
      const current = byProvider.get(record.providerId) ?? [];
      current.push(...record.fingerprints);
      byProvider.set(record.providerId, current);
    }
    return byProvider;
  }

  private validRecords(entries: readonly PublicAuditV2BrowserThirdPartyRequest[]): LoadRecord[] {
    const valid: LoadRecord[] = [];
    for (const entry of entries) {
      if (entry.outcome !== "completed") continue;
      const record = this.records.get(entry);
      if (record !== undefined && record.realResponse) valid.push(record);
    }
    return valid;
  }
}
