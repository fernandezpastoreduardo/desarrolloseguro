import { constants } from "node:fs";
import { open, readdir, realpath } from "node:fs/promises";
import { createHash } from "node:crypto";
import { join } from "node:path";

export async function chromiumSmokePackageTreeSha256(directory) {
  const hash = createHash("sha256");
  const root = await realpath(directory);
  const inside = (path) => path === root || path.startsWith(`${root}/`);
  async function visit(current, relative = "") {
    const entries = await readdir(current, { withFileTypes: true });
    entries.sort((left, right) => left.name.localeCompare(right.name));
    for (const entry of entries) {
      const path = join(current, entry.name);
      const childRelative = relative ? `${relative}/${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        if (!inside(await realpath(path))) throw new Error("chromium_smoke_package_path_escape");
        hash.update(`dir\0${childRelative}\0`);
        await visit(path, childRelative);
      } else if (entry.isFile()) {
        if (!inside(await realpath(path))) throw new Error("chromium_smoke_package_path_escape");
        hash.update(`file\0${childRelative}\0`);
        const handle = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW);
        try {
          if (!(await handle.stat()).isFile()) throw new Error("chromium_smoke_package_file_invalid");
          hash.update(await handle.readFile());
        } finally { await handle.close(); }
        hash.update("\0");
      } else if (entry.isSymbolicLink()) throw new Error("chromium_smoke_package_symlink_rejected");
      else throw new Error("chromium_smoke_package_entry_unsupported");
    }
  }
  await visit(directory);
  return hash.digest("hex");
}
