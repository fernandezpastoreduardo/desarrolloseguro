import type { DetailedPeerCertificate } from "node:tls";
import type { TlsCertificateLeafFactsV1 } from "@desarrolloseguro/core";

const MAX_CHAIN_LENGTH = 10;

export type TlsPeerCertificateChainFactsV1 = {
  readonly leaf: TlsCertificateLeafFactsV1;
  /** Fingerprints in the order the server presented them, leaf first, following issuerCertificate. */
  readonly chainSha256: readonly string[];
};

/**
 * Reads the facts of the leaf and the presented chain from Node's peer certificate. Only the minimal set reaches the
 * record; unreadable dates or names become null and a missing fingerprint throws instead of being guessed.
 */
export function summarizeTlsPeerCertificateChainV1(peer: DetailedPeerCertificate): TlsPeerCertificateChainFactsV1 {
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
  return {
    leaf: {
      sha256: peer.fingerprint256,
      commonName: firstText(peer.subject?.CN),
      subjectAltNames: splitSubjectAltNames(peer.subjectaltname),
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
