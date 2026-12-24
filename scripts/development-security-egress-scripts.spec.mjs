import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

// Todos los caminos de los scripts de egress que invoca el deploy (red: create/verify/remove;
// cortafuegos: apply/verify/remove, más configuración inválida). docker, iptables e ip6tables son
// dobles en un mktemp: nunca se toca Docker ni iptables reales.
const NETWORK = fileURLToPath(new URL("./create-development-security-egress-network.sh", import.meta.url));
const FIREWALL = fileURLToPath(new URL("./configure-development-security-egress-firewall.sh", import.meta.url));
const HOST_IP = "203.0.113.10";

const FAKE_DOCKER = `#!/usr/bin/env bash
echo "$*" >> "$FAKE_DIR/docker.log"
if [ "$1" = network ] && [ "$2" = inspect ]; then
  [ -f "$FAKE_DIR/net-exists" ] || exit 1
  case "$*" in
    *'{{len .Containers}}'*) echo "\${FAKE_ATTACHED:-0}"; exit 0 ;;
    *'{{.Driver}}'*) echo "\${FAKE_NET_META:-bridge|false|false|br-ds-egress|egress}"; exit 0 ;;
  esac
  exit 0
fi
if [ "$1" = network ] && [ "$2" = create ]; then touch "$FAKE_DIR/net-exists"; exit 0; fi
if [ "$1" = network ] && [ "$2" = rm ]; then rm -f "$FAKE_DIR/net-exists"; exit 0; fi
echo "unexpected docker $*" >&2; exit 99
`;

// Doble con estado: -A/-I añaden una regla, -C la comprueba, -D la quita, -F vacía una cadena.
const FAKE_IPT = `#!/usr/bin/env bash
S="$FAKE_DIR/ipt-state"
echo "$(basename "$0") $*" >> "$FAKE_DIR/ipt.log"
op="$1"; shift
case "$op" in
  -N|-X|-S) exit 0 ;;
  -F) grep -v -- "^$1 " "$S" > "$S.tmp"; mv "$S.tmp" "$S"; exit 0 ;;
  -C|-A|-I|-D)
    chain="$1"; shift
    if [ "$op" = -I ] && [[ "$1" =~ ^[0-9]+$ ]]; then shift; fi
    key="$chain $*"
    case "$op" in
      -C) grep -qxF -- "$key" "$S" ;;
      -A|-I) echo "$key" >> "$S" ;;
      -D) grep -vxF -- "$key" "$S" > "$S.tmp"; mv "$S.tmp" "$S" ;;
    esac
    exit $? ;;
  *) echo "unexpected iptables $op" >&2; exit 99 ;;
esac
`;

