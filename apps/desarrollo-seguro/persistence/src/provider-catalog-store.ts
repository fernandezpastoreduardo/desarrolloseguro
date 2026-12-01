import type { Pool } from "pg";
import {
  PROVIDER_LEGAL_RULES,
  PUBLIC_SERVICE_LEGAL_RULES,
  PUBLIC_SERVICE_PROVIDER_INFO,
} from "@desarrolloseguro/core";
import {
  CATALOG_VERSION_PATTERN as VERSION_PATTERN,
  computeProviderCatalogVersion,
  isRecord,
  parseSnapshot,
  validateJsonArray,
  validateSourceReceipts,
  type ProviderCatalogSnapshot,
  type ProviderCatalogSourceReceipt,
} from "./provider-catalog-snapshot.js";

export { computeProviderCatalogVersion } from "./provider-catalog-snapshot.js";
export type { ProviderCatalogSnapshot, ProviderCatalogSourceReceipt } from "./provider-catalog-snapshot.js";
import { createDiscoveredProvider, mergeDiscoveredProvider } from "./provider-discovery-facts-policy.js";
import {
  getDocumentationStatus,
  normalizeProviderDiscovery,
  type ProviderDiscoveryInput,
  type ProviderDiscoveryResult,
} from "./provider-discovery-input-policy.js";
export type {
  ProviderDiscoveryDocument,
  ProviderDiscoveryEvidence,
  ProviderDiscoveryInput,
  ProviderDiscoveryResult,
} from "./provider-discovery-input-policy.js";

const FAILURE_CODE_PATTERN = /^[a-z][a-z0-9_]{0,63}$/u;
const MAX_PROVIDERS = 300;
const MAX_RULES = 200;
const MAX_PROVIDER_BYTES = 2 * 1024 * 1024;
const MAX_RULE_BYTES = 1024 * 1024;

export type ProviderCatalogRefreshStatus = "running" | "completed" | "failed";

export class PostgresProviderCatalogStore {
  constructor(private readonly pool: Pick<Pool, "query">) {}

  async readActive(): Promise<ProviderCatalogSnapshot | null> {
    const result = await this.pool.query<{
      catalog_version: unknown;
      provider_facts_json: unknown;
      legal_rules_json: unknown;
      source_receipts_json: unknown;
      created_at: unknown;
    }>(`SELECT version.catalog_version, version.provider_facts_json,
        version.legal_rules_json, version.source_receipts_json, version.created_at
      FROM public.ds_provider_catalog_active AS active
      JOIN public.ds_provider_catalog_versions AS version USING (catalog_version)
      WHERE active.singleton = true`);
    const row = result.rows[0];
    if (!row) return null;
    const snapshot = parseSnapshot(row);
    if (!snapshot) throw new Error("provider_catalog_row_invalid");
    return snapshot;
  }

