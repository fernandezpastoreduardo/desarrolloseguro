import { isIP } from "node:net";
import { lookup as dnsLookup } from "node:dns/promises";
import { normalizeHostname } from "@desarrolloseguro/core";

export type PrivacyTarget = {
  url: URL;
  hostname: string;
  port: 80 | 443;
};

export type PrivacyDnsLookup = (
  hostname: string,
) => Promise<Array<{ address: string; family: number }>>;

export type PublicCaptureDnsObservationV1 =
  | {
    status: "resolved";
    aRecordCount: number;
    aaaaRecordCount: number;
    addressClass: "all_public" | "contains_non_public" | "unknown";
    authorization: "authorized" | "blocked";
  }
  | {
    status: "resolution_failed";
    aRecordCount: null;
    aaaaRecordCount: null;
    addressClass: "unknown";
    authorization: "unknown";
  }
  | {
    status: "incomplete";
    causeCode: "dns_metadata_unavailable" | "dns_observation_limit_exceeded";
  };

export type PublicCaptureDnsConnectionDecisionV1 =
  | { status: "authorized"; address: string }
  | { status: "blocked"; causeCode: "privacy_dns_address_blocked" }
  | { status: "failed"; causeCode: "privacy_dns_lookup_failed" };

export type PublicCaptureDnsResolutionV1 = {
  connection: PublicCaptureDnsConnectionDecisionV1;
  observation: PublicCaptureDnsObservationV1;
};

const PRIVATE_OR_RESERVED_IPV4 = [
  [0x00000000, 8], [0x0a000000, 8], [0x64400000, 10], [0x7f000000, 8],
  [0xa9fe0000, 16], [0xac100000, 12], [0xc0000000, 24], [0xc0000200, 24],
  [0xc0586300, 24], [0xc0a80000, 16], [0xc6120000, 15], [0xc6336400, 24],
  [0xcb007100, 24], [0xe0000000, 4], [0xf0000000, 4],
] as const;
const MAX_PUBLIC_CAPTURE_DNS_ANSWERS_V1 = 32;

