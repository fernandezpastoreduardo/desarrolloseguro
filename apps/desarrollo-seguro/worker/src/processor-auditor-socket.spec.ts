import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { assessProcessorTransparency } from "@desarrolloseguro/core";
import { ProcessorAuditorClient } from "./processor-auditor-client.js";
import { startProcessorAuditor } from "./processor-auditor-server.js";

describe("processor auditor Unix socket", () => {
  let directory: string | undefined;
  let server: Awaited<ReturnType<typeof startProcessorAuditor>> | undefined;

  afterEach(async () => {
    await server?.close();
    server = undefined;
    if (directory) await rm(directory, { recursive: true, force: true });
    directory = undefined;
  });

  it("preserves the runner failure category and number of completed operations", async () => {
    directory = await mkdtemp(join(tmpdir(), "ds-audit-"));
    const socketPath = join(directory, "processor-auditor.sock");
    const uid = process.getuid?.() ?? 0;
    const gid = process.getgid?.() ?? 0;
    server = await startProcessorAuditor(
      {},
      { socketPath, socketUid: uid, socketGid: gid },
      undefined,
      async () => ({
        status: "failed",
        completedOperations: 2,
        totalOperations: 7,
        failedOperation: "dependency_inventory",
        reasonCode: "internal_audit_resource_unavailable",
      }),
    );
    const client = new ProcessorAuditorClient({ socketPath, expectedSocketUid: uid, expectedSocketGid: gid });

    await expect(client.readInternalAuditResult()).resolves.toMatchObject({
      kind: "execution",
      result: {
        outcome: "failed",
        completedOperations: 2,
        totalOperations: 7,
        failedOperation: "dependency_inventory",
        reasonCode: "internal_audit_resource_unavailable",
      },
    });
  });

  it("reports a disabled internal audit as a configuration category", async () => {
    directory = await mkdtemp(join(tmpdir(), "ds-audit-disabled-"));
    const socketPath = join(directory, "processor-auditor.sock");
    const uid = process.getuid?.() ?? 0;
    const gid = process.getgid?.() ?? 0;
    server = await startProcessorAuditor({}, { socketPath, socketUid: uid, socketGid: gid });
    const client = new ProcessorAuditorClient({ socketPath, expectedSocketUid: uid, expectedSocketGid: gid });

    await expect(client.readInternalAuditResult()).resolves.toMatchObject({
      kind: "execution",
      result: {
        outcome: "failed",
        completedOperations: 0,
        totalOperations: null,
        reasonCode: "internal_audit_disabled",
      },
    });
  });

  it("returns only the assessment for the fixed inventory operation", async () => {
    directory = await mkdtemp(join(tmpdir(), "ds-processor-auditor-"));
    const socketPath = join(directory, "processor-auditor.sock");
    const uid = process.getuid?.() ?? 0;
    const gid = process.getgid?.() ?? 0;
    const expected = assessProcessorTransparency({ status: "auditor_error" });
    server = await startProcessorAuditor({}, { socketPath, socketUid: uid, socketGid: gid }, async () => expected);
    const client = new ProcessorAuditorClient({
      socketPath,
      expectedSocketUid: uid,
      expectedSocketGid: gid,
    });

    await expect(client.read()).resolves.toEqual(expected);
  });
});
