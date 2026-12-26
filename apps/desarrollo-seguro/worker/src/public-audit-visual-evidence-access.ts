/**
 * Acceso interno a la evidencia visual (spec `public-audit-v2-visual-evidence.md` §5). No hay ruta HTTP: se ejecuta en
 * el contenedor del worker. Cada acceso queda registrado en la base antes de entregar nada.
 *
 *   list   --report <id> --actor <quién> --reason <motivo>
 *   read   --ref <uuid>  --actor <quién> --reason <motivo>   (JPEG por la salida estándar, nunca a un terminal)
 *   delete --ref <uuid>  --actor <quién> --reason <motivo>
 */
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { Pool } from "pg";
import { observeDatabasePoolErrors } from "@desarrolloseguro/persistence/database-pool-errors";
import { loadVisualEvidenceKey, openVisualEvidence } from "./public-audit-visual-evidence-seal.js";
import { resolveScanWorkerDatabasePoolConfig } from "./worker-pool-config.js";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;

export type VisualEvidenceAccessIo = {
  readonly pool: Pick<Pool, "query">;
  readonly key: Buffer | null;
  readonly stdout: { readonly isTTY?: boolean; write(chunk: string | Buffer): unknown };
  readonly stderr: (line: string) => void;
};

export async function runVisualEvidenceAccess(argv: readonly string[], io: VisualEvidenceAccessIo): Promise<number> {
  const request = parseRequest(argv);
  if (request === null) return fail(io, "public_audit_visual_evidence_usage", 2);
  const { action, target, actor, reason } = request;
  if (action === "list") {
    const { rows } = await io.pool.query("SELECT * FROM public.ds_list_public_audit_visual_evidence_v1($1, $2, $3)",
      [target, actor, reason]);
    for (const row of rows) io.stdout.write(`${JSON.stringify(row)}\n`);
    return 0;
  }
  if (action === "delete") {
    const { rows } = await io.pool.query<{ deleted: boolean }>(
      "SELECT public.ds_delete_public_audit_visual_evidence_v1($1, $2, $3) AS deleted", [target, actor, reason]);
    return rows[0]?.deleted === true ? 0 : fail(io, "public_audit_visual_evidence_not_found", 1);
  }
  // Se comprueba antes de consultar: sin destino válido o sin clave no se registra una lectura que no puede ocurrir.
  if (io.stdout.isTTY === true) return fail(io, "public_audit_visual_evidence_terminal_refused", 2);
  if (io.key === null) return fail(io, "public_audit_visual_evidence_key_unavailable", 1);
  const { rows } = await io.pool.query<Record<"run_id" | "region" | "sha256" | "iv" | "auth_tag" | "ciphertext", string> &
    { load_number: 1 | 2 }>("SELECT * FROM public.ds_read_public_audit_visual_evidence_v1($1, $2, $3)", [target, actor, reason]);
  const row = rows[0];
  if (row === undefined) return fail(io, "public_audit_visual_evidence_not_found", 1);
  io.stdout.write(openVisualEvidence(io.key, row.run_id, {
    evidenceRef: target, load: row.load_number, region: row.region as "bottom" | "center", sha256: row.sha256,
    // `encode(…, 'base64')` de PostgreSQL parte las líneas; Buffer las ignora.
    iv: row.iv, authTag: row.auth_tag, ciphertext: row.ciphertext,
  }));
  return 0;
}

function parseRequest(argv: readonly string[]) {
  const [action, ...rest] = argv;
  if (action !== "list" && action !== "read" && action !== "delete") return null;
  try {
    const { values } = parseArgs({ args: rest, strict: true, options: {
      report: { type: "string" }, ref: { type: "string" }, actor: { type: "string" }, reason: { type: "string" },
    } });
    const target = action === "list" ? values.report : values.ref;
    const unexpected = action === "list" ? values.ref : values.report;
    const { actor, reason } = values;
    if (target === undefined || !UUID.test(target) || unexpected !== undefined || !actor || actor.length > 128 ||
        !reason || reason.length > 500) return null;
    return { action, target, actor, reason };
  } catch {
    return null;
  }
}

function fail(io: VisualEvidenceAccessIo, code: string, status: number): number {
  io.stderr(code);
  return status;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const stderr = (line: string) => { process.stderr.write(`${line}\n`); };
  const pool = new Pool(resolveScanWorkerDatabasePoolConfig(process.env));
  observeDatabasePoolErrors(pool, "visual_evidence_access");
  try {
    process.exitCode = await runVisualEvidenceAccess(process.argv.slice(2), {
      pool, key: loadVisualEvidenceKey(process.env, stderr), stdout: process.stdout, stderr,
    });
  } catch {
    stderr("public_audit_visual_evidence_access_failed");
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}
