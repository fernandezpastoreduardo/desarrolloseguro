import { checkServerIdentity, type DetailedPeerCertificate } from "node:tls";
import type { TlsCertificateHostRelationV1, TlsCertificateLeafFactsV1 } from "@desarrolloseguro/core";

const MAX_CHAIN_LENGTH = 10;

export type TlsPeerCertificateChainFactsV1 = {
  readonly hostCertificateRelation: TlsCertificateHostRelationV1;
  readonly leaf: TlsCertificateLeafFactsV1;
  /** Fingerprints in the order the server presented them, leaf first, following issuerCertificate. */
  readonly chainSha256: readonly string[];
};

/**
 * Reads the facts of the leaf and the presented chain from Node's peer certificate. Only the minimal set reaches the
 * record; unreadable dates or names become null and a missing fingerprint throws instead of being guessed. CN and SAN
 * are kept only when they show that the certificate does not cover the examined host, and only DNS entries.
 */
export function summarizeTlsPeerCertificateChainV1(
  peer: DetailedPeerCertificate,
  hostname: string,
): TlsPeerCertificateChainFactsV1 {
  if (typeof peer.fingerprint256 !== "string") {
    throw new TypeError("peer certificate has no SHA-256 fingerprint");
  }
  const chainSha256: string[] = [];
  let current: DetailedPeerCertificate | undefined = peer;
  while (current && chainSha256.length < MAX_CHAIN_LENGTH) {
    chainSha256.push(current.fingerprint256);
    const next: DetailedPeerCertificate | undefined = current.issuerCertificate;
    if (!next || typeof next.fingerprint256 !== "string" || next.fingerprint256 === current.fingerprint256) break;
    current = next;
  }
  // La misma regla de nombres que aplica Node al verificar, independiente del primer error que haya informado.
  const covered = checkServerIdentity(hostname, peer) === undefined;
  return {
    hostCertificateRelation: covered ? "covered" : "not_covered",
    leaf: {
      sha256: peer.fingerprint256,
      commonName: covered ? null : firstText(peer.subject?.CN),
      subjectAltNames: covered ? [] : splitSubjectAltNames(peer.subjectaltname).filter((entry) => entry.startsWith("DNS:")),
      issuerCommonName: firstText(peer.issuer?.CN),
      issuerOrganization: firstText(peer.issuer?.O),
      validFrom: parseCertificateDate(peer.valid_from),
      validTo: parseCertificateDate(peer.valid_to),
    },
    chainSha256,
  };
}

function firstText(value: string | string[] | undefined): string | null {
  const candidate = Array.isArray(value) ? value[0] : value;
  return typeof candidate === "string" && candidate.trim().length > 0 ? candidate : null;
}

function splitSubjectAltNames(value: unknown): string[] {
  if (typeof value !== "string" || value.trim().length === 0) return [];
  return value.split(", ").map((entry) => entry.trim()).filter((entry) => entry.length > 0);
}

function parseCertificateDate(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const time = Date.parse(value);
  return Number.isNaN(time) ? null : new Date(time).toISOString();
}
