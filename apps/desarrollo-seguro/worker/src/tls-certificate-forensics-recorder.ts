import {
  buildTlsCertificateForensicsV1,
  type TlsCertificateForensicsInputV1,
  type TlsCertificateForensicsV1,
  type TlsCertificateForensicsWireRejectionV1,
} from "@desarrolloseguro/core";
import { resolveTransportTlsVerificationEnabled } from "./transport-tls-verification-flag.js";

export type TlsCertificateForensicsSink = {
  save(jobId: string, record: TlsCertificateForensicsV1): Promise<void>;
};

/** Eventos sin valores, sin host y sin datos del certificado. */
export type TlsCertificateForensicsEvent = {
  type: "tls_certificate_forensics_store_failed" | "tls_certificate_forensics_record_rejected";
  jobId: string;
  rejection?: TlsCertificateForensicsWireRejectionV1;
  durationMs: number;
};

export type TlsCertificateForensicsRecorder = (entry: {
  jobId: string;
  hostname: string;
  record?: TlsCertificateForensicsInputV1;
  rejection?: TlsCertificateForensicsWireRejectionV1;
}) => Promise<void>;

/**
 * Guarda el registro TLS-E de la medición de un trabajo de auditoría pública. El jobId lo pone este proceso, nunca el
 * ejecutor, y un fallo no cambia el resultado del trabajo. Con la verificación apagada no existe: no se guarda nada.
 */
export function createTlsCertificateForensicsRecorder(
  environment: NodeJS.ProcessEnv,
  sink: TlsCertificateForensicsSink,
  emit: (event: TlsCertificateForensicsEvent) => void,
): TlsCertificateForensicsRecorder | undefined {
  if (!resolveTransportTlsVerificationEnabled(environment)) return undefined;
  return async ({ jobId, hostname, record: wire, rejection }) => {
    const startedAt = performance.now();
    if (wire === undefined) {
      if (rejection !== undefined) {
        emit({ type: "tls_certificate_forensics_record_rejected", jobId, rejection, durationMs: performance.now() - startedAt });
      }
      return;
    }
    try {
      const record = buildTlsCertificateForensicsV1(wire);
      // El registro debe describir el host del trabajo reclamado: un ejecutor no puede colgarlo de otro host.
      if (record.host !== hostname) throw new TypeError("tls_certificate_forensics_host_mismatch");
      await sink.save(jobId, record);
    } catch {
      emit({ type: "tls_certificate_forensics_store_failed", jobId, durationMs: performance.now() - startedAt });
    }
  };
}
