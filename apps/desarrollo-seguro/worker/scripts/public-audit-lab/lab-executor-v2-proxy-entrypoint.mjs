import process from "node:process";
import { createLabExecutorV2ProxyPlanFromEnvironment, startLabExecutorV2Proxy } from "./lab-executor-v2-proxy.mjs";

async function main() {
  const plan = createLabExecutorV2ProxyPlanFromEnvironment(process.env);
  const server = await startLabExecutorV2Proxy(plan);
  let closing = false;
  const close = () => {
    if (closing) return;
    closing = true;
    server.close(() => { process.exitCode = 0; });
  };
  process.once("SIGTERM", close);
  process.once("SIGINT", close);
}

main().catch(() => {
  process.stdout.write('{"stage":"proxy","code":"proxy_failed","accepted":false}\n');
  process.exitCode = 1;
});
