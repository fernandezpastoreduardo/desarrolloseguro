import { lstat, stat } from "node:fs/promises";
import { dirname } from "node:path";

export type RuntimeCoordinatorSocketIdentity = {
  socketPath: string;
  expectedSocketUid: number;
  expectedSocketGid: number;
};

/**
 * `trusted`: el socket y su directorio pertenecen al uid/gid esperados y no son escribibles por otros.
 * `unavailable`: no existe o no se puede leer. `untrusted`: existe pero no cumple la política.
 */
export type RuntimeCoordinatorSocketTrust = "trusted" | "unavailable" | "untrusted";

/** Comprueba el socket del coordinador antes de conectarse; compartido por el cliente V1 y el cliente V2. */
export async function readRuntimeCoordinatorSocketTrust(
  identity: RuntimeCoordinatorSocketIdentity,
): Promise<RuntimeCoordinatorSocketTrust> {
  let socket;
  let directory;
  try {
    socket = await lstat(identity.socketPath);
    directory = await stat(dirname(identity.socketPath));
  } catch {
    return "unavailable";
  }
  if (
    !socket.isSocket() ||
    socket.uid !== identity.expectedSocketUid ||
    socket.gid !== identity.expectedSocketGid ||
    (socket.mode & 0o007) !== 0 ||
    !directory.isDirectory() ||
    directory.uid !== identity.expectedSocketUid ||
    directory.gid !== identity.expectedSocketGid ||
    (directory.mode & 0o027) !== 0
  ) {
    return "untrusted";
  }
  return "trusted";
}
