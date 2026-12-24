#!/usr/bin/env node
// Simulador de iptables/ip6tables para las pruebas del firewall de egreso.
// Nunca toca el kernel: guarda cadenas y reglas en `${FAKE_IPTABLES_STATE}.<tabla>.json` y, tras cada orden,
// anota en FAKE_IPTABLES_LOG el veredicto de DOCKER-USER para paquetes de prueba que salen por el puente.
// Uso: node development-security-fake-iptables.mjs <iptables|ip6tables> <orden iptables...>
import { existsSync, readFileSync, writeFileSync, appendFileSync } from "node:fs";

const table = process.argv[2];
const args = process.argv.slice(3);
const BRIDGE = "br-ds-egress";
const BUILTIN_CHAINS = ["DOCKER-USER", "INPUT", "FORWARD"];
// Paquetes de prueba: el firewall debe descartarlos en todo momento (también mientras se reconstruye la cadena).
const PROBES = {
  "private-443": { dst: "10.0.0.5", dport: 443 },
  "public-smtp": { dst: "8.8.8.8", dport: 25 },
};

const statePath = `${process.env.FAKE_IPTABLES_STATE}.${table}.json`;
const logPath = process.env.FAKE_IPTABLES_LOG;

function fail(message, code = 2) {
  process.stderr.write(`${table} (simulado): ${message}\n`);
  process.exit(code);
}

function loadState() {
  if (!existsSync(statePath)) {
    return { chains: Object.fromEntries(BUILTIN_CHAINS.map((name) => [name, []])) };
  }
  return JSON.parse(readFileSync(statePath, "utf8"));
}

function ipToInt(ip) {
  return ip.split(".").reduce((acc, octet) => ((acc << 8) + Number(octet)) >>> 0, 0);
}

function inCidr(ip, cidr) {
  const [network, bits] = cidr.split("/");
  const mask = bits === undefined || Number(bits) === 0 ? 0 : (0xffffffff << (32 - Number(bits))) >>> 0;
  return ((ipToInt(ip) & mask) >>> 0) === ((ipToInt(network) & mask) >>> 0);
}

// Solo los criterios que usa el script; cualquier otro se rechaza para no simular de forma incompleta.
function parseSpec(tokens) {
  const rule = {};
  for (let index = 0; index < tokens.length; index += 1) {
    const token = tokens[index];
    const value = () => {
      index += 1;
      if (index >= tokens.length) fail(`falta valor para ${token}`);
      return tokens[index];
    };
    switch (token) {
      case "-i": rule.i = value(); break;
      case "-o": rule.o = value(); break;
      case "-d": rule.d = value(); break;
      case "-p": rule.p = value(); break;
      case "-m": {
        const module = value();
        if (!["multiport", "conntrack"].includes(module)) fail(`módulo no soportado: ${module}`);
        break;
      }
      case "--dports": rule.dports = value().split(",").map(Number); break;
      case "--ctorigdst": rule.ctoD = value(); break;
      case "--ctorigdstport": rule.ctoDport = Number(value()); break;
      case "-j": rule.j = value(); break;
      default: fail(`opción no soportada: ${token}`);
    }
  }
  if (rule.j === undefined) fail("falta -j");
  return rule;
}

function canonical(rule) {
  return JSON.stringify(Object.keys(rule).sort().map((key) => [key, rule[key]]));
}

function matches(rule, packet) {
  if (rule.i !== undefined && rule.i !== packet.iface) return false;
  if (rule.o !== undefined && rule.o !== packet.oface) return false;
  if (rule.d !== undefined && !inCidr(packet.dst, rule.d)) return false;
  if (rule.p !== undefined && rule.p !== packet.proto) return false;
  if (rule.dports !== undefined && !rule.dports.includes(packet.dport)) return false;
  if (rule.ctoD !== undefined && rule.ctoD !== packet.dst) return false;
  if (rule.ctoDport !== undefined && rule.ctoDport !== packet.dport) return false;
  return true;
}

