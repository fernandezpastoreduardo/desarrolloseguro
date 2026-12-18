import type { Request } from "playwright";
import { recognizedNonNecessaryProviderIdForRecognitionV1 } from "@desarrolloseguro/core";
import type {
  PublicAuditV2BrowserThirdPartyRequest,
  PublicAuditV2CookielessIdentifier,
  PublicAuditV2CookielessProvider,
} from "./public-audit-v2-browser-observation-types.js";
import {
  createIdentifierFingerprinter,
  extractIdentifierFingerprints,
  fingerprintStoredValues,
  hasStoredValueMatch,
  type IdentifierFingerprinter,
} from "./public-audit-v2-identifier-fingerprints.js";
import { hostRecognition, type PublicAuditTrackerCatalogV2 } from "./public-audit-v2-tracker-recognition-annotator.js";

/**
 * Medición sin cookies, pieza C2a (spec: agentic-guidelines/desarrollo-seguro/public-audit-v2-cookieless-identifier-tracking.md).
 * Mide, antes de elegir, qué proveedores del catálogo curado reciben en una petición completada un identificador cuyo
 * valor coincide con un valor guardado en el navegador (prueba «almacenado»).
 *
 * Privacidad: los valores y las URLs no salen de este módulo. Solo se comparan huellas HMAC con una sal de 32 bytes
 * creada una vez por observación; el resultado publicado es categórico (estado y proveedor). Los diagnósticos llevan
 * solo códigos cerrados.
 */

export type CookielessDiagnosticStage = "request_fingerprint" | "stored_values";
export type CookielessDiagnosticCause = "fingerprint_failed" | "stored_values_read_failed";

/** Diagnóstico seguro de la medición: solo etapa y causa cerradas. Nunca valores, URLs ni nombres de parámetro. */
export type PublicAuditV2CookielessDiagnostic = {
  type: "public_audit_v2_cookieless_identifier";
  stage: CookielessDiagnosticStage;
  causeCode: CookielessDiagnosticCause;
};

export type PublicAuditV2CookielessDiagnosticWriter = (diagnostic: PublicAuditV2CookielessDiagnostic) => void;

/** Opciones de la medición: catálogo para reconocer hosts y, opcionalmente, el escritor de diagnósticos. */
export type PublicAuditV2CookielessOptions = {
  catalog: PublicAuditTrackerCatalogV2;
  writeDiagnostic?: PublicAuditV2CookielessDiagnosticWriter;
};

type ProviderRecord = { providerId: string; fingerprints: string[] };

/** Lector de valores guardados, inyectable: en producción lee la página y las cookies; en pruebas, una lista fija. */
export type StoredValuesReader = () => Promise<string[]>;

/**
 * Una medición por observación. El generador de huellas se crea aquí, una vez, y se descarta con el objeto. El listener
 * del tracker llama a `recordTrackedRequest` con la URL viva: solo se guardan huellas y el proveedor.
 */
export class CookielessIdentifierMeasurement {
  private readonly fingerprinter: IdentifierFingerprinter = createIdentifierFingerprinter();
  private readonly recordsByEntry = new Map<PublicAuditV2BrowserThirdPartyRequest, ProviderRecord>();
  private requestFailed = false;

  constructor(private readonly options: PublicAuditV2CookielessOptions) {}

  /**
   * Registra las huellas de una petición de tercero si su host pertenece a un proveedor no necesario del catálogo
   * curado (con las exclusiones de GTM y Matomo Cloud). Cualquier fallo queda marcado y no se oculta.
   */
  recordTrackedRequest(request: Request, entry: PublicAuditV2BrowserThirdPartyRequest): void {
    if (this.requestFailed) return;
    try {
      const providerId = recognizedNonNecessaryProviderIdForRecognitionV1(hostRecognition(entry.hostname, this.options.catalog));
      if (providerId === null) return;
      const fingerprints = extractIdentifierFingerprints(request.url(), this.fingerprinter).map((item) => item.fingerprint);
      this.recordsByEntry.set(entry, { providerId, fingerprints });
    } catch {
      this.requestFailed = true;
      this.emit("request_fingerprint", "fingerprint_failed");
    }
  }

  /**
   * Resultado categórico. Solo cuentan las peticiones que quedaron `completed` en el tracker al cerrar la observación.
   * Un fallo de lectura o de huellas da `not_measured_failed`, sin proveedores.
   */
  async complete(
    readStoredValues: StoredValuesReader,
    entries: readonly PublicAuditV2BrowserThirdPartyRequest[],
  ): Promise<PublicAuditV2CookielessIdentifier> {
    if (this.requestFailed) return failedResult();
    let stored: string[];
    try {
      stored = fingerprintStoredValues(await readStoredValues(), this.fingerprinter);
    } catch {
      this.emit("stored_values", "stored_values_read_failed");
      return failedResult();
    }
    const providerIds = new Set<string>();
    for (const entry of entries) {
      if (entry.outcome !== "completed") continue;
      const record = this.recordsByEntry.get(entry);
      if (record !== undefined && hasStoredValueMatch(record.fingerprints, stored)) providerIds.add(record.providerId);
    }
    return { status: "measured", providers: toProviders(providerIds) };
  }

  private emit(stage: CookielessDiagnosticStage, causeCode: CookielessDiagnosticCause): void {
    const write = this.options.writeDiagnostic ?? writeStderrDiagnostic;
    write({ type: "public_audit_v2_cookieless_identifier", stage, causeCode });
  }
}

/** Por defecto, una línea JSON en stderr, como el resto de diagnósticos internos del ejecutor. */
const writeStderrDiagnostic: PublicAuditV2CookielessDiagnosticWriter = (diagnostic) => {
  process.stderr.write(`${JSON.stringify(diagnostic)}\n`);
};

function failedResult(): PublicAuditV2CookielessIdentifier {
  return { status: "not_measured_failed", providers: [] };
}

function toProviders(providerIds: ReadonlySet<string>): PublicAuditV2CookielessProvider[] {
  return [...providerIds].sort(compareText).map((providerId) => ({ providerId, proof: "stored" }));
}

function compareText(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}
