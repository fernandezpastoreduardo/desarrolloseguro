import type { Pool } from "pg";

export type DatabasePoolOwner =
  | "api"
  | "worker"
  | "visual_evidence_access"
  | "retention_scheduler"
  | "certification_scheduler"
  | "provisioner"
  | "production_provisioner";

type ConnectionState = "idle" | "in_use";

/**
 * Un pool emite `error` cuando falla una conexión en reposo; una prestada lo emite en el propio cliente. Sin oyente,
 * Node termina el proceso. `pg` ya descarta la conexión rota y abre otra en la siguiente consulta, así que aquí solo
 * se registra (spec `database-pool-errors.md`).
 */
export function observeDatabasePoolErrors(
  pool: Pick<Pool, "on">,
  owner: DatabasePoolOwner,
  write: (line: string) => void = (line) => { process.stderr.write(line); },
  now: () => Date = () => new Date(),
): void {
  const report = (connectionState: ConnectionState, error: unknown) => {
    write(`${JSON.stringify({
      event: "ds_database_pool_error",
      process: owner,
      connectionState,
      ...describeConnectionError(error),
      observedAt: now().toISOString(),
    })}\n`);
  };
  const onInUseError = (error: Error) => report("in_use", error);

  pool.on("error", (error) => report("idle", error));
  pool.on("acquire", (client) => { client.on("error", onInUseError); });
  pool.on("release", (_error, client) => { client.removeListener("error", onInUseError); });
}

// Nunca el objeto ni el mensaje: `pg` adjunta al error el cliente, con sus parámetros de conexión.
function describeConnectionError(error: unknown) {
  const { name, code, severity, message } = (error ?? {}) as Record<string, unknown>;
  const safeCode = typeof code === "string" && /^[A-Z0-9_]{2,40}$/u.test(code) ? code : null;
  const errorType = typeof name === "string" && /^[A-Za-z]{1,40}$/u.test(name) ? name : null;
  let cause = "unclassified";
  if (safeCode !== null && typeof severity === "string") cause = "server_error";
  else if (safeCode?.startsWith("E")) cause = "socket_error";
  else if (message === "Connection terminated unexpectedly") cause = "connection_terminated";
  return { cause, code: safeCode, errorType };
}
