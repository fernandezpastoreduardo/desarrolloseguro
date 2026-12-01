export const SUPPORTED_SCAN_PROFILE_VERSIONS = [
  "transport-v1",
  "domain-v1",
  "domain-v2",
  "domain-v3",
  "domain-v4",
  "domain-v5",
] as const;

export type ScanProfileVersion = (typeof SUPPORTED_SCAN_PROFILE_VERSIONS)[number];

export function isScanProfileVersion(value: unknown): value is ScanProfileVersion {
  return typeof value === "string" &&
    SUPPORTED_SCAN_PROFILE_VERSIONS.some((version) => version === value);
}
