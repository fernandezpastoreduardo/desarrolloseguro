import { PUBLIC_SERVICE_PROVIDER_INFO } from "@desarrolloseguro/core";
import {
  computeProviderCatalogVersion,
  type ProviderCatalogSnapshot,
  type ProviderCatalogSourceReceipt,
} from "@desarrolloseguro/persistence/provider-catalog";

const VERSION_PATTERN = /^[a-f0-9]{64}$/u;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu;
const TOGGLE_ROLES = new Set(["checkbox", "switch"]);

export type PublicAuditConsentWithdrawalPersistenceCauseV1 =
  | "withdrawal_snapshot_invalid"
  | "withdrawal_request_mismatch"
  | "withdrawal_snapshot_phase_invalid"
  | "withdrawal_navigation_incomplete"
  | "withdrawal_timeline_incomplete"
  | "withdrawal_consent_capture_incomplete"
  | "withdrawal_catalog_unavailable"
  | "withdrawal_catalog_invalid"
  | "withdrawal_no_toggles"
  | "withdrawal_toggle_visibility_unknown"
  | "withdrawal_toggle_not_visible"
  | "withdrawal_toggle_locator_ambiguous"
  | "withdrawal_toggle_provider_unknown"
  | "withdrawal_toggle_provider_ambiguous"
  | "withdrawal_provider_source_missing"
  | "withdrawal_toggle_state_unknown";

export type PublicAuditConsentWithdrawalPersistenceEvidenceV1 = {
  status: "evaluated" | "unknown";
  phase: "after_withdrawal_reload";
  turnId: 5;
  causeCode: PublicAuditConsentWithdrawalPersistenceCauseV1 | null;
  withdrawalPersistedAfterReload: boolean | null;
  checkedToggleCount: number;
  unknownToggleCount: number;
  providerIds: string[];
  sources: Array<{
    providerId: string;
    documentId: string;
    status: "seeded" | "fetched";
    sha256: string | null;
  }>;
  catalogVersion: string | null;
};

type SnapshotNodeV1 = {
  role: string;
  text: string;
  states: Record<string, unknown>;
};

type CatalogServiceIdentityV1 = {
  providerId: string;
  receipt: CatalogServiceReceiptV1;
};

type CatalogServiceReceiptV1 = Omit<ProviderCatalogSourceReceipt, "status"> & {
  status: "seeded" | "fetched";
};

/** Evaluates only a validated post-withdrawal reload snapshot and its exact, hash-checked catalog version. */
export function evaluatePublicAuditConsentWithdrawalPersistenceV1(
  snapshotInput: unknown,
  expectedRequestId: string,
  catalogInput: ProviderCatalogSnapshot | null | undefined,
): PublicAuditConsentWithdrawalPersistenceEvidenceV1 {
  if (!catalogInput) return unknownEvidence("withdrawal_catalog_unavailable", null);
  const catalogVersion = validateCatalog(catalogInput);
  if (!catalogVersion) return unknownEvidence("withdrawal_catalog_invalid", null);
  const snapshotError = validateSnapshot(snapshotInput, expectedRequestId);
  if (snapshotError) return unknownEvidence(snapshotError, catalogVersion);
  const snapshot = snapshotInput as Record<string, unknown>;
  const consentUi = snapshot.consentUi as Record<string, unknown>;
  const nodes = consentUi.nodes as SnapshotNodeV1[];
  const toggles = nodes.filter(({ role }) => TOGGLE_ROLES.has(role));
  if (toggles.length === 0) return unknownEvidence("withdrawal_no_toggles", catalogVersion);

  const providerIds = new Set<string>();
  const sources = new Map<string, CatalogServiceIdentityV1["receipt"]>();
  let checkedToggleCount = 0;
  let unknownToggleCount = 0;
  let firstUnknownCause: PublicAuditConsentWithdrawalPersistenceCauseV1 | null = null;
  let knownActiveToggle = false;

  for (const toggle of toggles) {
    const cause = evaluateToggle(toggle, toggles, catalogInput, providerIds, sources);
    if (cause) {
      unknownToggleCount += 1;
      firstUnknownCause ??= cause;
      continue;
    }
    checkedToggleCount += 1;
    if (toggle.states.checked === true) knownActiveToggle = true;
  }

  const commonEvidence = {
    checkedToggleCount,
    unknownToggleCount,
    providerIds: [...providerIds].sort(compareText),
    sources: [...sources.values()]
      .sort((left, right) => compareText(`${left.providerId}:${left.documentId}`, `${right.providerId}:${right.documentId}`))
      .map(({ providerId, documentId, status, sha256 }) => ({ providerId, documentId, status, sha256 })),
    catalogVersion,
  };
  if (knownActiveToggle) {
    return {
      status: "evaluated",
      phase: "after_withdrawal_reload",
      turnId: 5,
      causeCode: null,
      withdrawalPersistedAfterReload: false,
      ...commonEvidence,
    };
  }
  if (unknownToggleCount > 0 || checkedToggleCount === 0) {
    return {
      status: "unknown",
      phase: "after_withdrawal_reload",
      turnId: 5,
      causeCode: firstUnknownCause ?? "withdrawal_toggle_state_unknown",
      withdrawalPersistedAfterReload: null,
      ...commonEvidence,
    };
  }
  return {
    status: "evaluated",
    phase: "after_withdrawal_reload",
    turnId: 5,
    causeCode: null,
    withdrawalPersistedAfterReload: true,
    ...commonEvidence,
  };
}

