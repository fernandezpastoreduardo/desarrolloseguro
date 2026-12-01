import { lstat, mkdir, rmdir, stat, unlink } from "node:fs/promises";
import { createConnection } from "node:net";
import { dirname } from "node:path";

const SOCKET_MODE = 0o660;
const SOCKET_PROBE_TIMEOUT_MS = 250;

type SocketIdentity = {
  dev: number;
  ino: number;
  uid: number;
  gid: number;
  mode: number;
};

/** Validates the private socket directory and safely removes only a stale socket. */
export async function prepareRuntimeCoordinatorSocket(
  socketPath: string,
  expectedUid: number,
  expectedGid: number,
): Promise<void> {
  let directory;
  try {
    directory = await stat(dirname(socketPath));
  } catch {
    throw new Error("runtime_coordinator_socket_directory_untrusted");
  }
  if (
    !directory.isDirectory() ||
    directory.uid !== expectedUid ||
    directory.gid !== expectedGid ||
    (directory.mode & 0o027) !== 0
  ) {
    throw new Error("runtime_coordinator_socket_directory_untrusted");
  }

  const lockPath = `${socketPath}.recovery-lock`;
  try {
    await mkdir(lockPath, { mode: 0o700 });
  } catch (cause) {
    const code = cause instanceof Error && "code" in cause ? cause.code : undefined;
    if (code === "EEXIST") {
      throw new Error("runtime_coordinator_socket_recovery_in_progress", { cause });
    }
    throw new Error("runtime_coordinator_socket_recovery_lock_failed", { cause });
  }

  try {
    const identity = await readSocketIdentity(socketPath);
    if (!identity) return;
    assertTrustedSocket(identity, expectedUid, expectedGid);

    const connection = await probeExistingSocket(socketPath);
    if (connection === "active") {
      throw new Error("runtime_coordinator_socket_active");
    }

    const currentIdentity = await readSocketIdentity(socketPath);
    if (!currentIdentity || !sameIdentity(identity, currentIdentity)) {
      throw new Error("runtime_coordinator_socket_changed");
    }
    assertTrustedSocket(currentIdentity, expectedUid, expectedGid);
    await unlink(socketPath).catch((cause: unknown) => {
      throw new Error("runtime_coordinator_socket_changed", { cause });
    });
  } finally {
    await rmdir(lockPath).catch((cause: unknown) => {
      throw new Error("runtime_coordinator_socket_recovery_lock_failed", { cause });
    });
  }
}

async function readSocketIdentity(socketPath: string): Promise<SocketIdentity | null> {
  try {
    const metadata = await lstat(socketPath);
    return {
      dev: metadata.dev,
      ino: metadata.ino,
      uid: metadata.uid,
      gid: metadata.gid,
      mode: metadata.mode,
    };
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") return null;
    throw new Error("runtime_coordinator_socket_path_untrusted", { cause: error });
  }
}

function assertTrustedSocket(
  identity: SocketIdentity,
  expectedUid: number,
  expectedGid: number,
): void {
  if (
    (identity.mode & 0o170000) !== 0o140000 ||
    identity.uid !== expectedUid ||
    identity.gid !== expectedGid ||
    (identity.mode & 0o777) !== SOCKET_MODE
  ) {
    throw new Error("runtime_coordinator_socket_path_untrusted");
  }
}

function sameIdentity(left: SocketIdentity, right: SocketIdentity): boolean {
  return left.dev === right.dev && left.ino === right.ino && left.uid === right.uid &&
    left.gid === right.gid && left.mode === right.mode;
}

function probeExistingSocket(socketPath: string): Promise<"active" | "stale"> {
  return new Promise((resolve, reject) => {
    const connection = createConnection(socketPath);
    let settled = false;
    const finish = (result: "active" | "stale", error?: Error): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      connection.destroy();
      if (error) reject(error);
      else resolve(result);
    };
    const timeout = setTimeout(() => {
      finish("stale", new Error("runtime_coordinator_socket_probe_failed"));
    }, SOCKET_PROBE_TIMEOUT_MS);
    connection.once("connect", () => finish("active"));
    connection.once("error", (error: NodeJS.ErrnoException) => {
      if (error.code === "ECONNREFUSED") finish("stale");
      else finish("stale", new Error("runtime_coordinator_socket_probe_failed"));
    });
  });
}
