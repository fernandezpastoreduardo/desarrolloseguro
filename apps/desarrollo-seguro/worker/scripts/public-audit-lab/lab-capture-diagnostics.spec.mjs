import { describe, expect, it } from "vitest";
import {
  createLabCaptureFailureDiagnostic,
  parseLabCaptureDiagnostics,
} from "./lab-capture-diagnostics.mjs";

const validRecord = {
  event: "lab_capture_docker_diagnostic",
  stage: "docker_cli_exited",
  exitCode: 1,
  signal: null,
  stdoutBytes: 0,
  stderrBytes: 48,
  errorCode: "lab_capture_nss_bootstrap_failed",
  stderrComponent: "unknown",
  stderrErrorType: "unknown",
  stderrFailureKind: "none",
  missingDependency: "unknown",
};

describe("public audit LAB capture diagnostics", () => {
  it("keeps only the fixed stage, process counts and allowlisted error code", () => {
    expect(parseLabCaptureDiagnostics(JSON.stringify(validRecord))).toEqual([validRecord]);
    expect(parseLabCaptureDiagnostics(JSON.stringify({ ...validRecord, errorCode: "docker_network_missing" })))
      .toEqual([{ ...validRecord, errorCode: "docker_network_missing" }]);
    expect(parseLabCaptureDiagnostics(JSON.stringify({ ...validRecord, errorCode: "lab_docker_capture_network_invalid" })))
      .toEqual([{ ...validRecord, errorCode: "lab_docker_capture_network_invalid" }]);
    for (const missingDependency of ["puppeteer_core", "lighthouse", "postgres_client"]) {
      expect(parseLabCaptureDiagnostics(JSON.stringify({ ...validRecord, missingDependency })))
        .toEqual([{ ...validRecord, missingDependency }]);
    }
  });

  it("keeps only allowlisted Docker command categories and classified failure codes", () => {
    expect(parseLabCaptureDiagnostics(JSON.stringify({
      event: "lab_capture_docker_command_failure",
      command: "network",
      errorCode: "docker_runtime_command_failed",
    }))).toEqual([{
      event: "lab_capture_docker_command_failure",
      command: "network",
      errorCode: "docker_runtime_command_failed",
    }]);
    expect(parseLabCaptureDiagnostics(JSON.stringify({
      event: "lab_capture_docker_command_failure",
      command: "network --name private-host",
      errorCode: "docker_runtime_command_failed",
    }))).toEqual([]);
    expect(parseLabCaptureDiagnostics(JSON.stringify({
      event: "lab_capture_docker_command_failure",
      command: "network",
      errorCode: "raw stderr https://secret.example",
    }))).toEqual([]);
  });

  it("drops raw stderr, arguments, URLs, evidence, and unknown error strings", () => {
    const raw = JSON.stringify({
      ...validRecord,
      errorCode: "TLS failed for https://private.example/path",
      stderr: "cookie=value; <html>private evidence</html>",
      dockerArguments: ["--env", "SECRET=value"],
    });
    expect(parseLabCaptureDiagnostics(raw)).toEqual([]);
    expect(parseLabCaptureDiagnostics(JSON.stringify({
      ...validRecord,
      errorCode: "node_internal_failure",
    }))).toEqual([]);
    expect(parseLabCaptureDiagnostics(JSON.stringify({
      ...validRecord,
      errorCode: "lab_docker_secret_hostname_private_path",
    }))).toEqual([]);
    expect(parseLabCaptureDiagnostics(JSON.stringify({
      ...validRecord,
      stderrComponent: "private/path/to/module.js",
    }))).toEqual([]);
    expect(parseLabCaptureDiagnostics(JSON.stringify({
      ...validRecord,
      stderrErrorType: "TypeError from /private/path",
    }))).toEqual([]);
    expect(parseLabCaptureDiagnostics(JSON.stringify({
      ...validRecord,
      stderrFailureKind: "module_not_found /private/package",
    }))).toEqual([]);
    expect(parseLabCaptureDiagnostics(JSON.stringify({
      ...validRecord,
      missingDependency: "@private/package/path",
    }))).toEqual([]);
    expect(parseLabCaptureDiagnostics(JSON.stringify({
      ...validRecord,
      extra: "unrecognized",
    }))).toEqual([]);
  });

  it("limits trace size and ignores malformed or partial records", () => {
    expect(parseLabCaptureDiagnostics("x".repeat(16 * 1024 + 1))).toEqual([]);
    expect(parseLabCaptureDiagnostics(`${JSON.stringify(validRecord)}\n{partial`)).toEqual([validRecord]);
  });

  it("projects failed runner output without exposing the original error text", () => {
    expect(createLabCaptureFailureDiagnostic(new Error("https://secret.example/raw?token=abc"), [
      validRecord,
      { ...validRecord, stderr: "raw material" },
    ])).toEqual({
      event: "lab_capture_session_failure",
      causeCode: "public_audit_capture_session_failed",
      docker: [validRecord],
    });
    expect(createLabCaptureFailureDiagnostic(new Error("lab_docker_secret_hostname_private_path"), []))
      .toEqual({
        event: "lab_capture_session_failure",
        causeCode: "public_audit_capture_session_failed",
        docker: [],
      });
  });
});
