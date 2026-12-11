import { describe, expect, it } from "vitest";
import { publicAuditCaptureContainerArgumentsV2 } from "./public-audit-capture-container-arguments-v2.js";

const config = {
  runId: "123e4567-e89b-42d3-a456-426614174000",
  analysisId: "123e4567-e89b-42d3-a456-426614174001",
  containerName: "development-security-public-capture-v2-123e4567-e89b-42d3-a456-426614174000",
  internalNetwork: "development-security-public-v2-123e4567-e89b-42d3-a456-426614174000",
  image: `registry.example/browser@sha256:${"a".repeat(64)}`,
};

describe("publicAuditCaptureContainerArgumentsV2", () => {
  it("keeps Chromium on the per-run internal network with a pinned image and no host-facing resources", () => {
    const args = publicAuditCaptureContainerArgumentsV2(config);
    expect(args).toContain(config.internalNetwork);
    expect(args).toContain(config.image);
    expect(args).toContain("--read-only");
    expect(args).toContain("--cap-drop");
    expect(args).toContain("ALL");
    expect(args).toContain("--log-driver");
    expect(args).toContain("none");
    expect(args).toContain("DS_PUBLIC_AUDIT_PROXY_URL=http://public-capture-proxy:3128");
    expect(args.some((value) => value === "-p" || value === "--publish" || value === "--network=host")).toBe(false);
    expect(args.at(-1)).toBe("apps/desarrollo-seguro/worker/dist/public-audit-capture-session-executor-entrypoint-v2.js");
  });

  it("rejects mutable images and names that are not derived from the run identity", () => {
    expect(() => publicAuditCaptureContainerArgumentsV2({ ...config, image: "browser:latest" }))
      .toThrow("public_capture_v2_container_config_invalid");
    expect(() => publicAuditCaptureContainerArgumentsV2({ ...config, containerName: "caller-controlled" }))
      .toThrow("public_capture_v2_container_config_invalid");
  });
});
