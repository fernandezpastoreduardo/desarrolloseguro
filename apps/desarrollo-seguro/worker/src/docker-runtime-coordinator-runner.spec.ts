import { EventEmitter } from "node:events";
import { PassThrough } from "node:stream";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ScanRunInput } from "@desarrolloseguro/persistence";
import {
  classifyBrokerStartupStderr,
  createLabDockerFailureDiagnostic,
  createLabPrivacyObservationDiagnostic,
  createDockerRuntimeCoordinatorRunner,
  createDockerRuntimeSessionFactory,
  runRuntimePhase,
  type DockerRuntimeSessionFactory,
} from "./docker-runtime-coordinator-runner.js";
import type { RuntimeDiagnosticEvent } from "./runtime-diagnostics.js";
import { readScanFailureDiagnostic } from "./runtime-diagnostics.js";
import { parseTransportV1ExecutorResponse, type TransportV1ExecutorRequest } from "./transport-v1-executor-protocol.js";
import type { PrivacyBrowserFlowObservation, PrivacyBrowserObservation } from "./privacy-browser-observer.js";

const { spawnMock } = vi.hoisted(() => ({ spawnMock: vi.fn() }));
vi.mock("node:child_process", () => ({ spawn: spawnMock }));

const dockerCalls: string[][] = [];
const dockerHostArguments: string[][] = [];
const dockerBehavior = {
  failVolumeCreate: false,
  failBrokerInitialization: false,
  failExecutorRemoval: false,
  failVolumeRemoval: false,
  failPrivacyNetworkRemoval: false,
  failBrokerRemoval: false,
  brokerIgnoresTermination: false,
  executorContainerAlreadyAbsent: false,
  executorRemovalTransientFailures: 0,
  brokerExitsBeforeReady: false,
  executorOutput: undefined as string | undefined,
  executorExitCode: 0,
  hangExecutor: false,
  spawnErrorOnVolumeCreate: false,
  spawnErrorOnPrivacyBrowser: false,
  spawnThrowOnPrivacyBrowser: false,
  privacyProxyStopped: false,
  privacyProxyNeverReady: false,
  privacyBrowserOutput: undefined as string | undefined,
  privacyBrowserStderr: undefined as string | undefined,
};

beforeEach(() => {
  dockerCalls.length = 0;
  dockerHostArguments.length = 0;
  activeBroker = undefined;
  Object.assign(dockerBehavior, {
    failVolumeCreate: false,
    failBrokerInitialization: false,
    failExecutorRemoval: false,
    failVolumeRemoval: false,
    failPrivacyNetworkRemoval: false,
    failBrokerRemoval: false,
    brokerIgnoresTermination: false,
    executorContainerAlreadyAbsent: false,
    executorRemovalTransientFailures: 0,
    brokerExitsBeforeReady: false,
    executorOutput: undefined,
    executorExitCode: 0,
    hangExecutor: false,
    spawnErrorOnVolumeCreate: false,
    spawnErrorOnPrivacyBrowser: false,
    spawnThrowOnPrivacyBrowser: false,
    privacyProxyStopped: false,
    privacyProxyNeverReady: false,
    privacyBrowserOutput: undefined,
    privacyBrowserStderr: undefined,
  });
  spawnMock.mockReset();
  spawnMock.mockImplementation((_binary: string, args: string[]) => {
    if (args[0] === "--host") {
      dockerHostArguments.push(args.slice(0, 2));
      args = args.slice(2);
    }
    dockerCalls.push([...args]);
    const nameIndex = args.indexOf("--name");
    const containerName = nameIndex >= 0 ? args[nameIndex + 1] : undefined;
    const isBroker = containerName?.startsWith("development-security-broker-") === true;
    const isExecutor = containerName?.startsWith("development-security-executor-") === true;
    const isPrivacyBrowser = containerName?.startsWith("development-security-privacy-browser-") === true;
    // Un spawn que lanza de forma síncrona (p. ej. EAGAIN del sistema) no pasa por el evento "error" del proceso.
    if (isPrivacyBrowser && dockerBehavior.spawnThrowOnPrivacyBrowser) {
      throw new Error("spawn EAGAIN private detail");
    }
    let requestText = "";
    const child = new FakeDockerChild(() => {
      if (isBroker) {
        queueMicrotask(() => child.stdout.write('{"protocolVersion":1,"state":"ready"}\n'));
      }
      if (isExecutor && !dockerBehavior.hangExecutor) {
        const request = JSON.parse(requestText) as { requestId: string };
        const output = dockerBehavior.executorOutput ?? `${JSON.stringify({
          protocolVersion: 1,
          requestId: request.requestId,
          result: JSON.parse(JSON.stringify(makeResult())) as unknown,
        })}\n`;
        queueMicrotask(() => child.finish(dockerBehavior.executorExitCode, output));
      }
      if (isPrivacyBrowser) queueMicrotask(() => child.finish(0, dockerBehavior.privacyBrowserOutput ?? `${JSON.stringify(makePrivacyObservation())}\n`, null, dockerBehavior.privacyBrowserStderr ?? ""));
    });
    child.stdin.on("data", (chunk) => {
      requestText += chunk.toString("utf8");
    });
    if (args[0] === "volume" && args[1] === "create") {
      if (dockerBehavior.spawnErrorOnVolumeCreate) {
        queueMicrotask(() => child.emit("error", new Error("private spawn detail")));
      } else {
        queueMicrotask(() => child.finish(dockerBehavior.failVolumeCreate ? 1 : 0, "volume-created\n"));
      }
    } else if (args[0] === "run" && args.includes("/bin/sh")) {
      queueMicrotask(() => child.finish(dockerBehavior.failBrokerInitialization ? 1 : 0));
    } else if (args[0] === "run" && isBroker) {
      activeBroker = child;
      if (dockerBehavior.brokerExitsBeforeReady) {
        queueMicrotask(() => child.finish(1));
      }
    } else if (args[0] === "run" && isExecutor) {
      // The executor response is scheduled when the command's stdin closes.
    } else if (args[0] === "run" && isPrivacyBrowser) {
      if (dockerBehavior.spawnErrorOnPrivacyBrowser) {
        queueMicrotask(() => child.emit("error", new Error("private spawn detail")));
      }
    } else if (args[0] === "logs") {
      const output = dockerBehavior.privacyProxyStopped
        ? '{"event":"privacy_proxy_stats","openedConnections":4,"receivedBytes":321,"budgetExceeded":false,"rejectedConnections":0}\n'
        : dockerBehavior.privacyProxyNeverReady
          ? "proxy starting\n"
          : '{"event":"privacy_proxy_ready","port":3128}\n';
      queueMicrotask(() => child.finish(0, output));
    } else if (args[0] === "stop") {
      dockerBehavior.privacyProxyStopped = true;
      queueMicrotask(() => child.finish(0, "proxy\n"));
    } else if (
      args[0] === "rm" &&
      args[2]?.startsWith("development-security-broker-") === true
    ) {
      if (!dockerBehavior.brokerIgnoresTermination) activeBroker?.finish(null, "", "SIGTERM");
      queueMicrotask(() => child.finish(
        dockerBehavior.failBrokerRemoval ? 1 : 0,
        "",
        null,
        dockerBehavior.failBrokerRemoval ? "Error response from daemon: broker is in use\n" : "",
      ));
    } else if (args[0] === "rm" && args[2]?.startsWith("development-security-executor-") === true) {
      if (dockerBehavior.executorContainerAlreadyAbsent) {
        queueMicrotask(() => child.finish(1, "", null, "Error response from daemon: No such container: ephemeral\n"));
      } else if (dockerBehavior.executorRemovalTransientFailures > 0) {
        dockerBehavior.executorRemovalTransientFailures -= 1;
        queueMicrotask(() => child.finish(1, "", null, "Error response from daemon: removal is already in progress\n"));
      } else {
        queueMicrotask(() => child.finish(dockerBehavior.failExecutorRemoval ? 1 : 0));
      }
    } else if (args[0] === "volume" && args[1] === "rm") {
      queueMicrotask(() => child.finish(
        dockerBehavior.failVolumeRemoval ? 1 : 0,
        "",
        null,
        dockerBehavior.failVolumeRemoval ? "Error response from daemon: volume is in use\n" : "",
      ));
    } else if (args[0] === "network" && args[1] === "rm") {
      queueMicrotask(() => child.finish(
        dockerBehavior.failPrivacyNetworkRemoval ? 1 : 0,
        "",
        null,
      dockerBehavior.failPrivacyNetworkRemoval ? "Error response from daemon: resource is in use\n" : "",
      ));
    } else {
      queueMicrotask(() => child.finish(0));
    }
    return child;
  });
});

let activeBroker: FakeDockerChild | undefined;

