import { describe, expect, it } from "vitest";
import {
  brokerArguments,
  dockerCommandArguments,
  EGRESS_SOCKET_DIRECTORY,
  executorArguments,
  privacyBrowserArguments,
  restrictedContainerArguments,
  restrictedPrivacyBrowserArguments,
} from "./runtime-container-arguments.js";

describe("runtime container arguments", () => {
  it("builds the executor command with a networkless hardened container and read-only broker mount", () => {
    expect(executorArguments("executor:test", "job-volume", "executor-job")).toEqual([
      "run", "--interactive",
      "--name", "executor-job",
      "--network", "none",
      "--read-only",
      "--user", "1000:1000",
      "--cap-drop", "ALL",
      "--security-opt", "no-new-privileges",
      "--pids-limit", "64",
      "--memory", "256m",
      "--cpus", "0.5",
      "--tmpfs", "/tmp:rw,noexec,nosuid,size=16m,uid=1000,gid=1000",
      "--mount", `type=volume,source=job-volume,target=${EGRESS_SOCKET_DIRECTORY},readonly`,
      "executor:test",
    ]);
  });

  it("builds the broker's hardened restrictions for its supplied private network", () => {
    expect(restrictedContainerArguments("broker-private-network")).toEqual([
      "--network", "broker-private-network",
      "--read-only",
      "--user", "1000:1000",
      "--cap-drop", "ALL",
      "--security-opt", "no-new-privileges",
      "--pids-limit", "64",
      "--memory", "256m",
      "--cpus", "0.5",
      "--tmpfs", "/tmp:rw,noexec,nosuid,size=16m,uid=1000,gid=1000",
    ]);
  });

  it("builds the complete broker command with a writable private socket mount", () => {
    expect(brokerArguments("broker:test", "broker-private-network", "broker-job", "job-volume")).toEqual([
      "run", "--interactive",
      "--name", "broker-job",
      "--network", "broker-private-network",
      "--read-only",
      "--user", "1000:1000",
      "--cap-drop", "ALL",
      "--security-opt", "no-new-privileges",
      "--pids-limit", "64",
      "--memory", "256m",
      "--cpus", "0.5",
      "--tmpfs", "/tmp:rw,noexec,nosuid,size=16m,uid=1000,gid=1000",
      "--mount", `type=volume,source=job-volume,target=${EGRESS_SOCKET_DIRECTORY}`,
      "broker:test",
    ]);
  });

  it("builds the privacy browser's complete restricted resource and network arguments", () => {
    expect(restrictedPrivacyBrowserArguments("privacy-egress-network")).toEqual([
      "--network", "privacy-egress-network",
      "--read-only",
      "--user", "1001:1001",
      "--cap-drop", "ALL",
      "--security-opt", "no-new-privileges",
      "--pids-limit", "128",
      "--memory", "1024m",
      "--cpus", "1",
      "--shm-size", "128m",
      "--tmpfs", "/tmp:rw,noexec,nosuid,size=64m,uid=1001,gid=1001",
    ]);
  });

  it("builds the complete privacy browser command with its name, network policy, and image", () => {
    expect(privacyBrowserArguments(
      "development-security-privacy-browser-job123",
      "privacy-egress-network",
      "privacy-browser:test",
    )).toEqual([
      "run", "--interactive",
      "--name", "development-security-privacy-browser-job123",
      "--network", "privacy-egress-network",
      "--read-only",
      "--user", "1001:1001",
      "--cap-drop", "ALL",
      "--security-opt", "no-new-privileges",
      "--pids-limit", "128",
      "--memory", "1024m",
      "--cpus", "1",
      "--shm-size", "128m",
      "--tmpfs", "/tmp:rw,noexec,nosuid,size=64m,uid=1001,gid=1001",
      "privacy-browser:test",
    ]);
  });

  it("keeps the privacy browser command identical to main when the tracker capture flag is off", () => {
    const mainArguments = privacyBrowserArguments("browser-job", "privacy-egress-network", "privacy-browser:test");

    expect(privacyBrowserArguments("browser-job", "privacy-egress-network", "privacy-browser:test", false)).toEqual(mainArguments);
    expect(mainArguments).not.toContain("--env");
    expect(mainArguments.join(" ")).not.toContain("DS_PUBLIC_AUDIT_V2_TRACKER_CAPTURE_ENABLED");
  });

  it("forwards the tracker capture flag to the privacy browser only as an env pair before the image", () => {
    expect(privacyBrowserArguments("browser-job", "privacy-egress-network", "privacy-browser:test", true)).toEqual([
      "run", "--interactive",
      "--name", "browser-job",
      "--network", "privacy-egress-network",
      "--read-only",
      "--user", "1001:1001",
      "--cap-drop", "ALL",
      "--security-opt", "no-new-privileges",
      "--pids-limit", "128",
      "--memory", "1024m",
      "--cpus", "1",
      "--shm-size", "128m",
      "--tmpfs", "/tmp:rw,noexec,nosuid,size=64m,uid=1001,gid=1001",
      "--env", "DS_PUBLIC_AUDIT_V2_TRACKER_CAPTURE_ENABLED=true",
      "privacy-browser:test",
    ]);
  });

  it("targets a caller-supplied Docker socket without changing remaining arguments", () => {
    expect(dockerCommandArguments("/run/docker/custom.sock", ["ps", "--quiet"])).toEqual([
      "--host", "unix:///run/docker/custom.sock", "ps", "--quiet",
    ]);
  });

  it("defaults to the standard Docker socket when no socket path is supplied", () => {
    expect(dockerCommandArguments(undefined, ["version"])).toEqual([
      "--host", "unix:///var/run/docker.sock", "version",
    ]);
  });
});

describe("broker arguments and the TLS verification flag", () => {
  it("passes the flag to the broker only when it is on", () => {
    const off = brokerArguments("broker:test", "net", "name", "volume");
    expect(off).not.toContain("--env");
    expect(brokerArguments("broker:test", "net", "name", "volume", false)).toEqual(off);
    const on = brokerArguments("broker:test", "net", "name", "volume", true);
    expect(on.slice(-3)).toEqual(["--env", "DS_TRANSPORT_TLS_VERIFICATION_ENABLED=true", "broker:test"]);
  });
});