// Devuelve DROP, ACCEPT o RETURN (fin de cadena o RETURN explícito).
function evaluate(chains, chainName, packet, depth = 0) {
  if (depth > 10) fail("cadenas anidadas demasiado profundas");
  for (const rule of chains[chainName]) {
    if (!matches(rule, packet)) continue;
    if (rule.j === "DROP" || rule.j === "ACCEPT") return rule.j;
    if (rule.j === "RETURN") return "RETURN";
    if (chains[rule.j] === undefined) fail(`objetivo desconocido: ${rule.j}`);
    const verdict = evaluate(chains, rule.j, packet, depth + 1);
    if (verdict === "DROP" || verdict === "ACCEPT") return verdict;
  }
  return "RETURN";
}

function verdicts(chains) {
  if (table !== "iptables") return undefined;
  return Object.fromEntries(
    Object.entries(PROBES).map(([name, probe]) => {
      const verdict = evaluate(chains, "DOCKER-USER", { iface: BRIDGE, proto: "tcp", ...probe });
      return [name, verdict === "RETURN" ? "pass" : verdict];
    }),
  );
}

const state = loadState();
const chains = state.chains;
const [operation, name, ...rest] = args;
let exitCode = 0;
let output = "";

function requireChain(chainName) {
  if (chains[chainName] === undefined) {
    process.stderr.write(`${table} (simulado): No chain/target/match by that name.\n`);
    process.exit(1);
  }
}

switch (operation) {
  case "-N":
    if (chains[name] !== undefined) {
      process.stderr.write(`${table} (simulado): Chain already exists.\n`);
      exitCode = 1;
    } else {
      chains[name] = [];
    }
    break;
  case "-F":
    requireChain(name);
    chains[name] = [];
    break;
  case "-X": {
    requireChain(name);
    const referenced = Object.values(chains).some((rules) => rules.some((rule) => rule.j === name));
    if (BUILTIN_CHAINS.includes(name) || chains[name].length > 0 || referenced) {
      process.stderr.write(`${table} (simulado): cadena en uso o no vacía: ${name}\n`);
      exitCode = 1;
    } else {
      delete chains[name];
    }
    break;
  }
  case "-S":
    requireChain(name);
    output = chains[name].map((rule) => `-A ${name} ${canonical(rule)}\n`).join("");
    break;
  case "-A":
    requireChain(name);
    chains[name].push(parseSpec(rest));
    break;
  case "-I": {
    requireChain(name);
    const hasPosition = /^\d+$/u.test(rest[0] ?? "");
    const position = hasPosition ? Number(rest[0]) : 1;
    const spec = hasPosition ? rest.slice(1) : rest;
    if (position < 1 || position > chains[name].length + 1) fail(`posición fuera de rango: ${position}`);
    chains[name].splice(position - 1, 0, parseSpec(spec));
    break;
  }
  case "-D":
  case "-C": {
    requireChain(name);
    const key = canonical(parseSpec(rest));
    const index = chains[name].findIndex((rule) => canonical(rule) === key);
    if (index === -1) {
      if (operation === "-D") {
        process.stderr.write(`${table} (simulado): Bad rule (does a matching rule exist in that chain?).\n`);
      }
      exitCode = 1;
    } else if (operation === "-D") {
      chains[name].splice(index, 1);
    }
    break;
  }
  default:
    fail(`orden no simulada: ${operation}`);
}

if (exitCode === 0 && operation !== "-S" && operation !== "-C") {
  writeFileSync(statePath, JSON.stringify(state));
}
if (exitCode === 0 && output !== "") process.stdout.write(output);
if (logPath !== undefined) {
  appendFileSync(logPath, `${JSON.stringify({ table, operation: args.join(" "), verdicts: verdicts(chains) })}\n`);
}
process.exit(exitCode);
