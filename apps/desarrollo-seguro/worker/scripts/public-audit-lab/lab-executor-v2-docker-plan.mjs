import { isAbsolute, normalize } from "node:path";

const RUN_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;
const IMAGE_ID_PATTERN = /^sha256:[0-9a-f]{64}$/u;
const IMAGE_REPOSITORY = "desarrolloseguro-public-audit-executor-v2";
const CERTIFICATE_TARGET = "/run/public-audit-lab/fixture-ca.pem";
const ENTRYPOINT = "apps/desarrollo-seguro/worker/dist/public-audit-capture-session-executor-entrypoint-v2.js";
const ALLOWED_INPUT_KEYS = Object.freeze(["runId", "image", "imageId", "browserNetwork", "certificatePath", "hostname"]);

/** Returns the fixed, shell-free argv for one run-owned reject executor container. */
export function createLabExecutorV2DockerRunArguments(input) {
  const configuration = validateInput(input);
  const containerName = `public-audit-executor-v2-${configuration.runId}`;

  return [
    "run", "--interactive", "--pull=never",
    "--name", containerName,
    "--label", `org.desarrolloseguro.lab.run=${configuration.runId}`,
    "--label", "org.desarrolloseguro.lab.role=executor-v2",
    "--network", configuration.browserNetwork,
    "--read-only", "--user", "1001:1001", "--cap-drop", "ALL",
    "--security-opt", "no-new-privileges", "--pids-limit", "128",
    "--memory", "1024m", "--memory-swap", "1024m", "--cpus", "1",
    "--shm-size", "128m", "--log-driver", "none",
    "--tmpfs", "/tmp:rw,noexec,nosuid,nodev,size=64m,uid=1001,gid=1001,mode=0700",
    "--mount", `type=bind,source=${configuration.certificatePath},target=${CERTIFICATE_TARGET},readonly`,
    "--env", `DS_LAB_RUN_ID=${configuration.runId}`,
    "--env", `DS_LAB_CAPTURE_HOSTNAME=${configuration.hostname}`,
    configuration.imageId,
    ENTRYPOINT,
  ];
}

function validateInput(input) {
  if (!isRecord(input) || !sameStrings(Object.keys(input).sort(), [...ALLOWED_INPUT_KEYS].sort())) fail();
  const { runId, image, imageId, browserNetwork, certificatePath, hostname } = input;
  if (typeof runId !== "string" || !RUN_ID_PATTERN.test(runId) ||
      image !== `${IMAGE_REPOSITORY}:${runId}` ||
      typeof imageId !== "string" || !IMAGE_ID_PATTERN.test(imageId) ||
      browserNetwork !== `public-audit-v2-browser-${runId}` ||
      hostname !== `scan-${runId}.example.net` ||
      typeof certificatePath !== "string" || !isAbsolute(certificatePath) || normalize(certificatePath) !== certificatePath ||
      /[\0\r\n,\\:]/u.test(certificatePath) || certificatePath === "/") fail();

  return { runId, image, imageId, browserNetwork, certificatePath, hostname };
}

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function sameStrings(actual, expected) {
  return actual.length === expected.length && actual.every((value, index) => value === expected[index]);
}

function fail() {
  throw new Error("lab_executor_v2_docker_plan_invalid");
}
