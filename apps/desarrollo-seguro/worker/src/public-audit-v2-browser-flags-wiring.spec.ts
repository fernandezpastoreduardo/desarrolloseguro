import { EventEmitter } from "node:events";
import { readFileSync } from "node:fs";
import { PassThrough } from "node:stream";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { RuntimeCoordinatorRunner } from "./runtime-coordinator-server.js";
import { startRuntimeCoordinator } from "./runtime-coordinator-entrypoint.js";

/**
 * LOTE5: una bandera de navegador declarada solo en el worker no llega al navegador. La lista sale del código
 * (`public-audit-v2-browser-config.ts`), no se escribe a mano: una bandera nueva sin cablear hace fallar estas pruebas.
 */
const { spawnMock } = vi.hoisted(() => ({ spawnMock: vi.fn() }));
vi.mock("node:child_process", () => ({ spawn: spawnMock }));

const FLAGS = [...readFileSync(new URL("./public-audit-v2-browser-config.ts", import.meta.url), "utf8")
  .matchAll(/environment\.(DS_PUBLIC_AUDIT_V2_[A-Z0-9_]+)/gu)].map((match) => match[1]!);

const COMPOSE = readFileSync(new URL("../../../../compose.production.yaml", import.meta.url), "utf8");

const ENVIRONMENT: NodeJS.ProcessEnv = {
  DS_RUNTIME_COORDINATOR_SOCKET: "/run/desarrollo-seguro/coordinator.sock",
  DS_RUNTIME_COORDINATOR_UID: "1101",
  DS_RUNTIME_COORDINATOR_GID: "1101",
  DS_RUNTIME_EXECUTOR_IMAGE: "development-security-executor:local",
  DS_RUNTIME_BROKER_IMAGE: "development-security-egress-broker:local",
  DS_RUNTIME_PRIVACY_BROWSER_IMAGE: "development-security-privacy-browser:local",
  DS_RUNTIME_PRIVACY_EGRESS_IMAGE: "development-security-privacy-egress:local",
};

function serviceBlock(name: string): string {
  const start = COMPOSE.indexOf(`\n  ${name}:\n`);
  if (start < 0) throw new Error(`servicio ausente: ${name}`);
  const rest = COMPOSE.slice(start + name.length + 5);
  const end = rest.search(/\n {2}\S/u);
  return end < 0 ? rest : rest.slice(0, end);
}

function declaration(block: string, flag: string): string | undefined {
  return new RegExp(`^ +${flag}: (.+)$`, "mu").exec(block)?.[1];
}

/** Docker falso: todo termina bien; las órdenes quedan anotadas. Lo que responda el navegador no importa aquí. */
let calls: string[][] = [];

beforeEach(() => {
  calls = [];
  spawnMock.mockReset();
  spawnMock.mockImplementation((_binary: string, rawArgs: string[]) => {
    const args = rawArgs[0] === "--host" ? rawArgs.slice(2) : rawArgs;
    calls.push([...args]);
    const child = Object.assign(new EventEmitter(), {
      stdin: new PassThrough(), stdout: new PassThrough(), stderr: new PassThrough(), kill: () => true,
    });
    child.stdin.resume();
    queueMicrotask(() => {
      child.stdout.end(args[0] === "logs" ? '{"event":"privacy_proxy_ready","port":3128}\n' : "\n");
      child.stderr.end();
      queueMicrotask(() => child.emit("close", 0, null));
    });
    return child;
  });
});

async function browserRunArguments(environment: NodeJS.ProcessEnv): Promise<string[]> {
  let runner: RuntimeCoordinatorRunner | undefined;
  const listen = vi.fn(async (_options: unknown, created: RuntimeCoordinatorRunner) => {
    runner = created;
    return { close: async () => undefined };
  });
  await startRuntimeCoordinator({ ...ENVIRONMENT, ...environment }, { listen: listen as never });
  const input = { protocolVersion: 1, requestId: "123e4567-e89b-42d3-a456-426614174000", targetUrl: "https://example.org/",
    budget: { timeoutMs: 120_000, maxRequests: 1000, maxReceivedBytes: 67_108_864 } } as never;
  await runner!.observePublicAuditV2Browser!(input, new AbortController().signal).catch(() => undefined);
  const run = calls.find((args) => args[0] === "run" && args.includes("--interactive"));
  if (!run) throw new Error("no se lanzó el navegador");
  return run;
}

describe("banderas de navegador V2: worker, coordinador y navegador", () => {
  it("la lista derivada del código incluye la de accesibilidad y la del localizador", () => {
    expect(FLAGS).toContain("DS_PUBLIC_AUDIT_V2_BROWSER_ACCESSIBILITY_ENABLED");
    expect(FLAGS).toContain("DS_PUBLIC_AUDIT_V2_CONSENT_LOCATOR_V2_ENABLED");
  });

  it.each(FLAGS)("%s está en el worker y en runtime-coordinator de compose con el mismo valor", (flag) => {
    const worker = declaration(serviceBlock("development-security-worker"), flag);
    expect(worker).toBeDefined();
    expect(declaration(serviceBlock("development-security-runtime-coordinator"), flag)).toBe(worker);
  });

  it("encendidas en el coordinador, todas llegan al contenedor del navegador", async () => {
    const args = await browserRunArguments(Object.fromEntries(FLAGS.map((flag) => [flag, "true"])));

    const forwarded = args.filter((_value, index) => args[index - 1] === "--env");
    expect(forwarded).toEqual(expect.arrayContaining(FLAGS.map((flag) => `${flag}=true`)));
  });

  it("apagadas, el contenedor del navegador no recibe ninguna", async () => {
    const args = await browserRunArguments({ DS_PUBLIC_AUDIT_V2_BROWSER_ENABLED: "true" });

    for (const flag of FLAGS.filter((name) => name !== "DS_PUBLIC_AUDIT_V2_BROWSER_ENABLED")) {
      expect(args.join(" ")).not.toContain(flag);
    }
  });
});
