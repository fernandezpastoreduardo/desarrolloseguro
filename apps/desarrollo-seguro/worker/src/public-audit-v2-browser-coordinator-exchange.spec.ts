import { chmod, mkdtemp, rm, stat, writeFile } from "node:fs/promises";
import { createServer, type Server, type Socket } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  createPublicAuditV2BrowserCoordinatorSocketExchange,
} from "./public-audit-v2-browser-coordinator-exchange.js";
import { createPublicAuditV2BrowserCoordinatorClient } from "./public-audit-v2-browser-coordinator-client.js";
import {
  PublicAuditV2BrowserRunFailedError,
  PUBLIC_AUDIT_V2_BROWSER_RUN_OUTPUT_MAX_BYTES,
} from "./public-audit-v2-browser-run-contract.js";

const directories: string[] = [];
const servers: Server[] = [];
const serverSockets: Socket[] = [];

afterEach(async () => {
  for (const socket of serverSockets.splice(0)) socket.destroy();
  await Promise.all(servers.splice(0).map((server) => new Promise<void>((resolve) => server.close(() => resolve()))));
  await Promise.all(directories.splice(0).map((directory) => rm(directory, { recursive: true, force: true })));
});

/** Servidor de prueba en un socket Unix con la misma política de permisos que el coordinador. */
async function fakeCoordinator(onConnection: (socket: Socket) => void) {
  const directory = await mkdtemp(join(tmpdir(), "ds-v2-exchange-"));
  directories.push(directory);
  const socketPath = join(directory, "coordinator.sock");
  const server = createServer((socket) => {
    serverSockets.push(socket);
    onConnection(socket);
  });
  servers.push(server);
  await new Promise<void>((resolve) => server.listen(socketPath, () => resolve()));
  await chmod(socketPath, 0o660);
  const socket = await stat(socketPath);
  const directoryMetadata = await stat(directory);
  return {
    socketPath,
    directory,
    options: { socketPath, expectedSocketUid: socket.uid, expectedSocketGid: directoryMetadata.gid },
  };
}