describe("privacy observation failure diagnostics (recorrido)", () => {
  const PRIVACY_IMAGES = {
    executorImage: "executor:local", brokerImage: "broker:local",
    privacyBrowserImage: "privacy-browser:local", privacyEgressImage: "privacy-egress:local",
    brokerNetwork: "development-security-egress",
  };

  function runWithDiagnostics(options: Partial<Parameters<typeof createDockerRuntimeSessionFactory>[0]>) {
    const diagnostics: RuntimeDiagnosticEvent[] = [];
    const runner = createDockerRuntimeCoordinatorRunner(createDockerRuntimeSessionFactory({
      ...PRIVACY_IMAGES,
      diagnostic: (event) => diagnostics.push(event),
      ...options,
    }));
    return { runner, diagnostics };
  }

  it("reports a missing privacy image configuration as a catalogued code and keeps the base report", async () => {
    const { runner, diagnostics } = runWithDiagnostics({ privacyBrowserImage: undefined, privacyEgressImage: undefined });

    const result = await runner.execute(REQUEST, new AbortController().signal);

    expect(result.scannerVersion).toBe("transport-v1-network-adapter-1");
    expect(result.privacyAssessment).toBeDefined();
    expect(diagnostics).toEqual([{ type: "runtime_diagnostic", stage: "privacy_browser_observation", code: "privacy_runtime_config_missing" }]);
    expect(dockerCalls.some((args) => args[0] === "network" && args[1] === "create")).toBe(false);
  });

  it("reports a proxy that never becomes ready as privacy_proxy_unavailable and removes its containers", async () => {
    dockerBehavior.privacyProxyNeverReady = true;
    const { runner, diagnostics } = runWithDiagnostics({});

    const result = await runner.execute(REQUEST, new AbortController().signal);

    expect(result.scannerVersion).toBe("transport-v1-network-adapter-1");
    expect(diagnostics).toContainEqual({ type: "runtime_diagnostic", stage: "privacy_browser_observation", code: "privacy_proxy_unavailable" });
    expect(dockerCalls.some((args) => args[0] === "run" && args.includes("privacy-browser:local"))).toBe(false);
    expect(dockerCalls.some((args) => args[0] === "rm" && args.some((arg) => arg.startsWith("development-security-privacy-proxy-")))).toBe(true);
  }, 15_000);

  it("reports an unparseable browser output as executor_response_invalid without echoing its content", async () => {
    dockerBehavior.privacyBrowserOutput = "private https://private.example/?token=x not json\n";
    const { runner, diagnostics } = runWithDiagnostics({});

    const result = await runner.execute(REQUEST, new AbortController().signal);

    expect(result.scannerVersion).toBe("transport-v1-network-adapter-1");
    expect(diagnostics).toContainEqual({ type: "runtime_diagnostic", stage: "privacy_browser_observation", code: "executor_response_invalid" });
    expect(JSON.stringify(diagnostics)).not.toContain("private.example");
  });

  it("reports an uncatalogued failure while the browser runs as privacy_browser_run_failed without echoing the error", async () => {
    dockerBehavior.spawnThrowOnPrivacyBrowser = true;
    const { runner, diagnostics } = runWithDiagnostics({});

    const result = await runner.execute(REQUEST, new AbortController().signal);

    expect(result.scannerVersion).toBe("transport-v1-network-adapter-1");
    expect(result.privacyAssessment).toBeDefined();
    expect(diagnostics.filter((event) => event.stage === "privacy_browser_observation")).toEqual([
      { type: "runtime_diagnostic", stage: "privacy_browser_observation", code: "privacy_browser_run_failed" },
    ]);
    expect(JSON.stringify(diagnostics)).not.toContain("EAGAIN");
    expect(dockerCalls.some((args) => args[0] === "rm" && args.some((arg) => arg.startsWith("development-security-privacy-proxy-")))).toBe(true);
  }, 15_000);

  it("keeps catalogued Docker categories for a browser that cannot start", async () => {
    dockerBehavior.spawnErrorOnPrivacyBrowser = true;
    const { runner, diagnostics } = runWithDiagnostics({});

    await runner.execute(REQUEST, new AbortController().signal);

    expect(diagnostics).toContainEqual({ type: "runtime_diagnostic", stage: "privacy_browser_observation", code: "docker_runtime_unavailable" });
    expect(diagnostics.filter((event) => event.stage === "privacy_browser_observation")).toHaveLength(1);
  });

  it("propagates a cancellation during privacy observation instead of recording a partial report", async () => {
    const { runner, diagnostics } = runWithDiagnostics({});
    const controller = new AbortController();

    await expect(runner.execute(REQUEST, controller.signal, (event) => {
      if (event.aspect === "privacy") controller.abort();
    })).rejects.toThrow("request_aborted");
    expect(diagnostics.filter((event) => event.stage === "privacy_browser_observation")).toHaveLength(0);
  });
});

describe("createLabPrivacyObservationDiagnostic", () => {
  it("records only aggregate flow and proxy state without URLs or cookie values", () => {
    const diagnostic = createLabPrivacyObservationDiagnostic(makePrivacyObservation(), {
      openedConnections: 4,
      receivedBytes: 321,
      budgetExceeded: false,
      rejectedConnections: 0,
    });

    expect(diagnostic).toEqual({
      type: "lab_privacy_observation_diagnostic",
      status: "complete",
      flows: {
        informationNoticeAcknowledgement: null,
        initial: { status: "evaluated", pageLoaded: true, beforeChoiceSnapshotPresent: false, beforeChoiceCookiesComplete: null, requestCount: 0 },
        accept: { status: "evaluated", pageLoaded: true, beforeChoiceSnapshotPresent: false, beforeChoiceCookiesComplete: null, requestCount: 0 },
        reject: { status: "evaluated", pageLoaded: true, beforeChoiceSnapshotPresent: false, beforeChoiceCookiesComplete: null, requestCount: 0 },
      },
      proxy: { openedConnections: 4, receivedBytes: 321, budgetExceeded: false, rejectedConnections: 0 },
    });
    expect(JSON.stringify(diagnostic)).not.toMatch(/https?:|cookieValue|sessionToken/iu);
  });
});