function evaluateToggle(
  toggle: SnapshotNodeV1,
  toggles: readonly SnapshotNodeV1[],
  catalog: ProviderCatalogSnapshot,
  providerIds: Set<string>,
  sources: Map<string, CatalogServiceReceiptV1>,
): PublicAuditConsentWithdrawalPersistenceCauseV1 | null {
  if (typeof toggle.states.visible !== "boolean") return "withdrawal_toggle_visibility_unknown";
  if (!toggle.states.visible) return "withdrawal_toggle_not_visible";
  const label = normalizeLabel(toggle.text);
  if (!label) return "withdrawal_toggle_provider_unknown";
  const locatorMatches = toggles.filter((candidate) => candidate.role === toggle.role && normalizeLabel(candidate.text) === label);
  if (locatorMatches.length !== 1) return "withdrawal_toggle_locator_ambiguous";

  const resolved = resolveCatalogIdentities(label, catalog);
  const identities = resolved.identities;
  if (identities.length === 0) {
    if (resolved.ambiguous) return "withdrawal_toggle_provider_ambiguous";
    return resolved.sourceMissing ? "withdrawal_provider_source_missing" : "withdrawal_toggle_provider_unknown";
  }
  if (identities.length !== 1) return "withdrawal_toggle_provider_ambiguous";
  const [identity] = identities;
  if (!identity) return "withdrawal_toggle_provider_unknown";
  providerIds.add(identity.providerId);
  sources.set(`${identity.receipt.providerId}:${identity.receipt.documentId}`, identity.receipt);
  if (typeof toggle.states.checked !== "boolean") return "withdrawal_toggle_state_unknown";
  return null;
}

function resolveCatalogIdentities(
  label: string,
  catalog: ProviderCatalogSnapshot,
): { identities: CatalogServiceIdentityV1[]; ambiguous: boolean; sourceMissing: boolean } {
  const matches: CatalogServiceIdentityV1[] = [];
  let ambiguous = false;
  let sourceMissing = false;
  for (const [providerId, canonicalProvider] of Object.entries(PUBLIC_SERVICE_PROVIDER_INFO)) {
    if (providerId.startsWith("dst_")) continue;
    if (normalizeLabel(canonicalProvider.displayName) !== label) continue;
    const facts = catalog.providerFacts.filter((fact) => isRecord(fact) && fact.providerId === providerId);
    if (facts.length > 1) {
      ambiguous = true;
      continue;
    }
    if (facts.length === 0) continue;
    const fact = facts[0];
    if (!isRecord(fact) || fact.displayName !== canonicalProvider.displayName) continue;
    const sourceCandidates = catalog.sources.filter((source) =>
      source.providerId === providerId && source.url === canonicalProvider.serviceSourceUrl,
    );
    const receipts = sourceCandidates.filter((source) => isServiceReceipt(source, providerId, canonicalProvider.serviceSourceUrl));
    if (receipts.length !== 1) {
      sourceMissing = true;
      continue;
    }
    const receipt = receipts[0];
    if (receipt) matches.push({ providerId, receipt });
  }
  return { identities: matches, ambiguous, sourceMissing };
}

function validateCatalog(input: ProviderCatalogSnapshot): string | null {
  if (!isRecord(input) || !VERSION_PATTERN.test(String(input.catalogVersion)) ||
      !Array.isArray(input.providerFacts) || !Array.isArray(input.legalRules) || !Array.isArray(input.sources) ||
      !(input.createdAt instanceof Date) || !Number.isFinite(input.createdAt.getTime())) return null;
  const sources = input.sources as unknown[];
  if (sources.some((source) => !isValidSourceReceipt(source))) return null;
  try {
    const computed = computeProviderCatalogVersion(input.providerFacts, input.legalRules, input.sources);
    return computed === input.catalogVersion ? computed : null;
  } catch {
    return null;
  }
}

