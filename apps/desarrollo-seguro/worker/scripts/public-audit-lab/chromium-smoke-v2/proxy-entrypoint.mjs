import { createChromiumSmokeProxyServerPlan, createChromiumSmokeProxyServer } from "./proxy-server.mjs";
import process from "node:process";

async function main() {
  const runId = process.env.DS_LAB_RUN_ID;
  const expectedHosts = [`scan-${runId}.example.net`, `scan-negative-${runId}.example.net`].sort().join(",");
  if (process.env.DS_LAB_ALLOWED_HOSTS?.split(",").sort().join(",") !== expectedHosts || process.env.DS_LAB_PROXY_PORT !== "3128") {
    throw new Error("chromium_smoke_proxy_environment_invalid");
  }
  const plan = createChromiumSmokeProxyServerPlan({
    runId,
    fixtureAlias: process.env.DS_LAB_FIXTURE_ALIAS,
    fixturePort: Number(process.env.DS_LAB_FIXTURE_PORT),
    browserNetworkAddress: process.env.DS_LAB_PROXY_HOST,
  });
  const server = await createChromiumSmokeProxyServer(plan);
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(plan.listenPort, plan.listenHost, resolve);
  });
  process.stdout.write('{"stage":"proxy","code":"proxy_ready","accepted":true}\n');
  const close = () => server.close(() => process.exit(0));
  process.once("SIGTERM", close);
  process.once("SIGINT", close);
}

main().catch(() => {
  process.stdout.write('{"stage":"proxy","code":"capture_failed","accepted":false}\n');
  process.exitCode = 1;
});