describe("createDockerRuntimeCoordinatorRunner", () => {
  it("forwards only allowlisted performance diagnostics from successful browser stderr", async () => {
    dockerBehavior.privacyBrowserStderr = [
      JSON.stringify({ type: "performance_desktop_runtime_error", stage: "navigate", errorClass: "target_closed" }),
      JSON.stringify({ type: "performance_desktop_runtime_error", stage: "navigate", errorClass: "target_closed", message: "https://private.example/?token=x" }),
    ].join("\n");
    const stderrWrite = vi.spyOn(process.stderr, "write").mockReturnValue(true);
    try {
      const factory = createDockerRuntimeSessionFactory({
        executorImage: "executor:local", brokerImage: "broker:local",
        privacyBrowserImage: "privacy-browser:local", privacyEgressImage: "privacy-egress:local",
        brokerNetwork: "development-security-egress",
      });
      const session = await factory.create(REQUEST, new AbortController().signal);
      await session.observePrivacy!(REQUEST, new AbortController().signal);
      await session.close();

      expect(stderrWrite).toHaveBeenCalledWith(`${JSON.stringify({
        type: "performance_desktop_runtime_error", stage: "navigate", errorClass: "target_closed",
      })}\n`);
      expect(stderrWrite.mock.calls.flat().join(" ")).not.toContain("private.example");
      expect(stderrWrite.mock.calls.flat().join(" ")).not.toContain("token");
    } finally {
      stderrWrite.mockRestore();
    }
  });

  it.each(["service_comparison", "first_entry_policy_access"] as const)(
    "retains the bounded failing phase for %s",
    (stage) => {
      let thrown: unknown;
      try {
        runRuntimePhase(stage, () => { throw new Error("private runtime detail"); });
      } catch (error) { thrown = error; }
      const error = thrown as Error & {
        scanFailureDiagnostic?: unknown;
      };

      expect(error.message).toBe("executor_failed");
      expect(error.scanFailureDiagnostic).toEqual({
        stage,
        code: "executor_application_failed",
      });
      expect(JSON.stringify(error)).not.toContain("private runtime detail");
    },
  );

  it("runs the browser only on its internal network behind the bounded egress proxy", async () => {
    const factory = createDockerRuntimeSessionFactory({
      executorImage: "executor:local", brokerImage: "broker:local",
      privacyBrowserImage: "privacy-browser:local", privacyEgressImage: "privacy-egress:local",
      brokerNetwork: "development-security-egress",
    });
    const session = await factory.create(REQUEST, new AbortController().signal);
    const observation = await session.observePrivacy!(REQUEST, new AbortController().signal);
    await session.close();

    expect(observation.receivedBytes).toBe(321);
    expect(dockerCalls.some((args) => args[0] === "network" && args[1] === "create" && args.includes("--internal"))).toBe(true);
    const browserRun = dockerCalls.find((args) => args[0] === "run" && args.includes("privacy-browser:local"));
    expect(browserRun?.[browserRun.indexOf("--network") + 1]).toMatch(/^development-security-privacy-/u);
    expect(browserRun?.[browserRun.indexOf("--user") + 1]).toBe("1001:1001");
    expect(browserRun).not.toContain("development-security-egress");
    expect(browserRun).toContain("--cap-drop");
    expect(browserRun).toContain("ALL");
    expect(browserRun?.[browserRun.indexOf("--memory") + 1]).toBe("1024m");
    expect(browserRun?.[browserRun.indexOf("--cpus") + 1]).toBe("1");
    expect(browserRun?.[browserRun.indexOf("--tmpfs") + 1]).toContain("uid=1001,gid=1001");
    expect(dockerCalls.some((args) => args[0] === "network" && args[1] === "connect" && args.includes("--alias"))).toBe(true);
  });

  it("accepts a privacy browser response above the former 256 KiB limit", async () => {
    dockerBehavior.privacyBrowserOutput = `${JSON.stringify(makePrivacyObservation())}${" ".repeat(300 * 1024)}\n`;
    const factory = createDockerRuntimeSessionFactory({
      executorImage: "executor:local", brokerImage: "broker:local",
      privacyBrowserImage: "privacy-browser:local", privacyEgressImage: "privacy-egress:local",
      brokerNetwork: "development-security-egress",
    });
    const session = await factory.create(REQUEST, new AbortController().signal);

    await expect(session.observePrivacy!(REQUEST, new AbortController().signal)).resolves.toMatchObject({
      status: "complete",
      hostname: REQUEST.hostname,
    });
    await session.close();
  });

  it("keeps the base report and logs an explicit size failure when the browser reports an oversized response", async () => {
    dockerBehavior.privacyBrowserOutput = `${JSON.stringify({
      protocolVersion: 1,
      requestId: REQUEST.requestId,
      hostname: REQUEST.hostname,
      status: "unknown",
      code: "privacy_browser_output_too_large",
    })}\n`;
    const diagnostics: RuntimeDiagnosticEvent[] = [];
    const runner = createDockerRuntimeCoordinatorRunner(createDockerRuntimeSessionFactory({
      executorImage: "executor:local", brokerImage: "broker:local",
      privacyBrowserImage: "privacy-browser:local", privacyEgressImage: "privacy-egress:local",
      brokerNetwork: "development-security-egress",
      diagnostic: (event) => diagnostics.push(event),
    }));

    const result = await runner.execute(REQUEST, new AbortController().signal);

    expect(result.scannerVersion).toBe("transport-v1-network-adapter-1");
    expect(diagnostics).toContainEqual({
      type: "runtime_diagnostic",
      stage: "privacy_browser_observation",
      code: "executor_response_too_large",
    });
  });

  it("produces a transport-v1 result the coordinator server accepts end to end", async () => {
    const factory = {
      create: vi.fn().mockResolvedValue({
        execute: vi.fn().mockResolvedValue({
          protocolVersion: 1,
          requestId: REQUEST.requestId,
          result: JSON.parse(JSON.stringify(makeResult())) as unknown,
        }),
        observePrivacy: vi.fn().mockResolvedValue(undefined),
        close: vi.fn().mockResolvedValue(undefined),
      }),
    };

    const result = await createDockerRuntimeCoordinatorRunner(factory).execute(REQUEST, new AbortController().signal);

    // The same validation the coordinator server applies before answering the worker (V2 network stage).
    const parsed = parseTransportV1ExecutorResponse(
      { protocolVersion: 1, requestId: REQUEST.requestId, result: JSON.parse(JSON.stringify(result)) as unknown },
      REQUEST.requestId,
      "transport-v1",
      "/",
    );
    expect("result" in parsed).toBe(true);
  });

  it("preserves allowlisted Docker failure categories for browser observation", async () => {
    dockerBehavior.spawnErrorOnPrivacyBrowser = true;
    const diagnostics: RuntimeDiagnosticEvent[] = [];
    const runner = createDockerRuntimeCoordinatorRunner(createDockerRuntimeSessionFactory({
      executorImage: "executor:local", brokerImage: "broker:local",
      privacyBrowserImage: "privacy-browser:local", privacyEgressImage: "privacy-egress:local",
      brokerNetwork: "development-security-egress",
      diagnostic: (event) => diagnostics.push(event),
    }));

    await runner.execute(REQUEST, new AbortController().signal);

    expect(diagnostics).toContainEqual({
      type: "runtime_diagnostic",
      stage: "privacy_browser_observation",
      code: "docker_runtime_unavailable",
    });
  });

  it("reduces broker startup stderr to a safe failure category", () => {
    expect(classifyBrokerStartupStderr("Cannot find module '/private/runtime.js'"))
      .toBe("runtime_broker_module_load_failed");
    expect(classifyBrokerStartupStderr("permission denied: /run/private/socket"))
      .toBe("runtime_broker_permission_denied");
    expect(classifyBrokerStartupStderr("Cannot find package parse5 imported from /private/path"))
      .toBe("runtime_broker_html_parser_missing");
    expect(classifyBrokerStartupStderr("network ds-public-audit-lab-run-egress not found"))
      .toBe("runtime_broker_network_missing");
    expect(classifyBrokerStartupStderr("No such image: broker:run-id"))
      .toBe("runtime_broker_image_unavailable");
    expect(classifyBrokerStartupStderr("invalid mount config for type volume"))
      .toBe("runtime_broker_mount_invalid");
    expect(classifyBrokerStartupStderr("failed to create task for container"))
      .toBe("runtime_broker_container_runtime_failed");
    expect(classifyBrokerStartupStderr("Conflict. The container name \"/broker\" is already in use."))
      .toBe("runtime_broker_name_conflict");
    expect(classifyBrokerStartupStderr("secret host path and token")).toBeUndefined();
  });

  it("logs bounded Docker failure details only in the isolated lab with URLs redacted", () => {
    expect(createLabDockerFailureDiagnostic(
      "run",
      "failed to create container for https://fixture.example/path?token=secret\nnetwork unavailable",
    )).toEqual({
      type: "lab_docker_command_failure",
      command: "run",
      detail: "failed to create container for [url] network unavailable",
    });
    expect(createLabDockerFailureDiagnostic("secret-command", "x".repeat(600))).toEqual({
      type: "lab_docker_command_failure",
      command: "other",
      detail: "x".repeat(500),
    });
  });

  it("validates the executor response and closes the per-job runtime", async () => {
    const result = makeResult();
    const close = vi.fn().mockResolvedValue(undefined);
    const execute = vi.fn().mockResolvedValue({
      protocolVersion: 1,
      requestId: REQUEST.requestId,
      result: JSON.parse(JSON.stringify(result)) as unknown,
    });
    const factory: DockerRuntimeSessionFactory = {
      create: vi.fn().mockResolvedValue({ execute, close }),
    };
    const runner = createDockerRuntimeCoordinatorRunner(factory);
    const signal = new AbortController().signal;

    await expect(runner.execute(REQUEST, signal)).resolves.toMatchObject(result);

    expect(factory.create).toHaveBeenCalledExactlyOnceWith(REQUEST, signal);
    expect(execute).toHaveBeenCalledExactlyOnceWith(REQUEST, signal, undefined);
    expect(close).toHaveBeenCalledOnce();
  });

  it("validates the exact domain-v5 path and query returned by the executor", async () => {
    const targetUrl = "https://sample.example.net/careers?campaign=summer";
    const request: TransportV1ExecutorRequest = {
      ...REQUEST,
      profileVersion: "domain-v5",
      targetUrl,
    };
    const result = makeDomainV5Result("/careers?campaign=summer");
    const factory: DockerRuntimeSessionFactory = {
      create: vi.fn().mockResolvedValue({
        execute: vi.fn().mockResolvedValue({
          protocolVersion: 1,
          requestId: request.requestId,
          result: JSON.parse(JSON.stringify(result)) as unknown,
        }),
        close: vi.fn().mockResolvedValue(undefined),
      }),
    };

    await expect(createDockerRuntimeCoordinatorRunner(factory).execute(
      request,
      new AbortController().signal,
    )).resolves.toMatchObject({
      scannerVersion: "domain-v5-network-adapter-2",
      scope: ["/careers?campaign=summer"],
    });
  });

  it("logs a privacy-assessment phase error and preserves the base scan", async () => {
    const diagnostics: RuntimeDiagnosticEvent[] = [];
    const observation = makePrivacyObservation();
    observation.initial.phaseEvidence.beforeChoice = {
      capturedAtMs: 40,
      cookies: [{ name: "_ga", domain: "google-analytics.com", secure: true, httpOnly: false }],
      storageKeys: [], cookieReadComplete: true, storageReadComplete: true,
    };
    observation.vendorControls = undefined as unknown as PrivacyBrowserObservation["vendorControls"];
    const factory: DockerRuntimeSessionFactory = {
      diagnostic: (event) => diagnostics.push(event),
      create: vi.fn().mockResolvedValue({
        execute: vi.fn().mockResolvedValue({
          protocolVersion: 1,
          requestId: REQUEST.requestId,
          result: JSON.parse(JSON.stringify(makeResult())) as unknown,
        }),
        observePrivacy: vi.fn().mockResolvedValue(observation),
        close: vi.fn().mockResolvedValue(undefined),
      }),
    };

    const result = await createDockerRuntimeCoordinatorRunner(factory).execute(
      REQUEST,
      new AbortController().signal,
    );

    expect(result.scannerVersion).toBe("transport-v1-network-adapter-1");
    expect(result.privacyAssessment).toBeDefined();
    expect(result.legalCookieFindings).toEqual([
      expect.objectContaining({
        ruleId: "lssi-cookie-no-prior-consent-v1",
        evidence: [expect.objectContaining({ cookieName: "_ga", provider: "Google Analytics" })],
      }),
    ]);
    expect(diagnostics).toContainEqual({
      type: "runtime_diagnostic",
      stage: "privacy_assessment",
      code: "executor_application_failed",
    });
  });

  it("logs a cookie-finding phase error without discarding the base scan", async () => {
    const observation = makePrivacyObservation();
    observation.initial.phaseEvidence.networkRequests = [null] as unknown as typeof observation.initial.phaseEvidence.networkRequests;
    const diagnostics: RuntimeDiagnosticEvent[] = [];
    const factory: DockerRuntimeSessionFactory = {
      diagnostic: (event) => diagnostics.push(event),
      create: vi.fn().mockResolvedValue({
        execute: vi.fn().mockResolvedValue({
          protocolVersion: 1,
          requestId: REQUEST.requestId,
          result: JSON.parse(JSON.stringify(makeResult())) as unknown,
        }),
        observePrivacy: vi.fn().mockResolvedValue(observation),
        close: vi.fn().mockResolvedValue(undefined),
      }),
    };

    const result = await createDockerRuntimeCoordinatorRunner(factory).execute(
      REQUEST,
      new AbortController().signal,
    );

    expect(result.scannerVersion).toBe("transport-v1-network-adapter-1");
    expect(diagnostics).toContainEqual({
      type: "runtime_diagnostic",
      stage: "cookie_legal_findings",
      code: "executor_application_failed",
    });
  });

  it("builds the public service comparison from provider declarations", async () => {
    const base = makeResult();
    const request = { ...REQUEST, profileVersion: "domain-v4" as const };
    const executorResult = {
      ...base,
      scannerVersion: "domain-v4-network-adapter-7",
      checks: [...base.checks, ...base.checks],
      publicPolicyTransparencyAssessment: {
        policyVersion: "public-policy-v1",
        status: "pass",
        reasonCode: "disclosure_found",
        evidence: {
          linksFound: 1,
          pagesInspected: 1,
          unavailablePages: 0,
          accessDeniedPages: 0,
          providerMentions: 2,
          providersMissingPurpose: 0,
          categories: ["other"],
        },
      },
      publicServiceDeclarations: [
        { providerId: "openai-api", purposes: ["ai_processing"] },
        { providerId: "ionos", purposes: ["infrastructure", "email_delivery"] },
      ],
    };
    const close = vi.fn().mockResolvedValue(undefined);
    const factory: DockerRuntimeSessionFactory = {
      create: vi.fn().mockResolvedValue({
        execute: vi.fn().mockResolvedValue({
          protocolVersion: 1,
          requestId: request.requestId,
          result: JSON.parse(JSON.stringify(executorResult)) as unknown,
        }),
        observePrivacy: vi.fn().mockResolvedValue(makePrivacyObservation()),
        close,
      }),
    };

    const result = await createDockerRuntimeCoordinatorRunner(factory).execute(request, new AbortController().signal);

    expect(result.publicServiceComparison).toMatchObject({
      status: "pass",
      items: [
        { providerId: "ionos", observation: "declared" },
        { providerId: "openai-api", observation: "declared" },
      ],
    });
    expect(close).toHaveBeenCalledOnce();
  });

  it("recalculates the verdict after browser evidence changes check statuses", async () => {
    const request = { ...REQUEST, hostname: "grumphya.com", profileVersion: "domain-v4" as const };
    const result = makeDomainV4Result();
    const executorResult = {
      ...result,
      verdict: "pass" as const,
      checks: result.checks.map((check, index) => ({
        ...check,
        controlId: index === 8 ? "DS-PRIV-05" : index === 9 ? "DS-PRIV-06" : check.controlId,
        status: "pass" as const,
      })),
    };
    const observation = makePrivacyObservation();
    observation.hostname = request.hostname;
    observation.initial.phaseEvidence.beforeChoice = {
      capturedAtMs: 40,
      cookies: [{ name: "_ga", domain: "google-analytics.com", secure: true, httpOnly: false }],
      storageKeys: [],
      cookieReadComplete: true,
      storageReadComplete: true,
    };
    observation.initial.phaseEvidence.networkRequests = [{
      phaseAtStart: "before_choice",
      responsePhase: "before_choice",
      responseAtMs: 50,
      phaseAtCompletion: "before_choice",
      startedAtMs: 45,
      completedAtMs: 50,
      url: "https://www.google-analytics.com/g/collect",
      hostname: "www.google-analytics.com",
      method: "GET",
      resourceType: "fetch",
      responseStatus: 204,
      blockedByAudit: false,
      failed: false,
      sentCookieNames: [],
      receivedCookieNames: [],
    }];
    const factory: DockerRuntimeSessionFactory = {
      create: vi.fn().mockResolvedValue({
        execute: vi.fn().mockResolvedValue({
          protocolVersion: 1,
          requestId: request.requestId,
          result: JSON.parse(JSON.stringify(executorResult)) as unknown,
        }),
        observePrivacy: vi.fn().mockResolvedValue(observation),
        close: vi.fn().mockResolvedValue(undefined),
      }),
    };

    const completed = await createDockerRuntimeCoordinatorRunner(factory).execute(request, new AbortController().signal);

    expect(completed.checks.find(({ controlId }) => controlId === "DS-PRIV-05")?.status).toBe("fail");
    expect(completed.checks.find(({ controlId }) => controlId === "DS-PRIV-06")?.status).toBe("fail");
    expect(completed.verdict).toBe("fail");
  });

  it("keeps phase-level legal and provider evidence when another browser step is unknown", async () => {
    const request = { ...REQUEST, profileVersion: "domain-v4" as const };
    const executorResult = {
      ...makeDomainV4Result(),
      publicPolicyTransparencyAssessment: {
        policyVersion: "public-policy-v1",
        status: "unknown",
        reasonCode: "auditor_error",
        evidence: {
          linksFound: 1, pagesInspected: 0, unavailablePages: 0, accessDeniedPages: 0,
          providerMentions: 0, providersMissingPurpose: 0, categories: [],
        },
      },
      publicServiceDeclarations: [],
    };
    const observation = makePrivacyObservation();
    observation.status = "partial";
    observation.initial.status = "unknown";
    observation.initial.completedHostsAfterChoice = ["www.google-analytics.com"];
    observation.initial.phaseEvidence.beforeChoice = {
      capturedAtMs: 40,
      cookies: [{ name: "_ga", domain: "google-analytics.com", secure: true, httpOnly: false }],
      storageKeys: [],
      cookieReadComplete: true,
      storageReadComplete: true,
    };
    const factory: DockerRuntimeSessionFactory = {
      create: vi.fn().mockResolvedValue({
        execute: vi.fn().mockResolvedValue({
          protocolVersion: 1,
          requestId: request.requestId,
          result: JSON.parse(JSON.stringify(executorResult)) as unknown,
        }),
        observePrivacy: vi.fn().mockResolvedValue(observation),
        close: vi.fn().mockResolvedValue(undefined),
      }),
    };

    const result = await createDockerRuntimeCoordinatorRunner(factory).execute(request, new AbortController().signal);

    expect(result.legalCookieFindings).toEqual([
      expect.objectContaining({
        ruleId: "lssi-cookie-no-prior-consent-v1",
        status: "accredited",
        evidence: [expect.objectContaining({ cookieName: "_ga", phase: "before_choice", capturedAtMs: 40 })],
      }),
    ]);
    expect(result.publicServiceComparison).toMatchObject({
      status: "unknown",
      items: [{ providerId: "google-analytics", observation: "observed", observedDomains: ["www.google-analytics.com"] }],
    });
  });

  it.each(["service_comparison", "first_entry_policy_access"] as const)(
    "preserves the %s diagnostic through the runtime boundary",
    async (stage) => {
      const request = { ...REQUEST, profileVersion: "domain-v4" as const };
      const observation = makePrivacyObservation();
      if (stage === "service_comparison") {
        let reads = 0;
        Object.defineProperty(observation.initial, "completedHostsAfterChoice", {
          get: () => {
            reads += 1;
            if (reads >= 3) throw new Error("private observed-service detail");
            return [];
          },
        });
      } else {
        Object.defineProperty(observation.initial, "firstEntryPolicyLinks", {
          get: () => { throw new Error("private policy-link detail"); },
        });
      }
      const factory: DockerRuntimeSessionFactory = {
        create: vi.fn().mockResolvedValue({
          execute: vi.fn().mockResolvedValue({
            protocolVersion: 1,
            requestId: request.requestId,
            result: JSON.parse(JSON.stringify(makeDomainV4Result())) as unknown,
          }),
          observePrivacy: vi.fn().mockResolvedValue(observation),
          close: vi.fn().mockResolvedValue(undefined),
        }),
      };

      const failure = await createDockerRuntimeCoordinatorRunner(factory).execute(
        request,
        new AbortController().signal,
      ).then(() => null, (error: unknown) => error);
      expect(failure).toMatchObject({
        message: "executor_failed",
        scanFailureDiagnostic: { stage, code: "executor_application_failed" },
      });
    },
  );

  it("persists an explicit first-entry failure when consent has only a footer link", async () => {
    const request = REQUEST;
    const observation = makePrivacyObservation();
    observation.initial = {
      ...observation.initial,
      consentPromptDetected: true,
      firstEntryPolicyLinks: {
        status: "evaluated",
        consentComponentDetected: true,
        consentComponentLink: null,
        consentComponentDocumentAccess: "not_checked",
        footerLink: { hostname: "example.org", path: "/privacy", kind: "privacy" },
        footerLinkDocumentAccess: "accessible",
      },
      phaseEvidence: {
        ...observation.initial.phaseEvidence,
        beforeChoice: { capturedAtMs: 1, cookies: [], storageKeys: [], cookieReadComplete: true, storageReadComplete: true },
      },
    };
    const factory: DockerRuntimeSessionFactory = {
      create: vi.fn().mockResolvedValue({
        execute: vi.fn().mockResolvedValue({
          protocolVersion: 1, requestId: request.requestId, result: JSON.parse(JSON.stringify(makeResult())) as unknown,
        }),
        observePrivacy: vi.fn().mockResolvedValue(observation),
        close: vi.fn().mockResolvedValue(undefined),
      }),
    };

    const result = await createDockerRuntimeCoordinatorRunner(factory).execute(request, new AbortController().signal);

    expect(result.firstEntryPolicyAccess).toMatchObject({
      status: "fail",
      reasonCode: "consent_link_missing",
      consentPromptDetected: true,
      linkLocation: "none",
      link: null,
    });
  });

  it("rejects a mismatched executor response and still closes the runtime", async () => {
    const close = vi.fn().mockResolvedValue(undefined);
    const factory: DockerRuntimeSessionFactory = {
      create: vi.fn().mockResolvedValue({
        execute: vi.fn().mockResolvedValue({
          protocolVersion: 1,
          requestId: "22222222-2222-4222-8222-222222222222",
          result: makeResult(),
        }),
        close,
      }),
    };
    const runner = createDockerRuntimeCoordinatorRunner(factory);

    const error = await runner.execute(REQUEST, new AbortController().signal).catch((failure: unknown) => failure);
    expect(error).toMatchObject({ message: "transport_failed" });
    expect(readScanFailureDiagnostic(error)).toEqual({ stage: "response_validation", code: "executor_response_invalid" });
    expect(close).toHaveBeenCalledOnce();
  });

  it("closes the runtime after executor failure and does not expose its error", async () => {
    const close = vi.fn().mockResolvedValue(undefined);
    const factory: DockerRuntimeSessionFactory = {
      create: vi.fn().mockResolvedValue({
        execute: vi.fn().mockRejectedValue(new Error("private docker detail")),
        close,
      }),
    };
    const runner = createDockerRuntimeCoordinatorRunner(factory);

    const error = await runner.execute(REQUEST, new AbortController().signal).catch((failure: unknown) => failure);
    expect(error).toMatchObject({ message: "executor_failed" });
    expect(readScanFailureDiagnostic(error)).toEqual({ stage: "executor_execution", code: "executor_application_failed" });
    expect(close).toHaveBeenCalledOnce();
  });

  it("labels an unclassified runtime creation failure at its boundary", async () => {
    const runner = createDockerRuntimeCoordinatorRunner({
      create: vi.fn().mockRejectedValue(new Error("private docker detail")),
    });

    const error = await runner.execute(REQUEST, new AbortController().signal).catch((failure: unknown) => failure);
    expect(error).toMatchObject({ message: "executor_failed" });
    expect(readScanFailureDiagnostic(error)).toEqual({ stage: "runtime_session_create", code: "executor_application_failed" });
  });

  it("reports a safe cleanup category when closing the runtime fails", async () => {
    const factory: DockerRuntimeSessionFactory = {
      create: vi.fn().mockResolvedValue({
        execute: vi.fn().mockResolvedValue({
          protocolVersion: 1,
          requestId: REQUEST.requestId,
          result: JSON.parse(JSON.stringify(makeResult())) as unknown,
        }),
        close: vi.fn().mockRejectedValue(new Error("private volume path")),
      }),
    };
    const runner = createDockerRuntimeCoordinatorRunner(factory);

    await expect(runner.execute(REQUEST, new AbortController().signal)).rejects.toThrow(
      "runtime_volume_failed",
    );
  });

  it("preserves the execution failure when cleanup also fails", async () => {
    const factory: DockerRuntimeSessionFactory = {
      create: vi.fn().mockResolvedValue({
        execute: vi.fn().mockRejectedValue(new Error("broker_failed")),
        close: vi.fn().mockRejectedValue(new Error("private volume path")),
      }),
    };
    const runner = createDockerRuntimeCoordinatorRunner(factory);

    await expect(runner.execute(REQUEST, new AbortController().signal)).rejects.toThrow(
      "broker_failed",
    );
  });

  it("closes the runtime when execution is cancelled", async () => {
    const close = vi.fn().mockResolvedValue(undefined);
    const factory: DockerRuntimeSessionFactory = {
      create: vi.fn().mockResolvedValue({
        execute: vi.fn().mockRejectedValue(new Error("request_aborted")),
        close,
      }),
    };
    const runner = createDockerRuntimeCoordinatorRunner(factory);

    await expect(runner.execute(REQUEST, new AbortController().signal)).rejects.toThrow(
      "request_aborted",
    );
    expect(close).toHaveBeenCalledOnce();
  });

  it("does not create a container when the job is already aborted", async () => {
    const factory: DockerRuntimeSessionFactory = {
      create: vi.fn(),
    };
    const runner = createDockerRuntimeCoordinatorRunner(factory);
    const controller = new AbortController();
    controller.abort();

    await expect(runner.execute(REQUEST, controller.signal)).rejects.toThrow(
      "request_aborted",
    );
    expect(factory.create).not.toHaveBeenCalled();
  });

  it("preserves a categorized runtime startup failure", async () => {
    const factory: DockerRuntimeSessionFactory = {
      create: vi.fn().mockRejectedValue(new Error("runtime_coordinator_unavailable")),
    };
    const runner = createDockerRuntimeCoordinatorRunner(factory);

    await expect(runner.execute(REQUEST, new AbortController().signal)).rejects.toThrow(
      "coordinator_unavailable",
    );
  });
});

