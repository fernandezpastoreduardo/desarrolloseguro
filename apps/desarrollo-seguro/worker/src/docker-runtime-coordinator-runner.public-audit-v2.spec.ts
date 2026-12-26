import { EventEmitter } from "node:events";
import { PassThrough } from "node:stream";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  PUBLIC_AUDIT_V2_PRIVACY_EGRESS_PROXY_URL,
  runPublicAuditV2BrowserObservation,
  type PublicAuditV2BrowserObservationOptions,
} from "./docker-runtime-coordinator-runner.js";
import {
  parsePublicAuditV2BrowserRunInput,
  PublicAuditV2BrowserContractError,
  PublicAuditV2BrowserRunFailedError,
  serializePublicAuditV2BrowserRunFailure,
  type PublicAuditV2BrowserRunInput,
} from "./public-audit-v2-browser-run-contract.js";
import { PUBLIC_AUDIT_V2_BROWSER_RUN_OUTPUT_MAX_BYTES } from "./public-audit-v2-browser-run-contract.js";
import { notMeasuredPerformanceRows, runPublicAuditV2PerformanceRun } from "./public-audit-v2-performance-run.js";
import type { PublicAuditV2BrowserObservation } from "./public-audit-v2-browser-observation-types.js";
import { privacyBrowserArguments, PUBLIC_AUDIT_V2_BROWSER_ENTRYPOINT } from "./runtime-container-arguments.js";

const { spawnMock } = vi.hoisted(() => ({ spawnMock: vi.fn() }));
vi.mock("node:child_process", () => ({ spawn: spawnMock }));

const REQUEST_ID = "123e4567-e89b-42d3-a456-426614174000";
const TARGET_URL = "https://example.org/";
const BUDGET = { timeoutMs: 120_000, maxRequests: 1000, maxReceivedBytes: 67_108_864 };
const OPTIONS: PublicAuditV2BrowserObservationOptions = {
  dockerBinary: "docker",
  dockerSocketPath: "/var/run/docker.sock",
  brokerNetwork: "none",
  privacyBrowserImage: "privacy-browser:test",
  privacyEgressImage: "privacy-egress:test",
};

const observation: PublicAuditV2BrowserObservation = {
  status: "observed",
  failureCode: null,
  requestedHostname: "example.org",
  pageLoad: "complete", pendingRequestCount: 0, observedAt: "2026-12-16T10:00:00.000Z",
  cookies: [],
  webStorage: [],
  thirdPartyRequests: [],
  discardedEntries: 0, unreadEntries: 0,
};

const behavior = {
  browserOutput: undefined as string | undefined,
  browserStderr: "",
  browserExitCode: 0,
  browserSpawnError: false,
  proxyStatsLine: true,
  proxyBudgetExceeded: false,
  proxyRejectedConnections: 0,
  proxyReceivedBytes: 321,
  failRemove: new Set<string>(),
  failNetworkCreate: false,
  failNetworkRemove: false,
  proxyStopped: false,
};

let calls: string[][] = [];
let browserStdin = "";

function resetBehavior(): void {
  calls = [];
  browserStdin = "";
  Object.assign(behavior, {
    browserOutput: undefined,
    browserStderr: "",
    browserExitCode: 0,
    browserSpawnError: false,
    proxyStatsLine: true,
    proxyBudgetExceeded: false,
    proxyRejectedConnections: 0,
    proxyReceivedBytes: 321,
    failRemove: new Set<string>(),
    failNetworkCreate: false,
    failNetworkRemove: false,
    proxyStopped: false,
  });
}

class FakeDockerChild extends EventEmitter {
  readonly stdin = new PassThrough();
  readonly stdout = new PassThrough();
  readonly stderr = new PassThrough();
  kill(): boolean {
    return true;
  }
  finish(code: number | null, output = "", errorOutput = ""): void {
    if (output.length > 0) this.stdout.write(output);
    this.stdout.end();
    if (errorOutput.length > 0) this.stderr.write(errorOutput);
    this.stderr.end();
    queueMicrotask(() => this.emit("close", code, null));
  }
}

