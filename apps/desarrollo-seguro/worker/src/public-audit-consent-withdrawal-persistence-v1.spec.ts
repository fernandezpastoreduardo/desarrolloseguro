import { describe, expect, it } from "vitest";
import { PUBLIC_SERVICE_PROVIDER_INFO } from "@desarrolloseguro/core";
import { computeProviderCatalogVersion, type ProviderCatalogSnapshot } from "@desarrolloseguro/persistence/provider-catalog";
import { evaluatePublicAuditConsentWithdrawalPersistenceV1 } from "./public-audit-consent-withdrawal-persistence-v1.js";

const requestId = "123e4567-e89b-42d3-a456-426614174000";
const providerId = "google-analytics";
const provider = PUBLIC_SERVICE_PROVIDER_INFO[providerId];
if (!provider) throw new Error("fixture_provider_missing");

function makeSnapshot(options: {
  nodes?: Array<{ role: string; text: string; states: Record<string, boolean> }>;
  navigationStatus?: string;
  timelineComplete?: boolean;
  consentStatus?: string;
  phase?: string;
  turnId?: number;
  requestId?: string;
} = {}) {
  return {
    protocolVersion: 1,
    kind: "snapshot",
    requestId: options.requestId ?? requestId,
    turnId: options.turnId ?? 5,
    snapshotId: "123e4567-e89b-42d3-a456-426614174005",
    phase: options.phase ?? "after_withdrawal_reload",
    navigation: {
      status: options.navigationStatus ?? "complete",
      causeCode: null,
      hostname: "example.org",
      finalHostname: "example.org",
      redirectChain: [],
      timeline: { events: [], complete: options.timelineComplete ?? true, causeCode: null },
    },
    consentUi: {
      status: options.consentStatus ?? "complete",
      causeCode: null,
      phase: options.phase ?? "after_withdrawal_reload",
      viewport: { width: 1280, height: 800 },
      screenshotBase64: "iVBORw0KGgo=",
      nodes: options.nodes ?? [{ role: "switch", text: provider.displayName, states: { visible: true, checked: false } }],
    },
  };
}

function makeCatalog(options: {
  facts?: unknown[];
  sourceStatus?: string;
  sourceHash?: string | null;
  sourceUrl?: string;
  includeServiceReceipt?: boolean;
} = {}): ProviderCatalogSnapshot {
  const facts = options.facts ?? [{ providerId, displayName: provider.displayName }];
  const sources = options.includeServiceReceipt === false ? [] : [{
    providerId,
    documentId: `${providerId}-service-source`,
    title: `${provider.displayName} service documentation`,
    url: options.sourceUrl ?? provider.serviceSourceUrl,
    status: options.sourceStatus ?? "seeded",
    sha256: options.sourceHash === undefined ? null : options.sourceHash,
    checkedAt: "2026-12-01T00:00:00.000Z",
  }];
  return {
    catalogVersion: computeProviderCatalogVersion(facts, [], sources as ProviderCatalogSnapshot["sources"]),
    providerFacts: facts,
    legalRules: [],
    sources: sources as ProviderCatalogSnapshot["sources"],
    createdAt: new Date("2026-12-01T00:00:00.000Z"),
  };
}