describe("observación de privacidad de la V1 y etapa de red de la V2 (mac/tiempos)", () => {
  const CONSUMED_CONTROLS = ["DS-DNS-01", "DS-TLS-01", "DS-HTTP-01", "DS-HDR-01"];
  const consumedBy = (checks: readonly { controlId: string }[]) => checks.filter(({ controlId }) => CONSUMED_CONTROLS.includes(controlId));

  async function run(request: TransportV1ExecutorRequest, executorResult: unknown) {
    const observePrivacy = vi.fn().mockResolvedValue(makePrivacyObservation());
    const factory: DockerRuntimeSessionFactory = {
      create: vi.fn().mockResolvedValue({
        execute: vi.fn().mockResolvedValue({ protocolVersion: 1, requestId: request.requestId, result: JSON.parse(JSON.stringify(executorResult)) as unknown }),
        observePrivacy,
        close: vi.fn().mockResolvedValue(undefined),
      }),
    };
    const result = await createDockerRuntimeCoordinatorRunner(factory).execute(request, new AbortController().signal);
    return { result, observePrivacy };
  }

  it("sin la marca observa la privacidad como siempre (V1 y auditoría privada no cambian)", async () => {
    const { observePrivacy } = await run(REQUEST, makeResult());
    expect(observePrivacy).toHaveBeenCalledOnce();
  });

  it("con la marca no observa la privacidad", async () => {
    const { observePrivacy } = await run({ ...REQUEST, skipPrivacyObservation: true }, makeResult());
    expect(observePrivacy).not.toHaveBeenCalled();
  });

  it("con y sin observación, lo que consume la V2 es idéntico en la ruta que fusiona controles de privacidad", async () => {
    const targetUrl = "https://sample.example.net/";
    const request: TransportV1ExecutorRequest = { ...REQUEST, profileVersion: "domain-v5", targetUrl };
    const executorResult = makeDomainV5Result("/");
    const withObservation = await run(request, executorResult);
    const skipped = await run({ ...request, skipPrivacyObservation: true }, executorResult);

    expect(withObservation.observePrivacy).toHaveBeenCalledOnce();
    expect(consumedBy(skipped.result.checks)).toEqual(consumedBy(withObservation.result.checks));
    expect(consumedBy(skipped.result.checks)).toHaveLength(5);
  });

  it("con y sin observación, checks, transportHsts y transportHeadersV2 de la etapa de red son idénticos", async () => {
    const executorResult = {
      ...makeResult(),
      transportHsts: { state: "active", maxAgeSeconds: 31_536_000, includeSubDomains: true },
      transportHeadersV2: { headersResponseStatusCode: 200 },
    };
    const withObservation = await run(REQUEST, executorResult);
    const skipped = await run({ ...REQUEST, skipPrivacyObservation: true }, executorResult);

    expect(skipped.result.checks).toEqual(withObservation.result.checks);
    expect((skipped.result as Record<string, unknown>).transportHsts).toEqual((withObservation.result as Record<string, unknown>).transportHsts);
    expect((skipped.result as Record<string, unknown>).transportHeadersV2).toEqual((withObservation.result as Record<string, unknown>).transportHeadersV2);
    expect((skipped.result as Record<string, unknown>).transportHsts).toEqual({ state: "active", maxAgeSeconds: 31_536_000, includeSubDomains: true });
  });
});