function withFixture({ netExists = true, attached = 0, netMeta = "" } = {}, fn) {
  const root = mkdtempSync(join(tmpdir(), "ds-egress-spec-"));
  try {
    assert.ok(root.startsWith(tmpdir()), "los dobles deben vivir bajo mktemp");
    const bin = join(root, "bin");
    mkdirSync(bin);
    writeFileSync(join(bin, "docker"), FAKE_DOCKER, { mode: 0o755 });
    writeFileSync(join(bin, "iptables"), FAKE_IPT, { mode: 0o755 });
    writeFileSync(join(bin, "ip6tables"), FAKE_IPT, { mode: 0o755 });
    if (netExists) writeFileSync(join(root, "net-exists"), "");
    writeFileSync(join(root, "ipt-state"), "");
    const env = {
      ...process.env,
      PATH: `${bin}:${process.env.PATH}`,
      FAKE_DIR: root,
      FAKE_ATTACHED: String(attached),
      DS_HOST_PUBLIC_IPV4: HOST_IP,
    };
    if (netMeta) env.FAKE_NET_META = netMeta;
    return fn({ root, env });
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

function run(script, args, env) {
  return spawnSync("bash", [script, ...args], { env, encoding: "utf8" });
}

function readLines(root, file) {
  const path = join(root, file);
  return existsSync(path) ? readFileSync(path, "utf8").split("\n").filter(Boolean) : [];
}

// ---- Red de egress (create-development-security-egress-network.sh) ----

test("red create: crea la red si falta y la verifica", () => {
  withFixture({ netExists: false }, ({ root, env }) => {
    const result = run(NETWORK, ["create"], env);
    assert.equal(result.status, 0, result.stdout + result.stderr);
    assert.match(result.stdout, /development_security_egress_network_ready/u);
    assert.ok(readLines(root, "docker.log").some((line) => line.startsWith("network create")));
  });
});

test("red create: si la red ya existe no la vuelve a crear", () => {
  withFixture({ netExists: true }, ({ root, env }) => {
    const result = run(NETWORK, ["create"], env);
    assert.equal(result.status, 0, result.stdout + result.stderr);
    assert.ok(!readLines(root, "docker.log").some((line) => line.startsWith("network create")));
  });
});

test("red verify: red correcta termina con código 0", () => {
  withFixture({}, ({ env }) => {
    const result = run(NETWORK, ["verify"], env);
    assert.equal(result.status, 0, result.stdout + result.stderr);
    assert.match(result.stdout, /development_security_egress_network_ready/u);
  });
});

test("red verify: red ausente termina con código 1", () => {
  withFixture({ netExists: false }, ({ env }) => {
    const result = run(NETWORK, ["verify"], env);
    assert.equal(result.status, 1, result.stdout + result.stderr);
    assert.match(result.stderr, /development_security_egress_network_missing/u);
  });
});

test("red verify: metadatos inválidos (internal=true) terminan con código 1", () => {
  withFixture({ netMeta: "bridge|true|false|br-ds-egress|egress" }, ({ env }) => {
    const result = run(NETWORK, ["verify"], env);
    assert.equal(result.status, 1, result.stdout + result.stderr);
    assert.match(result.stderr, /development_security_egress_network_invalid/u);
  });
});

test("red remove: sin contenedores conectados borra la red y termina con código 0", () => {
  withFixture({ attached: 0 }, ({ root, env }) => {
    const result = run(NETWORK, ["remove"], env);
    assert.equal(result.status, 0, result.stdout + result.stderr);
    assert.match(result.stdout, /development_security_egress_network_removed/u);
    assert.ok(readLines(root, "docker.log").some((line) => line.startsWith("network rm")));
  });
});

test("red remove: con contenedores conectados no borra nada y termina con código 1", () => {
  withFixture({ attached: 2 }, ({ root, env }) => {
    const result = run(NETWORK, ["remove"], env);
    assert.equal(result.status, 1, result.stdout + result.stderr);
    assert.match(result.stderr, /development_security_egress_network_in_use/u);
    assert.ok(!readLines(root, "docker.log").some((line) => line.startsWith("network rm")));
  });
});

test("red remove: red ausente termina con código 0 sin intentar borrar", () => {
  withFixture({ netExists: false }, ({ root, env }) => {
    const result = run(NETWORK, ["remove"], env);
    assert.equal(result.status, 0, result.stdout + result.stderr);
    assert.match(result.stdout, /development_security_egress_network_removed/u);
    assert.ok(!readLines(root, "docker.log").some((line) => line.startsWith("network rm")));
  });
});

test("red: modo desconocido o argumento sobrante termina con código 2", () => {
  withFixture({}, ({ env }) => {
    assert.equal(run(NETWORK, ["borrar"], env).status, 2);
    assert.equal(run(NETWORK, ["verify", "extra"], env).status, 2);
  });
});

// ---- Cortafuegos de egress (configure-development-security-egress-firewall.sh) ----

test("cortafuegos apply: instala reglas IPv4/IPv6 y verify posterior las encuentra", () => {
  withFixture({}, ({ root, env }) => {
    const applied = run(FIREWALL, ["apply"], env);
    assert.equal(applied.status, 0, applied.stdout + applied.stderr);
    assert.match(applied.stdout, /development_security_egress_firewall_ready/u);
    const state = readLines(root, "ipt-state");
    assert.ok(state.includes("INPUT -i br-ds-egress -j DROP"), "DROP de INPUT para la red de egress");
    assert.ok(state.includes("DS_DEVSEC_EGRESS -j DROP"), "cadena privada termina en DROP");
    const verified = run(FIREWALL, ["verify"], env);
    assert.equal(verified.status, 0, verified.stdout + verified.stderr);
  });
});

test("cortafuegos verify: sin reglas aplicadas termina con error", () => {
  withFixture({}, ({ env }) => {
    const result = run(FIREWALL, ["verify"], env);
    assert.notEqual(result.status, 0, result.stdout + result.stderr);
    assert.doesNotMatch(result.stdout, /development_security_egress_firewall_ready/u);
  });
});

test("cortafuegos remove: retira las reglas aplicadas y termina con código 0", () => {
  withFixture({}, ({ root, env }) => {
    assert.equal(run(FIREWALL, ["apply"], env).status, 0);
    const removed = run(FIREWALL, ["remove"], env);
    assert.equal(removed.status, 0, removed.stdout + removed.stderr);
    assert.match(removed.stdout, /development_security_egress_firewall_removed/u);
    assert.ok(!readLines(root, "ipt-state").includes("INPUT -i br-ds-egress -j DROP"));
    assert.notEqual(run(FIREWALL, ["verify"], env).status, 0);
  });
});

test("cortafuegos: sin DS_HOST_PUBLIC_IPV4 aborta con código 2 antes de tocar nada", () => {
  withFixture({}, ({ root, env }) => {
    const result = run(FIREWALL, ["apply"], { ...env, DS_HOST_PUBLIC_IPV4: "" });
    assert.equal(result.status, 2, result.stdout + result.stderr);
    assert.match(result.stderr, /development_security_config_missing=DS_HOST_PUBLIC_IPV4/u);
    assert.equal(readLines(root, "ipt.log").length, 0);
  });
});

test("cortafuegos: IP pública inválida aborta con código 2", () => {
  withFixture({}, ({ env }) => {
    const result = run(FIREWALL, ["verify"], { ...env, DS_HOST_PUBLIC_IPV4: "999.1.1.1" });
    assert.equal(result.status, 2, result.stdout + result.stderr);
    assert.match(result.stderr, /development_security_config_invalid=DS_HOST_PUBLIC_IPV4/u);
  });
});

test("cortafuegos: modo desconocido termina con código 2", () => {
  withFixture({}, ({ env }) => {
    assert.equal(run(FIREWALL, ["borrar"], env).status, 2);
  });
});
