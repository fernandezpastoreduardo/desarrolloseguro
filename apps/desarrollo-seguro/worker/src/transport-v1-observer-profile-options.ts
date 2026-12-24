import { resolveTransportTlsVerificationEnabled } from "./transport-tls-verification-flag.js";
import type { ScanProfileVersion } from "./scan-profile-contract.js";
import type { TransportV1NetworkObserverDependencies } from "./transport-v1-network-observer.js";

type ProfileObserverOptions = Pick<
  TransportV1NetworkObserverDependencies,
  "inspectPage" | "probeTlsVersions" | "inspectPublicPolicies" | "allowCustomTargetPath" | "diagnoseCertificateFailure"
>;

/** Observer behavior each profile asks the egress broker for. Domain profiles must keep their exact probes. */
export function getTransportV1ObserverProfileOptions(profileVersion: ScanProfileVersion): ProfileObserverOptions {
  const domain = profileVersion === "domain-v1" || profileVersion === "domain-v2" || profileVersion === "domain-v3" ||
    profileVersion === "domain-v4" || profileVersion === "domain-v5";
  return {
    inspectPage: domain,
    // Legacy profile consumed only by V2: the TLS 1.0/1.1 acceptance is measured for the obsolete-protocol finding.
    probeTlsVersions: profileVersion === "domain-v3" || profileVersion === "domain-v4" || profileVersion === "domain-v5" ||
      profileVersion === "transport-v1",
    inspectPublicPolicies: profileVersion === "domain-v4" || profileVersion === "domain-v5",
    allowCustomTargetPath: profileVersion === "domain-v5",
    // Legacy profile consumed only by V2: it adds one handshake that reads why verification failed.
    diagnoseCertificateFailure: profileVersion === "transport-v1",
  };
}

/** Opciones del observador del broker: las del perfil más la bandera de verificación, solo si está encendida. */
export function getTransportV1BrokerObserverOptions(
  profileVersion: ScanProfileVersion,
  environment: NodeJS.ProcessEnv,
): ProfileObserverOptions & { tlsVerificationEnabled?: true } {
  return {
    ...getTransportV1ObserverProfileOptions(profileVersion),
    ...(resolveTransportTlsVerificationEnabled(environment) ? { tlsVerificationEnabled: true as const } : {}),
  };
}