describe("createDockerRuntimeSessionFactory", () => {
  it("starts isolated broker and executor containers and removes their volume", async () => {
    activeBroker = undefined;
    const factory = createDockerRuntimeSessionFactory({
      executorImage: "development-security-executor:test",
      brokerImage: "development-security-egress-broker:test",
      dockerBinary: "/usr/bin/docker",
    });
    const runner = createDockerRuntimeCoordinatorRunner(factory);

    await expect(runner.execute(REQUEST, new AbortController().signal)).resolves.toMatchObject({
      scannerVersion: "transport-v1-network-adapter-1",
      verdict: "inconclusive",
    });

    const brokerRun = dockerCalls.find((args) => args[0] === "run" && args.includes("--name") &&
      args[args.indexOf("--name") + 1]?.startsWith("development-security-broker-"));
    const executorRun = dockerCalls.find((args) => args[0] === "run" && args.includes("--name") &&
      args[args.indexOf("--name") + 1]?.startsWith("development-security-executor-"));
    expect(dockerHostArguments.length).toBeGreaterThan(0);
    expect(dockerHostArguments.every(([flag, socket]) =>
      flag === "--host" && socket === "unix:///var/run/docker.sock",
    )).toBe(true);
    expect(brokerRun).toContain("none");
    expect(executorRun).toContain("none");
    expect(executorRun?.find((argument) => argument.includes("target=/run/development-security-egress")))
      .toContain("readonly");
    expect(dockerCalls.some((args) => args[0] === "rm" && args.includes("--force"))).toBe(true);
    expect(dockerCalls.some((args) => args[0] === "volume" && args[1] === "rm")).toBe(true);
  });

  it("connects only the broker to the configured dedicated egress network", async () => {
    const runner = createDockerRuntimeCoordinatorRunner(createDockerRuntimeSessionFactory({
      executorImage: "development-security-executor:test",
      brokerImage: "development-security-egress-broker:test",
      brokerNetwork: "development-security-egress",
    }));

    await expect(runner.execute(REQUEST, new AbortController().signal)).resolves.toMatchObject({
      verdict: "inconclusive",
    });

    const brokerRun = dockerCalls.find((args) => args[0] === "run" && args.includes("--name") &&
      args[args.indexOf("--name") + 1]?.startsWith("development-security-broker-"));
    const executorRun = dockerCalls.find((args) => args[0] === "run" && args.includes("--name") &&
      args[args.indexOf("--name") + 1]?.startsWith("development-security-executor-"));
    expect(brokerRun?.[brokerRun.indexOf("--network") + 1]).toBe("development-security-egress");
    expect(executorRun?.[executorRun.indexOf("--network") + 1]).toBe("none");
  });

  it.each([
    ["executor image", { executorImage: "--privileged", brokerImage: "broker:test" }],
    ["broker image", { executorImage: "executor:test", brokerImage: "bad image" }],
    ["startup timeout", { executorImage: "executor:test", brokerImage: "broker:test", brokerStartupTimeoutMs: 30_001 }],
    ["relative Docker socket", { executorImage: "executor:test", brokerImage: "broker:test", dockerSocketPath: "docker.sock" }],
    ["invalid broker network", { executorImage: "executor:test", brokerImage: "broker:test", brokerNetwork: "bad network" }],
  ])("rejects invalid %s configuration before invoking Docker", (_label, options) => {
    expect(() => createDockerRuntimeSessionFactory(options)).toThrow("docker_runtime_config_invalid");
    expect(spawnMock).not.toHaveBeenCalled();
  });

  it("reports a volume creation failure and hides Docker output", async () => {
    dockerBehavior.failVolumeCreate = true;
    const diagnostic = vi.fn();
    const runner = createDockerRuntimeCoordinatorRunner(createDockerRuntimeSessionFactory({
      executorImage: "executor:test",
      brokerImage: "broker:test",
      diagnostic,
    }));

    await expect(runner.execute(REQUEST, new AbortController().signal)).rejects.toThrow(
      "runtime_volume_failed",
    );
    expect(diagnostic).toHaveBeenCalledWith({
      type: "runtime_diagnostic",
      stage: "volume_create",
      code: "docker_runtime_command_failed",
    });
  });

  it("logs safe probe failure categories returned by the isolated executor", async () => {
    dockerBehavior.executorOutput = `${JSON.stringify({
      protocolVersion: 1,
      requestId: REQUEST.requestId,
      errorCode: "executor_failed",
      diagnostic: {
        category: "network_observation_unavailable",
        probeFailures: [
          { operation: "dns", code: "dns_resolution_failed" },
          { operation: "http-get", code: "connection_failed" },
        ],
      },
    })}\n`;
    const diagnostic = vi.fn();
    const runner = createDockerRuntimeCoordinatorRunner(createDockerRuntimeSessionFactory({
      executorImage: "executor:test",
      brokerImage: "broker:test",
      diagnostic,
    }));

    await expect(runner.execute(REQUEST, new AbortController().signal)).rejects.toMatchObject({
      message: "executor_failed",
      scanFailureDiagnostic: {
        stage: "executor",
        code: "executor_application_failed",
        probeFailures: [
          { operation: "dns", code: "dns_resolution_failed" },
          { operation: "http-get", code: "connection_failed" },
        ],
      },
    });
    expect(diagnostic).toHaveBeenCalledWith({
      type: "runtime_diagnostic",
      stage: "executor",
      code: "executor_application_failed",
      probeFailures: [
        { operation: "dns", code: "dns_resolution_failed" },
        { operation: "http-get", code: "connection_failed" },
      ],
    });
  });

  it("preserves a failure phase returned by the isolated executor protocol", async () => {
    dockerBehavior.executorOutput = `${JSON.stringify({
      protocolVersion: 1,
      requestId: REQUEST.requestId,
      errorCode: "executor_failed",
      failureDiagnostic: { stage: "public_policy_assessment", code: "executor_application_failed" },
    })}\n`;
    const diagnostic = vi.fn();
    const runner = createDockerRuntimeCoordinatorRunner(createDockerRuntimeSessionFactory({
      executorImage: "executor:test",
      brokerImage: "broker:test",
      diagnostic,
    }));

    await expect(runner.execute(REQUEST, new AbortController().signal)).rejects.toMatchObject({
      message: "executor_failed",
      scanFailureDiagnostic: { stage: "public_policy_assessment", code: "executor_application_failed" },
    });
    expect(diagnostic).toHaveBeenCalledWith({
      type: "runtime_diagnostic",
      stage: "public_policy_assessment",
      code: "executor_application_failed",
    });
  });

  it("categorizes a Docker process spawn error without exposing its detail", async () => {
    dockerBehavior.spawnErrorOnVolumeCreate = true;
    const runner = createDockerRuntimeCoordinatorRunner(createDockerRuntimeSessionFactory({
      executorImage: "executor:test",
      brokerImage: "broker:test",
    }));

    await expect(runner.execute(REQUEST, new AbortController().signal)).rejects.toThrow(
      "runtime_volume_failed",
    );
  });

  it("cleans the volume and reports broker initialization failures", async () => {
    dockerBehavior.failBrokerInitialization = true;
    const runner = createDockerRuntimeCoordinatorRunner(createDockerRuntimeSessionFactory({
      executorImage: "executor:test",
      brokerImage: "broker:test",
      diagnostic: vi.fn(),
    }));

    await expect(runner.execute(REQUEST, new AbortController().signal)).rejects.toThrow(
      "runtime_volume_failed",
    );
    expect(dockerCalls.some((args) => args[0] === "volume" && args[1] === "rm")).toBe(true);
  });

  it("fails closed when the broker exits before it is ready", async () => {
    dockerBehavior.brokerExitsBeforeReady = true;
    const runner = createDockerRuntimeCoordinatorRunner(createDockerRuntimeSessionFactory({
      executorImage: "executor:test",
      brokerImage: "broker:test",
    }));

    await expect(runner.execute(REQUEST, new AbortController().signal)).rejects.toThrow(
      "broker_failed",
    );
  });

  it("rejects malformed executor output and removes the runtime", async () => {
    dockerBehavior.executorOutput = "not-json";
    const runner = createDockerRuntimeCoordinatorRunner(createDockerRuntimeSessionFactory({
      executorImage: "executor:test",
      brokerImage: "broker:test",
    }));

    await expect(runner.execute(REQUEST, new AbortController().signal)).rejects.toThrow(
      "transport_failed",
    );
    expect(dockerCalls.some((args) => args[0] === "volume" && args[1] === "rm")).toBe(true);
  });

  it("stops oversized executor output and reports a generic failure", async () => {
    dockerBehavior.executorOutput = `${"x".repeat(300_000)}\n`;
    const runner = createDockerRuntimeCoordinatorRunner(createDockerRuntimeSessionFactory({
      executorImage: "executor:test",
      brokerImage: "broker:test",
    }));

    await expect(runner.execute(REQUEST, new AbortController().signal)).rejects.toThrow(
      "executor_failed",
    );
  });

  it("accepts a bounded error response from a nonzero executor exit", async () => {
    dockerBehavior.executorOutput = `${JSON.stringify({
      protocolVersion: 1,
      requestId: REQUEST.requestId,
      errorCode: "executor_failed",
    })}\n`;
    dockerBehavior.executorExitCode = 1;
    const runner = createDockerRuntimeCoordinatorRunner(createDockerRuntimeSessionFactory({
      executorImage: "executor:test",
      brokerImage: "broker:test",
    }));

    await expect(runner.execute(REQUEST, new AbortController().signal)).rejects.toThrow(
      "executor_failed",
    );
  });

  it("removes named containers and the volume if cleanup fails", async () => {
    dockerBehavior.failExecutorRemoval = true;
    const runner = createDockerRuntimeCoordinatorRunner(createDockerRuntimeSessionFactory({
      executorImage: "executor:test",
      brokerImage: "broker:test",
      diagnostic: vi.fn(),
    }));

    await expect(runner.execute(REQUEST, new AbortController().signal)).rejects.toThrow(
      "runtime_volume_failed",
    );
    expect(dockerCalls.some((args) => args[0] === "volume" && args[1] === "rm")).toBe(true);
  });

  it("treats an already absent executor container as successfully cleaned up", async () => {
    dockerBehavior.executorContainerAlreadyAbsent = true;
    const runner = createDockerRuntimeCoordinatorRunner(createDockerRuntimeSessionFactory({
      executorImage: "executor:test",
      brokerImage: "broker:test",
    }));

    await expect(runner.execute(REQUEST, new AbortController().signal)).resolves.toMatchObject({
      verdict: "inconclusive",
    });
    expect(dockerCalls.some((args) => args[0] === "volume" && args[1] === "rm")).toBe(true);
  });

  it("cleans runtime resources in dependency order", async () => {
    const runner = createDockerRuntimeCoordinatorRunner(createDockerRuntimeSessionFactory({
      executorImage: "executor:test",
      brokerImage: "broker:test",
      privacyBrowserImage: "privacy-browser:test",
      privacyEgressImage: "privacy-egress:test",
      brokerNetwork: "development-security-egress",
    }));

    await runner.execute(REQUEST, new AbortController().signal);

    const cleanupCalls = dockerCalls.filter((args) =>
      (args[0] === "rm" && args[1] === "--force") ||
      (args[0] === "network" && args[1] === "rm") ||
      (args[0] === "volume" && args[1] === "rm"));
    expect(cleanupCalls.map((args) => {
      if (args[0] === "network") return "network";
      if (args[0] === "volume") return "volume";
      const name = args[2] ?? "";
      if (name.startsWith("development-security-executor-")) return "executor";
      if (name.startsWith("development-security-privacy-browser-")) return "privacy-browser";
      if (name.startsWith("development-security-privacy-proxy-")) return "privacy-proxy";
      if (name.startsWith("development-security-broker-")) return "broker";
      return name;
    })).toEqual([
      "executor",
      "privacy-browser",
      "privacy-proxy",
      "network",
      "broker",
      "volume",
    ]);
  });

  it("intenta todos los borrados aunque fallen a la vez el ejecutor, la red, el intermediario y el volumen", async () => {
    dockerBehavior.failExecutorRemoval = true;
    dockerBehavior.failPrivacyNetworkRemoval = true;
    dockerBehavior.failBrokerRemoval = true;
    dockerBehavior.failVolumeRemoval = true;
    const runner = createDockerRuntimeCoordinatorRunner(createDockerRuntimeSessionFactory({
      executorImage: "executor:test",
      brokerImage: "broker:test",
      privacyBrowserImage: "privacy-browser:test",
      privacyEgressImage: "privacy-egress:test",
      brokerNetwork: "development-security-egress",
    }));

    await expect(runner.execute(REQUEST, new AbortController().signal)).rejects.toThrow();

    const removedContainers = dockerCalls.filter((args) => args[0] === "rm").map((args) => args[2] ?? "");
    for (const prefix of ["development-security-executor-", "development-security-privacy-browser-", "development-security-privacy-proxy-", "development-security-broker-"]) {
      expect(removedContainers.some((name) => name.startsWith(prefix))).toBe(true);
    }
    expect(dockerCalls.some((args) => args[0] === "network" && args[1] === "rm")).toBe(true);
    expect(dockerCalls.some((args) => args[0] === "volume" && args[1] === "rm")).toBe(true);
  });

  it("fails the runtime when the privacy network cannot be removed", async () => {
    dockerBehavior.failPrivacyNetworkRemoval = true;
    const diagnostic = vi.fn();
    const runner = createDockerRuntimeCoordinatorRunner(createDockerRuntimeSessionFactory({
      executorImage: "executor:test",
      brokerImage: "broker:test",
      privacyBrowserImage: "privacy-browser:test",
      privacyEgressImage: "privacy-egress:test",
      brokerNetwork: "development-security-egress",
      diagnostic,
    }));

    await expect(runner.execute(REQUEST, new AbortController().signal)).rejects.toThrow("runtime_volume_failed");
    expect(dockerCalls.filter((args) => args[0] === "network" && args[1] === "rm")).toHaveLength(3);
    expect(diagnostic).toHaveBeenCalledWith({
      type: "runtime_diagnostic",
      stage: "executor_container_cleanup",
      code: "runtime_cleanup_failed",
      attempt: 3,
      causeCode: "docker_resource_in_use",
      operation: "network_rm",
      timeoutMs: 3000,
    });
    expect(dockerCalls.some((args) =>
      args[0] === "rm" && args[2]?.startsWith("development-security-broker-"),
    )).toBe(true);
    expect(dockerCalls.some((args) => args[0] === "volume" && args[1] === "rm")).toBe(true);
  });

  it("accepts failed broker removal when the broker process closes", async () => {
    dockerBehavior.failBrokerRemoval = true;
    const runner = createDockerRuntimeCoordinatorRunner(createDockerRuntimeSessionFactory({
      executorImage: "executor:test",
      brokerImage: "broker:test",
      privacyBrowserImage: "privacy-browser:test",
      privacyEgressImage: "privacy-egress:test",
      diagnostic: vi.fn(),
    }));

    await expect(runner.execute(REQUEST, new AbortController().signal)).resolves.toMatchObject(makeResult());

    expect(dockerCalls.filter((args) =>
      args[0] === "rm" && args[2]?.startsWith("development-security-broker-"),
    )).toHaveLength(3);
    expect(activeBroker?.signalCode).toBe("SIGTERM");
    expect(dockerCalls.some((args) => args[0] === "volume" && args[1] === "rm")).toBe(true);
  });

  it("fails cleanup when broker removal fails and the process ignores termination", async () => {
    dockerBehavior.failBrokerRemoval = true;
    dockerBehavior.brokerIgnoresTermination = true;
    const runner = createDockerRuntimeCoordinatorRunner(createDockerRuntimeSessionFactory({
      executorImage: "executor:test",
      brokerImage: "broker:test",
      privacyBrowserImage: "privacy-browser:test",
      privacyEgressImage: "privacy-egress:test",
      diagnostic: vi.fn(),
    }));

    await expect(runner.execute(REQUEST, new AbortController().signal)).rejects.toThrow("runtime_volume_failed");

    expect(dockerCalls.filter((args) =>
      args[0] === "rm" && args[2]?.startsWith("development-security-broker-"),
    )).toHaveLength(3);
    expect(activeBroker?.signalCode).toBe("SIGKILL");
    expect(dockerCalls.some((args) => args[0] === "volume" && args[1] === "rm")).toBe(true);
  });

  it("retries transient container cleanup errors before failing the scan", async () => {
    dockerBehavior.executorRemovalTransientFailures = 1;
    const diagnostic = vi.fn();
    const runner = createDockerRuntimeCoordinatorRunner(createDockerRuntimeSessionFactory({
      executorImage: "executor:test",
      brokerImage: "broker:test",
      diagnostic,
    }));

    await expect(runner.execute(REQUEST, new AbortController().signal)).resolves.toMatchObject({
      verdict: "inconclusive",
    });
    expect(dockerCalls.filter((args) => args[0] === "rm" && args[2]?.startsWith("development-security-executor-")).length)
      .toBe(2);
    expect(diagnostic).toHaveBeenCalledWith({
      type: "runtime_diagnostic",
      stage: "executor_container_cleanup",
      code: "runtime_cleanup_retry",
      attempt: 1,
      causeCode: "docker_removal_in_progress",
      operation: "container_rm",
      timeoutMs: 10000,
    });
  });

  it("reports a volume cleanup failure after removing the containers", async () => {
    dockerBehavior.failVolumeRemoval = true;
    const diagnostic = vi.fn();
    const runner = createDockerRuntimeCoordinatorRunner(createDockerRuntimeSessionFactory({
      executorImage: "executor:test",
      brokerImage: "broker:test",
      diagnostic,
    }));

    await expect(runner.execute(REQUEST, new AbortController().signal)).rejects.toThrow(
      "runtime_volume_failed",
    );
    expect(dockerCalls.some((args) => args[0] === "rm" && args.includes("--force"))).toBe(true);
    expect(diagnostic).toHaveBeenCalledWith({
      type: "runtime_diagnostic",
      stage: "volume_cleanup",
      code: "runtime_cleanup_failed",
      attempt: 3,
      causeCode: "docker_resource_in_use",
      operation: "volume_rm",
      timeoutMs: 3000,
    });
  });

  it("does not let a failing diagnostic sink interrupt scanning or cleanup", async () => {
    const runner = createDockerRuntimeCoordinatorRunner(createDockerRuntimeSessionFactory({
      executorImage: "executor:test",
      brokerImage: "broker:test",
      diagnostic: () => { throw new Error("private diagnostic sink failure"); },
    }));

    await expect(runner.execute(REQUEST, new AbortController().signal)).resolves.toMatchObject({
      verdict: "inconclusive",
    });
    expect(dockerCalls.some((args) => args[0] === "volume" && args[1] === "rm")).toBe(true);
  });
});