  async seedBundledCatalogIfMissing(): Promise<string> {
    const current = await this.readActive();
    if (current) return current.catalogVersion;
    const providerFacts = Object.entries(PUBLIC_SERVICE_PROVIDER_INFO).map(([providerId, info]) => ({
      providerId,
      displayName: info.displayName,
      serviceSummary: info.serviceSummary,
      serviceSourceUrl: info.serviceSourceUrl,
      privacyPolicyUrl: info.privacyPolicyUrl,
      reviewedAt: info.reviewedAt,
      officialDocuments: info.officialDocuments ?? [],
      documentedFacts: info.documentedFacts ?? [],
    }));
    const legalRules = Object.entries({ ...PUBLIC_SERVICE_LEGAL_RULES, ...PROVIDER_LEGAL_RULES })
      .map(([ruleId, rule]) => ({ ruleId, ...rule }));
    const sources = Object.entries(PUBLIC_SERVICE_PROVIDER_INFO).flatMap(([providerId, info]) => {
      const reviewedAt = new Date(`${info.reviewedAt}T00:00:00.000Z`).toISOString();
      const documents = [
        { documentId: `${providerId}-service-source`, title: `${info.displayName} service documentation`, url: info.serviceSourceUrl },
        { documentId: `${providerId}-privacy-policy`, title: `${info.displayName} privacy documentation`, url: info.privacyPolicyUrl },
        ...(info.officialDocuments ?? []).map(({ documentId, title, url }) => ({ documentId, title, url })),
      ];
      const unique = new Map(documents.map((document) => [document.documentId, document]));
      return [...unique.values()].map((document) => ({
        providerId,
        ...document,
        status: "seeded" as const,
        sha256: null,
        checkedAt: reviewedAt,
      }));
    });
    const version = computeProviderCatalogVersion(providerFacts, legalRules, sources);
    const result = await this.pool.query<{ ds_seed_provider_catalog_version: unknown }>(
      `SELECT public.ds_seed_provider_catalog_version($1, $2::jsonb, $3::jsonb, $4::jsonb)
        AS ds_seed_provider_catalog_version`,
      [version, JSON.stringify(providerFacts), JSON.stringify(legalRules), JSON.stringify(sources)],
    );
    if (typeof result.rows[0]?.ds_seed_provider_catalog_version !== "string" ||
        !VERSION_PATTERN.test(result.rows[0].ds_seed_provider_catalog_version)) {
      throw new Error("provider_catalog_seed_result_invalid");
    }
    return result.rows[0].ds_seed_provider_catalog_version;
  }

  async beginRefresh(scheduledAt: Date): Promise<boolean> {
    const result = await this.pool.query<{ ds_begin_provider_catalog_refresh: unknown }>(
      "SELECT public.ds_begin_provider_catalog_refresh($1::date) AS ds_begin_provider_catalog_refresh",
      [toMadridLocalDate(scheduledAt)],
    );
    const inserted = result.rows[0]?.ds_begin_provider_catalog_refresh;
    if (typeof inserted !== "boolean") throw new Error("provider_catalog_refresh_result_invalid");
    return inserted;
  }

  async readRefreshStatus(scheduledAt: Date): Promise<ProviderCatalogRefreshStatus | null> {
    const result = await this.pool.query<{ status: unknown }>(
      "SELECT status FROM public.ds_provider_catalog_refresh_runs WHERE scheduled_local_date = $1::date",
      [toMadridLocalDate(scheduledAt)],
    );
    const status = result.rows[0]?.status;
    if (status === undefined) return null;
    if (status !== "running" && status !== "completed" && status !== "failed") {
      throw new Error("provider_catalog_refresh_status_invalid");
    }
    return status;
  }

