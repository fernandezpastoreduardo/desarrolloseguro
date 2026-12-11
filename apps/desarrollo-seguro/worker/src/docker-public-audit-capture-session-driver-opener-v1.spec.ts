import { describe, expect, it, vi } from "vitest";
import { createPublicAuditCaptureBridgeByteBudgetV1 } from "./public-audit-capture-bridge-frame-v1.js";
import {
  openDockerPublicAuditCaptureSessionDriverV1,
  type DockerPublicAuditCaptureSessionDriverConfigurationV1,
} from "./docker-public-audit-capture-session-driver-opener-v1.js";
import type { PublicAuditCaptureDuplexProcessOptionsV1, PublicAuditCaptureDuplexProcessV1 } from "./public-audit-capture-duplex-process-v1.js";
import type { PublicAuditCaptureSessionDriverV1 } from "./public-audit-capture-session-runner-v1.js";

const RUN_ID = "123e4567-e89b-42d3-a456-426614174210";
const ANALYSIS_ID = "123e4567-e89b-42d3-a456-426614174211";
const REQUEST_ID = "123e4567-e89b-42d3-a456-426614174212";
const HOSTNAME = "scan-fixture.example.net";
const TARGET_URL = `https://${HOSTNAME}/privacy`;
const IMAGE = `desarrolloseguro-browser@sha256:${"a".repeat(64)}`;
const PROXY_IMAGE = `desarrolloseguro-proxy@sha256:${"b".repeat(64)}`;
const IMAGE_ID = `sha256:${"c".repeat(64)}`;
const PROXY_IMAGE_ID = `sha256:${"d".repeat(64)}`;

const CONFIGURATION: DockerPublicAuditCaptureSessionDriverConfigurationV1 = {
  dockerBinary: "/usr/bin/docker",
  dockerSocketPath: "/var/run/docker.sock",
  egressNetwork: "development-security-egress",
  captureImage: IMAGE,
  proxyImage: PROXY_IMAGE,
};

