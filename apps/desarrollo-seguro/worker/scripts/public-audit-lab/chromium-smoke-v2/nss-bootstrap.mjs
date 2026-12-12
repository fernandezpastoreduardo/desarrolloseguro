import { mkdir as mkdirDefault } from "node:fs/promises";
import { execFile as execFileCallback } from "node:child_process";
import { promisify } from "node:util";

const execFileDefault = promisify(execFileCallback);

export function createChromiumSmokeNssPlan({ home, caCertificatePath, trustCa = true }) {
  if (typeof home !== "string" || !/^\/tmp\/public-audit-lab-v2(?:\/scenario-(?:trusted-ca|no-ca|wrong-san))?$/u.test(home)) throw new TypeError("NSS home must use an allowlisted LAB V2 profile path");
  if (typeof trustCa !== "boolean") throw new TypeError("trustCa must be boolean");
  if (trustCa && caCertificatePath !== "/run/public-audit-lab/ca.pem") throw new TypeError("CA must use the read-only fixture mount path");
  const database = `${home}/.local/share/pki/nssdb`;
  const commands = [{ command: "/usr/bin/certutil", args: ["-N", "-d", `sql:${database}`, "--empty-password"] }];
  if (trustCa) commands.push(
    { command: "/usr/bin/certutil", args: ["-A", "-d", `sql:${database}`, "-n", "Public Audit LAB V2 CA", "-t", "C,,", "-i", caCertificatePath] },
    { command: "/usr/bin/certutil", args: ["-V", "-d", `sql:${database}`, "-n", "Public Audit LAB V2 CA", "-u", "L"] },
  );
  return {
    home,
    database,
    trustCa,
    commands,
    directories: [{ path: database, mode: 0o700 }],
    chromiumEnvironment: { HOME: home, NSS_DB: database },
    chromiumInheritsBootstrapHome: true,
  };
}

export async function applyChromiumSmokeNssPlan(plan, dependencies = {}) {
  const makeDirectory = dependencies.mkdir ?? mkdirDefault;
  const execute = dependencies.execFile ?? execFileDefault;
  for (const directory of plan.directories) await makeDirectory(directory.path, { recursive: true, mode: directory.mode });
  try {
    for (const step of plan.commands) await execute(step.command, step.args, { shell: false, windowsHide: true, maxBuffer: 16384, encoding: "utf8" });
  } catch {
    throw new Error("chromium_smoke_nss_bootstrap_failed");
  }
  return { importedAndVerified: true };
}
