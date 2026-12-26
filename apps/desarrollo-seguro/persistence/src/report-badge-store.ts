import type { Pool } from "pg";

export type ReportBadgeRecord = {
  hostname: string;
  reportId: string;
  tokenHash: string;
};

export type ReportBadgeVerification =
  | "verified"
  | "report_not_current"
  | "badge_expired"
  | "badge_revoked"
  | "redirect_not_valid";

export class PostgresReportBadgeStore {
  constructor(private readonly pool: Pool) {}

  async issueReportBadge(record: ReportBadgeRecord): Promise<boolean> {
    const result = await this.pool.query(
      `INSERT INTO public.ds_report_badges(token_hash, hostname, report_id)
       SELECT $1, reports.hostname, reports.id
       FROM public.ds_scan_runs AS reports
       INNER JOIN public.ds_beta_certifications AS certification
         ON certification.hostname = reports.hostname
        AND certification.policy_version = 'beta-0.1'
        AND certification.state = 'active'
        AND certification.certified_report_id = reports.id
       WHERE reports.id = $2 AND reports.hostname = $3
         AND reports.expires_at > now()
         AND reports.profile_version IN ('domain-v1', 'domain-v2', 'domain-v3', 'domain-v4')
       RETURNING token_hash`,
      [record.tokenHash, record.reportId, record.hostname],
    );
    return result.rowCount === 1;
  }

  async resolveCanonicalHostname(hostname: string): Promise<string | null> {
    const result = await this.pool.query<{ canonical_hostname: string }>(
      `SELECT checks.evidence_json->>'canonicalHostname' AS canonical_hostname
       FROM (
         SELECT id, hostname, profile_version, expires_at
         FROM public.ds_scan_runs
         WHERE hostname = $1 AND profile_version IN ('domain-v1', 'domain-v2', 'domain-v3', 'domain-v4')
         ORDER BY completed_at DESC LIMIT 1
       ) AS reports
       INNER JOIN public.ds_public_check_results AS checks ON checks.run_id = reports.id
       WHERE reports.expires_at > now()
         AND checks.control_id = 'DS-HTTP-01' AND checks.method = 'GET'
         AND checks.evidence_json->>'requestedHostname' = $1
         AND checks.evidence_json->>'redirectStatusCode' IN ('301', '308')
         AND checks.evidence_json->>'redirectFromHostname' = $1
         AND checks.evidence_json->>'redirectToHostname' = checks.evidence_json->>'canonicalHostname'
         AND checks.evidence_json->>'finalHostname' = checks.evidence_json->>'canonicalHostname'
       LIMIT 1`,
      [hostname],
    );
    const canonicalHostname = result.rows[0]?.canonical_hostname;
    return canonicalHostname === "grumphya.com" || canonicalHostname === "www.grumphya.com"
      ? canonicalHostname
      : null;
  }

  async verifyReportBadge(input: {
    hostname: string;
    requestedHostname?: string;
    reportId: string;
    tokenHash: string;
    at: Date;
  }): Promise<ReportBadgeVerification> {
    const result = await this.pool.query<Record<string, unknown>>(
      `SELECT badges.hostname AS badge_hostname, badges.revoked_at,
         certified_report.id AS current_report_id,
         certified_report.expires_at AS current_report_expires_at,
         certification.state AS certification_state,
         certification.certified_report_id
       FROM public.ds_report_badges AS badges
       LEFT JOIN public.ds_beta_certifications AS certification
         ON certification.hostname = badges.hostname
        AND certification.policy_version = 'beta-0.1'
       LEFT JOIN public.ds_scan_runs AS certified_report
         ON certified_report.id = certification.certified_report_id
        AND certified_report.hostname = certification.hostname
       WHERE badges.token_hash = $1 LIMIT 1`,
      [input.tokenHash],
    );
    const row = result.rows[0];
    if (!row) return "badge_expired";
    const requestedHostname = input.requestedHostname ?? input.hostname;
    const resolvedHostname = requestedHostname === input.hostname
      ? null
      : await this.resolveCanonicalHostname(requestedHostname);
    if (
      (requestedHostname !== input.hostname && resolvedHostname !== input.hostname) ||
      (row.badge_hostname !== requestedHostname && resolvedHostname !== row.badge_hostname)
    ) return "redirect_not_valid";
    if (row.badge_hostname !== input.hostname) return "report_not_current";
    if (row.revoked_at !== null) return "badge_revoked";
    if (
      row.current_report_id !== input.reportId ||
      row.certification_state !== "active" ||
      row.certified_report_id !== input.reportId ||
      !(row.current_report_expires_at instanceof Date) ||
      row.current_report_expires_at <= input.at
    ) return "report_not_current";
    return "verified";
  }

  async revokeReportBadgesByHostnames(input: { hostnames: string[]; at: Date }): Promise<number> {
    const result = await this.pool.query(
      `UPDATE public.ds_report_badges
       SET revoked_at = $2
       WHERE hostname = ANY($1::text[]) AND revoked_at IS NULL
       RETURNING token_hash`,
      [input.hostnames, input.at],
    );
    return result.rowCount ?? 0;
  }

  async revokeReportBadge(input: {
    hostname: string;
    reportId: string;
    tokenHash: string;
    at: Date;
  }): Promise<boolean> {
    const result = await this.pool.query(
      `UPDATE public.ds_report_badges
       SET revoked_at = $4
       WHERE token_hash = $1 AND hostname = $2 AND report_id = $3
         AND revoked_at IS NULL
       RETURNING token_hash`,
      [input.tokenHash, input.hostname, input.reportId, input.at],
    );
    return result.rowCount === 1;
  }
}
