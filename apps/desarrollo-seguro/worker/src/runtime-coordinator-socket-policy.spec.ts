import { chmod, lstat, mkdir, mkdtemp, rm, stat, writeFile } from "node:fs/promises";
import { spawn } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createConnection, createServer } from "node:net";
import { once } from "node:events";
import { afterEach, describe, expect, it } from "vitest";
import { prepareRuntimeCoordinatorSocket } from "./runtime-coordinator-socket-policy.js";

const directories: string[] = [];
const servers: ReturnType<typeof createServer>[] = [];

afterEach(async () => {
  await Promise.all(servers.splice(0).map((server) => new Promise<void>((resolve) => server.close(() => resolve()))));
  await Promise.all(directories.splice(0).map((directory) => rm(directory, { recursive: true, force: true })));
});

describe("runtime coordinator socket policy", () => {
  it("recovers a stale socket left by an abruptly terminated coordinator", async () => {
    const socketPath = await createSocketPath();
    await leaveStaleSocket(socketPath);
    const directory = await stat(join(socketPath, ".."));

    await expect(prepareRuntimeCoordinatorSocket(socketPath, directory.uid, directory.gid)).resolves.toBeUndefined();
    await expect(lstat(socketPath)).rejects.toMatchObject({ code: "ENOENT" });
  });

  it("preserves a stale socket while another startup owns the recovery lock", async () => {
    const socketPath = await createSocketPath();
    await leaveStaleSocket(socketPath);
    const directory = await stat(join(socketPath, ".."));
    const lockPath = `${socketPath}.recovery-lock`;
    await mkdir(lockPath, { mode: 0o700 });

    await expect(prepareRuntimeCoordinatorSocket(socketPath, directory.uid, directory.gid))
      .rejects.toThrow("runtime_coordinator_socket_recovery_in_progress");

    expect((await lstat(socketPath)).isSocket()).toBe(true);
    expect((await lstat(lockPath)).isDirectory()).toBe(true);
  });

  it("preserves a socket with an active listener", async () => {
    const socketPath = await createSocketPath();
    const server = createServer();
    servers.push(server);
    await new Promise<void>((resolve, reject) => {
      server.once("error", reject);
      server.listen(socketPath, resolve);
    });
    await chmod(socketPath, 0o660);
    const directory = await stat(join(socketPath, ".."));
    const originalSocket = await lstat(socketPath);

    await expect(prepareRuntimeCoordinatorSocket(socketPath, directory.uid, directory.gid))
      .rejects.toThrow("runtime_coordinator_socket_active");
    expect(await lstat(socketPath)).toMatchObject({ dev: originalSocket.dev, ino: originalSocket.ino });

    const connection = createConnection(socketPath);
    await once(connection, "connect");
    connection.destroy();
  });

  it("preserves regular files at the socket path", async () => {
    const socketPath = await createSocketPath();
    const directory = await stat(join(socketPath, ".."));
    await writeFile(socketPath, "keep this file");

    await expect(prepareRuntimeCoordinatorSocket(socketPath, directory.uid, directory.gid))
      .rejects.toThrow("runtime_coordinator_socket_path_untrusted");
    expect((await lstat(socketPath)).isFile()).toBe(true);
  });

  it("rejects socket metadata outside the ownership and mode contract", async () => {
    const socketPath = await createSocketPath();
    const server = createServer();
    servers.push(server);
    await new Promise<void>((resolve, reject) => {
      server.once("error", reject);
      server.listen(socketPath, resolve);
    });
    await chmod(socketPath, 0o666);
    const directory = await stat(join(socketPath, ".."));

    await expect(prepareRuntimeCoordinatorSocket(socketPath, directory.uid, directory.gid))
      .rejects.toThrow("runtime_coordinator_socket_path_untrusted");
    expect((await lstat(socketPath)).mode & 0o777).toBe(0o666);
  });
});

async function createSocketPath(): Promise<string> {
  const directory = await mkdtemp(join(tmpdir(), "ds-runtime-socket-policy-"));
  directories.push(directory);
  return join(directory, "coordinator.sock");
}

async function leaveStaleSocket(socketPath: string): Promise<void> {
  const child = spawn(process.execPath, ["--input-type=module", "-e", `
    import { createServer } from 'node:net';
    const server = createServer();
    server.listen(${JSON.stringify(socketPath)}, () => {
      process.stdout.write('ready\\n');
      setInterval(() => {}, 10000);
    });
  `], { stdio: ["ignore", "pipe", "pipe"] });
  let output = "";
  child.stdout.setEncoding("utf8");
  child.stdout.on("data", (chunk: string) => { output += chunk; });
  await new Promise<void>((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error("fixture_socket_start_timeout")), 2_000);
    child.stdout.on("data", () => {
      if (output.includes("ready\n")) {
        clearTimeout(timeout);
        resolve();
      }
    });
    child.once("error", reject);
    child.once("exit", (code) => reject(new Error(`fixture_socket_exit_${code}`)));
  });
  const childExit = once(child, "exit");
  child.kill("SIGKILL");
  await childExit;
  await chmod(socketPath, 0o660);
}