const REQUEST: TransportV1ExecutorRequest = {
  protocolVersion: 1,
  requestId: "11111111-1111-4111-8111-111111111111",
  hostname: "sample.example.net",
  profileVersion: "transport-v1",
};

function makeResult(): Omit<ScanRunInput, "jobId" | "leaseToken" | "hostname" | "profileVersion"> {
  const observedAt = new Date("2026-11-10T12:00:00.000Z");
  const controlIds = ["DS-DNS-01", "DS-TLS-01", "DS-HTTP-01", "DS-HTTP-01", "DS-HDR-01"];
  const methods = ["DNS", "TLS", "HEAD", "GET", "GET"];
  return {
    scannerVersion: "transport-v1-network-adapter-1",
    startedAt: observedAt,
    completedAt: observedAt,
    verdict: "inconclusive",
    scope: ["/"],
    checks: methods.map((method, index) => ({
      controlId: controlIds[index],
      status: "unknown",
      required: true,
      severity: "high",
      observedAt,
      targetPath: "/",
      method,
      summary: "Fixture observation.",
      limitation: "Fixture only.",
      evidence: {},
    })),
    metrics: { requestsCount: 0, bytesCount: 0, durationMs: 0, pagesCount: 0 },
  };
}

function makeDomainV5Result(targetPath: string): ReturnType<typeof makeResult> {
  const observedAt = new Date("2026-11-27T22:00:00.000Z");
  const checks = [
    ["DS-DNS-01", "DNS"], ["DS-TLS-01", "TLS"], ["DS-TLS-02", "TLS"],
    ["DS-HTTP-01", "HEAD"], ["DS-HTTP-01", "GET"], ["DS-HDR-01", "GET"],
    ["DS-PRIV-04", "GET"], ["DS-PRIV-05", "GET"], ["DS-PRIV-06", "GET"],
    ["DS-QUAL-02", "GET"],
  ].map(([controlId, method]) => ({
    controlId,
    status: "unknown" as const,
    required: true as const,
    severity: "high",
    observedAt,
    targetPath,
    method,
    summary: "Fixture observation.",
    limitation: "Fixture only.",
    evidence: {},
  }));
  return {
    scannerVersion: "domain-v5-network-adapter-2",
    startedAt: observedAt,
    completedAt: observedAt,
    verdict: "inconclusive",
    scope: [targetPath],
    checks,
    metrics: { requestsCount: 0, bytesCount: 0, durationMs: 0, pagesCount: 0 },
  };
}