describe("openDockerPublicAuditCaptureSessionDriverV1", () => {
  it("creates isolated network, dual-homed proxy, and internal-only browser in order", async () => {
    const calls: string[][] = [];
    let proxyStopped = false;
    const runDocker = vi.fn(async (_binary: string, args: string[]) => {
      calls.push(args);
      if (args[0] === "image") return args.at(-1) === IMAGE ? `${IMAGE_ID}\n` : `${PROXY_IMAGE_ID}\n`;
      if (args[0] === "stop") proxyStopped = true;
      if (args[0] === "logs" && proxyStopped) {
        return '{"event":"privacy_proxy_stats","openedConnections":1,"receivedBytes":200,"budgetExceeded":false}\n';
      }
      if (args[0] === "logs") return '{"event":"privacy_proxy_ready","port":3128}\n';
      return "";
    });
    const budget = createPublicAuditCaptureBridgeByteBudgetV1();
    const rawDuplex = makeDuplex();
    let duplexOptions: PublicAuditCaptureDuplexProcessOptionsV1 | undefined;
    let meteredDuplex: PublicAuditCaptureDuplexProcessV1 | undefined;
    const openDuplex = vi.fn(async (options: PublicAuditCaptureDuplexProcessOptionsV1) => {
      duplexOptions = options;
      options.onOutputBytes?.(100);
      return rawDuplex;
    });
    const driver = makeDriver();
    const openDriver = vi.fn(async (input: { request: unknown; duplex: PublicAuditCaptureDuplexProcessV1 }) => {
      meteredDuplex = input.duplex;
      await input.duplex.sendLine(JSON.stringify({ kind: "capture" }));
      return { ...driver, close: async () => { driver.close(); await input.duplex.close(); } };
    });

    const opened = await openDockerPublicAuditCaptureSessionDriverV1({
      configuration: CONFIGURATION,
      runDocker,
      analysisId: ANALYSIS_ID,
      runId: RUN_ID,
      requestId: REQUEST_ID,
      branch: "reject" as const,
      maxAttempts: 300,
      hostname: HOSTNAME,
      targetUrl: TARGET_URL,
      deadlineAt: Date.now() + 10_000,
      signal: new AbortController().signal,
      captureBudget: budget,
      createDnsControl: fakeDnsControlFactory as never,
      openDuplex,
      openDriver: openDriver as never,
    });

    const network = calls.find((args) => args[0] === "network" && args[1] === "create");
    const proxy = calls.find((args) => args[0] === "run" && args.includes(PROXY_IMAGE_ID));
    const attachProxy = calls.find((args) => args[0] === "network" && args[1] === "connect");
    expect(network).toEqual([
      "network", "create", "--internal",
      "--label", `io.desarrolloseguro.runId=${RUN_ID}`,
      "--label", `io.desarrolloseguro.analysisId=${ANALYSIS_ID}`,
      "--label", "io.desarrolloseguro.role=public-audit-capture-network",
      `development-security-public-${RUN_ID}`,
    ]);
    expect(proxy).toContain("--network");
    expect(proxy).toContain("development-security-egress");
    expect(proxy).toContain(`DS_PRIVACY_MAX_RECEIVED_BYTES=${8 * 1024 * 1024}`);
    expect(proxy).not.toContain("--publish");
    expect(attachProxy).toEqual([
      "network", "connect", "--alias", "public-capture-proxy",
      `development-security-public-${RUN_ID}`, `development-security-public-proxy-${RUN_ID}`,
    ]);

    const browserArgs = duplexOptions?.args ?? [];
    expect(browserArgs).toContain(`development-security-public-capture-${RUN_ID}`);
    expect(browserArgs).toContain(`development-security-public-${RUN_ID}`);
    expect(browserArgs).toContain(`DS_PUBLIC_AUDIT_PROXY_URL=${"http://public-capture-proxy:3128"}`);
    expect(browserArgs).toContain(IMAGE_ID);
    expect(browserArgs.at(-1)).toBe(
      "apps/desarrollo-seguro/worker/dist/public-audit-capture-session-executor-entrypoint.js",
    );
    expect(browserArgs).toContain("--read-only");
    expect(browserArgs).toContain("--cap-drop");
    expect(browserArgs).toContain("ALL");
    expect(browserArgs).not.toContain("--mount");
    expect(browserArgs).not.toContain("--volume");
    expect(browserArgs).not.toContain("--publish");
    expect(browserArgs).not.toContain("--privileged");
    expect(browserArgs).not.toContain("host");
    expect(duplexOptions?.maxTotalOutputBytes).toBe(8 * 1024 * 1024);
    expect(budget.bytesUsed).toBeGreaterThan(100);
    expect(openDriver).toHaveBeenCalledWith(expect.objectContaining({
      request: { protocolVersion: 1, requestId: REQUEST_ID, hostname: HOSTNAME, targetUrl: TARGET_URL },
      signal: expect.any(AbortSignal),
    }));
    expect(meteredDuplex).toBeDefined();

    await opened.close();
    await opened.close();

    expect(driver.close).toHaveBeenCalledOnce();
    expect(rawDuplex.close).toHaveBeenCalledOnce();
    expect(rawDuplex.terminate).not.toHaveBeenCalled();
    expect(calls.slice(-5).map((args) => args.slice(0, 2))).toEqual([
      ["rm", "--force"],
      ["stop", "--time"],
      ["logs", "--tail"],
      ["rm", "--force"],
      ["network", "rm"],
    ]);
    expect(budget.bytesUsed).toBeGreaterThan(300);
  });

  it("acknowledges each DNS checkpoint and exports facts between browser and proxy cleanup", async () => {
    const events: string[] = [];
    const contexts: Array<[string, string]> = [];
    const facts = {
      protocolVersion: 1 as const, kind: "dns_facts" as const, analysisId: ANALYSIS_ID, runId: RUN_ID,
      requestId: REQUEST_ID, branch: "accept_withdraw" as const, status: "complete" as const,
      causeCode: null, attemptsConsumed: 4, observations: [],
    };
    const dnsControl = {
      setContext: vi.fn(async (phase: string, checkpoint: string) => {
        contexts.push([phase, checkpoint]);
        events.push(`context:${phase}:${checkpoint}`);
      }),
      readFacts: vi.fn(async () => { events.push("dns:read"); return facts; }),
    };
    let proxyStopped = false;
    const runDocker = vi.fn(async (_binary: string, args: string[]) => {
      if (args[0] === "image") return args.at(-1) === IMAGE ? `${IMAGE_ID}\n` : `${PROXY_IMAGE_ID}\n`;
      if (args[0] === "rm" && args[2]?.includes("capture-")) events.push("browser:remove");
      if (args[0] === "stop") { proxyStopped = true; events.push("proxy:stop"); }
      if (args[0] === "logs" && proxyStopped) {
        return '{"event":"privacy_proxy_stats","openedConnections":1,"receivedBytes":4,"budgetExceeded":false}\n';
      }
      if (args[0] === "logs") return '{"event":"privacy_proxy_ready","port":3128}\n';
      return "";
    });
    const driver = makeDriver();
    driver.close = vi.fn(async () => { events.push("browser:close"); });
    driver.reloadAfterAccept = vi.fn(async () => ({} as never));
    driver.reloadAfterWithdrawal = vi.fn(async () => ({} as never));
    const opened = await openDockerPublicAuditCaptureSessionDriverV1({
      configuration: CONFIGURATION,
      runDocker,
      analysisId: ANALYSIS_ID,
      runId: RUN_ID,
      requestId: REQUEST_ID,
      branch: "accept_withdraw",
      maxAttempts: 3,
      hostname: HOSTNAME,
      targetUrl: TARGET_URL,
      deadlineAt: Date.now() + 10_000,
      signal: new AbortController().signal,
      captureBudget: createPublicAuditCaptureBridgeByteBudgetV1(),
      openDuplex: vi.fn(async () => { events.push("browser:create"); return makeDuplex(); }),
      openDriver: vi.fn().mockResolvedValue(driver) as never,
      createDnsControl: vi.fn(() => dnsControl) as never,
    });
    await opened.setAcceptedPhase();
    await opened.reloadAfterAccept();
    await opened.setWithdrawnPhase();
    await opened.reloadAfterWithdrawal();
    await expect(opened.closeAndReadDnsFacts?.()).rejects.toThrow("public_audit_capture_proxy_dns_facts_read_failed");

    expect(contexts).toEqual([
      ["before_consent", "initial"], ["accepted", "after_action"], ["accepted", "after_reload"],
      ["after_withdrawal", "after_action"], ["after_withdrawal", "after_reload"],
    ]);
    expect(dnsControl.readFacts).toHaveBeenCalledOnce();
    expect(events.indexOf("context:before_consent:initial")).toBeLessThan(events.indexOf("browser:create"));
    expect(events.indexOf("browser:close")).toBeLessThan(events.indexOf("browser:remove"));
    expect(events.indexOf("browser:remove")).toBeLessThan(events.indexOf("dns:read"));
    expect(events.indexOf("dns:read")).toBeLessThan(events.indexOf("proxy:stop"));
    expect(driver.close).toHaveBeenCalledOnce();
  });

  it("validates all caller-controlled runtime inputs before Docker", async () => {
    const runDocker = vi.fn(async () => "");
    const common = {
      configuration: CONFIGURATION,
      runDocker,
      analysisId: ANALYSIS_ID,
      runId: RUN_ID,
      requestId: REQUEST_ID,
      branch: "reject" as const,
      maxAttempts: 300,
      hostname: HOSTNAME,
      targetUrl: TARGET_URL,
      deadlineAt: Date.now() + 10_000,
      signal: new AbortController().signal,
      captureBudget: createPublicAuditCaptureBridgeByteBudgetV1(),
      createDnsControl: fakeDnsControlFactory as never,
    };

    await expect(openDockerPublicAuditCaptureSessionDriverV1({
      ...common,
      configuration: { ...CONFIGURATION, egressNetwork: "host" },
    })).rejects.toThrow("public_audit_capture_session_driver_config_invalid");
    await expect(openDockerPublicAuditCaptureSessionDriverV1({
      ...common,
      hostname: "https://example.net/path",
    })).rejects.toThrow();
    await expect(openDockerPublicAuditCaptureSessionDriverV1({
      ...common,
      runId: "../../untrusted",
    })).rejects.toThrow("public_audit_capture_session_driver_config_invalid");
    await expect(openDockerPublicAuditCaptureSessionDriverV1({
      ...common,
      deadlineAt: Date.now() - 1,
    })).rejects.toThrow("public_audit_capture_session_driver_config_invalid");
    expect(runDocker).not.toHaveBeenCalled();
  });

  it("cleans only resources created for the run when host driver setup fails", async () => {
    const calls: string[][] = [];
    let proxyStopped = false;
    const runDocker = vi.fn(async (_binary: string, args: string[]) => {
      calls.push(args);
      if (args[0] === "image") return args.at(-1) === IMAGE ? `${IMAGE_ID}\n` : `${PROXY_IMAGE_ID}\n`;
      if (args[0] === "stop") proxyStopped = true;
      if (args[0] === "logs" && proxyStopped) {
        return '{"event":"privacy_proxy_stats","openedConnections":0,"receivedBytes":0,"budgetExceeded":false}\n';
      }
      if (args[0] === "logs") return '{"event":"privacy_proxy_ready","port":3128}\n';
      return "";
    });
    const rawDuplex = makeDuplex();

    await expect(openDockerPublicAuditCaptureSessionDriverV1({
      configuration: CONFIGURATION,
      runDocker,
      analysisId: ANALYSIS_ID,
      runId: RUN_ID,
      requestId: REQUEST_ID,
      branch: "reject" as const,
      maxAttempts: 300,
      hostname: HOSTNAME,
      targetUrl: TARGET_URL,
      deadlineAt: Date.now() + 10_000,
      signal: new AbortController().signal,
      captureBudget: createPublicAuditCaptureBridgeByteBudgetV1(),
      createDnsControl: fakeDnsControlFactory as never,
      openDuplex: vi.fn().mockResolvedValue(rawDuplex),
      openDriver: vi.fn().mockRejectedValue(new Error("untrusted process output")) as never,
    })).rejects.toThrow("public_audit_capture_session_driver_open_failed");

    expect(rawDuplex.terminate).toHaveBeenCalledOnce();
    expect(calls.slice(-5).map((args) => args.slice(0, 2))).toEqual([
      ["rm", "--force"],
      ["stop", "--time"],
      ["logs", "--tail"],
      ["rm", "--force"],
      ["network", "rm"],
    ]);
    expect(calls.at(-1)).toEqual(["network", "rm", `development-security-public-${RUN_ID}`]);
    expect(calls.flat().some((argument) => argument.includes("untrusted process output"))).toBe(false);
  });

  it("pins configured image tags to validated Docker image IDs before creating resources", async () => {
    const calls: string[][] = [];
    let proxyStopped = false;
    const runDocker = vi.fn(async (_binary: string, args: string[]) => {
      calls.push(args);
      if (args[0] === "image") return args.at(-1) === IMAGE ? `${IMAGE_ID}\n` : `${PROXY_IMAGE_ID}\n`;
      if (args[0] === "stop") proxyStopped = true;
      if (args[0] === "logs" && proxyStopped) {
        return '{"event":"privacy_proxy_stats","openedConnections":0,"receivedBytes":0,"budgetExceeded":false}\n';
      }
      if (args[0] === "logs") return '{"event":"privacy_proxy_ready","port":3128}\n';
      return "";
    });

    const opened = await openDockerPublicAuditCaptureSessionDriverV1({
      configuration: CONFIGURATION,
      runDocker,
      analysisId: ANALYSIS_ID,
      runId: RUN_ID,
      requestId: REQUEST_ID,
      branch: "reject" as const,
      maxAttempts: 300,
      hostname: HOSTNAME,
      targetUrl: TARGET_URL,
      deadlineAt: Date.now() + 10_000,
      signal: new AbortController().signal,
      captureBudget: createPublicAuditCaptureBridgeByteBudgetV1(),
      createDnsControl: fakeDnsControlFactory as never,
      openDuplex: vi.fn().mockResolvedValue(makeDuplex()),
      openDriver: vi.fn().mockResolvedValue(makeDriver()) as never,
    });

    expect(calls.slice(0, 2)).toEqual([
      ["image", "inspect", "--format={{.Id}}", IMAGE],
      ["image", "inspect", "--format={{.Id}}", PROXY_IMAGE],
    ]);
    expect(calls.findIndex((args) => args[0] === "network" && args[1] === "create")).toBeGreaterThan(1);
    expect(calls.find((args) => args[0] === "run" && args.includes(PROXY_IMAGE_ID))).toBeDefined();
    await opened.close();
  });

  it.each(["", "sha256:invalid"])("fails closed when Docker cannot resolve an immutable image ID (%s)", async (imageId) => {
    const calls: string[][] = [];
    const runDocker = vi.fn(async (_binary: string, args: string[]) => {
      calls.push(args);
      return args[0] === "image" ? `${imageId}\n` : "";
    });

    await expect(openDockerPublicAuditCaptureSessionDriverV1({
      configuration: CONFIGURATION,
      runDocker,
      analysisId: ANALYSIS_ID,
      runId: RUN_ID,
      requestId: REQUEST_ID,
      branch: "reject" as const,
      maxAttempts: 300,
      hostname: HOSTNAME,
      targetUrl: TARGET_URL,
      deadlineAt: Date.now() + 10_000,
      signal: new AbortController().signal,
      captureBudget: createPublicAuditCaptureBridgeByteBudgetV1(),
      createDnsControl: fakeDnsControlFactory as never,
    })).rejects.toThrow("public_audit_capture_session_driver_image_invalid");

    expect(calls.some((args) => args[0] === "network" || args[0] === "run")).toBe(false);
  });

  it("aborts an in-flight setup operation at the shared absolute deadline", async () => {
    const runDocker = vi.fn((_binary: string, _args: string[], _input?: string, signal?: AbortSignal) =>
      new Promise<string>((_resolve, reject) => {
        signal?.addEventListener("abort", () => reject(new Error("request_aborted")), { once: true });
      }));

    await expect(openDockerPublicAuditCaptureSessionDriverV1({
      configuration: CONFIGURATION,
      runDocker,
      analysisId: ANALYSIS_ID,
      runId: RUN_ID,
      requestId: REQUEST_ID,
      branch: "reject" as const,
      maxAttempts: 300,
      hostname: HOSTNAME,
      targetUrl: TARGET_URL,
      deadlineAt: Date.now() + 25,
      signal: new AbortController().signal,
      captureBudget: createPublicAuditCaptureBridgeByteBudgetV1(),
      createDnsControl: fakeDnsControlFactory as never,
    })).rejects.toThrow("request_aborted");
    expect(runDocker).toHaveBeenCalledOnce();
  });

  it("keeps the absolute deadline on proxy network attachment", async () => {
    let proxyStopped = false;
    let connectSignal: AbortSignal | undefined;
    const runDocker = vi.fn((_binary: string, args: string[], _input?: string, signal?: AbortSignal) => {
      if (args[0] === "image") return Promise.resolve(args.at(-1) === IMAGE ? IMAGE_ID : PROXY_IMAGE_ID);
      if (args[0] === "stop") {
        proxyStopped = true;
        return Promise.resolve("");
      }
      if (args[0] === "logs" && proxyStopped) {
        return Promise.resolve('{"event":"privacy_proxy_stats","openedConnections":0,"receivedBytes":0,"budgetExceeded":false}\n');
      }
      if (args[0] === "logs") return Promise.resolve('{"event":"privacy_proxy_ready","port":3128}\n');
      if (args[0] === "network" && args[1] === "connect") {
        connectSignal = signal;
        return new Promise<string>((_resolve, reject) => {
          signal?.addEventListener("abort", () => reject(new Error("request_aborted")), { once: true });
        });
      }
      return Promise.resolve("");
    });

    await expect(openDockerPublicAuditCaptureSessionDriverV1({
      configuration: CONFIGURATION,
      runDocker,
      analysisId: ANALYSIS_ID,
      runId: RUN_ID,
      requestId: REQUEST_ID,
      branch: "reject" as const,
      maxAttempts: 300,
      hostname: HOSTNAME,
      targetUrl: TARGET_URL,
      deadlineAt: Date.now() + 25,
      signal: new AbortController().signal,
      captureBudget: createPublicAuditCaptureBridgeByteBudgetV1(),
      createDnsControl: fakeDnsControlFactory as never,
    })).rejects.toThrow("request_aborted");

    expect(connectSignal?.aborted).toBe(true);
  });

  it("keeps the same deadline active through the opened session", async () => {
    let proxyStopped = false;
    const runDocker = vi.fn(async (_binary: string, args: string[]) => {
      if (args[0] === "image") return args.at(-1) === IMAGE ? `${IMAGE_ID}\n` : `${PROXY_IMAGE_ID}\n`;
      if (args[0] === "stop") proxyStopped = true;
      if (args[0] === "logs" && proxyStopped) {
        return '{"event":"privacy_proxy_stats","openedConnections":0,"receivedBytes":0,"budgetExceeded":false}\n';
      }
      if (args[0] === "logs") return '{"event":"privacy_proxy_ready","port":3128}\n';
      return "";
    });
    let sessionSignal: AbortSignal | undefined;
    const driver = makeDriver();
    const opened = await openDockerPublicAuditCaptureSessionDriverV1({
      configuration: CONFIGURATION,
      runDocker,
      analysisId: ANALYSIS_ID,
      runId: RUN_ID,
      requestId: REQUEST_ID,
      branch: "reject" as const,
      maxAttempts: 300,
      hostname: HOSTNAME,
      targetUrl: TARGET_URL,
      deadlineAt: Date.now() + 40,
      signal: new AbortController().signal,
      captureBudget: createPublicAuditCaptureBridgeByteBudgetV1(),
      createDnsControl: fakeDnsControlFactory as never,
      openDuplex: vi.fn().mockResolvedValue(makeDuplex()),
      openDriver: vi.fn(async ({ signal }: { signal: AbortSignal }) => {
        sessionSignal = signal;
        return driver;
      }) as never,
    });

    await new Promise<void>((resolve) => {
      if (sessionSignal?.aborted) resolve();
      else sessionSignal?.addEventListener("abort", () => resolve(), { once: true });
    });
    expect(sessionSignal?.aborted).toBe(true);
    await opened.close();
  });

  it("fails cleanup when proxy traffic statistics are missing", async () => {
    const runDocker = vi.fn(async (_binary: string, args: string[]) => {
      if (args[0] === "image") return args.at(-1) === IMAGE ? `${IMAGE_ID}\n` : `${PROXY_IMAGE_ID}\n`;
      if (args[0] === "logs") return '{"event":"privacy_proxy_ready","port":3128}\n';
      return "";
    });
    const opened = await openDockerPublicAuditCaptureSessionDriverV1({
      configuration: CONFIGURATION,
      runDocker,
      analysisId: ANALYSIS_ID,
      runId: RUN_ID,
      requestId: REQUEST_ID,
      branch: "reject" as const,
      maxAttempts: 300,
      hostname: HOSTNAME,
      targetUrl: TARGET_URL,
      deadlineAt: Date.now() + 10_000,
      signal: new AbortController().signal,
      captureBudget: createPublicAuditCaptureBridgeByteBudgetV1(),
      createDnsControl: fakeDnsControlFactory as never,
      openDuplex: vi.fn().mockResolvedValue(makeDuplex()),
      openDriver: vi.fn().mockResolvedValue(makeDriver()) as never,
    });

    await expect(opened.close()).rejects.toThrow("public_audit_capture_session_driver_cleanup_failed");
  });

  it("reports a measured proxy budget overrun only after removing its resources", async () => {
    const calls: string[][] = [];
    let proxyStopped = false;
    const runDocker = vi.fn(async (_binary: string, args: string[]) => {
      calls.push(args);
      if (args[0] === "image") return args.at(-1) === IMAGE ? `${IMAGE_ID}\n` : `${PROXY_IMAGE_ID}\n`;
      if (args[0] === "stop") proxyStopped = true;
      if (args[0] === "logs" && proxyStopped) {
        return '{"event":"privacy_proxy_stats","openedConnections":1,"receivedBytes":8388609,"budgetExceeded":true}\n';
      }
      if (args[0] === "logs") return '{"event":"privacy_proxy_ready","port":3128}\n';
      return "";
    });
    const opened = await openDockerPublicAuditCaptureSessionDriverV1({
      configuration: CONFIGURATION,
      runDocker,
      analysisId: ANALYSIS_ID,
      runId: RUN_ID,
      requestId: REQUEST_ID,
      branch: "reject" as const,
      maxAttempts: 300,
      hostname: HOSTNAME,
      targetUrl: TARGET_URL,
      deadlineAt: Date.now() + 10_000,
      signal: new AbortController().signal,
      captureBudget: createPublicAuditCaptureBridgeByteBudgetV1(),
      createDnsControl: fakeDnsControlFactory as never,
      openDuplex: vi.fn().mockResolvedValue(makeDuplex()),
      openDriver: vi.fn().mockResolvedValue(makeDriver()) as never,
    });

    await expect(opened.close()).rejects.toThrow("public_audit_capture_bridge_budget_exceeded");
    expect(calls.some(([command, subcommand]) => command === "rm" && subcommand === "--force")).toBe(true);
    expect(calls.at(-1)?.slice(0, 2)).toEqual(["network", "rm"]);
  });
});

