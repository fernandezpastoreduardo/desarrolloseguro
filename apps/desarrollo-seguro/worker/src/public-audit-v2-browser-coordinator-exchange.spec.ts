import { chmod, mkdtemp, rm, stat, writeFile } from "node:fs/promises";
import { createServer, type Server, type Socket } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  createPublicAuditV2BrowserCoordinatorSocketExchange,
} from "./public-audit-v2-browser-coordinator-exchange.js";
import { PUBLIC_AUDIT_V2_BROWSER_RUN_OUTPUT_MAX_BYTES } from "./public-audit-v2-browser-run-contract.js";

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