function validateSnapshot(input: unknown, expectedRequestId: string): PublicAuditConsentWithdrawalPersistenceCauseV1 | null {
  if (!UUID_PATTERN.test(expectedRequestId) || !isRecord(input) || input.kind !== "snapshot" ||
      typeof input.requestId !== "string") return "withdrawal_snapshot_invalid";
  if (input.requestId !== expectedRequestId) return "withdrawal_request_mismatch";
  if (input.phase !== "after_withdrawal_reload" || input.turnId !== 5) return "withdrawal_snapshot_phase_invalid";
  if (!isRecord(input.navigation) || input.navigation.status !== "complete") return "withdrawal_navigation_incomplete";
  if (!isRecord(input.navigation.timeline) || input.navigation.timeline.complete !== true ||
      input.navigation.timeline.causeCode !== null) return "withdrawal_timeline_incomplete";
  if (!isRecord(input.consentUi) || input.consentUi.status !== "complete" ||
      input.consentUi.phase !== "after_withdrawal_reload" || !Array.isArray(input.consentUi.nodes)) {
    return "withdrawal_consent_capture_incomplete";
  }
  if (typeof input.consentUi.screenshotBase64 !== "string" || input.consentUi.screenshotBase64.length === 0) {
    return "withdrawal_consent_capture_incomplete";
  }
  if (input.consentUi.nodes.some((node) => !isSnapshotNode(node))) return "withdrawal_consent_capture_incomplete";
  return null;
}

function isSnapshotNode(value: unknown): value is SnapshotNodeV1 {
  return isRecord(value) && typeof value.role === "string" && typeof value.text === "string" && isRecord(value.states);
}

function isValidSourceReceipt(value: unknown): value is ProviderCatalogSourceReceipt {
  if (!isRecord(value) || !hasExactKeys(value, ["providerId", "documentId", "title", "url", "status", "sha256", "checkedAt"]) ||
      typeof value.providerId !== "string" || !/^[a-z0-9][a-z0-9_-]{0,63}$/u.test(value.providerId) ||
      typeof value.documentId !== "string" || !/^[a-z0-9][a-z0-9_-]{0,95}$/u.test(value.documentId) ||
      typeof value.title !== "string" || value.title.length < 1 || value.title.length > 240 ||
      typeof value.url !== "string" || !isPublicHttpsUrl(value.url) ||
      !["seeded", "fetched", "unavailable", "failed", "not_localized"].includes(String(value.status)) ||
      value.sha256 !== null && (typeof value.sha256 !== "string" || !VERSION_PATTERN.test(value.sha256)) ||
      typeof value.checkedAt !== "string" || !Number.isFinite(Date.parse(value.checkedAt))) return false;
  if (value.status === "fetched") return value.sha256 !== null;
  if (value.status === "seeded") return value.sha256 === null;
  return value.sha256 === null;
}

function isServiceReceipt(
  value: ProviderCatalogSourceReceipt,
  providerId: string,
  serviceSourceUrl: string,
): value is CatalogServiceReceiptV1 {
  return value.providerId === providerId && value.url === serviceSourceUrl &&
    (value.status === "seeded" || value.status === "fetched") &&
    (value.status !== "fetched" || value.sha256 !== null);
}

function isPublicHttpsUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password && !url.port &&
      !url.hostname.endsWith(".local") && !url.hostname.endsWith(".internal");
  } catch {
    return false;
  }
}

function normalizeLabel(value: string): string {
  return value.normalize("NFKD").replace(/[\u0300-\u036f]/gu, "").replace(/\s+/gu, " ").trim().toLowerCase();
}

function unknownEvidence(
  causeCode: PublicAuditConsentWithdrawalPersistenceCauseV1,
  catalogVersion: string | null,
): PublicAuditConsentWithdrawalPersistenceEvidenceV1 {
  return {
    status: "unknown",
    phase: "after_withdrawal_reload",
    turnId: 5,
    causeCode,
    withdrawalPersistedAfterReload: null,
    checkedToggleCount: 0,
    unknownToggleCount: 0,
    providerIds: [],
    sources: [],
    catalogVersion,
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function hasExactKeys(value: Record<string, unknown>, expected: readonly string[]): boolean {
  return Object.keys(value).length === expected.length && expected.every((key) => Object.hasOwn(value, key));
}

function compareText(left: string, right: string): number {
  return left.localeCompare(right, "en");
}