beforeEach(() => {
  resetBehavior();
  spawnMock.mockReset();
  spawnMock.mockImplementation((_binary: string, rawArgs: string[]) => {
    const args = rawArgs[0] === "--host" ? rawArgs.slice(2) : rawArgs;
    calls.push([...args]);
    const child = new FakeDockerChild();
    const name = nameOf(args);
    const isBrowser = name?.startsWith("development-security-privacy-browser-") === true;
    if (isBrowser && args[0] === "run") {
      child.stdin.on("data", (chunk) => {
        browserStdin += chunk.toString("utf8");
      });
      child.stdin.once("end", () => {
        if (behavior.browserSpawnError) {
          queueMicrotask(() => child.emit("error", new Error("spawn detail")));
          return;
        }
        child.finish(behavior.browserExitCode, behavior.browserOutput ?? `${JSON.stringify({ protocolVersion: 1, requestId: REQUEST_ID, observation })}\n`, behavior.browserStderr);
      });
      return child;
    }
    queueMicrotask(() => respond(args, child));
    return child;
  });
});

function nameOf(args: string[]): string | undefined {
  const index = args.indexOf("--name");
  return index >= 0 ? args[index + 1] : undefined;
}

function respond(args: string[], child: FakeDockerChild): void {
  if (args[0] === "network" && args[1] === "create") {
    child.finish(behavior.failNetworkCreate ? 1 : 0, "network\n", behavior.failNetworkCreate ? "Error response from daemon: boom\n" : "");
  } else if (args[0] === "run" && args.includes("--detach")) {
    child.finish(0, "proxy-id\n");
  } else if (args[0] === "logs") {
    const ready = '{"event":"privacy_proxy_ready","port":3128}\n';
    const stats = `{"event":"privacy_proxy_stats","openedConnections":4,"receivedBytes":${behavior.proxyReceivedBytes},"budgetExceeded":${behavior.proxyBudgetExceeded},"rejectedConnections":${behavior.proxyRejectedConnections}}\n`;
    child.finish(0, behavior.proxyStopped ? (behavior.proxyStatsLine ? stats : "") : ready);
  } else if (args[0] === "stop") {
    behavior.proxyStopped = true;
    child.finish(0, "proxy\n");
  } else if (args[0] === "rm" || (args[0] === "network" && args[1] === "rm")) {
    const target = args[args.length - 1] as string;
    const failing = behavior.failRemove.has(target) || (args[0] === "network" && behavior.failNetworkRemove);
    child.finish(failing ? 1 : 0, "", failing ? "Error response from daemon: resource is in use\n" : "");
  } else {
    child.finish(0, "\n");
  }
}

function input(): PublicAuditV2BrowserRunInput {
  return parsePublicAuditV2BrowserRunInput({ protocolVersion: 1, requestId: REQUEST_ID, targetUrl: TARGET_URL, budget: BUDGET });
}

function removals(): string[] {
  return calls.filter((args) => args[0] === "rm" || (args[0] === "network" && args[1] === "rm")).map((args) => args[args.length - 1] as string);
}

function browserRun(): string[] {
  const run = calls.find((args) => args[0] === "run" && args.includes("--interactive"));
  if (!run) throw new Error("browser run not issued");
  return run;
}

function performanceInput(): PublicAuditV2BrowserRunInput {
  return parsePublicAuditV2BrowserRunInput({ protocolVersion: 1, requestId: REQUEST_ID, targetUrl: TARGET_URL, budget: BUDGET, performance: true });
}

const JOB_ID = "0b6f2a4e-1c3d-4e5f-8a9b-0c1d2e3f4a5b";

function inputWithJob(): PublicAuditV2BrowserRunInput {
  return parsePublicAuditV2BrowserRunInput({ protocolVersion: 1, requestId: REQUEST_ID, jobId: JOB_ID, targetUrl: TARGET_URL, budget: BUDGET });
}

function inputWithAfterReject(): PublicAuditV2BrowserRunInput {
  return parsePublicAuditV2BrowserRunInput({ protocolVersion: 1, requestId: REQUEST_ID, targetUrl: TARGET_URL, budget: BUDGET, afterReject: true });
}