describe("createPublicAuditV2BrowserCoordinatorSocketExchange", () => {
  it("sends one line and returns the complete response text", async () => {
    const received: string[] = [];
    const coordinator = await fakeCoordinator((socket) => {
      socket.on("data", (chunk) => {
        received.push(chunk.toString("utf8"));
        if (chunk.toString("utf8").endsWith("\n")) socket.end('{"protocolVersion":1,"failure":{"codes":["runtime_failed"]}}\n');
      });
    });
    const exchange = createPublicAuditV2BrowserCoordinatorSocketExchange(coordinator.options);

    const text = await exchange('{"probe":true}\n', new AbortController().signal);

    expect(received.join("")).toBe('{"probe":true}\n');
    expect(text).toBe('{"protocolVersion":1,"failure":{"codes":["runtime_failed"]}}\n');
  });

  it("lets a consent observation without a progress receiver read the final answer after progress lines", async () => {
    const requestId = "7d1b2c3e-4f5a-4b6c-8d9e-0f1a2b3c4d5e";
    const progress = JSON.stringify({ protocolVersion: 1, requestId, progress: { stage: "capture", code: "completed" } });
    const failure = JSON.stringify({ protocolVersion: 1, failure: { codes: ["runtime_failed"] } });
    const coordinator = await fakeCoordinator((socket) => {
      socket.once("data", () => socket.end(`${progress}\n${failure}\n`));
    });
    const client = createPublicAuditV2BrowserCoordinatorClient({
      exchange: createPublicAuditV2BrowserCoordinatorSocketExchange(coordinator.options),
      createRequestId: () => requestId,
    });
    // requestId de la prueba: UUID válido (la entrada del contrato lo exige).

    const outcome = await client.observe("https://scan-fixture.example.net/", new AbortController().signal, { consentStage: true })
      .then(() => "observed", (error: unknown) => error);

    expect(outcome).toBeInstanceOf(PublicAuditV2BrowserRunFailedError);
    expect((outcome as PublicAuditV2BrowserRunFailedError).codes).toEqual(["runtime_failed"]);
  });

  it("refuses a socket path that is not a protected socket, before connecting", async () => {
    const directory = await mkdtemp(join(tmpdir(), "ds-v2-exchange-file-"));
    directories.push(directory);
    const regularFile = join(directory, "coordinator.sock");
    await writeFile(regularFile, "");
    const metadata = await stat(regularFile);
    const exchange = createPublicAuditV2BrowserCoordinatorSocketExchange({
      socketPath: regularFile,
      expectedSocketUid: metadata.uid,
      expectedSocketGid: metadata.gid,
    });

    await expect(exchange("{}\n", new AbortController().signal)).rejects.toThrow("coordinator_socket_untrusted");
  });

  it("reports an unavailable coordinator when the socket does not exist", async () => {
    const directory = await mkdtemp(join(tmpdir(), "ds-v2-exchange-missing-"));
    directories.push(directory);
    const metadata = await stat(directory);
    const exchange = createPublicAuditV2BrowserCoordinatorSocketExchange({
      socketPath: join(directory, "absent.sock"),
      expectedSocketUid: metadata.uid,
      expectedSocketGid: metadata.gid,
    });

    await expect(exchange("{}\n", new AbortController().signal)).rejects.toThrow("coordinator_unavailable");
  });

  it("does not connect when the signal is already aborted", async () => {
    const coordinator = await fakeCoordinator(() => {
      throw new Error("must not connect");
    });
    const exchange = createPublicAuditV2BrowserCoordinatorSocketExchange(coordinator.options);
    const controller = new AbortController();
    controller.abort();

    await expect(exchange("{}\n", controller.signal)).rejects.toThrow("request_aborted");
  });

  it("stops reading a response above the contract output limit", async () => {
    const coordinator = await fakeCoordinator((socket) => {
      socket.on("data", () => {
        socket.write(Buffer.alloc(PUBLIC_AUDIT_V2_BROWSER_RUN_OUTPUT_MAX_BYTES + 1, "a"));
      });
    });
    const exchange = createPublicAuditV2BrowserCoordinatorSocketExchange(coordinator.options);

    await expect(exchange("{}\n", new AbortController().signal)).rejects.toThrow("coordinator_response_too_large");
  });

  it("fails with a closed code when the coordinator does not answer within the timeout", async () => {
    const coordinator = await fakeCoordinator(() => undefined);
    const exchange = createPublicAuditV2BrowserCoordinatorSocketExchange({ ...coordinator.options, timeoutMs: 50 });

    await expect(exchange("{}\n", new AbortController().signal)).rejects.toThrow("coordinator_unavailable");
  });

  it("rejects an invalid configuration before creating the exchange", () => {
    expect(() => createPublicAuditV2BrowserCoordinatorSocketExchange({
      socketPath: "",
      expectedSocketUid: 1,
      expectedSocketGid: 1,
    })).toThrow("public_audit_v2_browser_coordinator_config_invalid");
    expect(() => createPublicAuditV2BrowserCoordinatorSocketExchange({
      socketPath: "/run/x.sock",
      expectedSocketUid: -1,
      expectedSocketGid: 1,
    })).toThrow("public_audit_v2_browser_coordinator_config_invalid");
  });
});

describe("createPublicAuditV2BrowserCoordinatorSocketExchange: líneas de progreso (E-2)", () => {
  const PROGRESS_A = '{"protocolVersion":1,"requestId":"r","progress":{"stage":"capture","code":"completed"}}\n';
  const PROGRESS_B = '{"protocolVersion":1,"requestId":"r","progress":{"stage":"consent","code":"started"}}\n';
  const FINAL = '{"protocolVersion":1,"failure":{"codes":["runtime_failed"]}}\n';

  it("delivers progress lines as they arrive, even when split across chunks, and keeps them out of the final text", async () => {
    const coordinator = await fakeCoordinator((socket) => {
      socket.once("data", () => {
        socket.write(PROGRESS_A.slice(0, 20));
        socket.write(PROGRESS_A.slice(20) + PROGRESS_B.slice(0, 10));
        setTimeout(() => socket.end(PROGRESS_B.slice(10) + FINAL), 20);
      });
    });
    const exchange = createPublicAuditV2BrowserCoordinatorSocketExchange(coordinator.options);
    const delivered: string[] = [];

    const text = await exchange("{}\n", new AbortController().signal, (line) => delivered.push(line));

    expect(delivered).toEqual([PROGRESS_A.trimEnd(), PROGRESS_B.trimEnd()]);
    expect(text).toBe(FINAL);
  });

  it("rejects with the callback's error when the progress receiver refuses a line, and closes the request", async () => {
    const coordinator = await fakeCoordinator((socket) => {
      socket.once("data", () => socket.write(PROGRESS_A));
    });
    const exchange = createPublicAuditV2BrowserCoordinatorSocketExchange(coordinator.options);

    await expect(exchange("{}\n", new AbortController().signal, () => {
      throw new Error("progress_refused");
    })).rejects.toThrow("progress_refused");
  });

  it("rejects with a closed code when the coordinator sends only progress and no final answer", async () => {
    const coordinator = await fakeCoordinator((socket) => {
      socket.once("data", () => socket.end(PROGRESS_A));
    });
    const exchange = createPublicAuditV2BrowserCoordinatorSocketExchange(coordinator.options);

    await expect(exchange("{}\n", new AbortController().signal, () => undefined))
      .rejects.toThrow("coordinator_response_progress_only");
  });

  it("without a receiver the progress lines are simply part of the text, as before E-2", async () => {
    const coordinator = await fakeCoordinator((socket) => {
      socket.once("data", () => socket.end(PROGRESS_A + FINAL));
    });
    const exchange = createPublicAuditV2BrowserCoordinatorSocketExchange(coordinator.options);

    expect(await exchange("{}\n", new AbortController().signal)).toBe(PROGRESS_A + FINAL);
  });
});

