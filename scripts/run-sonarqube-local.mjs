import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";

const environmentFile = ".env.sonar.local";

function readLocalToken() {
  const inheritedToken = process.env.SONAR_TOKEN?.trim();
  if (inheritedToken) return inheritedToken;

  if (process.env.SONAR_TOKEN_FILE) {
    let token;

    try {
      token = readFileSync(process.env.SONAR_TOKEN_FILE, "utf8").trim();
    } catch {
      process.stderr.write("Could not read the configured Sonar token file.\n");
      process.exit(2);
    }

    if (!token) {
      process.stderr.write("The configured Sonar token file is empty.\n");
      process.exit(2);
    }

    return token;
  }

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

const token = readLocalToken();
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

const result = spawnSync(
  "pnpm",
  [
    "exec",
    "sonar-scanner-npm",
    "-Dsonar.scanner.skipJreProvisioning=true",
    "-Dsonar.working.directory=/tmp/sonar-working",
  ],
  {
    env: { ...process.env, SONAR_TOKEN: token },
    stdio: "inherit",
  },
);

if (result.error) {
  process.stderr.write("Could not start the local SonarQube scanner.\n");
  process.exit(2);
}

process.exit(result.status ?? 1);
