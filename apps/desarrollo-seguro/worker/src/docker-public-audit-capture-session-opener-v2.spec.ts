import { describe, expect, it, vi } from "vitest";
import {
  openDockerPublicAuditCaptureSessionV2,
  type PublicAuditCaptureRuntimeDockerV2,
  type PublicAuditCaptureSessionOpenV2,
  type PublicAuditCaptureSessionOpenerDependenciesV2,
} from "./docker-public-audit-capture-session-opener-v2.js";
import { createPublicAuditCaptureFactsRowBudgetV2 } from "./public-audit-capture-facts-row-budget-v2.js";

const identity = {
  analysisId: "123e4567-e89b-42d3-a456-426614174000",
  runId: "123e4567-e89b-42d3-a456-426614174001",
  requestId: "123e4567-e89b-42d3-a456-426614174002",
  requestedHostname: "example.org",
};
const configuration = {
  dockerBinary: "/usr/local/bin/docker",
  dockerSocketPath: "/var/run/docker.sock",
  egressNetwork: "public-egress",
  captureImage: `registry.example/browser@sha256:${"a".repeat(64)}`,
  proxyImage: `registry.example/proxy@sha256:${"b".repeat(64)}`,
};

describe("openDockerPublicAuditCaptureSessionV2", () => {
  it("creates isolated resources and applies DNS context before canonical checkpoint capture", async () => {
    const calls: string[] = [];
    const dockerArgs: string[][] = [];
    const browser = {
      captureCheckpoint: vi.fn(async (attribution) => {
        calls.push(`capture:${attribution.phase}:${attribution.checkpoint}`);
        return { ...identity, ...attribution };
      }),
      composeCheckpoint: vi.fn((attribution, observation, dnsFacts) => {
        calls.push(`compose:${attribution.phase}:${attribution.checkpoint}`);
        return { observation, dnsFacts };
      }),
      close: vi.fn(async () => { calls.push("browser:close"); }),
    };
    const dependencies = makeDependencies(calls, dockerArgs, browser);
    const input = sessionInput({ deadlineAt: 200 });
    dependencies.now = input.now;
    const session = await openDockerPublicAuditCaptureSessionV2(input, dependencies);

    const first = { branch: "reject", phase: "before_consent", checkpoint: "initial" } as const;
    const second = { branch: "reject", phase: "rejected", checkpoint: "after_action" } as const;
    await session.captureCheckpoint(first, { signal: new AbortController().signal, reserve: vi.fn() });
    await session.captureCheckpoint(second, { signal: new AbortController().signal, reserve: vi.fn() });
    await session.close(new AbortController().signal);

    expect(calls).toEqual([
      "docker:network:create", "docker:run:--detach", "docker:network:connect",
      "docker:exec:development-security-public-proxy-v2-123e4567-e89b-42d3-a456-426614174001",
      "dns:before_consent:initial", "capture:before_consent:initial", "dns-read:before_consent:initial",
      "compose:before_consent:initial", "dns:rejected:after_action", "capture:rejected:after_action",
      "dns-read:rejected:after_action", "compose:rejected:after_action", "browser:close", "dns:close",
      "docker:rm:--force", "docker:rm:--force", "docker:network:rm",
    ]);
    expect(dockerArgs[0]).toContain("--internal");
    expect(dockerArgs[1]).toContain("--network");
    expect(dockerArgs[1]).toContain("public-egress");
    expect(dockerArgs[2]).toContain("public-capture-proxy");
    expect(dockerArgs[3]).toContain("exec");
    expect(dockerArgs[3]).toContain("node");
    expect(dockerArgs[3].join(" ")).toContain("127.0.0.1");
    expect(dockerArgs[3].join(" ")).toContain("3128");
    expect(dockerArgs[3]).not.toContain("logs");
    expect(vi.mocked(dependencies.openBrowser).mock.calls[0]?.[0].dockerArgs).toContain(
      "development-security-public-v2-123e4567-e89b-42d3-a456-426614174001",
    );
    expect(vi.mocked(dependencies.openBrowser).mock.calls[0]?.[0].dockerArgs).not.toContain("public-egress");
    const browserInput = vi.mocked(dependencies.openBrowser).mock.calls[0]?.[0];
    expect(browserInput?.rowBudget).toBe(input.rowBudget);
    expect(browserInput?.reserve).toBe(input.reserve);
    expect(browserInput?.allocate).toBe(input.allocate);
    expect(browserInput?.now).toBe(input.now);
    expect(dockerArgs.slice(-3).map((args) => args.slice(0, 3))).toEqual([
      ["rm", "--force", "development-security-public-capture-v2-123e4567-e89b-42d3-a456-426614174001"],
      ["rm", "--force", "development-security-public-proxy-v2-123e4567-e89b-42d3-a456-426614174001"],
      ["network", "rm", "development-security-public-v2-123e4567-e89b-42d3-a456-426614174001"],
    ]);
  });

  it("rejects an attribution out of sequence without invoking the browser", async () => {
    const calls: string[] = [];
    const browser = { captureCheckpoint: vi.fn(), composeCheckpoint: vi.fn(), close: vi.fn(async () => undefined) };
    const dependencies = makeDependencies(calls, [], browser);
    const session = await openDockerPublicAuditCaptureSessionV2(sessionInput(), dependencies);
    await expect(session.captureCheckpoint(
      { branch: "reject", phase: "rejected", checkpoint: "after_action" },
      { signal: new AbortController().signal, reserve: vi.fn() },
    )).rejects.toThrow("public_audit_capture_runtime_v2_checkpoint_invalid");
    expect(browser.captureCheckpoint).not.toHaveBeenCalled();
    await session.close(new AbortController().signal);
  });

  it("rejects a row-budget identity mismatch before creating Docker resources", async () => {
    const dockerArgs: string[][] = [];
    const dependencies = makeDependencies([], dockerArgs, {
      captureCheckpoint: vi.fn(), composeCheckpoint: vi.fn(), close: vi.fn(),
    });
    await expect(openDockerPublicAuditCaptureSessionV2(sessionInput({
      rowBudget: createPublicAuditCaptureFactsRowBudgetV2(identity.runId),
    }), dependencies)).rejects.toThrow("public_audit_capture_runtime_v2_config_invalid");
    expect(dockerArgs).toEqual([]);
  });

  it("rejects a malformed row-budget port before creating Docker resources", async () => {
    const dockerArgs: string[][] = [];
    const dependencies = makeDependencies([], dockerArgs, {
      captureCheckpoint: vi.fn(), composeCheckpoint: vi.fn(), close: vi.fn(),
    });
    await expect(openDockerPublicAuditCaptureSessionV2(sessionInput({
      rowBudget: { analysisId: identity.analysisId },
    } as Partial<PublicAuditCaptureSessionOpenV2>), dependencies))
      .rejects.toThrow("public_audit_capture_runtime_v2_config_invalid");
    expect(dockerArgs).toEqual([]);
  });

  it("cleans up partially created Docker resources when browser startup fails", async () => {
    const dockerArgs: string[][] = [];
    const dependencies = makeDependencies([], dockerArgs, {
      captureCheckpoint: vi.fn(), composeCheckpoint: vi.fn(), close: vi.fn(),
    });
    dependencies.openBrowser = vi.fn(async () => { throw new Error("sensitive detail"); });
    await expect(openDockerPublicAuditCaptureSessionV2(sessionInput(), dependencies))
      .rejects.toThrow("public_audit_capture_runtime_v2_open_failed");
    expect(dockerArgs.slice(-3).map((args) => args.slice(0, 2))).toEqual([
      ["rm", "--force"], ["rm", "--force"], ["network", "rm"],
    ]);
  });

  it("rejects an expired monotonic deadline before creating Docker resources", async () => {
    const dockerArgs: string[][] = [];
    const dependencies = makeDependencies([], dockerArgs, {
      captureCheckpoint: vi.fn(), composeCheckpoint: vi.fn(), close: vi.fn(),
    });
    await expect(openDockerPublicAuditCaptureSessionV2(sessionInput({ deadlineAt: 199, now: () => 200 }), dependencies))
      .rejects.toThrow("public_audit_capture_runtime_v2_config_invalid");
    expect(dockerArgs).toEqual([]);
  });

  it("bounds proxy readiness by the monotonic session deadline", async () => {
    vi.useFakeTimers();
    const dockerArgs: string[][] = [];
    const dependencies = makeDependencies([], dockerArgs, {
      captureCheckpoint: vi.fn(), composeCheckpoint: vi.fn(), close: vi.fn(),
    });
    let time = 100;
    const now = () => { const current = time; time += 10; return current; };
    dependencies.runDocker = vi.fn(async (_binary, args) => {
      dockerArgs.push(args);
      return "";
    });
    const pending = openDockerPublicAuditCaptureSessionV2(sessionInput({ deadlineAt: 180, now }), dependencies);
    const observed = pending.then(() => null, (error: unknown) => error);
    await vi.advanceTimersByTimeAsync(50);
    await expect(observed).resolves.toMatchObject({ message: "public_audit_capture_runtime_v2_open_failed" });
    expect(dockerArgs.filter((args) => args[0] === "exec")).toHaveLength(2);
    expect(vi.mocked(dependencies.runDocker).mock.calls.filter(([, args]) => args[0] === "exec")
      .every(([, , , , , , timeoutMs]) => timeoutMs !== undefined && timeoutMs <= 50)).toBe(true);
    expect(vi.mocked(dependencies.openBrowser)).not.toHaveBeenCalled();
  });
});

