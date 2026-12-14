type SafeEvidenceValue = boolean | number | string;

/** Validates redirect identity evidence against the scanned host and its exact www alias. */
export function validateHostnameRedirectEvidence(
  scanHostname: string,
  evidence: Record<string, SafeEvidenceValue>,
): void {
  const hasRedirectIdentity = [
    "requestedHostname", "finalHostname", "redirectStatusCode",
    "redirectFromHostname", "redirectToHostname", "canonicalHostname",
  ].some((key) => Object.hasOwn(evidence, key));
  if (!hasRedirectIdentity) return;
  const requestedHostname = evidence.requestedHostname;
  const finalHostname = evidence.finalHostname;
  const redirectFromHostname = evidence.redirectFromHostname;
  const redirectToHostname = evidence.redirectToHostname;
  const wwwAlias = scanHostname.startsWith("www.")
    ? scanHostname.slice("www.".length)
    : `www.${scanHostname}`;
  const allowedHostnames = new Set([scanHostname, wwwAlias]);
  if (
    requestedHostname !== scanHostname ||
    typeof finalHostname !== "string" || !allowedHostnames.has(finalHostname) ||
    typeof redirectFromHostname !== "string" || !allowedHostnames.has(redirectFromHostname) ||
    typeof redirectToHostname !== "string" || !allowedHostnames.has(redirectToHostname) ||
    redirectFromHostname !== requestedHostname ||
    redirectToHostname !== finalHostname ||
    redirectFromHostname === redirectToHostname ||
    !isExactWwwAliasPair(redirectFromHostname, redirectToHostname) ||
    typeof evidence.redirectStatusCode !== "number" ||
    ![301, 302, 303, 307, 308].includes(evidence.redirectStatusCode)
  ) throw new Error("scan_evidence_invalid");
  const isPermanent = evidence.redirectStatusCode === 301 || evidence.redirectStatusCode === 308;
  if (
    (isPermanent && evidence.canonicalHostname !== evidence.finalHostname) ||
    (!isPermanent && evidence.canonicalHostname !== undefined)
  ) throw new Error("scan_evidence_invalid");
}

export function isExactWwwAliasPair(left: string, right: string): boolean {
  return left !== right && (left === `www.${right}` || right === `www.${left}`);
}