describe("createPublicAuditV2BrowserCoordinatorSocketExchange: slot ocupado (DG4)", () => {
  const BUSY = '{"protocolVersion":1,"slot":"busy"}\n';
  const FINAL_OK = '{"protocolVersion":1,"failure":{"codes":["runtime_failed"]}}\n';

  it("retries after the explicit busy line and returns the final answer of the next connection", async () => {
    let connections = 0;
    const coordinator = await fakeCoordinator((socket) => {
      connections += 1;
      const current = connections;
      socket.resume();
      if (current === 1) socket.end(BUSY);
      else socket.once("data", () => socket.end(FINAL_OK));
    });
    const exchange = createPublicAuditV2BrowserCoordinatorSocketExchange({ ...coordinator.options, busyRetryBudgetMs: 10_000 });

    const text = await exchange("{}\n", new AbortController().signal);

    expect(text).toBe(FINAL_OK);
    expect(connections).toBe(2);
  });

  it("rejects with coordinator_unavailable once the bounded busy budget is spent", async () => {
    let connections = 0;
    const coordinator = await fakeCoordinator((socket) => {
      connections += 1;
      socket.resume();
      socket.end(BUSY);
    });
    const exchange = createPublicAuditV2BrowserCoordinatorSocketExchange({ ...coordinator.options, busyRetryBudgetMs: 0 });

    await expect(exchange("{}\n", new AbortController().signal)).rejects.toThrow("coordinator_unavailable");
    expect(connections).toBe(1);
  });

  it("reports the class of a line it cannot read as a final answer, never its content", async () => {
    const shapes: unknown[] = [];
    const coordinator = await fakeCoordinator((socket) => {
      socket.once("data", () => socket.end('{"protocolVersion":1,"unexpectedField":"secret-value"}\n'));
    });
    const exchange = createPublicAuditV2BrowserCoordinatorSocketExchange({
      ...coordinator.options,
      writeShape: (event) => shapes.push(event),
    });

    await exchange("{}\n", new AbortController().signal);

    expect(shapes).toEqual([{ type: "public_audit_v2_coordinator_exchange_shape", lines: 1, lineKinds: ["unknown_keys"] }]);
    expect(JSON.stringify(shapes)).not.toContain("secret-value");
  });

  it("lets a client observation wait through the busy line and read the real failure answer", async () => {
    const requestId = "7d1b2c3e-4f5a-4b6c-8d9e-0f1a2b3c4d5e";
    let connections = 0;
    const coordinator = await fakeCoordinator((socket) => {
      connections += 1;
      const current = connections;
      socket.resume();
      if (current === 1) socket.end(BUSY);
      else socket.once("data", () => socket.end(FINAL_OK));
    });
    const client = createPublicAuditV2BrowserCoordinatorClient({
      exchange: createPublicAuditV2BrowserCoordinatorSocketExchange({ ...coordinator.options, busyRetryBudgetMs: 10_000 }),
      createRequestId: () => requestId,
    });

    const outcome = await client.observe("https://scan-fixture.example.net/", new AbortController().signal)
      .then(() => "observed", (error: unknown) => error);

    expect(outcome).toBeInstanceOf(PublicAuditV2BrowserRunFailedError);
    expect((outcome as PublicAuditV2BrowserRunFailedError).codes).toEqual(["runtime_failed"]);
    expect(connections).toBe(2);
  });
});
