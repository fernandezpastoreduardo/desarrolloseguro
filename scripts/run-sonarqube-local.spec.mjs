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
  scannerStatus = 0,
  includeToken = true,
  includeScanner = true,
} = {}) {
  const directory = await mkdtemp(join(tmpdir(), "sonar-runner-test-"));
  const binDirectory = join(directory, "bin");
  const scannerDirectory = join(directory, "node_modules", ".bin");
  await mkdir(binDirectory);
  if (includeScanner) await mkdir(scannerDirectory, { recursive: true });

  await writeFile(
    join(directory, ".env.sonar.local"),
    includeToken ? "SONAR_TOKEN=fixture-token\n" : "SONAR_DB_PASSWORD=fixture\n",
  );

  if (javaMajorVersion !== null) {
    await writeExecutable(
      join(binDirectory, "java"),
      `#!/bin/sh\nprintf 'openjdk version "${javaMajorVersion}.0.1"\\n' >&2\n`,
    );
  }

  if (includeScanner) {
    await writeExecutable(
      join(scannerDirectory, "sonar-scanner-npm"),
      "#!/bin/sh\n[ \"$SONAR_TOKEN\" = fixture-token ] || exit 91\n[ \"$1\" = '-Dsonar.scanner.skipJreProvisioning=true' ] || exit 92\nprintf '%s' \"$SONAR_TOKEN\" > scanner-received-token\nexit \"$FAKE_SCANNER_STATUS\"\n",
    );
  }
  await writeExecutable(
    join(binDirectory, "pnpm"),
    "#!/bin/sh\nprintf 'pnpm must not run' >&2\nexit 93\n",
  );

  return { directory, binDirectory, scannerStatus, includeScanner };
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
      FAKE_SCANNER_STATUS: String(fixture.scannerStatus),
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

test("runs the locked scanner directly, passes the token through the environment and propagates status", async () => {
  await withFixture({}, async (fixture) => {
    const result = runRunner(fixture);
    assert.equal(result.status, 0, result.stderr);
    assert.equal(
      await readFile(join(fixture.directory, "scanner-received-token"), "utf8"),
      "fixture-token",
    );
    assert.equal(`${result.stdout}\n${result.stderr}`.includes("fixture-token"), false);
    assert.equal(`${result.stdout}\n${result.stderr}`.includes("pnpm must not run"), false);
  });

  await withFixture({ scannerStatus: 23 }, async (fixture) => {
    const result = runRunner(fixture);
    assert.equal(result.status, 23);
    assert.equal(`${result.stdout}\n${result.stderr}`.includes("fixture-token"), false);
  });
});

test("accepts a secret supplied by the isolated snapshot environment", async () => {
  await withFixture({ includeToken: false }, async (fixture) => {
    const result = spawnSync(process.execPath, [runnerPath], {
      cwd: fixture.directory,
      encoding: "utf8",
      env: {
        ...process.env,
        PATH: fixture.binDirectory,
        SONAR_TOKEN: "fixture-token",
        FAKE_SCANNER_STATUS: "0",
      },
    });
    assert.equal(result.status, 0, result.stderr);
    assert.equal(
      await readFile(join(fixture.directory, "scanner-received-token"), "utf8"),
      "fixture-token",
    );
    assert.equal(`${result.stdout}\n${result.stderr}`.includes("fixture-token"), false);
  });
});

test("reports a missing local scanner without invoking pnpm", async () => {
  await withFixture({ includeScanner: false }, async (fixture) => {
    const result = runRunner(fixture);
    assert.equal(result.status, 2);
    assert.match(result.stderr, /local SonarQube scanner binary is missing/u);
    assert.equal(result.stderr.includes("pnpm must not run"), false);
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