const capturedVisualEvidence = {
  url: TARGET_URL, capturedAt: "2026-12-16T10:00:00.000Z", equivalentLayer: false,
  images: [{ region: "bottom", jpegBase64: "/9j/AAAA" }, { region: "center", jpegBase64: "/9j/AAAA" }],
};
const observationWithVisualEvidence = {
  ...observation,
  consentStageCapture: {
    snapshot: { truncation: null, tcfApiPresent: false, scopes: [{ kind: "document", nodes: [] }] },
    controlNodes: [],
    noticeProbe: { status: "read", observedMs: 6000, firstVisibleMs: null, withoutScrolling: null, options: [], unclassifiedOverlay: false, cookieFirstSeen: [] },
    visualEvidence: capturedVisualEvidence,
  },
} as unknown as PublicAuditV2BrowserObservation;

describe("runPublicAuditV2BrowserObservation", () => {
  it("writes one request event with the requestId and the jobId of the request, and no URL or command", async () => {
    const write = vi.spyOn(process.stderr, "write").mockImplementation(() => true);
    try {
      await runPublicAuditV2BrowserObservation(OPTIONS, inputWithJob(), new AbortController().signal);
      const events = write.mock.calls
        .map((call) => String(call[0]))
        .filter((line) => line.includes("public_audit_v2_coordinator_request"));
      expect(events).toHaveLength(1);
      const event = JSON.parse(events[0]!) as Record<string, unknown>;
      expect(event).toMatchObject({
        type: "public_audit_v2_coordinator_request", requestId: REQUEST_ID, jobId: JOB_ID,
        exitCode: 0, parseCode: "ok", outcome: "observed",
      });
      expect(typeof event.networkSetupMs).toBe("number");
      expect(events[0]).not.toContain(TARGET_URL);
    } finally {
      write.mockRestore();
    }
  });

  it("returns the validated observation and tears down every resource on success", async () => {
    const result = await runPublicAuditV2BrowserObservation(OPTIONS, input(), new AbortController().signal);

    expect(result).toEqual(observation);
    const browserName = nameOf(browserRun()) as string;
    const proxyName = nameOf(calls.find((args) => args[0] === "run" && args.includes("--detach")) ?? []) as string;
    const networkName = calls.find((args) => args[0] === "network" && args[1] === "create")?.at(-1) as string;
    expect(networkName).toMatch(/^development-security-privacy-/u);
    expect(removals()).toEqual([browserName, proxyName, networkName]);
  });

  it("creates the network internal and attaches the proxy alias the coordinator fixes", async () => {
    await runPublicAuditV2BrowserObservation(OPTIONS, input(), new AbortController().signal);

    const create = calls.find((args) => args[0] === "network" && args[1] === "create") as string[];
    expect(create.slice(0, 3)).toEqual(["network", "create", "--internal"]);
    const connect = calls.find((args) => args[0] === "network" && args[1] === "connect") as string[];
    expect(connect.slice(0, 4)).toEqual(["network", "connect", "--alias", "privacy-egress"]);
    expect(PUBLIC_AUDIT_V2_PRIVACY_EGRESS_PROXY_URL).toBe("http://privacy-egress:3128");
  });

  it("launches the proxy with the same security arguments as V1", async () => {
    await runPublicAuditV2BrowserObservation(OPTIONS, input(), new AbortController().signal);

    const proxyRun = calls.find((args) => args[0] === "run" && args.includes("--detach")) as string[];
    const proxyName = nameOf(proxyRun);
    expect(proxyRun).toEqual([
      "run", "--detach",
      "--name", proxyName,
      "--network", "none",
      "--read-only",
      "--user", "1000:1000",
      "--cap-drop", "ALL",
      "--security-opt", "no-new-privileges",
      "--pids-limit", "64",
      "--memory", "128m",
      "--cpus", "0.25",
      "--tmpfs", "/tmp:rw,noexec,nosuid,size=16m,uid=1000,gid=1000",
      "--env", "DS_PRIVACY_MAX_RECEIVED_BYTES=67108864",
      "privacy-egress:test",
    ]);
  });

  it("runs the browser with V1 security arguments and only the command and the coordinator proxy differing", async () => {
    await runPublicAuditV2BrowserObservation(OPTIONS, input(), new AbortController().signal);

    const run = browserRun();
    const name = nameOf(run) as string;
    const networkName = run[run.indexOf("--network") + 1] as string;
    const v1 = privacyBrowserArguments(name, networkName, "privacy-browser:test");
    expect(run.slice(0, v1.length - 1)).toEqual(v1.slice(0, -1));
    expect(run.slice(v1.length - 1)).toEqual([
      "--env", "DS_PRIVACY_PROXY_URL=http://privacy-egress:3128",
      "--entrypoint", "node",
      "privacy-browser:test",
      PUBLIC_AUDIT_V2_BROWSER_ENTRYPOINT,
    ]);
    expect(PUBLIC_AUDIT_V2_BROWSER_ENTRYPOINT).toBe("apps/desarrollo-seguro/worker/dist/public-audit-v2-browser-executor-entrypoint.js");
  });

  it("sends the four-key input contract on stdin and never a proxy from the worker", async () => {
    await runPublicAuditV2BrowserObservation(OPTIONS, input(), new AbortController().signal);

    expect(Object.keys(JSON.parse(browserStdin) as object).sort()).toEqual(["budget", "protocolVersion", "requestId", "targetUrl"]);
    expect(browserStdin).not.toContain("proxyUrl");
  });

  it("rejects an observation whose hostname does not match the requested target and still removes resources", async () => {
    behavior.browserOutput = `${JSON.stringify({ protocolVersion: 1, requestId: REQUEST_ID, observation: { ...observation, requestedHostname: "other.example" } })}\n`;

    const error = await runPublicAuditV2BrowserObservation(OPTIONS, input(), new AbortController().signal).catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(PublicAuditV2BrowserContractError);
    expect((error as PublicAuditV2BrowserContractError).direction).toBe("output");
    expect((error as PublicAuditV2BrowserContractError).issues).toEqual(["output_hostname_mismatch"]);
    expect(removals()).toHaveLength(3);
  });

  it("rejects an output above the V2 maximum with output_too_large", async () => {
    behavior.browserOutput = "x".repeat(PUBLIC_AUDIT_V2_BROWSER_RUN_OUTPUT_MAX_BYTES + 1);

    const error = await runPublicAuditV2BrowserObservation(OPTIONS, input(), new AbortController().signal).catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(PublicAuditV2BrowserContractError);
    expect((error as PublicAuditV2BrowserContractError).issues).toEqual(["output_too_large"]);
    expect(removals()).toHaveLength(3);
  });

  it("rejects a response with a request id from another run", async () => {
    behavior.browserOutput = `${JSON.stringify({ protocolVersion: 1, requestId: "123e4567-e89b-42d3-a456-426614174999", observation })}\n`;

    const error = await runPublicAuditV2BrowserObservation(OPTIONS, input(), new AbortController().signal).catch((caught: unknown) => caught);

    expect((error as PublicAuditV2BrowserContractError).issues).toEqual(["output_request_id_mismatch"]);
  });

  it("rejects non-JSON or empty browser output without accepting it as an observation", async () => {
    behavior.browserOutput = "not json\n";
    const invalid = await runPublicAuditV2BrowserObservation(OPTIONS, input(), new AbortController().signal).catch((caught: unknown) => caught);
    expect((invalid as PublicAuditV2BrowserContractError).issues).toEqual(["json_invalid"]);

    resetBehavior();
    spawnMock.mockClear();
    behavior.browserOutput = "";
    const empty = await runPublicAuditV2BrowserObservation(OPTIONS, input(), new AbortController().signal).catch((caught: unknown) => caught);
    expect((empty as PublicAuditV2BrowserRunFailedError).codes).toEqual(["browser_run_failed"]);
  });

  it("surfaces an entrypoint failure line as a closed run failure", async () => {
    behavior.browserOutput = serializePublicAuditV2BrowserRunFailure(["budget_unsupported"]);

    const error = await runPublicAuditV2BrowserObservation(OPTIONS, input(), new AbortController().signal).catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(PublicAuditV2BrowserRunFailedError);
    expect((error as PublicAuditV2BrowserRunFailedError).codes).toEqual(["budget_unsupported"]);
    expect(removals()).toHaveLength(3);
  });

  it("fails when the proxy reports a budget overrun and removes resources", async () => {
    behavior.proxyBudgetExceeded = true;

    const error = await runPublicAuditV2BrowserObservation(OPTIONS, input(), new AbortController().signal).catch((caught: unknown) => caught);

    expect((error as PublicAuditV2BrowserRunFailedError).codes).toEqual(["proxy_budget_exceeded"]);
    expect(removals()).toHaveLength(3);
  });

  // Regla: sin estadísticas del proxy, lo que el navegador observó no se tira; nada que dependa de ellas se da por bueno.
  it("keeps the observation, marked as not egress verified, when the proxy statistics are unavailable", async () => {
    behavior.proxyStatsLine = false;

    const result = await runPublicAuditV2BrowserObservation(OPTIONS, input(), new AbortController().signal);

    expect(result).toEqual({ ...observation, pageLoad: "incomplete", egressUnverified: true });
    expect(removals()).toHaveLength(3);
  });

  // Una conexión rechazada es una parte de la carga que no llegó: tampoco entonces se afirma ninguna ausencia.
  it("marks the observation as not egress verified when the proxy rejected connections", async () => {
    behavior.proxyRejectedConnections = 48;

    const result = await runPublicAuditV2BrowserObservation(OPTIONS, input(), new AbortController().signal);

    expect(result).toEqual({ ...observation, pageLoad: "incomplete", egressUnverified: true, egressRejected: true });
    expect(removals()).toHaveLength(3);
  });

  it("still reports the browser failure when the proxy statistics are also unavailable", async () => {
    behavior.proxyStatsLine = false;
    behavior.browserOutput = serializePublicAuditV2BrowserRunFailure(["budget_unsupported"]);

    const error = await runPublicAuditV2BrowserObservation(OPTIONS, input(), new AbortController().signal).catch((caught: unknown) => caught);

    expect((error as PublicAuditV2BrowserRunFailedError).codes).toEqual(["budget_unsupported"]);
  });

  it("does not accept performance rows without the proxy statistics", async () => {
    behavior.proxyStatsLine = false;

    const error = await runPublicAuditV2BrowserObservation(OPTIONS, performanceInput(), new AbortController().signal)
      .catch((caught: unknown) => caught);

    expect((error as PublicAuditV2BrowserRunFailedError).codes).toEqual(["proxy_stats_unavailable"]);
    expect(removals()).toHaveLength(3);
  });

  it("maps a browser spawn failure to browser_run_failed and removes every resource", async () => {
    behavior.browserSpawnError = true;

    const error = await runPublicAuditV2BrowserObservation(OPTIONS, input(), new AbortController().signal).catch((caught: unknown) => caught);

    expect((error as PublicAuditV2BrowserRunFailedError).codes).toEqual(["browser_run_failed"]);
    expect(removals()).toHaveLength(3);
  });

  it("removes the network and proxy after a failed network creation attempt", async () => {
    behavior.failNetworkCreate = true;

    const error = await runPublicAuditV2BrowserObservation(OPTIONS, input(), new AbortController().signal).catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(Error);
    expect(calls.some((args) => args[0] === "run")).toBe(false);
    expect(removals()).toEqual([expect.stringMatching(/^development-security-privacy-/u)]);
  });

  it("reports cleanup failure when the operation itself succeeded", async () => {
    behavior.failNetworkRemove = true;
    // runPublicAuditV2BrowserObservation no admite inyeccion de diagnostico (escribe a process.stderr fijo):
    // el espia de stderr se limita a este test y se restaura siempre.
    const stderrWrite = vi.spyOn(process.stderr, "write").mockReturnValue(true);
    try {
      const error = await runPublicAuditV2BrowserObservation(OPTIONS, input(), new AbortController().signal).catch((caught: unknown) => caught);

      expect(error).toBeInstanceOf(PublicAuditV2BrowserRunFailedError);
      expect((error as PublicAuditV2BrowserRunFailedError).codes).toEqual(["cleanup_failed"]);
      // Browser and proxy are removed once; the network removal is retried DOCKER_CLEANUP_ATTEMPTS (3) times.
      expect(removals()).toHaveLength(5);
    } finally {
      stderrWrite.mockRestore();
    }
  }, 20_000);

  it("does not start any container when the signal is already aborted", async () => {
    const controller = new AbortController();
    controller.abort();

    await expect(runPublicAuditV2BrowserObservation(OPTIONS, input(), controller.signal)).rejects.toThrow("request_aborted");
    expect(calls).toEqual([]);
  });

  it("paso 2a: an afterReject request returns the observation that carries the block", async () => {
    const afterReject = {
      status: "applied" as const, observedAt: "2026-12-16T10:00:09.000Z", cookies: [], webStorage: [],
      thirdPartyRequests: [], pageLoad: "complete" as const, pendingRequestCount: 0,
    };
    behavior.browserOutput = `${JSON.stringify({ protocolVersion: 1, requestId: REQUEST_ID, observation: { ...observation, afterReject } })}\n`;

    const result = await runPublicAuditV2BrowserObservation(OPTIONS, inputWithAfterReject(), new AbortController().signal);

    expect(result).toMatchObject({ afterReject });
    expect(removals()).toHaveLength(3);
  });

  it("performance run: returns the two validated rows and tears down every resource", async () => {
    const rows = notMeasuredPerformanceRows(
      { mobile: "3f0c9a52-1d7e-4b8a-9c3e-2a6f5d4b1e10", desktop: "8d1e2f3a-4b5c-4d6e-8f70-123456789abc" },
      "2026-12-16T10:00:00.000Z",
    );
    behavior.browserOutput = `${JSON.stringify({ protocolVersion: 1, requestId: REQUEST_ID, performanceMeasurements: rows })}\n`;

    const result = await runPublicAuditV2BrowserObservation(OPTIONS, performanceInput(), new AbortController().signal);

    expect(result).toEqual(rows);
    expect(removals()).toHaveLength(3);
  });

  it("performance run: an observation in place of the rows fails closed with a contract code", async () => {
    behavior.browserOutput = `${JSON.stringify({ protocolVersion: 1, requestId: REQUEST_ID, observation })}\n`;

    const error = await runPublicAuditV2BrowserObservation(OPTIONS, performanceInput(), new AbortController().signal).catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(PublicAuditV2BrowserContractError);
    expect((error as PublicAuditV2BrowserContractError).issues).toEqual(["output_shape_invalid"]);
    expect(removals()).toHaveLength(3);
  });

  it("paso 2a: an afterReject request whose output lacks the block fails with its closed code and removes resources", async () => {
    const error = await runPublicAuditV2BrowserObservation(OPTIONS, inputWithAfterReject(), new AbortController().signal).catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(PublicAuditV2BrowserContractError);
    expect((error as PublicAuditV2BrowserContractError).issues).toEqual(["observation_after_reject_missing"]);
    expect(removals()).toHaveLength(3);
  });
});

