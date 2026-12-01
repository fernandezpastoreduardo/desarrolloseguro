import { Pool } from "pg";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  PostgresProviderCatalogStore,
  type ProviderCatalogSnapshot,
} from "./provider-catalog-store.js";
import { runDevelopmentSecurityMigrations } from "./run-migrations.js";
import { isSafePostgresTestTarget } from "./postgres-test-safety.js";

const TEST_DATABASE_URL = process.env.DS_TEST_DATABASE_URL;
const TEST_POSTGRES_ISOLATED = process.env.DS_TEST_POSTGRES_ISOLATED;

const describePostgres = isSafePostgresTestTarget(
  TEST_DATABASE_URL,
  TEST_POSTGRES_ISOLATED,
)
  ? describe
  : describe.skip;

describePostgres.sequential("PostgresProviderCatalogStore discovery persistence", () => {
  let pool: Pool | undefined;
  let store: PostgresProviderCatalogStore;

  beforeAll(async () => {
    if (!TEST_DATABASE_URL) return;
    pool = new Pool({ connectionString: TEST_DATABASE_URL, max: 1 });
    await runDevelopmentSecurityMigrations(pool);
    store = new PostgresProviderCatalogStore(pool);
  });

  beforeEach(async () => {
    if (!pool) return;
    await clearIsolatedProviderCatalogData(pool);
  });

  afterAll(async () => {
    if (!pool) return;
    try {
      await clearIsolatedProviderCatalogData(pool);
    } finally {
      await pool.end();
    }
  });

  it("seeds, persists a discovered provider, merges later evidence and reads the active snapshot", async () => {
    if (!pool) return;

    const seededVersion = await store.seedBundledCatalogIfMissing();
    const seededSnapshot = await store.readActive();
    expect(seededSnapshot?.catalogVersion).toBe(seededVersion);
    expect(seededSnapshot?.providerFacts.length).toBeGreaterThan(0);
    const seededLegalRules = seededSnapshot?.legalRules;
    expect(seededLegalRules).toBeDefined();

    const providerId = `p4-test-${randomUUID().replaceAll("-", "").slice(0, 16)}`;
    const firstEvidence = {
      kind: "explicit_site_reference" as const,
      sourceId: "privacy-page",
      title: "Privacy policy",
      url: "https://audited-site.io/privacy?session=remove#providers",
      capturedAt: "2026-12-01T02:00:00.000Z",
      excerpt: "The site identifies Example Mail as its email provider.",
    };
    const firstDocument = {
      documentId: `${providerId}-privacy`,
      kind: "privacy" as const,
      title: "Privacy policy",
      url: "https://example-mail.io/privacy",
      discoveryMethod: "audited_site_link" as const,
      status: "fetched" as const,
      sha256: "a".repeat(64),
      checkedAt: "2026-12-01T02:01:00.000Z",
    };

    const firstResult = await store.recordDiscoveredProvider({
      providerId,
      displayName: "Example Mail",
      aliases: ["Example Mail"],
      products: ["Email API"],
      evidence: firstEvidence,
      officialDocuments: [firstDocument],
    });
    expect(firstResult).toEqual({
      catalogVersion: expect.any(String),
      created: true,
      documentationStatus: "located",
    });

    const firstSnapshot = await store.readActive();
    expect(firstSnapshot?.catalogVersion).toBe(firstResult.catalogVersion);
    expect(firstSnapshot?.legalRules).toEqual(seededLegalRules);
    const firstProvider = findProvider(firstSnapshot, providerId);
    expect(firstProvider).toMatchObject({
      displayName: "Example Mail",
      aliases: ["Example Mail"],
      products: ["Email API"],
      documentationStatus: "located",
      discoveryEvidence: [{
        ...firstEvidence,
        url: "https://audited-site.io/privacy",
      }],
      officialDocuments: [{
        documentId: firstDocument.documentId,
        kind: "privacy",
        title: "Privacy policy",
        url: firstDocument.url,
        reviewedAt: "2026-12-01",
      }],
      documentedFacts: [],
    });
    expect(firstSnapshot?.sources).toContainEqual(expect.objectContaining({
      providerId,
      documentId: firstDocument.documentId,
      title: firstDocument.title,
      url: firstDocument.url,
      status: "fetched",
      sha256: firstDocument.sha256,
    }));

    const secondEvidence = {
      kind: "observed_destination" as const,
      sourceId: "terms-page",
      title: "Terms of service",
      url: "https://audited-site.io/terms",
      capturedAt: "2026-12-01T02:02:00.000Z",
      excerpt: "The service sends email through Example Mail.",
      destinationHostname: "example-mail.io",
      destinationPath: "/v1/send",
    };
    const secondDocument = {
      documentId: `${providerId}-service-terms`,
      kind: "terms" as const,
      title: "Terms of service",
      url: "https://example-mail.io/terms",
      discoveryMethod: "known_official_catalog" as const,
      status: "fetched" as const,
      sha256: "b".repeat(64),
      checkedAt: "2026-12-01T02:03:00.000Z",
      documentedFacts: [{
        factId: "provider_receives_personal_data" as const,
        value: true,
        excerpt: "The service receives email addresses to deliver messages.",
      }],
    };

    const secondResult = await store.recordDiscoveredProvider({
      providerId,
      displayName: "Example Mail",
      aliases: ["example-mail.io"],
      products: ["Transactional email"],
      evidence: secondEvidence,
      officialDocuments: [secondDocument],
    });
    expect(secondResult).toEqual({
      catalogVersion: expect.any(String),
      created: true,
      documentationStatus: "located",
    });
    expect(secondResult.catalogVersion).not.toBe(firstResult.catalogVersion);

    const mergedSnapshot = await store.readActive();
    expect(mergedSnapshot?.catalogVersion).toBe(secondResult.catalogVersion);
    expect(mergedSnapshot?.legalRules).toEqual(seededLegalRules);
    const mergedProvider = findProvider(mergedSnapshot, providerId);
    expect(mergedProvider).toMatchObject({
      providerId,
      displayName: "Example Mail",
      aliases: ["Example Mail", "example-mail.io"],
      products: ["Email API", "Transactional email"],
      documentationStatus: "located",
      discoveryEvidence: [
        { ...firstEvidence, url: "https://audited-site.io/privacy" },
        secondEvidence,
      ],
      officialDocuments: [
        expect.objectContaining({ documentId: firstDocument.documentId }),
        expect.objectContaining({ documentId: secondDocument.documentId }),
      ],
      documentedFacts: [{
        documentId: secondDocument.documentId,
        factId: "provider_receives_personal_data",
        value: true,
        excerpt: "The service receives email addresses to deliver messages.",
      }],
    });
    expect(mergedSnapshot?.sources).toEqual(expect.arrayContaining([
      expect.objectContaining({
        providerId,
        documentId: firstDocument.documentId,
        status: "fetched",
        sha256: firstDocument.sha256,
      }),
      expect.objectContaining({
        providerId,
        documentId: secondDocument.documentId,
        title: secondDocument.title,
        url: secondDocument.url,
        status: "fetched",
        sha256: secondDocument.sha256,
      }),
    ]));

    const persistedDiscoveries = await pool.query<{
      catalog_version: string;
      discovery_json: Record<string, unknown>;
    }>(
      `SELECT catalog_version, discovery_json
       FROM public.ds_provider_catalog_discoveries
       WHERE provider_id = $1
       ORDER BY discovery_id`,
      [providerId],
    );
    expect(persistedDiscoveries.rows).toHaveLength(2);
    expect(persistedDiscoveries.rows.map(({ catalog_version }) => catalog_version)).toEqual([
      firstResult.catalogVersion,
      secondResult.catalogVersion,
    ]);
    expect(persistedDiscoveries.rows[0]?.discovery_json).toMatchObject({
      providerId,
      evidence: { sourceId: "privacy-page", url: "https://audited-site.io/privacy" },
      officialDocuments: [{ documentId: firstDocument.documentId, status: "fetched" }],
    });
    expect(persistedDiscoveries.rows[1]?.discovery_json).toMatchObject({
      providerId,
      evidence: { sourceId: "terms-page", destinationPath: "/v1/send" },
      officialDocuments: [{
        documentId: secondDocument.documentId,
        documentedFacts: [{ factId: "provider_receives_personal_data", value: true }],
      }],
    });

    const persistedVersions = await pool.query<{
      catalog_version: string;
      provider_facts_json: unknown[];
      legal_rules_json: unknown[];
      source_receipts_json: unknown[];
    }>(
      `SELECT catalog_version, provider_facts_json, legal_rules_json, source_receipts_json
       FROM public.ds_provider_catalog_versions
       WHERE catalog_version = ANY($1::text[])`,
      [[seededVersion, firstResult.catalogVersion, secondResult.catalogVersion]],
    );
    expect(persistedVersions.rows).toHaveLength(3);
    const persistedFirst = persistedVersions.rows.find(({ catalog_version }) => catalog_version === firstResult.catalogVersion);
    const persistedMerged = persistedVersions.rows.find(({ catalog_version }) => catalog_version === secondResult.catalogVersion);
    expect(persistedFirst?.provider_facts_json).toEqual(firstSnapshot?.providerFacts);
    expect(persistedMerged?.provider_facts_json).toEqual(mergedSnapshot?.providerFacts);
    expect(persistedFirst?.legal_rules_json).toEqual(seededLegalRules);
    expect(persistedMerged?.legal_rules_json).toEqual(seededLegalRules);
    expect(persistedMerged?.source_receipts_json).toEqual(mergedSnapshot?.sources);
  });
});

function findProvider(
  snapshot: ProviderCatalogSnapshot | null,
  providerId: string,
): Record<string, unknown> | undefined {
  return snapshot?.providerFacts.find((fact): fact is Record<string, unknown> =>
    typeof fact === "object" && fact !== null && !Array.isArray(fact) &&
    (fact as Record<string, unknown>).providerId === providerId,
  );
}

async function clearIsolatedProviderCatalogData(pool: Pool): Promise<void> {
  await pool.query(
    `TRUNCATE public.ds_provider_catalog_discoveries,
      public.ds_provider_catalog_active,
      public.ds_provider_catalog_refresh_runs,
      public.ds_scan_provider_catalog_versions,
      public.ds_provider_catalog_versions CASCADE`,
  );
}
