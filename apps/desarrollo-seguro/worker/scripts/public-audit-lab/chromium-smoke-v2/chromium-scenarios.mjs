function uuid(runId) {
  if (typeof runId !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu.test(runId)) throw new TypeError("runId must be a UUID v4");
  return runId.toLowerCase();
}

const PROXY_ALIAS = "public-audit-smoke-proxy";

export function createChromiumSmokeScenarioPlan({ runId, hostname, negativeHostname }) {
  const id = uuid(runId);
  const expectedHost = `scan-${id}.example.net`;
  const expectedNegative = `scan-negative-${id}.example.net`;
  if (hostname !== expectedHost || negativeHostname !== expectedNegative) throw new TypeError("scenario hostnames must be run-scoped synthetic hosts");
  const browserArgs = ["--disable-background-networking", "--disable-default-apps", "--disable-sync", "--no-first-run"];
  return [
    { name: "trusted_ca_redirect", hostname, scheme: "https", url: `https://${hostname}:8443/redirect`, proxyAlias: PROXY_ALIAS, trustCa: true, args: browserArgs, nssHome: "/tmp/public-audit-lab-v2/scenario-trusted-ca", processScope: "new_browser_process", profileCleanup: "remove_after_process", expectedRedirectStatus: 302, expectedFinalPath: "/final", expectedFinalStatus: 200 },
    { name: "untrusted_ca_rejected", hostname, scheme: "https", url: `https://${hostname}:8443/redirect`, proxyAlias: PROXY_ALIAS, trustCa: false, args: browserArgs, nssHome: "/tmp/public-audit-lab-v2/scenario-no-ca", processScope: "new_browser_process", profileCleanup: "remove_after_process", expectedFailureCode: "tls_untrusted_ca" },
    { name: "wrong_san_rejected", hostname: negativeHostname, scheme: "https", url: `https://${negativeHostname}:8443/redirect`, proxyAlias: PROXY_ALIAS, trustCa: true, args: browserArgs, nssHome: "/tmp/public-audit-lab-v2/scenario-wrong-san", processScope: "new_browser_process", profileCleanup: "remove_after_process", expectedFailureCode: "tls_hostname_mismatch" },
  ];
}
