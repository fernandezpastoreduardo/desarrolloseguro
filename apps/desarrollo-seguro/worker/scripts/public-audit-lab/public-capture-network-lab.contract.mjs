import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { URL } from "node:url";

const RUNNER_PATH = new URL("../../../../../scripts/run-public-audit-capture-network-lab.sh", import.meta.url);
const runner = await readFile(RUNNER_PATH, "utf8");

test("public capture lab creates two isolated networks and exact memberships", () => {
  assert.match(runner, /docker network create --internal[^\n]*\$JOB_NETWORK/u);
  assert.match(runner, /docker network create --internal[^\n]*\$FIXTURE_NETWORK/u);
  assert.match(runner, /docker network connect --alias public-capture-proxy "\$JOB_NETWORK" "\$PROXY_CONTAINER"/u);
  assert.match(runner, /\.Internal\}\}' .*\$JOB_NETWORK/u);
  assert.match(runner, /\.Internal\}\}' .*\$FIXTURE_NETWORK/u);
  assert.match(runner, /network membership mismatch/u);
});

test("public capture lab proves proxy navigation, direct denial, and SSRF rejection", () => {
  assert.match(runner, /public-capture-proxy:3128/u);
  assert.match(runner, /directPublicEgress:"blocked"/u);
  assert.match(runner, /directFixtureIp:"blocked"/u);
  assert.match(runner, /loopbackSsrf:"blocked"/u);
  assert.match(runner, /privateIpSsrf:"blocked"/u);
});

test("public capture lab never publishes ports or mounts the Docker socket", () => {
  assert.match(runner, /PortBindings/u);
  assert.match(runner, /container has published host ports/u);
  assert.doesNotMatch(runner, /--network host|--network=host/u);
  assert.doesNotMatch(runner, /docker\.sock|docker\.socket/u);
  assert.doesNotMatch(runner, /--publish(?:=|\s)|\s-p\s/u);
});

test("public capture lab cleans only run-owned resources and preserves the sentinel", () => {
  assert.match(runner, /assert_run_label container/u);
  assert.match(runner, /assert_run_label network/u);
  assert.match(runner, /assert_role container/u);
  assert.match(runner, /assert_role network/u);
  assert.match(runner, /Refusing to remove unowned laboratory image/u);
  assert.match(runner, /sentinel network disappeared/u);
  assert.match(runner, /docker network rm "\$SENTINEL_NETWORK"/u);
  assert.doesNotMatch(runner, /docker system prune|docker network prune/u);
});