  /** Persists a first-seen provider as a new immutable catalog version before reporting it. */
  async recordDiscoveredProvider(input: ProviderDiscoveryInput): Promise<ProviderDiscoveryResult> {
    const normalized = normalizeProviderDiscovery(input);
    if (!normalized) throw new Error("provider_catalog_discovery_invalid");
    if (!(await this.readActive())) await this.seedBundledCatalogIfMissing();

    for (let attempt = 0; attempt < 3; attempt += 1) {
      const active = await this.readActive();
      if (!active) throw new Error("provider_catalog_active_missing");
      const existingProvider = active.providerFacts.find((fact) => isRecord(fact) && fact.providerId === normalized.providerId);
      if (!existingProvider && active.providerFacts.length >= MAX_PROVIDERS) throw new Error("provider_catalog_provider_limit_exceeded");

      const discovery = existingProvider
        ? mergeDiscoveredProvider(existingProvider, active.sources, normalized)
        : createDiscoveredProvider(normalized);
      if (!discovery.changed) {
        return {
          catalogVersion: active.catalogVersion,
          created: false,
          documentationStatus: discovery.documentationStatus,
        };
      }

      const providerFacts = existingProvider
        ? active.providerFacts.map((fact) => isRecord(fact) && fact.providerId === normalized.providerId
          ? discovery.providerFact
          : fact)
        : [...active.providerFacts, discovery.providerFact];
      const sources = [
        ...active.sources,
        ...discovery.newDocuments.map((document) => ({
          providerId: normalized.providerId,
          documentId: document.documentId,
          title: document.title,
          url: document.url,
          status: document.status,
          sha256: document.sha256,
          checkedAt: document.checkedAt,
        })),
      ];
      const validFacts = validateJsonArray(providerFacts, MAX_PROVIDERS, MAX_PROVIDER_BYTES);
      const validSources = validateSourceReceipts(sources);
      if (!validFacts || !validSources) throw new Error("provider_catalog_discovery_payload_invalid");
      const version = computeProviderCatalogVersion(validFacts, active.legalRules, validSources);
      try {
        const functionName = existingProvider
          ? "ds_add_provider_catalog_discovery_evidence_version"
          : "ds_add_provider_catalog_discovery_version";
        const result = await this.pool.query<Record<string, unknown>>(
          `SELECT public.${functionName}(
            $1, $2, $3::jsonb, $4::jsonb, $5::jsonb, $6::jsonb
          ) AS ${functionName}`,
          [
            active.catalogVersion,
            version,
            JSON.stringify(validFacts),
            JSON.stringify(active.legalRules),
            JSON.stringify(validSources),
            JSON.stringify({ ...normalized, documentationStatus: getDocumentationStatus(normalized.officialDocuments) }),
          ],
        );
        if (result.rows[0]?.[functionName] !== version) {
          throw new Error("provider_catalog_discovery_activation_invalid");
        }
        return { catalogVersion: version, created: true, documentationStatus: discovery.documentationStatus };
      } catch (error) {
        if (!(error instanceof Error) || error.message !== "provider_catalog_active_version_changed" || attempt === 2) throw error;
      }
    }
    throw new Error("provider_catalog_discovery_conflict");
  }

  async activate(input: {
    providerFacts: readonly unknown[];
    legalRules: readonly unknown[];
    sources: readonly ProviderCatalogSourceReceipt[];
    scheduledAt: Date;
  }): Promise<string> {
    const providerFacts = validateJsonArray(input.providerFacts, MAX_PROVIDERS, MAX_PROVIDER_BYTES);
    const legalRules = validateJsonArray(input.legalRules, MAX_RULES, MAX_RULE_BYTES);
    const sources = validateSourceReceipts(input.sources);
    const scheduledDate = toMadridLocalDate(input.scheduledAt);
    if (!providerFacts || !legalRules || !sources || sources.length === 0 ||
        sources.some(({ status }) => status !== "fetched")) {
      throw new Error("provider_catalog_payload_invalid");
    }
    const version = computeProviderCatalogVersion(providerFacts, legalRules, sources);
    const result = await this.pool.query<{ ds_activate_provider_catalog_version: unknown }>(
      `SELECT public.ds_activate_provider_catalog_version(
        $1, $2::jsonb, $3::jsonb, $4::jsonb, $5::date
      ) AS ds_activate_provider_catalog_version`,
      [version, JSON.stringify(providerFacts), JSON.stringify(legalRules), JSON.stringify(sources), scheduledDate],
    );
    if (result.rows[0]?.ds_activate_provider_catalog_version !== version) {
      throw new Error("provider_catalog_activation_result_invalid");
    }
    return version;
  }

  async failRefresh(
    scheduledAt: Date,
    failureCode: string,
    sourceAttempts: readonly ProviderCatalogSourceReceipt[] = [],
  ): Promise<void> {
    if (!FAILURE_CODE_PATTERN.test(failureCode)) throw new Error("provider_catalog_failure_code_invalid");
    const sources = validateSourceReceipts(sourceAttempts);
    if (!sources) throw new Error("provider_catalog_source_receipts_invalid");
    await this.pool.query(
      "SELECT public.ds_fail_provider_catalog_refresh($1::date, $2, $3::jsonb)",
      [toMadridLocalDate(scheduledAt), failureCode, JSON.stringify(sources)],
    );
  }
}

export function toMadridLocalDate(date: Date): string {
  if (!Number.isFinite(date.getTime())) throw new Error("provider_catalog_clock_invalid");
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Madrid",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return `${values.year}-${values.month}-${values.day}`;
}
