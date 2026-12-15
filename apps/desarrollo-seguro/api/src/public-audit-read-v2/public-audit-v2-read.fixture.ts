import { publicAuditV2PersistenceFixture } from "@desarrolloseguro/persistence/public-audit-v2-persistence-fixture";

/** Stored aggregate shape the read path returns, built from the shared persistence fixture. */
export function publicAuditStoredAggregateV2Fixture(
  reportId = "123e4567-e89b-42d3-a456-426614174200",
): Record<string, unknown> {
  return {
    contractVersion: "public-audit-stored-aggregate-v2",
    ...publicAuditV2PersistenceFixture({ reportId, hostname: "example.org" }),
  };
}
