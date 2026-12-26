// Qué banderas lee cada proceso y si le llegan. Reglas: agentic-guidelines/desarrollo-seguro/predeploy-compose-stack.md
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const FLAG = /\bDS_[A-Z0-9_]*_ENABLED\b/gu;
const IS_FLAG = /^DS_[A-Z0-9_]*_ENABLED$/u;
const RESOLVER = /^export function (\w+)\([^]*?^\}/gmu;
const IMPORT = /^\s*(?:import|export)\s+(?!type\b)[^;'"]*?from\s+["'](\.[^"']+)["']|import\(\s*["'](\.[^"']+)["']\s*\)/gmu;
const COMMENT = /\/\*[^]*?\*\/|^\s*\/\/.*$/gmu;

const SERVICES = {
  "development-security-api": "api/src/main.ts",
  "development-security-runtime-coordinator": "worker/src/runtime-coordinator-entrypoint.ts",
  "development-security-worker": "worker/src/worker-entrypoint.ts",
  "development-security-processor-auditor": "worker/src/processor-auditor-entrypoint.ts",
};
export const CHILDREN = {
  "privacy-browser": "worker/src/privacy-browser-executor-entrypoint.ts",
  "privacy-egress": "worker/src/privacy-egress-proxy-entrypoint.ts",
  "egress-broker": "worker/src/transport-v1-egress-broker-child.ts",
  executor: "worker/src/transport-v1-executor-child.ts",
};
const COORDINATOR = "development-security-runtime-coordinator";

function reachableSources(entrypoint) {
  const pending = [resolve(entrypoint)];
  const sources = new Map();
  while (pending.length > 0) {
    const file = pending.pop();
    if (sources.has(file)) continue;
    const text = readFileSync(file, "utf8").replace(COMMENT, "");
    sources.set(file, text);
    for (const match of text.matchAll(IMPORT)) {
      const target = join(dirname(file), (match[1] ?? match[2]).replace(/\.js$/u, ".ts"));
      const found = [target, `${target}x`].find((candidate) => existsSync(candidate));
      if (found) pending.push(found);
    }
  }
  return sources;
}

/** Banderas leídas desde un punto de entrada: llamadas a sus lectores y lecturas directas. */
export function flagsReadFrom(entrypoint) {
  const sources = reachableSources(entrypoint);
  const resolvers = new Map();
  const bodies = [];
  for (const text of sources.values()) {
    const rest = text.replace(RESOLVER, (body, name) => {
      const flags = body.match(FLAG);
      if (!flags) return body;
      resolvers.set(name, new Set(flags));
      return "";
    });
    bodies.push(rest);
  }
  const read = new Set();
  for (const text of bodies) {
    for (const flag of text.match(FLAG) ?? []) read.add(flag);
    for (const [name, flags] of resolvers) {
      if (new RegExp(`\\b${name}\\b\\s*\\(`, "u").test(text)) flags.forEach((flag) => read.add(flag));
    }
  }
  return read;
}

function excused(exceptions, service, flag) {
  return exceptions.some((entry) => entry.service === service && entry.flag === flag && entry.reason);
}

export function staticProblems({ required, childRequired, environments, exceptions }) {
  const problems = [];
  const check = (consumer, flags, declaring) => {
    for (const flag of [...flags].sort()) {
      if (flag in (environments[declaring] ?? {}) || excused(exceptions, consumer, flag)) continue;
      problems.push({ service: consumer, flag, problem: `no declarada en ${declaring}` });
    }
  };
  for (const [service, flags] of Object.entries(required)) check(service, flags, service);
  const coordinator = Object.keys(environments).find((name) => name.endsWith("coordinator"));
  for (const [child, flags] of Object.entries(childRequired)) check(child, flags, coordinator);
  return problems;
}

export function serviceProblems(declared, running) {
  const problems = [];
  for (const [service, environment] of Object.entries(running)) {
    for (const [flag, value] of Object.entries(declared[service] ?? {})) {
      if (!IS_FLAG.test(flag) || environment[flag] === value) continue;
      problems.push({ service, flag, problem: `compose=${value} contenedor=${environment[flag] ?? "ausente"}` });
    }
  }
  return problems;
}

export function childProblems({ coordinator, childRequired, children }) {
  const problems = new Map();
  for (const { kind, environment } of children) {
    for (const flag of childRequired[kind] ?? []) {
      if (coordinator[flag] !== "true" || environment[flag] === "true") continue;
      problems.set(`${kind}:${flag}`, { service: kind, flag, problem: "encendida en el coordinador y no recibida" });
    }
  }
  return [...problems.values()];
}

function main([mode, tree, renderedPath, observedPath]) {
  const root = join(tree, "apps/desarrollo-seguro");
  const rendered = JSON.parse(readFileSync(renderedPath, "utf8"));
  const environments = Object.fromEntries(Object.entries(rendered.services).map(([name, service]) => [name, service.environment ?? {}]));
  const read = (entrypoints) => Object.fromEntries(Object.entries(entrypoints).map(([name, path]) => [name, flagsReadFrom(join(root, path))]));
  const childRequired = read(CHILDREN);
  let problems;
  if (mode === "static") {
    const exceptions = JSON.parse(readFileSync(new URL("./flag-exceptions.json", import.meta.url), "utf8"));
    const required = read(SERVICES);
    problems = staticProblems({ required, childRequired, environments, exceptions });
    for (const { service, flag, reason } of exceptions) {
      if (required[service]?.has(flag) && !(flag in environments[service])) process.stdout.write(`EXCEPCION ${service} ${flag}: ${reason}\n`);
    }
    for (const [name, flags] of Object.entries({ ...required, ...childRequired })) {
      process.stdout.write(`lee ${name}: ${[...flags].sort().map((flag) => `${flag}=${environments[name]?.[flag] ?? "-"}`).join(" ") || "ninguna"}\n`);
    }
  } else if (mode === "runtime") {
    const observed = readFileSync(observedPath, "utf8").split("\n").filter(Boolean).map((line) => JSON.parse(line));
    const services = Object.fromEntries(observed.filter((item) => item.service).map((item) => [item.service, item.environment]));
    const children = observed.filter((item) => item.kind);
    if (Object.keys(services).length === 0 || !children.some((item) => item.kind === "privacy-browser")) {
      throw new Error("flag_reach_observation_incomplete");
    }
    process.stdout.write(`observados servicios=${Object.keys(services).length} efimeros=${children.map((item) => item.kind).join(",")}\n`);
    problems = [
      ...serviceProblems(environments, services),
      ...childProblems({ coordinator: services[COORDINATOR] ?? {}, childRequired, children }),
    ];
  } else {
    throw new Error("usage: flag-reach.mjs static|runtime <tree> <compose.json> [observed.jsonl]");
  }
  for (const { service, flag, problem } of problems) process.stdout.write(`FALLO ${service} ${flag}: ${problem}\n`);
  process.stdout.write(`flag_reach ${mode} problemas=${problems.length}\n`);
  if (problems.length > 0) process.exitCode = 1;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main(process.argv.slice(2));
