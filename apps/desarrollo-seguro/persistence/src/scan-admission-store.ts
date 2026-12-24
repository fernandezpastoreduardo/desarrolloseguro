import type { Pool } from "pg";
import { parseScanTargetUrl } from "@desarrolloseguro/core";
import type {
  EnsureScanInput,
  EnsureScanResult,
  ScanEnrollment,
} from "./scan-admission-contract.js";
import { parseScanAdmission } from "./scan-admission-result-parser.js";
import { assertCanonicalScanHostname } from "./scan-hostname.js";

export class PostgresScanAdmissionStore {
  constructor(private readonly pool: Pool) {}

  async ensureDomain(
    hostname: string,
    enrollment: ScanEnrollment,
    profileVersion: string,
  ): Promise<void> {
    assertCanonicalScanHostname(hostname);
    await this.pool.query(
      `INSERT INTO ds_domains(hostname, enrollment, profile_version)
       VALUES($1, $2, $3)
       ON CONFLICT(hostname) DO NOTHING`,
      [hostname, enrollment, profileVersion],
    );
  }

  async ensureFreshScan(input: EnsureScanInput): Promise<EnsureScanResult> {
    assertCanonicalScanHostname(input.hostname);
    const result = await this.pool.query<{
      outcome: string;
      entity_id: string | null;
    }>(
      "SELECT outcome, entity_id FROM ds_ensure_fresh_scan($1, $2, $3)",
      [input.hostname, input.profileVersion, input.trigger],
    );
    return parseScanAdmission(result.rows[0]);
  }

  async requestOnDemandScan(hostname: string, targetUrl?: string): Promise<EnsureScanResult> {
    if (targetUrl !== undefined) return this.requestOnDemandTargetScan(hostname, targetUrl);
    assertCanonicalScanHostname(hostname);
    const result = await this.pool.query<{
      outcome: string;
      entity_id: string | null;
    }>("SELECT outcome, entity_id FROM ds_request_on_demand_scan($1)", [hostname]);
    return parseScanAdmission(result.rows[0]);
  }

  async requestOnDemandTargetScan(hostname: string, targetUrl: string): Promise<EnsureScanResult> {
    assertCanonicalScanHostname(hostname);
    const parsedTarget = parseScanTargetUrl(targetUrl);
    if (parsedTarget.hostname !== hostname) throw new Error("invalid_scan_target_url");
    const result = await this.pool.query<{
      outcome: string;
      entity_id: string | null;
    }>(
      "SELECT outcome, entity_id FROM ds_request_on_demand_target_scan($1, $2)",
      [hostname, parsedTarget.targetUrl],
    );
    return parseScanAdmission(result.rows[0]);
  }
}
