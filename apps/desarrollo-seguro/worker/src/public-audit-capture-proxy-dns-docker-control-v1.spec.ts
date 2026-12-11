import { describe, expect, it, vi } from "vitest";
import type { PublicAuditCaptureRuntimeDockerV1 } from "./public-audit-capture-runtime-v1.js";
import { createPublicAuditCaptureProxyDnsDockerControlV1 } from "./public-audit-capture-proxy-dns-docker-control-v1.js";

const ANALYSIS_ID = "00000000-0000-4000-8000-000000000001";
const RUN_ID = "00000000-0000-4000-8000-000000000002";
const REQUEST_ID = "00000000-0000-4000-8000-000000000003";
const CONTAINER_ID = "a".repeat(64);

function configuration(overrides: Record<string, unknown> = {}) {
  return {
    dockerBinary: "/usr/bin/docker",
    dockerSocketPath: "/var/run/docker.sock",
    analysisId: ANALYSIS_ID,
    runId: RUN_ID,
    requestId: REQUEST_ID,
    branch: "accept_withdraw",
    maxAttempts: 300,
    signal: new AbortController().signal,
    ...overrides,
  };
}

function factsResponse(overrides: Record<string, unknown> = {}) {
  return {
    protocolVersion: 1,
    kind: "dns_facts",
    analysisId: ANALYSIS_ID,
    runId: RUN_ID,
    requestId: REQUEST_ID,
    branch: "accept_withdraw",
    status: "complete",
    causeCode: null,
    attemptsConsumed: 0,
    observations: [],
    ...overrides,
  };
}

function makeDocker(responses: string[] = []) {
  const calls: Array<{ args: string[]; input: string | undefined }> = [];
  let responseIndex = 0;
  const runDocker = vi.fn(async (_binary: string, args: string[], input?: string) => {
    calls.push({ args, input });
    if (args[0] === "inspect" && args[1]?.startsWith("--format=")) {
      return `${CONTAINER_ID}|true|${RUN_ID}|${ANALYSIS_ID}|public-audit-capture-proxy\n`;
    }
    if (args[0] === "exec") return responses[responseIndex++] ?? "";
    throw new Error("unexpected_docker_command");
  });
  return { calls, runDocker };
}

