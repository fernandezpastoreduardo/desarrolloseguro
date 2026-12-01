import { normalizeHostname } from "@desarrolloseguro/core";
import type { LookupFunction } from "node:net";
import {
  createEgressAuthorizedLookup,
  createEgressDestinationAuthorizer,
} from "./egress-destination-policy.js";
import type { PublicDnsResolver } from "./pinned-dns-lookup.js";

/** A lookup pinned to one discovered HTTPS policy host and its public DNS answers. */
export function createPublicPolicyPinnedLookup(
  hostnameInput: unknown,
  resolver?: PublicDnsResolver,
): LookupFunction {
  const hostname = normalizeHostname(hostnameInput);
  return createEgressAuthorizedLookup(
    hostname,
    443,
    createEgressDestinationAuthorizer(hostname, resolver),
  );
}
