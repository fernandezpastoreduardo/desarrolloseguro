import process from "node:process";
import { createLabExecutorV2FixturePlanFromEnvironment, startLabExecutorV2Fixture } from "./lab-executor-v2-fixture.mjs";

async function main() {
  const plan = createLabExecutorV2FixturePlanFromEnvironment(process.env);
  const server = await startLabExecutorV2Fixture(plan);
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
  process.stdout.write('{"stage":"fixture","code":"fixture_failed","accepted":false}\n');
  process.exitCode = 1;
});
