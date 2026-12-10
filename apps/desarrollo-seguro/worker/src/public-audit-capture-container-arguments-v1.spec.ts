import { describe, expect, it } from "vitest";
import {
  publicAuditCaptureContainerArgumentsV1,
  publicAuditCaptureSessionContainerArgumentsV1,
} from "./public-audit-capture-container-arguments-v1.js";

const config = {
  runId: "123e4567-e89b-42d3-a456-426614174000",
  containerName: "development-security-public-capture-123e4567-e89b-42d3-a456-426614174000",
  internalNetwork: "development-security-public-123e4567-e89b-42d3-a456-426614174000",
  image: "registry.example/worker/public-capture:1.0.0",
};

describe("public audit capture container arguments v1", () => {
  it("sets private isolated runtime limits without host mounts or Docker logs", () => {
    const args = publicAuditCaptureContainerArgumentsV1(config);

    expect(args).toContain("--read-only");
    expect(args.slice(args.indexOf("--network"), args.indexOf("--network") + 2))
      .toEqual(["--network", config.internalNetwork]);
    expect(args.slice(args.indexOf("--user"), args.indexOf("--user") + 2)).toEqual(["--user", "1001:1001"]);
    expect(args.slice(args.indexOf("--memory"), args.indexOf("--memory") + 2)).toEqual(["--memory", "1024m"]);
    expect(args.slice(args.indexOf("--memory-swap"), args.indexOf("--memory-swap") + 2))
      .toEqual(["--memory-swap", "1024m"]);
    expect(args.slice(args.indexOf("--log-driver"), args.indexOf("--log-driver") + 2))
      .toEqual(["--log-driver", "none"]);
    expect(args.slice(args.indexOf("--entrypoint"), args.indexOf("--entrypoint") + 2))
      .toEqual(["--entrypoint", "node"]);
    expect(args).toContain("--cap-drop");
    expect(args).toContain("ALL");
    expect(args).toContain("no-new-privileges");
    expect(args).toContain("/tmp:rw,noexec,nosuid,size=64m,uid=1001,gid=1001");
    expect(args).toContain("128m");
    expect(args).toContain("HOME=/tmp");
    expect(args).toContain("XDG_CACHE_HOME=/tmp/.cache");
    expect(args).toContain("DS_PUBLIC_AUDIT_PROXY_URL=http://public-capture-proxy:3128");
    expect(args).toContain("io.desarrolloseguro.runId=123e4567-e89b-42d3-a456-426614174000");
    expect(args).toContain(config.image);
    expect(args.at(-1)).toBe("apps/desarrollo-seguro/worker/dist/public-audit-capture-executor-entrypoint.js");
    expect(args).not.toContain("--mount");
    expect(args).not.toContain("-v");
    expect(args).not.toContain("--network=host");
  });

  it.each([
    { ...config, runId: "523e4567-e89b-42d3-a456-426614174000" },
    { ...config, containerName: "--network=host" },
    { ...config, internalNetwork: "development-security-public;evil" },
    { ...config, image: "image:tag --privileged" },
    { ...config, image: "/host/path:latest" },
  ])("rejects arguments that could alter Docker semantics: %o", (invalidConfig) => {
    expect(() => publicAuditCaptureContainerArgumentsV1(invalidConfig)).toThrow("public_capture_container_config_invalid");
  });

  it("uses the dedicated duplex entrypoint while retaining the same hardened container", () => {
    const args = publicAuditCaptureSessionContainerArgumentsV1(config);
    const oneShot = publicAuditCaptureContainerArgumentsV1(config);

    expect(args).toEqual(oneShot.map((value) => value === "apps/desarrollo-seguro/worker/dist/public-audit-capture-executor-entrypoint.js"
      ? "apps/desarrollo-seguro/worker/dist/public-audit-capture-session-executor-entrypoint.js"
      : value));
  });
});
