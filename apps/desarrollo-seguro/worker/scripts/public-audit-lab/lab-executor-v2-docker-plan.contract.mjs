import assert from "node:assert/strict";
import test from "node:test";
import {
  createLabExecutorV2DockerCreateArguments,
  createLabExecutorV2DockerStartArguments,
} from "./lab-executor-v2-docker-plan.mjs";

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

test("executor container is created with the pinned run-owned browser path and immutable image ID", () => {
  assert.deepEqual(createLabExecutorV2DockerCreateArguments(INPUT), [
    "create", "--interactive", "--pull=never",
    "--name", `public-audit-executor-v2-${RUN_ID}`,
    "--label", `org.desarrolloseguro.lab.run=${RUN_ID}`,
    "--label", "org.desarrolloseguro.lab.role=public-audit-executor-v2",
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

test("create arguments cannot publish ports, mount host state, override the wrapper, or inherit env files", () => {
  const args = createLabExecutorV2DockerCreateArguments(INPUT);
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
    assert.throws(() => createLabExecutorV2DockerCreateArguments(input), { message: "lab_executor_v2_docker_plan_invalid" });
  }
});

const VERIFIED_INSPECTION = {
  valid: true,
  phase: "pre-start-composite",
  runId: RUN_ID,
  containers: [
    {
      role: "fixture", name: `public-audit-v2-fixture-${RUN_ID}`, id: "1".repeat(64), state: "running", imageId: `sha256:${"a".repeat(64)}`,
      networks: [{ name: `public-audit-v2-fixture-${RUN_ID}`, networkId: "a".repeat(64), endpointId: "4".repeat(64), ipAddress: "172.30.0.2", macAddress: "02:42:ac:1e:00:02", aliases: ["public-audit-v2-fixture"] }],
      publishedPorts: false, hardeningVerified: true, mountsVerified: true, environmentVerified: true,
    },
    {
      role: "proxy", name: `public-audit-v2-proxy-${RUN_ID}`, id: "2".repeat(64), state: "running", imageId: `sha256:${"b".repeat(64)}`,
      networks: [
        { name: `public-audit-v2-fixture-${RUN_ID}`, networkId: "a".repeat(64), endpointId: "5".repeat(64), ipAddress: "172.30.0.3", macAddress: "02:42:ac:1e:00:03", aliases: [] },
        { name: `public-audit-v2-browser-${RUN_ID}`, networkId: "b".repeat(64), endpointId: "6".repeat(64), ipAddress: "172.31.0.3", macAddress: "02:42:ac:1f:00:03", aliases: ["public-capture-proxy"] },
      ],
      publishedPorts: false, hardeningVerified: true, mountsVerified: true, environmentVerified: true,
    },
  ],
  executor: {
    role: "public-audit-executor-v2", name: `public-audit-executor-v2-${RUN_ID}`, id: "3".repeat(64), state: "created", imageId: `sha256:${"c".repeat(64)}`,
    networkNames: [`public-audit-v2-browser-${RUN_ID}`], endpointAttached: false,
    publishedPorts: false, hardeningVerified: true, mountsVerified: true, environmentVerified: true, commandVerified: true,
  },
  networkInspection: {
    valid: true,
    networks: [
      {
        id: "a".repeat(64), name: `public-audit-v2-fixture-${RUN_ID}`, driver: "bridge", internal: true, enableIPv6: false,
        subnet: "172.30.0.0/29", gateway: "172.30.0.1", status: null,
        peers: [
          { name: `public-audit-v2-fixture-${RUN_ID}`, containerId: "1".repeat(64), endpointId: "4".repeat(64), macAddress: "02:42:ac:1e:00:02", ipv4Address: "172.30.0.2" },
          { name: `public-audit-v2-proxy-${RUN_ID}`, containerId: "2".repeat(64), endpointId: "5".repeat(64), macAddress: "02:42:ac:1e:00:03", ipv4Address: "172.30.0.3" },
        ],
      },
      {
        id: "b".repeat(64), name: `public-audit-v2-browser-${RUN_ID}`, driver: "bridge", internal: true, enableIPv6: false,
        subnet: "172.31.0.0/29", gateway: "172.31.0.1", status: null,
        peers: [
          { name: `public-audit-v2-proxy-${RUN_ID}`, containerId: "2".repeat(64), endpointId: "6".repeat(64), macAddress: "02:42:ac:1f:00:03", ipv4Address: "172.31.0.3" },
        ],
      },
    ],
  },
};

const copyVerifiedInspection = () => JSON.parse(JSON.stringify(VERIFIED_INSPECTION));

test("starts only the inspected created executor with explicit interactive attach", () => {
  assert.deepEqual(createLabExecutorV2DockerStartArguments(VERIFIED_INSPECTION), [
    "start", "--attach", "--interactive", "3".repeat(64),
  ]);
});

test("does not create start arguments until fixture, proxy, networks and executor pass the composite pre-start gate", () => {
  const invalid = [
    { ...VERIFIED_INSPECTION, valid: false },
    { ...VERIFIED_INSPECTION, runId: "../other" },
    { ...VERIFIED_INSPECTION, phase: "runtime" },
    { ...VERIFIED_INSPECTION, containers: [VERIFIED_INSPECTION.containers[1]] },
    (() => { const changed = copyVerifiedInspection(); changed.containers[0].state = "created"; return changed; })(),
    (() => { const changed = copyVerifiedInspection(); changed.containers[1].name = "wrong-proxy"; return changed; })(),
    (() => { const changed = copyVerifiedInspection(); changed.containers[0].networks[0].aliases.push("unexpected"); return changed; })(),
    (() => { const changed = copyVerifiedInspection(); changed.containers[1].networks.pop(); return changed; })(),
    (() => { const changed = copyVerifiedInspection(); changed.networkInspection.networks[1].peers.push({ ...changed.networkInspection.networks[0].peers[0] }); return changed; })(),
    (() => { const changed = copyVerifiedInspection(); changed.networkInspection.networks[1].peers[0].containerId = "9".repeat(64); return changed; })(),
    (() => { const changed = copyVerifiedInspection(); changed.networkInspection.networks[0].id = "9".repeat(64); return changed; })(),
    (() => { const changed = copyVerifiedInspection(); changed.networkInspection.networks[0].peers.pop(); return changed; })(),
    (() => { const changed = copyVerifiedInspection(); changed.executor.networkNames = []; return changed; })(),
    (() => { const changed = copyVerifiedInspection(); changed.executor.commandVerified = false; return changed; })(),
    (() => { const changed = copyVerifiedInspection(); delete changed.executor.commandVerified; return changed; })(),
    { valid: true, phase: "executor-created", runId: RUN_ID, container: VERIFIED_INSPECTION.executor },
  ];
  for (const inspection of invalid) {
    assert.throws(() => createLabExecutorV2DockerStartArguments(inspection), { message: "lab_executor_v2_docker_start_plan_invalid" });
  }
});
