/**
 * Acceso interno a la evidencia de Clarity (dictamen 49 §4). No hay ruta HTTP: se ejecuta en el contenedor del worker.
 * Cada acceso queda registrado en la base antes de entregar nada.
 *
 *   list   --report <id> --actor <quién> --reason <motivo>
 *   read   --ref <uuid>  --actor <quién> --reason <motivo>   (JSON por la salida estándar, nunca a un terminal)
 *   delete --ref <uuid>  --actor <quién> --reason <motivo>
 */
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { Pool } from "pg";
import { openClarityEvidence } from "./public-audit-clarity-evidence-seal.js";
import { loadVisualEvidenceKey } from "./public-audit-visual-evidence-seal.js";
import { resolveScanWorkerDatabasePoolConfig } from "./worker-pool-config.js";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;

export type ClarityEvidenceAccessIo = {
  readonly pool: Pick<Pool, "query">;
  readonly key: Buffer | null;
  readonly stdout: { readonly isTTY?: boolean; write(chunk: string): unknown };
  readonly stderr: (line: string) => void;
};

type SealedRow = {
  run_id: string; load_number: 1 | 2; sequence_number: number; body_sha256: string;
  result: "failed" | "not_evaluated"; iv: string; auth_tag: string; ciphertext: string;
};

export async function runClarityEvidenceAccess(argv: readonly string[], io: ClarityEvidenceAccessIo): Promise<number> {
  const request = parseRequest(argv);
  if (request === null) return fail(io, "public_audit_clarity_evidence_usage", 2);
  const { action, target, actor, reason } = request;
  if (action === "list") {
    const { rows } = await io.pool.query("SELECT * FROM public.ds_list_public_audit_clarity_evidence_v1($1, $2, $3)",
      [target, actor, reason]);
    for (const row of rows) io.stdout.write(`${JSON.stringify(row)}\n`);
    return 0;
  }
  if (action === "delete") {
    const { rows } = await io.pool.query<{ deleted: boolean }>(
      "SELECT public.ds_delete_public_audit_clarity_evidence_v1($1, $2, $3) AS deleted", [target, actor, reason]);
    return rows[0]?.deleted === true ? 0 : fail(io, "public_audit_clarity_evidence_not_found", 1);
  }
  // Se comprueba antes de consultar: sin destino válido o sin clave no se registra una lectura que no puede ocurrir.
  if (io.stdout.isTTY === true) return fail(io, "public_audit_clarity_evidence_terminal_refused", 2);
  if (io.key === null) return fail(io, "public_audit_clarity_evidence_key_unavailable", 1);
  const { rows } = await io.pool.query<SealedRow>(
    "SELECT * FROM public.ds_read_public_audit_clarity_evidence_v1($1, $2, $3)", [target, actor, reason]);
  const row = rows[0];
  if (row === undefined) return fail(io, "public_audit_clarity_evidence_not_found", 1);
  const detail = openClarityEvidence(io.key, row.run_id, {
    evidenceRef: target, load: row.load_number, sequence: row.sequence_number, bodySha256: row.body_sha256,
    // `encode(…, 'base64')` de PostgreSQL parte las líneas; Buffer las ignora.
    result: row.result, iv: row.iv, authTag: row.auth_tag, ciphertext: row.ciphertext,
  });
  io.stdout.write(`${JSON.stringify(detail)}\n`);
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

function fail(io: ClarityEvidenceAccessIo, code: string, status: number): number {
  io.stderr(code);
  return status;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const stderr = (line: string) => { process.stderr.write(`${line}\n`); };
  const pool = new Pool(resolveScanWorkerDatabasePoolConfig(process.env));
  try {
    process.exitCode = await runClarityEvidenceAccess(process.argv.slice(2), {
      pool, key: loadVisualEvidenceKey(process.env, stderr), stdout: process.stdout, stderr,
    });
  } catch {
    stderr("public_audit_clarity_evidence_access_failed");
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}