function makeDomainV4Result(): ReturnType<typeof makeResult> & Record<string, unknown> {
  const base = makeResult();
  return {
    ...base,
    scannerVersion: "domain-v4-network-adapter-7",
    checks: [...base.checks, ...base.checks],
    publicPolicyTransparencyAssessment: {
      policyVersion: "public-policy-v1",
      status: "pass",
      reasonCode: "disclosure_found",
      evidence: {
        linksFound: 1,
        pagesInspected: 1,
        unavailablePages: 0,
        accessDeniedPages: 0,
        providerMentions: 2,
        providersMissingPurpose: 0,
        categories: ["other"],
      },
    },
    publicServiceDeclarations: [
      { providerId: "openai-api", purposes: ["ai_processing"] },
      { providerId: "ionos", purposes: ["infrastructure", "email_delivery"] },
    ],
  };
}

function makePrivacyObservation(): PrivacyBrowserObservation {
  const flow = (): PrivacyBrowserFlowObservation => ({
    status: "evaluated", pageLoaded: true, consentPromptDetected: false, rejectCandidatesEvaluated: 0,
    acceptVisibleAtFirstLayer: false, rejectVisibleAtFirstLayer: false,
    actionsToAccept: 0, actionsToReject: 0, preferenceWriteAllowed: false,
    rejectionPersistedAfterReload: null, signalHostsAfterChoice: [], completedHostsAfterChoice: [],
    cookiesAfterChoice: [], storageKeysAfterChoice: [], cookieReadComplete: true, storageReadComplete: true,
    firstEntryPolicyLinks: { status: "unknown", consentComponentDetected: null, consentComponentLink: null, consentComponentDocumentAccess: "unknown", footerLink: null, footerLinkDocumentAccess: "unknown" },
    phaseEvidence: { beforeChoice: null, choiceActionAtMs: null, afterChoice: null, reloadStartedAtMs: null,
      afterReload: null, rejectionChoiceStateAfterReload: "unknown", rejectionChoiceEvidence: null,
      networkRequests: [], networkRequestsComplete: true },
  });
  return {
    protocolVersion: 1, requestId: REQUEST.requestId, hostname: REQUEST.hostname, status: "complete",
    context: { browser: "Chromium", locale: "es-ES", timezone: "Europe/Madrid", viewport: "desktop-1365x768" },
    initial: flow(), policyLinkVisit: { status: "not_applicable", link: null, documentAccess: "not_checked", navigationStartedAtMs: null, beforeNavigation: null, afterNavigation: null },
    accept: flow(), reject: flow(), requestCount: 1, blockedRequestCount: 0,
    vendorControlCoverage: "not_applicable", vendorControlCount: 0, vendorControls: [],
    requestBudgetExceeded: false, thirdPartyRequestHosts: [], receivedBytes: null,
    bannerDetected: false, candidatesEvaluated: 0,
  };
}

class FakeDockerChild extends EventEmitter {
  readonly stdin = new PassThrough();
  readonly stdout = new PassThrough();
  readonly stderr = new PassThrough();
  exitCode: number | null = null;
  signalCode: NodeJS.Signals | null = null;

  constructor(onInputEnd: () => void) {
    super();
    this.stdin.once("end", onInputEnd);
  }

  kill(signal: NodeJS.Signals = "SIGTERM"): boolean {
    this.finish(null, "", signal);
    return true;
  }

  finish(
    code: number | null,
    output = "",
    signal: NodeJS.Signals | null = null,
    errorOutput = "",
  ): void {
    if (this.stdout.writableEnded) return;
    this.exitCode = code;
    this.signalCode = signal;
    if (output.length > 0) this.stdout.write(output);
    this.stdout.end();
    if (errorOutput.length > 0) this.stderr.write(errorOutput);
    this.stderr.end();
    queueMicrotask(() => this.emit("close", code, signal));
  }
}
