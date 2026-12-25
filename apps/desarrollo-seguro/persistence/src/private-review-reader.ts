import type { Pool } from "pg";

/**
 * Proyección de la ÚLTIMA ejecución terminada de grumphya.com, o `null` si esa ejecución no la tiene. Nunca
 * retrocede a una anterior. Spec: agentic-guidelines/desarrollo-seguro/public-audit-v2-private-review.md.
 */
export class PostgresPrivateReviewReader {
  constructor(private readonly pool: Pick<Pool, "query">) {}

  async readLatestSummary(): Promise<unknown | null> {
    const result = await this.pool.query<{ summary_json: unknown }>(
      `SELECT summary_row.summary_json
         FROM (
           SELECT runs.id
             FROM public.ds_scan_runs AS runs
             INNER JOIN public.ds_domains AS domains ON domains.hostname = runs.hostname
            WHERE runs.hostname = 'grumphya.com' AND domains.opted_out_at IS NULL
            ORDER BY runs.completed_at DESC
            LIMIT 1
         ) AS latest
         LEFT JOIN public.ds_scan_internal_audit_public_summaries AS summary_row
           ON summary_row.run_id = latest.id`,
    );
    return result.rows[0]?.summary_json ?? null;
  }
}
