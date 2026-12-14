import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { join } from "node:path";

const environmentFile = ".env.sonar.local";

function readLocalToken() {
  let contents;

  try {
    contents = readFileSync(environmentFile, "utf8");
  } catch {
    process.stderr.write(
      `Missing ${environmentFile}; copy .env.sonar.local.example and configure the local SonarQube secrets.\n`,
    );
    process.exit(2);
  }

  const tokenLine = contents
    .split(/\r?\n/u)
    .find((line) => line.startsWith("SONAR_TOKEN="));
  const token = tokenLine?.slice("SONAR_TOKEN=".length).trim();

  if (!token) {
    process.stderr.write(
      `SONAR_TOKEN is missing from ${environmentFile}; create a project analysis token in local SonarQube.\n`,
    );
    process.exit(2);
  }

  return token;
}

const token = process.env.SONAR_TOKEN?.trim() || readLocalToken();
const java = spawnSync("java", ["-version"], { encoding: "utf8" });
const javaOutput = `${java.stdout ?? ""}\n${java.stderr ?? ""}`;
const javaMajorVersion = javaOutput.match(/version "(?:1\.)?(\d+)/u)?.[1];

if (
  java.error ||
  java.status !== 0 ||
  !javaMajorVersion ||
  Number(javaMajorVersion) < 21
) {
  process.stderr.write(
    "The local SonarQube scanner requires Java 21 in the development environment. Rebuild the development image and try again.\n",
  );
  process.exit(2);
}

const scannerPath = join(
  process.cwd(),
  "node_modules",
  ".bin",
  "sonar-scanner-npm",
);
const result = spawnSync(
  scannerPath,
  ["-Dsonar.scanner.skipJreProvisioning=true"],
  { env: { ...process.env, SONAR_TOKEN: token }, stdio: "inherit" },
);

if (result.error) {
  if (result.error.code === "ENOENT") {
    process.stderr.write(
      "The local SonarQube scanner binary is missing from node_modules/.bin; prepare the locked development dependencies before scanning.\n",
    );
    process.exit(2);
  }
  process.stderr.write("Could not start the local SonarQube scanner.\n");
  process.exit(2);
}

process.exit(result.status ?? 1);