describe("public audit capture proxy DNS Docker control v1", () => {
  it("checks exact run labels and executes the fixed CLI by immutable container ID", async () => {
    const { calls, runDocker } = makeDocker([
      JSON.stringify({
        protocolVersion: 1, kind: "context_set", analysisId: ANALYSIS_ID, runId: RUN_ID,
        requestId: REQUEST_ID, branch: "accept_withdraw", phase: "before_consent",
        checkpoint: "initial", contextSequence: 1, status: "accepted",
      }) + "\n",
      JSON.stringify({
        protocolVersion: 1, kind: "context_set", analysisId: ANALYSIS_ID, runId: RUN_ID,
        requestId: REQUEST_ID, branch: "accept_withdraw", phase: "accepted",
        checkpoint: "after_action", contextSequence: 2, status: "accepted",
      }) + "\n",
      `${JSON.stringify(factsResponse())}\n`,
    ]);
    const control = createPublicAuditCaptureProxyDnsDockerControlV1(configuration() as never,
      runDocker as unknown as PublicAuditCaptureRuntimeDockerV1);

    await control.setContext("before_consent", "initial");
    await control.setContext("accepted", "after_action");
    const facts = await control.readFacts();

    expect(facts).toMatchObject({ kind: "dns_facts", attemptsConsumed: 0 });
    const execCalls = calls.filter(({ args }) => args[0] === "exec");
    expect(execCalls).toHaveLength(3);
    for (const call of execCalls) {
      expect(call.args).toEqual([
        "exec", "--interactive", CONTAINER_ID,
        "node", "/workspace/apps/desarrollo-seguro/worker/dist/public-audit-capture-proxy-dns-control-cli-entrypoint-v1.js",
      ]);
      expect(call.input?.endsWith("\n")).toBe(true);
    }
    expect(calls.filter(({ args }) => args[0] === "inspect")).toHaveLength(3);
  });

  it("rejects mismatched labels and stopped containers before exec", async () => {
    const { calls, runDocker: base } = makeDocker();
    const runDocker = vi.fn(async (binary: string, args: string[], input?: string) => {
      if (args[1]?.startsWith("--format=")) {
        return `${CONTAINER_ID}|true|${RUN_ID}|00000000-0000-4000-8000-000000000099|public-audit-capture-proxy\n`;
      }
      return base(binary, args, input);
    });
    const control = createPublicAuditCaptureProxyDnsDockerControlV1(configuration() as never,
      runDocker as unknown as PublicAuditCaptureRuntimeDockerV1);

    await expect(control.setContext("before_consent", "initial"))
      .rejects.toThrow("public_audit_capture_proxy_dns_context_update_failed");
    expect(calls.some(({ args }) => args[0] === "exec")).toBe(false);
  });

  it("fails closed when container ID, state, response framing, or response contract is invalid", async () => {
    const invalidId = makeDocker();
    const withInvalidId = vi.fn(async (_binary: string, args: string[]) => {
      if (args[0] === "inspect" && args[1]?.startsWith("--format=")) {
        return `container-name|true|${RUN_ID}|${ANALYSIS_ID}|public-audit-capture-proxy\n`;
      }
      return "";
    });
    const invalidIdControl = createPublicAuditCaptureProxyDnsDockerControlV1(configuration() as never,
      withInvalidId as unknown as PublicAuditCaptureRuntimeDockerV1);
    await expect(invalidIdControl.setContext("before_consent", "initial"))
      .rejects.toThrow("public_audit_capture_proxy_dns_context_update_failed");
    expect(invalidId.calls.some(({ args }) => args[0] === "exec")).toBe(false);

    const { runDocker } = makeDocker(["{}\n{}\n"]);
    const badResponseControl = createPublicAuditCaptureProxyDnsDockerControlV1(configuration() as never,
      runDocker as unknown as PublicAuditCaptureRuntimeDockerV1);
    await expect(badResponseControl.setContext("before_consent", "initial"))
      .rejects.toThrow("public_audit_capture_proxy_dns_control_response_invalid");
  });

  it("rejects a terminal attempt count above the quota assigned to this branch", async () => {
    const { runDocker } = makeDocker([
      JSON.stringify({
        protocolVersion: 1, kind: "context_set", analysisId: ANALYSIS_ID, runId: RUN_ID,
        requestId: REQUEST_ID, branch: "accept_withdraw", phase: "before_consent",
        checkpoint: "initial", contextSequence: 1, status: "accepted",
      }) + "\n",
      `${JSON.stringify(factsResponse({ status: "incomplete", causeCode: "dns_observation_limit_exceeded", attemptsConsumed: 2 }))}\n`,
    ]);
    const control = createPublicAuditCaptureProxyDnsDockerControlV1(configuration({ maxAttempts: 1 }) as never,
      runDocker as unknown as PublicAuditCaptureRuntimeDockerV1);

    await control.setContext("before_consent", "initial");
    await expect(control.readFacts()).rejects.toThrow("public_audit_capture_proxy_dns_control_response_invalid");
  });

  it("does not allow reading facts before an initial context or replaying the terminal read", async () => {
    const invalidControl = createPublicAuditCaptureProxyDnsDockerControlV1(configuration() as never,
      makeDocker().runDocker as unknown as PublicAuditCaptureRuntimeDockerV1);
    await expect(invalidControl.readFacts()).rejects.toThrow("public_audit_capture_proxy_dns_control_request_invalid");
    const completeControl = createPublicAuditCaptureProxyDnsDockerControlV1(configuration() as never,
      makeDocker([
        JSON.stringify({ protocolVersion: 1, kind: "context_set", analysisId: ANALYSIS_ID, runId: RUN_ID,
          requestId: REQUEST_ID, branch: "accept_withdraw", phase: "before_consent", checkpoint: "initial",
          contextSequence: 1, status: "accepted" }) + "\n",
        `${JSON.stringify(factsResponse())}\n`,
      ]).runDocker as unknown as PublicAuditCaptureRuntimeDockerV1);
    await completeControl.setContext("before_consent", "initial");
    await completeControl.readFacts();
    await expect(completeControl.readFacts()).rejects.toThrow("public_audit_capture_proxy_dns_control_closed");
  });

  it("rejects invalid configuration and does not run control after cancellation", async () => {
    const { runDocker } = makeDocker();
    expect(() => createPublicAuditCaptureProxyDnsDockerControlV1(
      configuration({ maxAttempts: 301 }) as never,
      runDocker as unknown as PublicAuditCaptureRuntimeDockerV1,
    )).toThrow("public_audit_capture_proxy_dns_control_config_invalid");
    const controller = new AbortController();
    controller.abort();
    const control = createPublicAuditCaptureProxyDnsDockerControlV1(configuration({ signal: controller.signal }) as never,
      runDocker as unknown as PublicAuditCaptureRuntimeDockerV1);
    await expect(control.setContext("before_consent", "initial")).rejects.toThrow("request_aborted");
  });
});
