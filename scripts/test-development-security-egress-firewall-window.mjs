// F-1: al aplicar el firewall de egreso no debe existir ningún instante en el que un paquete que debe
// descartarse pase por DOCKER-USER. Se ejecuta con iptables y ip6tables SIMULADOS (nunca el kernel real):
// cada orden del script deja un registro con el veredicto de paquetes de prueba.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmod, mkdtemp, readFile, rm, writeFile, mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const repositoryRoot = resolve(fileURLToPath(new URL("..", import.meta.url)));
const fixture = join(repositoryRoot, "scripts/fixtures/development-security-fake-iptables.mjs");
const firewall = join(repositoryRoot, "scripts/configure-development-security-egress-firewall.sh");
const HOST_PUBLIC_IPV4 = "93.184.216.34";
const MUST_STAY_DROPPED = ["private-443", "public-smtp"];

const root = await mkdtemp(join(tmpdir(), "ds-egress-firewall-"));
try {
  const bin = join(root, "bin");
  await mkdir(bin);
  for (const table of ["iptables", "ip6tables"]) {
    await writeFile(
      join(bin, table),
      `#!/usr/bin/env bash\nexec "${process.execPath}" "${fixture}" ${table} "$@"\n`,
    );
  }
  await writeFile(
    join(bin, "docker"),
    [
      "#!/usr/bin/env bash",
      'if [ "$1" = network ] && [ "$2" = inspect ]; then echo "bridge|false|false|br-ds-egress|egress"; exit 0; fi',
      'echo "orden docker no simulada: $*" >&2',
      "exit 99",
      "",
    ].join("\n"),
  );
  for (const tool of ["iptables", "ip6tables", "docker"]) await chmod(join(bin, tool), 0o755);

  const logPath = join(root, "verdicts.jsonl");
  const env = {
    ...process.env,
    PATH: `${bin}:${process.env.PATH}`,
    DS_HOST_PUBLIC_IPV4: HOST_PUBLIC_IPV4,
    FAKE_IPTABLES_STATE: join(root, "state"),
    FAKE_IPTABLES_LOG: logPath,
  };

  // Primera aplicación (sin estado previo) y reaplicación (con la cadena ya instalada: el caso de riesgo).
  for (const run of ["primera aplicación", "reaplicación"]) {
    const result = spawnSync("bash", [firewall, "apply"], { env, encoding: "utf8" });
    assert.equal(result.status, 0, `${run}: el script debe terminar bien\n${result.stderr}`);
    assert.match(result.stdout, /development_security_egress_firewall_ready/u);
  }

  const records = (await readFile(logPath, "utf8")).trim().split("\n").map((line) => JSON.parse(line))
    .filter((record) => record.table === "iptables");
  assert.ok(records.length > 10, "el registro debe cubrir todas las órdenes de iptables");
  // Antes de la primera instalación no hay firewall que proteger; desde que un paquete se descarta, nunca debe dejar de hacerlo.
  const installed = new Set();
  for (const record of records) {
    for (const probe of MUST_STAY_DROPPED) {
      if (record.verdicts[probe] === "DROP") installed.add(probe);
      if (!installed.has(probe)) continue;
      assert.equal(
        record.verdicts[probe],
        "DROP",
        `tras «iptables ${record.operation}» el paquete «${probe}» no se descarta (veredicto: ${record.verdicts[probe]}): hay una ventana sin DROP`,
      );
    }
  }

  const verify = spawnSync("bash", [firewall, "verify"], { env, encoding: "utf8" });
  assert.equal(verify.status, 0, `verify tras la aplicación debe pasar\n${verify.stderr}`);

  process.stdout.write(`Development Seguro egress firewall window passed (${records.length} órdenes simuladas).\n`);
} finally {
  await rm(root, { recursive: true, force: true });
}
