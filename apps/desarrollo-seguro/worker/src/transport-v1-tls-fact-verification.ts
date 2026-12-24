import { isDeepStrictEqual } from "node:util";
import { evaluateVerdict, sanitizeScanObservations } from "@desarrolloseguro/core";
import type { ScanCheck } from "@desarrolloseguro/persistence";
import type { ScanExecutorResult } from "./public-policy-document-boundary.js";
import type { TransportV1Evidence } from "./transport-v1-executor.js";

/**
 * Comparación pura entre lo que afirma el sandbox y lo que observó el proceso de confianza
 * (`transport-trust-facts-verification-v1.md`, sección 5). No hace E/S.
 */
export type TransportTlsControlId = "DS-TLS-01" | "DS-TLS-02";
export type TransportTlsVerificationCode = "verification_mismatch" | "verification_unavailable";
export type TransportTlsVerificationFailure = { controlId: TransportTlsControlId; code: TransportTlsVerificationCode };

export type TransportTlsFactVerification = {
  result: ScanExecutorResult;
  failures: readonly TransportTlsVerificationFailure[];
};

export function verifyTransportTlsFacts(input: {
  hostname: string;
  profileVersion: string;
  result: ScanExecutorResult;
  /** Evidencia TLS de la observación propia; vacía si no observó nada. */
  observed: TransportV1Evidence;
  observedAt: Date;
}): TransportTlsFactVerification {
  const { result } = input;
  const own = projectOwnTlsChecks(input);
  const failures: TransportTlsVerificationFailure[] = [];
  const checks = result.checks.map((claim) => {
    if (!isTlsControlId(claim.controlId)) return claim;
    const observed = own.get(claim.controlId);
    if (!observed) throw new Error("transport_tls_verification_check_invalid");
    if (isDeepStrictEqual({ ...claim.evidence }, { ...observed.evidence })) return observed;
    if (isUnclaimedCertificateFailure(claim.evidence, observed.evidence)) return observed;
    const code = Object.keys(observed.evidence).length === 0 ? "verification_unavailable" : "verification_mismatch";
    failures.push({ controlId: claim.controlId, code });
    return projectOwnTlsChecks({ ...input, observed: {} }).get(claim.controlId)!;
  });
  return { result: { ...result, checks, verdict: evaluateVerdict(checks) }, failures };
}

/**
 * Aplica las reglas de `core` a la evidencia propia. El saneador exige la cobertura completa del perfil, así que
 * los demás controles viajan sin evidencia y se descartan.
 */
function projectOwnTlsChecks(input: {
  hostname: string;
  profileVersion: string;
  result: ScanExecutorResult;
  observed: TransportV1Evidence;
  observedAt: Date;
}): Map<TransportTlsControlId, ScanCheck> {
  const candidates = input.result.checks.map((check) => isTlsControlId(check.controlId)
    ? { ...check, status: "pass", severity: "high", observedAt: input.observedAt, evidence: input.observed }
    : { ...check, status: "unknown", evidence: {} });
  const sanitized = sanitizeScanObservations(input.hostname, input.profileVersion, input.result.scope, candidates);
  const own = new Map<TransportTlsControlId, ScanCheck>();
  for (const check of sanitized.checks) {
    if (isTlsControlId(check.controlId)) own.set(check.controlId, check);
  }
  return own;
}

/**
 * El sandbox no afirma nada y la observación propia diagnostica un fallo de certificado: se publica el diagnóstico,
 * cuya procedencia es el proceso de confianza. Es lo que envía hoy el sandbox en `transport-v1`, porque pierde el
 * diagnóstico al pedir también las versiones.
 */
function isUnclaimedCertificateFailure(claimed: object, observed: object): boolean {
  return Object.keys(claimed).length === 0 &&
    isDeepStrictEqual(Object.keys(observed), ["certificateFailureReason"]);
}

function isTlsControlId(controlId: string): controlId is TransportTlsControlId {
  return controlId === "DS-TLS-01" || controlId === "DS-TLS-02";
}
