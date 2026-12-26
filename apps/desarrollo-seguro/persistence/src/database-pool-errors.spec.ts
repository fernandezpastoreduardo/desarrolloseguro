import { EventEmitter } from "node:events";
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { Pool } from "pg";
import { describe, expect, it, vi } from "vitest";
import { observeDatabasePoolErrors } from "./database-pool-errors.js";

const NOW = () => new Date("2026-12-26T10:00:00.000Z");

function observed() {
  const pool = new EventEmitter();
  const write = vi.fn<(line: string) => void>();
  observeDatabasePoolErrors(pool as unknown as Pool, "worker", write, NOW);
  return { pool, write, lines: () => write.mock.calls.map(([line]) => JSON.parse(line) as unknown) };
}

describe("errores del pool de PostgreSQL", () => {
  it.each([
    [{ name: "error", code: "57P01", severity: "FATAL" }, "server_error", "57P01", "error"],
    [{ name: "Error", code: "ECONNRESET" }, "socket_error", "ECONNRESET", "Error"],
    [{ name: "Error", code: "EPIPE" }, "socket_error", "EPIPE", "Error"],
    [{ name: "Error", message: "Connection terminated unexpectedly" }, "connection_terminated", null, "Error"],
    [{ name: "no es un nombre seguro", code: "secret value" }, "unclassified", null, null],
  ])("registra la causa sin mensaje ni objeto (%o)", (error, cause, code, errorType) => {
    const { pool, lines } = observed();

    pool.emit("error", error, {});

    expect(lines()).toEqual([{
      event: "ds_database_pool_error", process: "worker", connectionState: "idle",
      cause, code, errorType, observedAt: "2026-12-26T10:00:00.000Z",
    }]);
  });

  it("no escribe los parámetros de conexión que pg adjunta al error", () => {
    const { pool, write } = observed();
    const error = Object.assign(new Error('password authentication failed for user "ds_worker"'), {
      client: { password: "s3cret-value", host: "db.internal" },
    });

    pool.emit("error", error, {});

    expect(write.mock.calls[0]![0]).not.toMatch(/s3cret-value|db\.internal|ds_worker/u);
  });

  it("vigila una conexión prestada solo mientras está prestada", () => {
    const { pool, lines } = observed();
    const client = new EventEmitter();

    for (let checkout = 0; checkout < 2; checkout += 1) {
      pool.emit("acquire", client);
      expect(client.listenerCount("error")).toBe(1);
      client.emit("error", { name: "Error", code: "ECONNRESET" });
      pool.emit("release", undefined, client);
      expect(client.listenerCount("error")).toBe(0);
    }

    expect(lines()).toMatchObject([{ connectionState: "in_use" }, { connectionState: "in_use" }]);
  });

  it("observa cada pool que crea el código de producción", () => {
    const unobserved: string[] = [];
    for (const module of ["persistence", "api", "worker"]) {
      const root = fileURLToPath(new URL(`../../${module}/src/`, import.meta.url));
      for (const file of readdirSync(root, { recursive: true, encoding: "utf8" })) {
        if (!file.endsWith(".ts") || file.endsWith(".spec.ts")) continue;
        const source = readFileSync(`${root}${file}`, "utf8");
        const created = source.match(/new Pool\(/gu)?.length ?? 0;
        const watched = source.match(/observeDatabasePoolErrors\(/gu)?.length ?? 0;
        if (created > watched) unobserved.push(`${module}/${file}: ${created} pools, ${watched} observados`);
      }
    }

    expect(unobserved).toEqual([]);
  });
});
