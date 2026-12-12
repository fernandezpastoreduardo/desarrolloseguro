function validRunId(runId) {
  if (typeof runId !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu.test(runId)) throw new TypeError("runId must be a UUID v4");
  return runId.toLowerCase();
}

export function createChromiumSmokeProxyPolicy({ runId, fixtureAlias, fixturePort }) {
  const id = validRunId(runId);
  const expectedAlias = `public-audit-smoke-fixture-${id}`;
  if (fixtureAlias !== expectedAlias) throw new TypeError("fixture alias must be run-scoped");
  if (!Number.isInteger(fixturePort) || fixturePort < 1 || fixturePort > 65535) throw new TypeError("fixturePort must be a valid port");
  return {
    allowedHosts: [`scan-${id}.example.net`, `scan-negative-${id}.example.net`],
    requestedPort: 443,
    destinationAlias: expectedAlias,
    destinationPort: fixturePort,
    hasExternalEgress: false,
    onlyMethod: "CONNECT",
  };
}

export function authorizeChromiumSmokeProxyRequest(policy, request) {
  if (request?.method !== "CONNECT" || typeof request.authority !== "string") return { allowed: false, code: "proxy_method_denied" };
  const match = /^(?<host>[a-z0-9.-]+):(?<port>[0-9]{1,5})$/iu.exec(request.authority);
  if (!match) return { allowed: false, code: "proxy_authority_invalid" };
  const port = Number(match.groups.port);
  if (port !== policy.requestedPort || !policy.allowedHosts.includes(match.groups.host.toLowerCase())) return { allowed: false, code: "proxy_destination_denied" };
  return { allowed: true, destinationAlias: policy.destinationAlias, destinationPort: policy.destinationPort };
}