describe("runPublicAuditV2BrowserObservation: progreso en curso (E-2)", () => {
  const progressLine = (requestId: string, stage: string, code: string) =>
    `${JSON.stringify({ protocolVersion: 1, requestId, progress: { stage, code } })}\n`;

  it("forwards the phase lines in order and returns only the final observation", async () => {
    behavior.browserOutput = progressLine(REQUEST_ID, "capture", "completed")
      + progressLine(REQUEST_ID, "consent", "started")
      + `${JSON.stringify({ protocolVersion: 1, requestId: REQUEST_ID, observation })}\n`;
    const phases: unknown[] = [];

    const result = await runPublicAuditV2BrowserObservation(OPTIONS, input(), new AbortController().signal, (event) => phases.push(event));

    expect(phases).toEqual([{ stage: "capture", code: "completed" }, { stage: "consent", code: "started" }]);
    expect(result).toEqual(observation);
    expect(removals()).toHaveLength(3);
  });

  it("fails closed with browser_run_failed when a phase line belongs to another run, and removes every resource", async () => {
    behavior.browserOutput = progressLine("123e4567-e89b-42d3-a456-426614174999", "capture", "completed")
      + `${JSON.stringify({ protocolVersion: 1, requestId: REQUEST_ID, observation })}\n`;
    const onPhase = vi.fn();

    const error = await runPublicAuditV2BrowserObservation(OPTIONS, input(), new AbortController().signal, onPhase).catch((caught: unknown) => caught);

    expect(onPhase).not.toHaveBeenCalled();
    expect(error).toBeInstanceOf(PublicAuditV2BrowserRunFailedError);
    expect(removals()).toHaveLength(3);
  });
});

