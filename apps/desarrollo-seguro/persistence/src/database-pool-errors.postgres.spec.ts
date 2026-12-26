import { createConnection, createServer, type AddressInfo, type Server, type Socket } from "node:net";
import { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { observeDatabasePoolErrors } from "./database-pool-errors.js";
import { isSafePostgresTestTarget, POSTGRES_TEST_OPT_IN } from "./postgres-test-safety.js";

const TEST_DATABASE_URL = process.env.DS_TEST_DATABASE_URL;

const describePostgres = isSafePostgresTestTarget(TEST_DATABASE_URL, process.env[POSTGRES_TEST_OPT_IN])
  ? describe
  : describe.skip;

const sockets = new Set<Socket>();

function cutSockets() {
  for (const socket of sockets) socket.destroy();
  sockets.clear();
}

function observedPool(connectionString: string) {
  const pool = new Pool({ connectionString, max: 1 });
  const lines: string[] = [];
  observeDatabasePoolErrors(pool, "api", (line) => lines.push(line));
  const logged = (expected: object) => vi.waitFor(
    () => expect(lines.map((line) => JSON.parse(line) as unknown)).toContainEqual(expect.objectContaining(expected)),
    { timeout: 10_000 },
  );
  return { pool, lines, logged };
}

const BACKEND = "SELECT pg_backend_pid() AS pid";

describePostgres("corte real de la conexión", () => {
  let admin: Pool;
  let proxy: Server;
  let proxiedUrl: string;

  beforeAll(async () => {
    const target = new URL(TEST_DATABASE_URL!);
    admin = new Pool({ connectionString: TEST_DATABASE_URL, max: 1 });
    // Intermediario en loopback para cortar el socket sin que PostgreSQL avise, como al recrear su contenedor.
    proxy = createServer((client) => {
      const upstream = createConnection(Number(target.port || 5432), target.hostname);
      for (const socket of [client, upstream]) {
        sockets.add(socket);
        socket.on("error", () => undefined);
      }
      client.pipe(upstream).pipe(client);
    });
    await new Promise<void>((resolve) => proxy.listen(0, "127.0.0.1", resolve));
    const url = new URL(target);
    url.hostname = "127.0.0.1";
    url.port = String((proxy.address() as AddressInfo).port);
    proxiedUrl = url.toString();
  });

  afterAll(async () => {
    cutSockets();
    await new Promise((resolve) => proxy.close(resolve));
    await admin.end();
  });

  it("con la conexión prestada no derriba el proceso, lo registra y la siguiente consulta reconecta", async () => {
    const { pool, logged } = observedPool(TEST_DATABASE_URL!);
    const client = await pool.connect();
    const first = (await client.query<{ pid: number }>(BACKEND)).rows[0]!.pid;

    await admin.query("SELECT pg_terminate_backend($1)", [first]);

    await logged({ connectionState: "in_use", cause: "server_error", code: "57P01" });
    await expect(client.query("SELECT 1")).rejects.toThrow();
    client.release();
    expect((await pool.query<{ pid: number }>(BACKEND)).rows[0]!.pid).not.toBe(first);
    await pool.end();
  });

  it("con el socket cortado en reposo lo registra y reconecta", async () => {
    const { pool, lines, logged } = observedPool(proxiedUrl);
    const first = (await pool.query<{ pid: number }>(BACKEND)).rows[0]!.pid;

    cutSockets();

    await logged({ connectionState: "idle", cause: "connection_terminated", code: null });
    expect((await pool.query<{ pid: number }>(BACKEND)).rows[0]!.pid).not.toBe(first);
    expect(lines).toHaveLength(1);
    await pool.end();
  });

  it("con el socket cortado durante una consulta, la consulta falla y el pool sigue sirviendo", async () => {
    const { pool } = observedPool(proxiedUrl);
    await pool.query("SELECT 1");
    const running = pool.query("SELECT pg_sleep(5)");
    const rejected = expect(running).rejects.toThrow("Connection terminated unexpectedly");

    await new Promise((resolve) => setTimeout(resolve, 100));
    cutSockets();

    await rejected;
    await expect(pool.query("SELECT 1 AS alive")).resolves.toMatchObject({ rows: [{ alive: 1 }] });
    await pool.end();
  });
});
