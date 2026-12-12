import process from "node:process";
import { runChromiumSmokeLabV2Cli } from "./run-smoke-lab-v2.mjs";

try {
  const result = await runChromiumSmokeLabV2Cli();
  for (const diagnostic of result.diagnostics) process.stdout.write(`${JSON.stringify(diagnostic)}\n`);
  if (!result.accepted) process.exitCode = 1;
} catch {
  process.stdout.write('{"stage":"browser","code":"capture_failed","accepted":false}\n');
  process.exitCode = 1;
}
