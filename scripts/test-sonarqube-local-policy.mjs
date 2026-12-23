import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const [compose, projectProperties] = await Promise.all([
  readFile("compose.sonarqube.local.yaml", "utf8"),
  readFile("sonar-project.properties", "utf8"),
]);
const packageManifest = JSON.parse(await readFile("package.json", "utf8"));
const scanRunner = await readFile("scripts/run-sonarqube-local.mjs", "utf8");
const dockerfile = await readFile("Dockerfile", "utf8");
const databaseService = compose.match(
  /^  development-security-sonar-database:\n([\s\S]*?)(?=^  development-security-sonarqube:)/mu,
);

assert.ok(databaseService, "Local SonarQube database service must exist");
assert.match(compose, /image:\s*sonarqube:26\.10\.0\.133078-community/u);
assert.match(compose, /SONAR_TELEMETRY_ENABLE:\s*"false"/u);
assert.match(compose, /127\.0\.0\.1:9000:9000/u);
assert.match(compose, /internal:\s*true/u);
assert.match(compose, /com\.docker\.network\.bridge\.enable_ip_masquerade:\s*"false"/u);
assert.match(compose, /com\.docker\.network\.bridge\.host_binding_ipv4:\s*"127\.0\.0\.1"/u);
assert.doesNotMatch(databaseService[1], /^\s+ports:/mu);
assert.doesNotMatch(compose, /SONAR_TOKEN|sonar\.token/iu);
assert.match(projectProperties, /^sonar\.host\.url=http:\/\/127\.0\.0\.1:9000$/mu);
assert.match(projectProperties, /^sonar\.qualitygate\.wait=true$/mu);
assert.match(projectProperties, /^sonar\.javascript\.lcov\.reportPaths=/mu);
assert.doesNotMatch(projectProperties, /SONAR_TOKEN|sonar\.token/iu);
assert.match(packageManifest.scripts["quality:sonar"], /run-sonarqube-local\.mjs/u);
assert.match(scanRunner, /readFileSync\(environmentFile, "utf8"\)/u);
assert.match(scanRunner, /SONAR_TOKEN: token/u);
assert.match(scanRunner, /spawnSync\("java", \["-version"\]/u);
assert.match(scanRunner, /requires Java 21/u);
assert.match(scanRunner, /sonar-scanner-npm/u);
assert.match(scanRunner, /sonar\.scanner\.skipJreProvisioning=true/u);
assert.doesNotMatch(scanRunner, /console\.(?:log|info|debug)\(.*token/isu);
const developmentStage = dockerfile.match(
  /^FROM pnpm-base AS development\n([\s\S]*?)(?=^FROM )/mu,
);
assert.ok(developmentStage, "Development image stage must exist");
assert.match(
  developmentStage[1],
  /apk add --no-cache bash openssl openjdk21-jre-headless/u,
);
const productionStage = dockerfile.match(
  /^FROM node-runtime-base AS development-security-production\n([\s\S]*?)(?=^FROM )/mu,
);
assert.ok(productionStage, "Production image stage must exist");
assert.doesNotMatch(productionStage[1], /openjdk|java-jre/iu);

const scanScript = await readFile("scripts/run-sonarqube-scan.sh", "utf8");

assert.match(scanScript, /^set -euo pipefail$/mu);
assert.match(scanScript, /desarrolloseguro-dev:local/u);
assert.match(scanScript, /http:\/\/host\.docker\.internal:9000/u);
assert.match(scanScript, /--network "\$DOCKER_NETWORK"/u);
assert.match(scanScript, /--exclude='\.git'/u);
assert.match(scanScript, /--exclude='\.env\*'/u);
assert.match(scanScript, /--exclude='node_modules'/u);
assert.match(scanScript, /--exclude='desarrolloseguro\.worktrees'/u);
assert.match(scanScript, /--mount "type=bind,source=\$SNAPSHOT,target=\/snapshot,readonly"/u);
assert.match(scanScript, /--env SONAR_TOKEN /u);
assert.match(scanScript, /com\.desarrolloseguro\.ephemeral=\$RUN_ID/u);
assert.match(scanScript, /trap cleanup EXIT/u);
assert.match(scanScript, /node scripts\/run-sonarqube-local\.mjs/u);
const scanCode = scanScript
  .split(/\r?\n/u)
  .filter((line) => !line.trimStart().startsWith("#"))
  .join("\n");
assert.doesNotMatch(scanCode, /--env-file|pnpm exec|sonar-scanner-npm\s+-|echo\s+"?\$\{?SONAR_TOKEN|printf.*\$token/u);

process.stdout.write("Local SonarQube privacy policy passed.\n");
