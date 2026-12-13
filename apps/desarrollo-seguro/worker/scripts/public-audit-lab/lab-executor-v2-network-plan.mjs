import { isDeepStrictEqual } from "node:util";

const RUN_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;
const RUN_LABEL = "org.desarrolloseguro.lab.run";
const ROLE_LABEL = "org.desarrolloseguro.lab.role";
const FIXTURE_ALIAS = "public-audit-v2-fixture";
const PROXY_ALIAS = "public-capture-proxy";

/** Returns the closed, run-scoped V2 network and resource topology. */
export function createLabExecutorV2NetworkPlan({ runId }) {
  const id = normalizeRunId(runId);
  const names = {
    fixtureNetwork: `public-audit-v2-fixture-${id}`,
    browserNetwork: `public-audit-v2-browser-${id}`,
    fixture: `public-audit-v2-fixture-${id}`,
    executor: `public-audit-executor-v2-${id}`,
    proxy: `public-audit-v2-proxy-${id}`,
  };
  const labelsFor = (role) => ({ [RUN_LABEL]: id, [ROLE_LABEL]: role });
  const member = (name, role, aliases = []) => ({ name, role, aliases });
  const fixture = member(names.fixture, "fixture", [FIXTURE_ALIAS]);
  const executor = member(names.executor, "public-audit-executor-v2");
  const proxy = member(names.proxy, "proxy", [PROXY_ALIAS]);
  const network = (name, role, members) => ({ name, internal: true, labels: labelsFor(role), members });
  const container = (name, role, networks) => ({
    name,
    role,
    labels: labelsFor(role),
    networks,
  });

  return {
    runId: id,
    names,
    networks: [
      network(names.fixtureNetwork, "fixture-network", [fixture, proxy]),
      network(names.browserNetwork, "browser-network", [executor, proxy]),
    ],
    containers: [
      container(names.fixture, "fixture", [{ name: names.fixtureNetwork, aliases: [FIXTURE_ALIAS] }]),
      container(names.executor, "public-audit-executor-v2", [{ name: names.browserNetwork, aliases: [] }]),
      container(names.proxy, "proxy", [
        { name: names.fixtureNetwork, aliases: [] },
        { name: names.browserNetwork, aliases: [PROXY_ALIAS] },
      ]),
    ],
    allowedTunnel: {
      hostname: `scan-${id}.example.net`,
      scheme: "https",
      port: 443,
      fixtureAlias: FIXTURE_ALIAS,
      fixturePort: 8443,
    },
  };
}

/**
 * Validates the local, normalized Docker inspection before the runner starts
 * the executor. Exact structural comparison rejects extra resources, peers,
 * network memberships, aliases, labels, fields, and published ports.
 */
export function verifyLabExecutorV2NetworkInspection(plan, inspection) {
  if (!isRecord(plan) || typeof plan.runId !== "string" || !RUN_ID_PATTERN.test(plan.runId)) failInspection();
  const expectedPlan = createLabExecutorV2NetworkPlan({ runId: plan.runId });
  if (!isDeepStrictEqual(plan, expectedPlan)) failInspection();

  const expectedInspection = {
    networks: expectedPlan.networks.map(({ name, internal, labels, members }) => ({
      name,
      internal,
      labels,
      peers: members,
    })),
    containers: expectedPlan.containers.map(({ name, role, labels, networks }) => ({
      name,
      role,
      labels,
      networks,
      publishedPorts: [],
    })),
  };
  if (!isDeepStrictEqual(inspection, expectedInspection)) failInspection();
  return { valid: true };
}

function normalizeRunId(runId) {
  if (typeof runId !== "string" || !RUN_ID_PATTERN.test(runId)) {
    throw new Error("lab_executor_v2_network_plan_invalid");
  }
  return runId.toLowerCase();
}

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function failInspection() {
  throw new Error("lab_executor_v2_network_inspection_invalid");
}