function makeDependencies(
  calls: string[],
  dockerArgs: string[][],
  browser: {
    captureCheckpoint: (attribution: never, context: never) => Promise<unknown>;
    composeCheckpoint: (attribution: never, observation: unknown, dnsFacts: unknown) => unknown;
    close: (signal: AbortSignal) => Promise<void>;
  },
): PublicAuditCaptureSessionOpenerDependenciesV2 {
  const runDocker: PublicAuditCaptureRuntimeDockerV2 = async (_binary, args) => {
    calls.push(`docker:${args[0]}:${args[1]}`);
    dockerArgs.push(args);
    return args[0] === "exec" ? "ready\n" : "";
  };
  return {
    runDocker,
    createDnsContext: () => ({
      async setContext(phase: string, checkpoint: string) { calls.push(`dns:${phase}:${checkpoint}`); },
      async readFacts(attribution) {
        calls.push(`dns-read:${attribution.phase}:${attribution.checkpoint}`);
        return [];
      },
      async close() { calls.push("dns:close"); },
    }),
    openBrowser: vi.fn(async (input) => { void input; return browser; }),
  };
}

function sessionInput(overrides: Partial<PublicAuditCaptureSessionOpenV2> = {}): PublicAuditCaptureSessionOpenV2 {
  const now = () => 100;
  const reserve = vi.fn(() => {});
  const allocate = <T>(factory: () => T): T => factory();
  return {
    configuration,
    identity,
    targetUrl: "https://example.org/",
    branch: "reject" as const,
    deadlineAt: 50_000,
    signal: new AbortController().signal,
    rowBudget: createPublicAuditCaptureFactsRowBudgetV2(identity.analysisId),
    reserve,
    allocate,
    now,
    ...overrides,
  };
}
