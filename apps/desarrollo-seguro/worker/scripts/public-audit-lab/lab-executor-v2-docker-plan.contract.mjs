import assert from "node:assert/strict";
import test from "node:test";
import { createLabExecutorV2DockerRunArguments } from "./lab-executor-v2-docker-plan.mjs";

const RUN_ID = "7f2e9120-4b6f-4f92-9b25-2b0a1cb4a8f1";
const IMAGE_ID = `sha256:${"b".repeat(64)}`;
const INPUT = {
  runId: RUN_ID,
  image: `desarrolloseguro-public-audit-executor-v2:${RUN_ID}`,
  imageId: IMAGE_ID,
  browserNetwork: `public-audit-v2-browser-${RUN_ID}`,
  certificatePath: `/private/tmp/public-audit-v2-${RUN_ID}/fixture-ca.pem`,
  hostname: `scan-${RUN_ID}.example.net`,
};

test("executor container uses only the pinned run-owned browser path and immutable image ID", () => {
  assert.deepEqual(createLabExecutorV2DockerRunArguments(INPUT), [
    "run", "--interactive", "--pull=never",
    "--name", `public-audit-executor-v2-${RUN_ID}`,
    "--label", `org.desarrolloseguro.lab.run=${RUN_ID}`,
    "--label", "org.desarrolloseguro.lab.role=executor-v2",
    "--network", INPUT.browserNetwork,
    "--read-only", "--user", "1001:1001", "--cap-drop", "ALL",
    "--security-opt", "no-new-privileges", "--pids-limit", "128",
    "--memory", "1024m", "--memory-swap", "1024m", "--cpus", "1",
    "--shm-size", "128m", "--log-driver", "none",
    "--tmpfs", "/tmp:rw,noexec,nosuid,nodev,size=64m,uid=1001,gid=1001,mode=0700",
    "--mount", `type=bind,source=${INPUT.certificatePath},target=/run/public-audit-lab/fixture-ca.pem,readonly`,
    "--env", `DS_LAB_RUN_ID=${RUN_ID}`,
    "--env", `DS_LAB_CAPTURE_HOSTNAME=${INPUT.hostname}`,
    INPUT.imageId,
    "apps/desarrollo-seguro/worker/dist/public-audit-capture-session-executor-entrypoint-v2.js",
  ]);
});

test("run arguments cannot publish ports, mount host state, override the wrapper, or inherit env files", () => {
  const args = createLabExecutorV2DockerRunArguments(INPUT);
  const options = args.slice(0, args.indexOf(INPUT.imageId));
  for (const forbidden of ["--publish", "-p", "--env-file", "--entrypoint", "--volume", "-v", "--privileged", "--network=host"]) {
    assert.equal(options.includes(forbidden), false, `unexpected ${forbidden}`);
  }
  assert.equal(args.includes("--rm"), false, "container remains available for owned-resource cleanup verification");
  assert.equal(args.includes("--detach"), false);
  assert.equal(args.includes("--tty"), false);
  assert.equal(args.some((value) => value.includes("docker.sock")), false);
  assert.equal(args.filter((value) => value.startsWith("--env=") || value === "--env").length, 2);
  assert.equal(args.filter((value) => value.startsWith("--mount=") || value === "--mount").length, 1);
});

test("rejects malformed or cross-run image, network, CA path and hostname before returning args", () => {
  const invalid = [
    { ...INPUT, runId: "../other" },
    { ...INPUT, image: "desarrolloseguro-public-audit-executor-v2:other-run" },
    { ...INPUT, imageId: INPUT.image },
    { ...INPUT, imageId: "sha256:abcd" },
    { ...INPUT, imageId: `mcr.microsoft.com/playwright@sha256:${"c".repeat(64)}` },
    { ...INPUT, browserNetwork: "public-audit-v2-browser-other-run" },
    { ...INPUT, certificatePath: "relative/fixture-ca.pem" },
    { ...INPUT, certificatePath: "/tmp/ca.pem,readonly,source=/etc/passwd" },
    { ...INPUT, certificatePath: "/tmp/ca.pem\n--env=OPENAI_API_KEY=leak" },
    { ...INPUT, hostname: "scan-other.example.net" },
  ];
  for (const input of invalid) {
    assert.throws(() => createLabExecutorV2DockerRunArguments(input), { message: "lab_executor_v2_docker_plan_invalid" });
  }
});