export function authorizePrivacyTarget(input: unknown): PrivacyTarget {
  if (typeof input !== "string" || input.length > 2_048) throw new Error("privacy_target_invalid");
  let url: URL;
  try {
    url = new URL(input);
  } catch {
    throw new Error("privacy_target_invalid");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") throw new Error("privacy_target_scheme_blocked");
  if (url.username || url.password || url.hash) throw new Error("privacy_target_invalid");
  if (url.port !== "" && url.port !== "80" && url.port !== "443") throw new Error("privacy_target_port_blocked");

  let hostname: string;
  try {
    hostname = normalizeHostname(url.hostname);
  } catch {
    throw new Error("privacy_target_hostname_blocked");
  }
  if (isIP(hostname) !== 0) throw new Error("privacy_target_ip_literal_blocked");
  const port = url.protocol === "https:" ? 443 : 80;
  if (url.port && Number(url.port) !== port) throw new Error("privacy_target_port_blocked");
  return { url, hostname, port };
}

/** Resolves once and returns one pinned public IPv4 address for the connection. */
export async function resolvePinnedPublicIpv4(
  hostnameInput: string,
  lookup: PrivacyDnsLookup = defaultLookup,
): Promise<string> {
  let hostname: string;
  try {
    hostname = normalizeHostname(hostnameInput);
  } catch {
    throw new Error("privacy_dns_hostname_blocked");
  }
  const addresses = await lookup(hostname);
  const ipv4 = addresses.filter(({ family }) => family === 4);
  if (ipv4.length === 0 || ipv4.some(({ address }) => !isPublicIpv4(address))) {
    throw new Error("privacy_dns_address_blocked");
  }
  return ipv4[0]!.address;
}

/**
 * Resolves once for public capture and returns both the existing IPv4 decision
 * and a value-free DNS observation. The chosen address is kept only in the
 * connection decision; it is never copied into the observation.
 */
export async function resolvePublicCapturePinnedIpv4WithObservationV1(
  hostnameInput: string,
  lookup: PrivacyDnsLookup = defaultLookup,
): Promise<PublicCaptureDnsResolutionV1> {
  let hostname: string;
  try {
    hostname = normalizeHostname(hostnameInput);
  } catch {
    throw new Error("privacy_dns_hostname_blocked");
  }

  let addresses: Array<{ address: string; family: number }>;
  try {
    addresses = await lookup(hostname);
  } catch {
    return {
      connection: { status: "failed", causeCode: "privacy_dns_lookup_failed" },
      observation: {
        status: "resolution_failed",
        aRecordCount: null,
        aaaaRecordCount: null,
        addressClass: "unknown",
        authorization: "unknown",
      },
    };
  }
  if (!Array.isArray(addresses) || addresses.some((answer) => !answer || typeof answer.address !== "string" ||
      !Number.isSafeInteger(answer.family))) {
    return {
      connection: { status: "failed", causeCode: "privacy_dns_lookup_failed" },
      observation: { status: "incomplete", causeCode: "dns_metadata_unavailable" },
    };
  }

  // Keep the existing policy exactly: all A answers must be public and at least
  // one A answer must exist. AAAA answers remain outside the authorization rule.
  const ipv4 = addresses.filter(({ family }) => family === 4);
  const allowed = ipv4.length > 0 && ipv4.every(({ address }) => isPublicIpv4(address));
  const connection: PublicCaptureDnsConnectionDecisionV1 = allowed
    ? { status: "authorized", address: ipv4[0]!.address }
    : { status: "blocked", causeCode: "privacy_dns_address_blocked" };

  if (addresses.length > MAX_PUBLIC_CAPTURE_DNS_ANSWERS_V1) {
    return { connection, observation: { status: "incomplete", causeCode: "dns_observation_limit_exceeded" } };
  }
  if (addresses.some(({ family }) => family !== 4 && family !== 6)) {
    return { connection, observation: { status: "incomplete", causeCode: "dns_metadata_unavailable" } };
  }
  if (addresses.length === 0) {
    return {
      connection,
      observation: {
        status: "resolution_failed",
        aRecordCount: null,
        aaaaRecordCount: null,
        addressClass: "unknown",
        authorization: "unknown",
      },
    };
  }

  let aRecordCount = 0;
  let aaaaRecordCount = 0;
  let hasUnclassifiedAnswer = false;
  let hasNonPublicIpv4 = false;
  for (const answer of addresses) {
    if (answer.family === 4) {
      aRecordCount += 1;
      if (isPublicIpv4(answer.address)) continue;
      if (isIP(answer.address) === 4) hasNonPublicIpv4 = true;
      else hasUnclassifiedAnswer = true;
    } else if (answer.family === 6) {
      aaaaRecordCount += 1;
      // IPv6 policy is not implemented here; do not infer publicness.
      hasUnclassifiedAnswer = true;
    } else {
      hasUnclassifiedAnswer = true;
    }
  }

  const addressClass = hasNonPublicIpv4
    ? "contains_non_public"
    : hasUnclassifiedAnswer ? "unknown" : "all_public";
  return {
    connection,
    observation: {
      status: "resolved",
      aRecordCount,
      aaaaRecordCount,
      addressClass,
      authorization: allowed ? "authorized" : "blocked",
    },
  };
}

export function isPublicIpv4(address: string): boolean {
  if (isIP(address) !== 4) return false;
  const value = address.split(".").reduce((result, octet) => (result << 8) | Number(octet), 0) >>> 0;
  return !PRIVATE_OR_RESERVED_IPV4.some(([network, prefix]) => {
    const mask = (0xffffffff << (32 - prefix)) >>> 0;
    return (value & mask) === ((network >>> 0) & mask);
  });
}

async function defaultLookup(hostname: string): Promise<Array<{ address: string; family: number }>> {
  return dnsLookup(hostname, { all: true, verbatim: true });
}