function makeDuplex(): PublicAuditCaptureDuplexProcessV1 {
  return {
    sendLine: vi.fn(async () => undefined),
    receiveLine: vi.fn(async () => "{}"),
    close: vi.fn(async () => undefined),
    terminate: vi.fn(async () => undefined),
  };
}

function makeDriver(): PublicAuditCaptureSessionDriverV1 {
  const actionResult = { status: "applied" as const, phase: "accepted" as const, causeCode: null };
  const snapshot = vi.fn(async () => { throw new Error("unused_driver_snapshot"); });
  return {
    navigate: snapshot,
    reject: vi.fn(async () => ({ status: "applied" as const, phase: "rejected" as const, causeCode: null })),
    accept: vi.fn(async () => actionResult),
    setRejectedPhase: vi.fn(),
    rejectedSnapshot: snapshot,
    setAcceptedPhase: vi.fn(),
    acceptedSnapshot: snapshot,
    reloadAfterAccept: snapshot,
    withdraw: vi.fn(async () => ({ status: "applied" as const, causeCode: null })),
    setWithdrawnPhase: vi.fn(),
    withdrawnSnapshot: snapshot,
    reloadAfterWithdrawal: snapshot,
    close: vi.fn(async () => undefined),
  };
}

function fakeDnsControlFactory() {
  return {
    setContext: vi.fn(async () => undefined),
    readFacts: vi.fn(async () => ({} as never)),
  };
}
