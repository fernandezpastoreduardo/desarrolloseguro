import assert from "node:assert/strict";
import { chmod, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const runnerPath = fileURLToPath(
  new URL("./run-sonarqube-local.mjs", import.meta.url),
);

async function createFixture({
  javaMajorVersion = 21,
  pnpmStatus = 0,
  includeToken = true,
  useTokenFile = false,
  useEnvironmentToken = false,
} = {}) {
  const directory = await mkdtemp(join(tmpdir(), "sonar-runner-test-"));
  const binDirectory = join(directory, "bin");
  await mkdir(binDirectory);

  await writeFile(
    join(directory, ".env.sonar.local"),
    includeToken ? "SONAR_TOKEN=fixture-token\n" : "SONAR_DB_PASSWORD=fixture\n",
  );
  if (useTokenFile) await writeFile(join(directory, "sonar-token"), "fixture-token\n");

  if (javaMajorVersion !== null) {
    await writeExecutable(
      join(binDirectory, "java"),
      `#!/bin/sh\nprintf 'openjdk version "${javaMajorVersion}.0.1"\\n' >&2\n`,
    );
  }

  await writeExecutable(
    join(binDirectory, "pnpm"),
    "#!/bin/sh\n[ \"$SONAR_TOKEN\" = fixture-token ] || exit 91\n[ \"$1 $2 $3 $4\" = 'exec sonar-scanner-npm -Dsonar.scanner.skipJreProvisioning=true -Dsonar.working.directory=/tmp/sonar-working' ] || exit 92\nprintf '%s' \"$SONAR_TOKEN\" > pnpm-received-token\nexit \"$FAKE_PNPM_STATUS\"\n",
  );

  return { directory, binDirectory, pnpmStatus, useTokenFile, useEnvironmentToken };
}

async function writeExecutable(path, content) {
  await writeFile(path, content);
  await chmod(path, 0o700);
}

function runRunner(fixture) {
  return spawnSync(process.execPath, [runnerPath], {
    cwd: fixture.directory,
    encoding: "utf8",
    env: {
      ...process.env,
      PATH: fixture.binDirectory,
      FAKE_PNPM_STATUS: String(fixture.pnpmStatus),
      SONAR_TOKEN_FILE: fixture.useTokenFile ? join(fixture.directory, "sonar-token") : "",
      SONAR_TOKEN: fixture.useEnvironmentToken ? "fixture-token" : "",
    },
  });
}

async function withFixture(options, callback) {
  const fixture = await createFixture(options);
  try {
    await callback(fixture);
  } finally {
    await rm(fixture.directory, { force: true, recursive: true });
  }
}

test("requires Java 21 before invoking the scanner", async () => {
  await withFixture({ javaMajorVersion: null }, async (fixture) => {
    const result = runRunner(fixture);
    assert.equal(result.status, 2);
    assert.match(result.stderr, /requires Java 21/u);
    assert.equal(result.stderr.includes("fixture-token"), false);
  });

  await withFixture({ javaMajorVersion: 17 }, async (fixture) => {
    const result = runRunner(fixture);
    assert.equal(result.status, 2);
    assert.match(result.stderr, /requires Java 21/u);
  });
});

test("passes the token only through the environment and propagates scanner status", async () => {
  await withFixture({}, async (fixture) => {
    const result = runRunner(fixture);
    assert.equal(result.status, 0, result.stderr);
    assert.equal(
      await readFile(join(fixture.directory, "pnpm-received-token"), "utf8"),
      "fixture-token",
    );
    assert.equal(`${result.stdout}\n${result.stderr}`.includes("fixture-token"), false);
  });

  await withFixture({ useTokenFile: true, includeToken: false }, async (fixture) => {
    const result = runRunner(fixture);
    assert.equal(result.status, 0, result.stderr);
    assert.equal(
      await readFile(join(fixture.directory, "pnpm-received-token"), "utf8"),
      "fixture-token",
    );
    assert.equal(`${result.stdout}\n${result.stderr}`.includes("fixture-token"), false);
  });

  await withFixture({ useEnvironmentToken: true, includeToken: false }, async (fixture) => {
    const result = runRunner(fixture);
    assert.equal(result.status, 0, result.stderr);
    assert.equal(
      await readFile(join(fixture.directory, "pnpm-received-token"), "utf8"),
      "fixture-token",
    );
    assert.equal(`${result.stdout}\n${result.stderr}`.includes("fixture-token"), false);
  });

  await withFixture({ pnpmStatus: 23 }, async (fixture) => {
    const result = runRunner(fixture);
    assert.equal(result.status, 23);
    assert.equal(`${result.stdout}\n${result.stderr}`.includes("fixture-token"), false);
  });
});

test("rejects a missing local analysis token without invoking the scanner", async () => {
  await withFixture({ includeToken: false }, async (fixture) => {
    const result = runRunner(fixture);
    assert.equal(result.status, 2);
    assert.match(result.stderr, /SONAR_TOKEN is missing/u);
    assert.equal(result.stderr.includes("fixture-token"), false);
  });
});
