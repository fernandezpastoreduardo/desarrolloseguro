import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const WORKFLOW_PATH = ".github/workflows/ci.yml";
const DEPLOY_SCRIPT_PATH = "scripts/deploy-development-security-analysis.sh";
const ARCHIVE_GATEWAY_PATH = "scripts/deploy-development-security-archive-gateway.sh";
const [workflow, deployScript, archiveGateway, compose, provisioner] = await Promise.all([
  readFile(WORKFLOW_PATH, "utf8"),
  readFile(DEPLOY_SCRIPT_PATH, "utf8"),
  readFile(ARCHIVE_GATEWAY_PATH, "utf8"),
  readFile("compose.production.yaml", "utf8"),
  readFile("apps/desarrollo-seguro/persistence/src/production-provision-database.ts", "utf8"),
]);
const normalizedDeployScript = deployScript.replace(/\\\n/gu, " ");
const publicAuditLab04 = await readFile("scripts/run-development-security-public-audit-lab-04.sh", "utf8");

const dockerfile = await readFile("Dockerfile", "utf8");
const pnpmInstalls = dockerfile.match(/^RUN .*pnpm install .*$/gmu) ?? [];
assert.equal(pnpmInstalls.length, 5, "all five pnpm installs must be checked");
for (const install of pnpmInstalls) {
  assert.match(
    install,
    /--mount=type=cache,target=\/pnpm-store,sharing=locked pnpm install --store-dir \/pnpm-store /u,
    "every pnpm install in the Dockerfile must share the BuildKit pnpm store cache",
  );
}
assert.match(workflow, /^name: CI\/CD Desarrollo Seguro$/mu);
assert.match(workflow, /^  pull_request:$/mu);
assert.match(workflow, /^  push:\n    branches: \[main\]$/mu);
assert.match(workflow, /^  workflow_dispatch:$/mu);
assert.match(workflow, /^      authorize_deploy:$/mu);
assert.match(workflow, /^        type: boolean$/mu);
assert.match(workflow, /^        default: false$/mu);
assert.match(
  workflow,
  /if: github\.event_name == 'workflow_dispatch' && github\.ref == 'refs\/heads\/main' && inputs\.authorize_deploy/u,
  "deployment must require a manual run on main and an explicitly checked authorization box",
);
assert.match(workflow, /^  quality-gates:$/mu);
assert.match(workflow, /^  e2e:$/mu);
assert.match(workflow, /^  postgres-integration:$/mu);
assert.match(workflow, /^  dependency-audit:$/mu);
assert.match(workflow, /^  build-and-scan-images:$/mu);
assert.match(workflow, /^  deploy:$/mu);
const imageBuildJob = workflow.match(
  /^  build-and-scan-images:\n([\s\S]*?)(?=^  deploy:)/mu,
)?.[1];
assert.ok(imageBuildJob, "production image job must be defined");
assert.match(imageBuildJob, /name: Set up pnpm/u);
assert.match(imageBuildJob, /name: Set up Node\.js/u);
assert.match(imageBuildJob, /basicConstraints=critical,CA:FALSE/u);
assert.match(publicAuditLab04, /-addext 'basicConstraints=critical,CA:FALSE'/u);
const beforeDeploy = workflow.split("\n  deploy:\n", 1)[0] ?? "";
const qualityAggregatorJob = beforeDeploy.match(/^  quality-gates:\n([\s\S]*?)(?=^  e2e:)/mu)?.[1];
assert.ok(qualityAggregatorJob, "the quality-gates aggregator must be defined before E2E");
assert.doesNotMatch(
  beforeDeploy.replace(qualityAggregatorJob, ""),
  /^\s+needs:/mu,
  "only the quality-gates aggregator may depend on other jobs; E2E, PostgreSQL, dependency audit and image jobs must run independently",
);
assert.doesNotMatch(
  workflow,
  /github\.ref == 'refs\/heads\/main' \|\| github\.event_name != 'workflow_dispatch'/u,
  "deploy dispatch must not repeat the CI gates",
);
assert.equal(
  workflow.match(/^    if: github\.event_name != 'workflow_dispatch'$/gmu)?.length,
  9,
  "the five quality jobs, E2E, PostgreSQL, image jobs and the ops-specs job must run only on pull_request and push",
);
const qualityJobModes = {
  "static-and-policies": "static",
  "tests-platform": "tests-platform",
  "tests-worker": "tests-worker",
  "build-packages": "build",
  "sandbox-checks": "sandbox",
};
for (const [jobId, mode] of Object.entries(qualityJobModes)) {
  const block = workflow.match(new RegExp(`^  ${jobId}:\\n([\\s\\S]*?)(?=^  [a-z0-9-]+:\\n)`, "mu"))?.[1];
  assert.ok(block, `quality job ${jobId} must be defined`);
  assert.match(block, /^    name: "Quality: /mu, `${jobId} must carry a Quality check name`);
  assert.doesNotMatch(block, /^    needs:/mu, `${jobId} must not depend on other jobs`);
  assert.match(block, /uses: actions\/checkout@[a-f0-9]{40}/u);
  assert.match(block, /uses: pnpm\/action-setup@[a-f0-9]{40}/u);
  assert.match(block, /uses: actions\/setup-node@[a-f0-9]{40}/u);
  assert.match(block, /run: pnpm install --frozen-lockfile/u);
  assert.match(block, new RegExp(`run: pnpm ci:verify ${mode}\\n`, "u"), `${jobId} must run the ${mode} mode`);
  assert.equal(
    /playwright install chromium/u.test(block),
    jobId === "tests-worker",
    "only the Worker tests need Chromium in the quality jobs",
  );
}
const qualityAggregatorNeeds = Object.keys(qualityJobModes);
assert.match(
  qualityAggregatorJob,
  new RegExp(`^    needs: \\[${qualityAggregatorNeeds.join(", ")}\\]$`, "mu"),
  "the quality-gates aggregator must depend on every quality job",
);
assert.match(
  qualityAggregatorJob,
  /^    if: \$\{\{ always\(\) && github\.event_name != 'workflow_dispatch' \}\}$/mu,
  "the aggregator must run even when a quality job fails, but not on the deploy dispatch",
);
for (const jobId of qualityAggregatorNeeds) {
  assert.match(qualityAggregatorJob, new RegExp(`needs\\.${jobId}\\.result`, "u"));
}
assert.match(
  qualityAggregatorJob,
  /if \[ "\$result" != "success" \]; then/u,
  "the aggregator must fail on any quality result other than success",
);
const ciVerifyScript = await readFile("scripts/ci-verify.sh", "utf8");
const qualityComposition = ciVerifyScript.match(/^  quality\)\n([\s\S]*?)^  static\)/mu)?.[1];
assert.ok(qualityComposition, "ci-verify must compose the quality modes for a complete local run");
assert.deepEqual(
  [...qualityComposition.matchAll(/^    run_(\w+)$/gmu)].map((match) => match[1].replaceAll("_", "-")).sort(),
  Object.values(qualityJobModes).sort(),
  "the quality modes run by CI must be exactly the modes composing the complete local quality run",
);
const qualityPackages = ["core", "persistence", "web", "api", "worker"];
for (const packageDir of qualityPackages) {
  const packageJson = JSON.parse(await readFile(`apps/desarrollo-seguro/${packageDir}/package.json`, "utf8"));
  assert.ok(packageJson.scripts?.test, `${packageDir} must keep its test script in the quality gate`);
  assert.match(
    ciVerifyScript,
    new RegExp(`pnpm --filter ${packageJson.name} test\\n`, "u"),
    `${packageDir} tests must run in a quality mode`,
  );
}
for (const command of [
  "pnpm migrations:check",
  "pnpm audit:preflight",
  "node scripts/check-internal-audit-config.spec.mjs",
  "node scripts/test-internal-audit-identity-policy.mjs",
  "node --test scripts/check-internal-audit-resources.spec.mjs",
  "node scripts/test-internal-audit-route-policy.mjs",
  "node --test scripts/check-certification-transition.spec.mjs",
  "node --test scripts/require-postgres-test-env.spec.mjs",
  "bash scripts/ci-preflight.sh",
  "pnpm lint",
  "pnpm typecheck",
  "pnpm build",
  "pnpm sandbox:check",
]) {
  assert.ok(ciVerifyScript.includes(command), `quality gate must keep: ${command}`);
}
assert.doesNotMatch(
  workflow.match(/^  dependency-audit:\n([\s\S]*?)(?=^  build-and-scan-images:)/mu)?.[1] ?? "",
  /^    if:/mu,
  "the dependency audit must also run on the deploy dispatch to use today's advisories",
);
const rescanJob = workflow.match(/^  fresh-vulnerability-rescan:\n([\s\S]*?)(?=^  deploy:)/mu)?.[1];
assert.ok(rescanJob, "a fresh vulnerability rescan job must exist");
assert.match(rescanJob, /if: github\.event_name == 'workflow_dispatch'/u);
assert.match(rescanJob, /aquasecurity\/setup-trivy@[a-f0-9]{40}/u);
assert.match(rescanJob, /--severity HIGH,CRITICAL/u);
assert.match(rescanJob, /--exit-code 1/u);
assert.match(rescanJob, /pnpm-lock\.yaml/u);
const deployJob = workflow.split("\n  deploy:\n")[1] ?? "";
assert.match(deployJob, /^    permissions:\n      contents: read\n      actions: read$/mu);
assert.match(
  deployJob,
  /gh run list --workflow ci\.yml --commit "\$GITHUB_SHA" --event push --status success/u,
  "deploy must require a green push CI run for the exact revision",
);
assert.match(deployJob, /development_security_deploy_ci_not_green/u);
assert.ok(
  deployJob.indexOf("development_security_deploy_ci_not_green") <
    deployJob.indexOf("Prepare restricted SSH access"),
  "the green-CI check must run before secrets are used",
);
assert.match(deployJob, /^    needs: \[dependency-audit, fresh-vulnerability-rescan\]$/mu);
assert.match(
  deployJob,
  /^    concurrency:\n      group: desarrollo-seguro-production-deploy\n      cancel-in-progress: false$/mu,
  "the deploy job must keep its own non-cancelling concurrency group",
);
assert.match(
  workflow,
  /runs-on: ubuntu-24\.04/u,
  "deployment must run on an isolated GitHub-hosted runner",
);
assert.match(workflow, /^permissions:\n  contents: read$/mu);
assert.match(
  workflow,
  /^concurrency:\n  group: \$\{\{ github\.workflow \}\}-\$\{\{ github\.event\.pull_request\.number \|\| github\.run_id \}\}\n  cancel-in-progress: \$\{\{ github\.event_name == 'pull_request' \}\}$/mu,
  "workflow concurrency must cancel superseded pull request runs only, and keep push and dispatch runs unique per run",
);
assert.match(workflow, /persist-credentials: false/u);
assert.match(workflow, /environment: desarrollo-seguro-production/u);
assert.match(workflow, /run: pnpm test:e2e/u);
assert.match(workflow, /run: pnpm ci:verify postgres/u);
assert.match(workflow, /run: pnpm ci:verify audit/u);
assert.match(
  imageBuildJob,
  /name: Build production images\n\s+shell: bash\n\s+env:\n\s+IMAGE_REVISION: \$\{\{ github\.sha \}\}\n\s+run: bash scripts\/build-production-images\.sh\n/u,
  "the build step must delegate to the parallel script with the workflow revision",
);
assert.doesNotMatch(
  workflow,
  /docker build /u,
  "image builds must live in the parallel script, not inline in the workflow",
);
assert.match(
  imageBuildJob,
  /name: Preserve image build logs\n\s+if: failure\(\)\n\s+uses: actions\/upload-artifact@[a-f0-9]{40}[\s\S]*?path: \$\{\{ runner\.temp \}\}\/desarrollo-seguro-image-build-logs\/\*\.log/u,
  "per-image build logs must be preserved only when the image job fails",
);
const buildImagesScript = await readFile("scripts/build-production-images.sh", "utf8");
assert.match(buildImagesScript, /^set -Eeuo pipefail$/mu);
assert.match(buildImagesScript, /^readonly MAX_PARALLEL_BUILDS=4$/mu, "parallel image builds must be capped at four jobs");
assert.match(buildImagesScript, /xargs -n 1 -P "\$MAX_PARALLEL_BUILDS"/u);
assert.doesNotMatch(buildImagesScript, /wait -n/u, "the script must stay compatible with bash 3.2 for local runs");
assert.match(buildImagesScript, /LOG_DIR="\$\{RUNNER_TEMP:-\$\(mktemp -d\)\}\/desarrollo-seguro-image-build-logs"/u);
assert.match(buildImagesScript, /run_job "\$job" >"\$LOG_DIR\/\$job\.log" 2>&1/u, "each image must write its own log");
assert.match(buildImagesScript, /printf 'ok %ss\\n'/u, "each image must record its own success state");
assert.match(buildImagesScript, /printf 'failed %ss\\n'/u, "each image must record its own failure state");
assert.match(buildImagesScript, /\[\[ "\$state" != ok\\ \* \]\]/u, "a missing or failed image state counts as a failure");
assert.match(buildImagesScript, /Fallaron %d imagen\(es\)/u);
assert.match(buildImagesScript, /if \(\(\$\{#failed\[@\]\} > 0\)\); then[\s\S]*?exit 1/u, "any failed image must fail the step");
assert.match(buildImagesScript, /if \(\(xargs_status != 0\)\)/u);
for (const target of [
  "development-security-production",
  "development-security-web",
  "development-security-worker",
  "development-security-runtime-coordinator",
  "development-security-executor",
  "development-security-egress-broker",
  "development-security-privacy-browser",
  "development-security-privacy-egress",
]) {
  assert.match(buildImagesScript, new RegExp(`--target ${target}\\b`, "u"));
}
assert.match(buildImagesScript, /docker build --pull --file docker\/postgres\/Dockerfile/u);
assert.match(buildImagesScript, /docker pull pgvector\/pgvector:0\.8\.7-pg17-bookworm/u);
assert.match(buildImagesScript, /--build-arg "DS_RELEASE_REVISION=\$\{IMAGE_REVISION\}"/u);
assert.equal(
  buildImagesScript.match(/--pull/gu)?.length,
  9,
  "every production image build must keep --pull so Trivy sees the current base layers",
);
assert.match(workflow, /aquasecurity\/setup-trivy@[a-f0-9]{40}/u);
assert.match(workflow, /--severity HIGH,CRITICAL/u);
assert.match(workflow, /--pkg-types os,library/u);
assert.doesNotMatch(workflow, /--vuln-type/u);
assert.match(workflow, /node scripts\/trivy-report-summary\.mjs/u);
assert.match(workflow, /retention-days: 14/u);
assert.match(
  workflow,
  /DS_DEPLOY_SSH_KEY: \$\{\{ secrets\.DS_DEPLOY_SSH_KEY \}\}/u,
);
assert.match(workflow, /DS_DEPLOY_KNOWN_HOSTS: \$\{\{ secrets\.DS_DEPLOY_KNOWN_HOSTS \}\}/u);
assert.match(workflow, /DS_DEPLOY_HOST: \$\{\{ secrets\.DS_DEPLOY_HOST \}\}/u);
assert.match(workflow, /git archive --format=tar "\$GITHUB_SHA"/u);
assert.match(workflow, /StrictHostKeyChecking=yes/u);
assert.match(workflow, /https:\/\/desarrolloseguro\.org\/api\/desarrollo-seguro\/v1\/health/u);
assert.match(workflow, /node scripts\/smoke-public-domain-scan\.mjs/u);
assert.match(
  deployJob,
  /- name: Remove restricted SSH key\n        if: always\(\)\n[\s\S]*rm -f "\$RUNNER_TEMP\/desarrollo-seguro-ssh\/id_ed25519"/u,
  "the restricted SSH key file must be removed by an always-run final step",
);
const liveScanSmoke = await readFile("scripts/smoke-public-domain-scan.mjs", "utf8");
const domainProfileMigration = await readFile(
  "apps/desarrollo-seguro/persistence/migrations/015_domain_v1_for_existing_domains.sql",
  "utf8",
);
const domainV2Migration = await readFile(
  "apps/desarrollo-seguro/persistence/migrations/018_domain_v2_tracking_performance.sql",
  "utf8",
);
const domainV3Migration = await readFile(
  "apps/desarrollo-seguro/persistence/migrations/019_domain_v3_tls_version_matrix.sql",
  "utf8",
);
const domainV4Migration = await readFile(
  "apps/desarrollo-seguro/persistence/migrations/038_public_policy_transparency_domain_v4.sql",
  "utf8",
);
assert.match(liveScanSmoke, /VALIDATION_HOSTNAME = process\.env\.DS_SMOKE_HOSTNAME \?\? "grumphya\.com"/u);
assert.match(liveScanSmoke, /profileVersion !== "domain-v5"/u);
assert.match(liveScanSmoke, /scannerVersion !== "domain-v5-network-adapter-2"/u);
assert.match(liveScanSmoke, /report\.checks\.length !== 10/u);
assert.match(liveScanSmoke, /domain-ethics-v6/u);
assert.match(liveScanSmoke, /publicPolicyTransparencyAssessment/u);

assert.match(liveScanSmoke, /conclusiveChecks\.length < 5/u);
assert.match(liveScanSmoke, /tls10Accepted/u);
assert.match(liveScanSmoke, /assessment\.score/u);
assert.match(liveScanSmoke, /self_domain_report_score_or_evidence_invalid/u);
assert.match(liveScanSmoke, /desarrolloseguro_source_registry/u);
assert.match(workflow, /DS_SMOKE_HOSTNAME: desarrolloseguro\.org/u);
assert.match(liveScanSmoke, /development_security_www_redirect_bad_target/u);
assert.match(liveScanSmoke, /destination\.port !== ""/u);
assert.doesNotMatch(liveScanSmoke, /desarrolloseguro\.com/u);
assert.match(domainProfileMigration, /SET profile_version = 'domain-v1'/u);
assert.match(domainProfileMigration, /WHERE profile_version = 'transport-v1'/u);
assert.match(domainV2Migration, /DS-PRIV-06/u);
assert.match(domainV2Migration, /DS-QUAL-02/u);
assert.match(domainV2Migration, /SET profile_version = 'domain-v2'/u);
assert.match(domainV3Migration, /DS-TLS-02/u);
assert.match(domainV3Migration, /SET profile_version = 'domain-v3'/u);
assert.match(domainV4Migration, /DS-PRIV-04/u);
assert.match(domainV4Migration, /SET profile_version = 'domain-v4'/u);
assert.doesNotMatch(
  workflow.replace("Verify canonical www redirect and live Grumphya scan", ""),
  /grumphya|caddy reload|compose down/iu,
);

assert.match(deployScript, /PROJECT_NAME="desarrollo-seguro"/u);
assert.match(deployScript, /COMPOSE_FILE="compose\.production\.yaml"/u);
assert.match(deployScript, /openssl rand -hex 32/u);
assert.match(deployScript, /export COMPOSE_PROFILES=""/u);
assert.match(deployScript, /export DEVELOPMENT_SECURITY_AUDIT_ENABLED="false"/u);
assert.match(deployScript, /RELEASE_REVISION_ARGUMENT="\$\{1:-\$\{DEVELOPMENT_SECURITY_RELEASE_REVISION:-\}\}"/u);
assert.match(deployScript, /RELEASE_DIRECTORY_NAME="\$\{PWD##\*\/\}"/u);
assert.match(deployScript, /gha-\(\[a-f0-9\]\{40\}\)\\\.\[A-Za-z0-9\]\{6\}/u);
assert.match(deployScript, /if \[\[ ! "\$RELEASE_REVISION" =~ \^\[a-f0-9\]\{40,64\}\$ \]\]/u);
assert.match(deployScript, /DEVELOPMENT_SECURITY_RELEASE_REVISION="\$RELEASE_REVISION"/u);
assert.match(deployScript, /export DEVELOPMENT_SECURITY_PROCESSOR_TRANSPARENCY_ENABLED="true"/u);
assert.match(deployScript, /PROCESSOR_AUDIT_SECRETS_DIR="\/opt\/desarrollo-seguro\/audit-secrets"/u);
assert.match(deployScript, /install -d -o root -g root -m 0700 "\$PROCESSOR_AUDIT_SECRETS_DIR"/u);
assert.match(deployScript, /install -o root -g root -m 0400/u);
assert.match(deployScript, /audit_jwt_private\.pem/u);
assert.match(deployScript, /release_attestation_public\.pem/u);
assert.match(deployScript, /export DEVELOPMENT_SECURITY_AUDIT_SECRETS_DIR="\$PROCESSOR_AUDIT_SECRETS_DIR"/u);
assert.match(deployScript, /development_security_config_missing=AUDIT_ALLOWED_NETWORKS/u);
assert.doesNotMatch(deployScript, /AUDIT_ALLOWED_NETWORKS:-[^}]/u, "AUDIT_ALLOWED_NETWORKS must not have a default value");
assert.match(deployScript, /development_security_badge_issuer_token/u);
assert.match(deployScript, /scripts\/configure-development-security-egress-firewall\.sh verify/u);
assert.match(
  normalizedDeployScript,
  /run --rm --no-deps development-security-migrate/u,
  "deployment must run only Desarrollo Seguro migrations before updating services",
);
assert.match(
  provisioner,
  /await migratorPool\.query\("SELECT public\.ds_advance_scan_admission_epoch\(\)"\)/u,
  "each deployment must advance the public URL scan admission epoch after migrations",
);
assert.match(
  normalizedDeployScript,
  /up --detach --no-deps --wait\s+development-security-runtime-coordinator[\s\S]*up --detach --no-deps --wait\s+development-security-processor-auditor[\s\S]*up --detach --no-deps --wait\s+development-security-api\s+development-security-worker\s+development-security-retention-scheduler\s+development-security-certification-scheduler\s+development-security-web/u,
  "deployment must wait for the isolated runtime coordinator and processor auditor before starting the worker and scheduler services",
);
assert.match(
  normalizedDeployScript,
  /logs --no-color --tail=20\s+development-security-retention-scheduler\s+development-security-certification-scheduler/u,
  "deployment must expose only bounded scheduler evidence",
);
assert.match(
  normalizedDeployScript,
  /restart --no-deps\s+development-security-retention-scheduler\s+development-security-certification-scheduler[\s\S]*up --detach --no-deps --wait\s+development-security-retention-scheduler\s+development-security-certification-scheduler/u,
  "deployment must verify scheduler recovery after a controlled restart",
);
assert.doesNotMatch(deployScript, /grumphya|caddy reload|compose down/iu);
assert.match(archiveGateway, /SSH_ORIGINAL_COMMAND/u);
assert.match(archiveGateway, /MAX_ARCHIVE_BYTES=50000000/u);
assert.match(archiveGateway, /development_security_deploy_archive_path_rejected/u);
assert.match(archiveGateway, /development_security_deploy_archive_link_rejected/u);
assert.match(archiveGateway, /chmod 0755 "\$release_dir"\s+umask 022/u);
assert.match(archiveGateway, /deploy-development-security-analysis\.sh "\$revision"/u);
assert.doesNotMatch(archiveGateway, /grumphya|caddy reload|compose down/iu);
assert.match(compose, /^  development-security-(api|runtime-coordinator|worker|web):/mu);
assert.match(compose, /development_security_badge_issuer_token/u);
assert.match(compose, /DS_BADGE_ISSUER_TOKEN/u);
const composeWithoutInternalAudit = compose.replace(
  /^  development-security-internal-audit:\n([\s\S]*?)(?=^  [a-z][a-z0-9-]*:|^networks:)/mu,
  "",
);
const composeWithoutExternalAuditors = composeWithoutInternalAudit
  .replace("  # Holds only the technical JWT private key and Grumphya's release public key.\n", "")
  .replace(
    /^  development-security-processor-auditor:\n([\s\S]*?)(?=^  [a-z][a-z0-9-]*:|^networks:)/mu,
    "",
  );
assert.doesNotMatch(composeWithoutExternalAuditors, /grumphya|caddy/iu);

process.stdout.write("Development Security deploy workflow policy passed.\n");
