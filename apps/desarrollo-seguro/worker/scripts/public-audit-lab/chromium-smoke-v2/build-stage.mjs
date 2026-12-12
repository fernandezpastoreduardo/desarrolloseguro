import { execFile as execFileCallback } from "node:child_process";
import { promisify } from "node:util";
import process from "node:process";
import { resolve } from "node:path";
import { URL } from "node:url";

const execFileDefault = promisify(execFileCallback);
const MAX_CAPTURE_BYTES = 64 * 1024;
const TIMEOUT_MS = 90_000;
const PLAYWRIGHT_BUILD_MARKERS = Object.freeze({
  playwright_bundle_manifest_invalid: "lab_build_playwright_manifest_invalid",
  playwright_bundle_import_invalid: "lab_build_playwright_import_invalid",
  playwright_bundle_package_resolution_invalid: "lab_build_playwright_resolution_invalid",
  playwright_bundle_package_version_invalid: "lab_build_playwright_version_invalid",
  playwright_bundle_package_hash_invalid: "lab_build_playwright_hash_invalid",
  playwright_bundle_verification_invalid: "lab_build_playwright_verification_failed",
});
const STAGES = Object.freeze({
  os_packages: {
    code: "lab_build_os_packages_failed",
    commands: [
      ["apt-get", ["update"]],
      ["apt-get", ["install", "-y", "--no-install-recommends", "libnss3-tools"]],
      ["rm", ["-rf", "/var/lib/apt/lists"]],
    ],
    environment: { ...process.env, DEBIAN_FRONTEND: "noninteractive" },
  },
  playwright_verification: {
    code: "lab_build_playwright_verification_failed",
    commands: [[process.execPath, ["verify-playwright-bundle.mjs"]]],
    environment: process.env,
  },
  adapter_verification: {
    code: "lab_build_adapter_verification_failed",
    commands: [
      ["chmod", ["-R", "a-w", "/opt/public-audit-lab-v2"]],
      [process.execPath, ["verify-adapter-runtime.mjs"]],
    ],
    environment: process.env,
  },
});

export function reduceChromiumSmokePlaywrightBuildMarker(detailCode) {
  return PLAYWRIGHT_BUILD_MARKERS[detailCode] ?? "lab_build_playwright_verification_failed";
}

export async function runChromiumSmokeBuildStage(stage, {
  execute = execFileDefault,
  emit = (line) => process.stdout.write(line),
} = {}) {
  const specification = STAGES[stage];
  if (!specification) throw new Error("chromium_smoke_build_stage_invalid");
  try {
    for (const [binary, args] of specification.commands) {
      await execute(binary, args, {
        cwd: stage === "os_packages" ? "/" : resolve("/opt/public-audit-lab-v2"),
        encoding: "utf8",
        env: specification.environment,
        maxBuffer: MAX_CAPTURE_BYTES,
        shell: false,
        timeout: TIMEOUT_MS,
      });
    }
    return { accepted: true };
  } catch (error) {
    let detailCode;
    let failureCode = specification.code;
    if (stage === "playwright_verification") {
      try {
        const { reduceChromiumSmokePlaywrightDiagnostic } = await import(new URL("./verify-playwright-bundle.mjs", import.meta.url));
        detailCode = reduceChromiumSmokePlaywrightDiagnostic(typeof error?.stdout === "string" ? error.stdout : "");
      } catch { detailCode = "playwright_bundle_verification_invalid"; }
      failureCode = reduceChromiumSmokePlaywrightBuildMarker(detailCode);
    }
    emit(`${failureCode}\n`);
    return { accepted: false, code: failureCode, ...(detailCode ? { detailCode } : {}) };
  }
}

if (process.argv[1] && resolve(process.argv[1]) === new URL(import.meta.url).pathname) {
  const stage = process.argv[2];
  runChromiumSmokeBuildStage(stage).then(({ accepted }) => {
    if (!accepted) process.exitCode = 1;
  }).catch(() => {
    process.stdout.write("lab_build_adapter_verification_failed\n");
    process.exitCode = 1;
  });
}