/* PERFLOG: en la pila real el ejecutor corre en un contenedor y su stderr solo llega al registro si el coordinador lo reenvía. */
describe("rendimiento: diagnóstico por perfil en el registro del coordinador", () => {
  const performanceWithJob = (): PublicAuditV2BrowserRunInput => parsePublicAuditV2BrowserRunInput({
    protocolVersion: 1, requestId: REQUEST_ID, jobId: JOB_ID, targetUrl: TARGET_URL, budget: BUDGET, performance: true,
  });
  const performanceOutput = (): string => `${JSON.stringify({
    protocolVersion: 1,
    requestId: REQUEST_ID,
    performanceMeasurements: notMeasuredPerformanceRows(
      { mobile: "3f0c9a52-1d7e-4b8a-9c3e-2a6f5d4b1e10", desktop: "8d1e2f3a-4b5c-4d6e-8f70-123456789abc" },
      "2026-12-19T10:00:00.000Z",
    ),
  })}\n`;

  /** Lo que el ejecutor real escribe en su stderr cuando Chromium no arranca. */
  async function executorStderr(): Promise<string> {
    const write = vi.spyOn(process.stderr, "write").mockImplementation(() => true);
    try {
      await runPublicAuditV2PerformanceRun({
        targetUrl: TARGET_URL,
        proxyUrl: "http://10.0.0.5:3128",
        launcher: (async () => { throw new Error(`launch ${TARGET_URL}`); }) as never,
      });
      return write.mock.calls.map((call) => String(call[0])).join("");
    } finally {
      write.mockRestore();
    }
  }

  async function profileLinesOf(input: PublicAuditV2BrowserRunInput): Promise<{ lines: Record<string, unknown>[]; all: string }> {
    const write = vi.spyOn(process.stderr, "write").mockImplementation(() => true);
    try {
      await runPublicAuditV2BrowserObservation(OPTIONS, input, new AbortController().signal).catch(() => undefined);
      const written = write.mock.calls.map((call) => String(call[0]));
      return {
        lines: written.filter((line) => line.includes("public_audit_v2_performance_profile"))
          .map((line) => JSON.parse(line) as Record<string, unknown>),
        all: written.join(""),
      };
    } finally {
      write.mockRestore();
    }
  }

  it("reenvía las líneas del ejecutor con la identidad de la petición y descarta el resto de su stderr", async () => {
    behavior.browserStderr = `Error en ${TARGET_URL}\n{"type":"public_audit_v2_performance_profile","url":"${TARGET_URL}"}\n${await executorStderr()}`;
    behavior.browserOutput = performanceOutput();

    const { lines, all } = await profileLinesOf(performanceWithJob());

    expect(lines).toEqual(["mobile", "desktop"].map((profile) => expect.objectContaining({
      profile, code: "run_failed", errorClass: "other", limitMs: 65_000, requestId: REQUEST_ID, jobId: JOB_ID,
    })));
    expect(all).not.toContain("example.org");
  });

  it("si la ejecución entera falla en el coordinador, escribe una línea por perfil con la causa, el tiempo y el límite", async () => {
    behavior.browserOutput = performanceOutput();
    behavior.proxyBudgetExceeded = true;

    const { lines, all } = await profileLinesOf(performanceWithJob());

    expect(lines).toEqual(["mobile", "desktop"].map((profile) => ({
      type: "public_audit_v2_performance_profile", profile, code: "run_failed", failureCode: "proxy_budget_exceeded",
      errorClass: null, budgetDimension: null, elapsedMs: expect.any(Number), limitMs: 245_000,
      requestId: REQUEST_ID, jobId: JOB_ID,
    })));
    expect(all).not.toContain("example.org");
  });

  it("una observación sin rendimiento que falla no escribe líneas de perfil", async () => {
    behavior.proxyBudgetExceeded = true;

    const { lines } = await profileLinesOf(input());

    expect(lines).toEqual([]);
  });
});

describe("runPublicAuditV2BrowserObservation: evidencia visual", () => {
  it("accepts the images of a load when the request asked for them", async () => {
    behavior.browserOutput = `${JSON.stringify({ protocolVersion: 1, requestId: REQUEST_ID, observation: observationWithVisualEvidence })}\n`;
    const request = parsePublicAuditV2BrowserRunInput({
      protocolVersion: 1, requestId: REQUEST_ID, targetUrl: TARGET_URL, budget: BUDGET, consentStage: true, visualEvidence: true,
    });

    await expect(runPublicAuditV2BrowserObservation(OPTIONS, request, new AbortController().signal))
      .resolves.toEqual(observationWithVisualEvidence);
  });
});
