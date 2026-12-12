import { createChromiumSmokeFixture, createChromiumSmokeHttpsServer } from "./https-fixture.mjs";
import process from "node:process";

const diagnostic = '{"stage":"fixture","code":"fixture_ready","accepted":true}\n';

async function main() {
  const fixture = createChromiumSmokeFixture({
    hostname: process.env.DS_LAB_HOSTNAME,
    certificatePath: process.env.DS_LAB_CERTIFICATE_PATH,
    privateKeyPath: process.env.DS_LAB_PRIVATE_KEY_PATH,
  });
  const server = await createChromiumSmokeHttpsServer(fixture);
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(fixture.port, fixture.listenHost, resolve);
  });
  process.stdout.write(diagnostic);
  const close = () => server.close(() => process.exit(0));
  process.once("SIGTERM", close);
  process.once("SIGINT", close);
}

main().catch(() => {
  process.stdout.write('{"stage":"fixture","code":"capture_failed","accepted":false}\n');
  process.exitCode = 1;
});
