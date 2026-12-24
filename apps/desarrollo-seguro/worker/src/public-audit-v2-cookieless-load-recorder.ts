import type { Request, Response } from "playwright";
import { recognizedNonNecessaryProviderIdForRecognitionV1 } from "@desarrolloseguro/core";
import type { PublicAuditV2BrowserThirdPartyRequest } from "./public-audit-v2-browser-observation-types.js";
import { extractIdentifierCandidates, type IdentifierFingerprinter } from "./public-audit-v2-identifier-fingerprints.js";
import { classifyIdentifierPurpose } from "./public-audit-v2-identifier-purpose-rules.js";
import { classifyRequestTechnology } from "./public-audit-v2-request-technology-rules.js";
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
  private undeterminedReported = false;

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
      const url = request.url();
      const parsed = new URL(url);
      const pathname = parsed.pathname;
      // Tecnología por petición (dictamen 32): nunca cuenta como identificador ni como hallazgo. Una petición
      // «no identificada de forma concluyente» se mide como las finalidades indeterminadas.
      const technology = classifyRequestTechnology({
        providerId,
        hostname: entry.hostname,
        pathname,
        queryParams: [...parsed.searchParams].map(([name, value]) => ({ name, value })),
      });
      if (technology?.level === "inconclusive") this.reportUndetermined();
      const fingerprints: string[] = [];
      for (const candidate of extractIdentifierCandidates(url, this.options.fingerprinter)) {
        const purpose = classifyIdentifierPurpose({ providerId, hostname: entry.hostname, pathname, paramName: candidate.paramName });
        if (purpose === "non_exempt_tracking") {
          fingerprints.push(candidate.fingerprint);
        } else {
          this.reportUndetermined();
        }
      }
      // Solo las huellas de finalidad no exenta cuentan como identificador: la petición sin ellas no entra en las pruebas.
      if (fingerprints.length === 0) return;
      this.records.set(entry, { providerId, fingerprints, realResponse: false });
    } catch {
      this.requestFailed = true;
      this.options.emit("request_fingerprint", "fingerprint_failed");
    }
  }

  /**
   * Un identificador con finalidad `undetermined` se mide: se emite una vez por carga el diagnóstico `purpose_undetermined`
   * (sin valores, nombres ni URLs). No entra en ninguna prueba ni en la regla candidata.
   */
  private reportUndetermined(): void {
    if (this.undeterminedReported) return;
    this.undeterminedReported = true;
    this.options.emit("request_fingerprint", "purpose_undetermined");
  }

  /** Marca si la respuesta de una petición registrada es real. Las respuestas de peticiones no registradas se ignoran. */
  recordTrackedResponse(response: Response, entry: PublicAuditV2BrowserThirdPartyRequest): void {
    const record = this.records.get(entry);
    if (record === undefined) return;
    record.realResponse = isRealNetworkResponse(response.status(), response.headers());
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