describe("public audit withdrawal persistence evaluator v1", () => {
  it("verifies persistence when every unique known public service toggle is off", () => {
    const catalog = makeCatalog();
    const result = evaluatePublicAuditConsentWithdrawalPersistenceV1(makeSnapshot(), requestId, catalog);

    expect(result).toMatchObject({
      status: "evaluated", withdrawalPersistedAfterReload: true, causeCode: null,
      phase: "after_withdrawal_reload", turnId: 5, checkedToggleCount: 1,
      unknownToggleCount: 0, providerIds: [providerId], catalogVersion: catalog.catalogVersion,
      sources: [{ providerId, documentId: `${providerId}-service-source`, status: "seeded", sha256: null }],
    });
    expect(JSON.stringify(result)).not.toContain(provider.displayName);
  });

  it("reports non-persistence when one verified known toggle remains on", () => {
    const result = evaluatePublicAuditConsentWithdrawalPersistenceV1(makeSnapshot({
      nodes: [{ role: "checkbox", text: provider.displayName, states: { visible: true, checked: true } }],
    }), requestId, makeCatalog());
    expect(result).toMatchObject({ status: "evaluated", withdrawalPersistedAfterReload: false, providerIds: [providerId] });
  });

  it.each([
    ["unknown label", [{ role: "switch", text: "Analytics toggler", states: { visible: true, checked: false } }], "withdrawal_toggle_provider_unknown"],
    ["missing visibility", [{ role: "switch", text: provider.displayName, states: { checked: false } }], "withdrawal_toggle_visibility_unknown"],
    ["hidden toggle", [{ role: "switch", text: provider.displayName, states: { visible: false, checked: false } }], "withdrawal_toggle_not_visible"],
    ["unknown checked state", [{ role: "switch", text: provider.displayName, states: { visible: true } }], "withdrawal_toggle_state_unknown"],
    ["duplicate accessible locators", [
      { role: "switch", text: provider.displayName, states: { visible: true, checked: false } },
      { role: "switch", text: provider.displayName, states: { visible: true, checked: false } },
    ], "withdrawal_toggle_locator_ambiguous"],
  ])("fails closed for %s", (_reason, nodes, causeCode) => {
    const result = evaluatePublicAuditConsentWithdrawalPersistenceV1(makeSnapshot({ nodes }), requestId, makeCatalog());
    expect(result).toMatchObject({ status: "unknown", withdrawalPersistedAfterReload: null, causeCode });
  });

  it("returns unknown without toggles, and does not infer persistence from complete absence", () => {
    expect(evaluatePublicAuditConsentWithdrawalPersistenceV1(makeSnapshot({ nodes: [] }), requestId, makeCatalog()))
      .toMatchObject({ status: "unknown", causeCode: "withdrawal_no_toggles" });
  });

  it("returns a concrete unknown cause when no catalog snapshot is available", () => {
    expect(evaluatePublicAuditConsentWithdrawalPersistenceV1(makeSnapshot(), requestId, null))
      .toMatchObject({ status: "unknown", withdrawalPersistedAfterReload: null,
        causeCode: "withdrawal_catalog_unavailable", catalogVersion: null });
  });

  it.each([
    ["request mismatch", { requestId: "123e4567-e89b-42d3-a456-426614174001" }, "withdrawal_request_mismatch"],
    ["wrong phase", { phase: "after_withdrawal" }, "withdrawal_snapshot_phase_invalid"],
    ["wrong turn", { turnId: 4 }, "withdrawal_snapshot_phase_invalid"],
    ["incomplete navigation", { navigationStatus: "incomplete" }, "withdrawal_navigation_incomplete"],
    ["incomplete timeline", { timelineComplete: false }, "withdrawal_timeline_incomplete"],
    ["incomplete UI", { consentStatus: "incomplete" }, "withdrawal_consent_capture_incomplete"],
  ])("returns unknown for %s", (_reason, options, causeCode) => {
    expect(evaluatePublicAuditConsentWithdrawalPersistenceV1(makeSnapshot(options), requestId, makeCatalog()))
      .toMatchObject({ status: "unknown", withdrawalPersistedAfterReload: null, causeCode });
  });

  it.each([
    ["hash mismatch", (catalog: ProviderCatalogSnapshot) => ({ ...catalog, catalogVersion: "b".repeat(64) })],
    ["altered canonical name", () => makeCatalog({ facts: [{ providerId, displayName: "Google Analytics (unverified)" }] })],
    ["unattributed destination", () => makeCatalog({ facts: [{ providerId: "dst_google_12345678", displayName: provider.displayName }] })],
    ["missing service receipt", () => makeCatalog({ includeServiceReceipt: false })],
    ["wrong service URL", () => makeCatalog({ sourceUrl: "https://elsewhere.example/service" })],
    ["unavailable service receipt", () => makeCatalog({ sourceStatus: "failed" })],
    ["fetched receipt without digest", () => makeCatalog({ sourceStatus: "fetched", sourceHash: null })],
  ])("rejects catalog provenance for %s", (_reason, makeInvalidCatalog) => {
    const catalog = makeInvalidCatalog(makeCatalog());
    expect(evaluatePublicAuditConsentWithdrawalPersistenceV1(makeSnapshot(), requestId, catalog))
      .toMatchObject({ status: "unknown", withdrawalPersistedAfterReload: null,
        causeCode: _reason === "hash mismatch" || _reason === "fetched receipt without digest"
          ? "withdrawal_catalog_invalid"
          : _reason === "missing service receipt" || _reason === "wrong service URL" || _reason === "unavailable service receipt"
            ? "withdrawal_provider_source_missing"
            : "withdrawal_toggle_provider_unknown" });
  });

  it("normalizes whitespace and Unicode before exact canonical-name matching", () => {
    const result = evaluatePublicAuditConsentWithdrawalPersistenceV1(makeSnapshot({
      nodes: [{ role: "switch", text: `  ${provider.displayName}  `, states: { visible: true, checked: false } }],
    }), requestId, makeCatalog());
    expect(result).toMatchObject({ status: "evaluated", withdrawalPersistedAfterReload: true, providerIds: [providerId] });
  });
});
