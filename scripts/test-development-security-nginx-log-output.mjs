// Runs the production nginx configuration in an ephemeral container and checks
// that no full IPv4 address reaches the container's stdout or stderr (Docker json-file),
// for normal requests and for requests that provoke client and upstream errors.
// Requires a local Docker daemon and the nginx image already present; it pulls nothing.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const IMAGE = "nginx:1.30-alpine";
const CONFIG_PATH = resolve(process.argv[2] ?? "docker/nginx-development-security.conf");
const IPV4 = /\b(?:(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)\.){3}(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)\b/u;
const containerName = `ds-nginx-log-test-${process.pid}`;
const workDir = mkdtempSync(join(tmpdir(), "ds-nginx-log-test-"));

function run(command, args, options = {}) {
  const result = spawnSync(command, args, { encoding: "utf8", ...options });
  if (result.error) throw result.error;
  return result;
}

function docker(args) {
  return run("docker", args);
}

function cleanup() {
  docker(["rm", "-f", containerName]);
  rmSync(workDir, { recursive: true, force: true });
}

try {
  // Stub static content, CSP snippet and internal CA so the production config loads unchanged.
  const htmlDir = join(workDir, "html");
  mkdirSync(join(htmlDir, "desarrollo-seguro"), { recursive: true });
  mkdirSync(join(htmlDir, "app"), { recursive: true });
  writeFileSync(join(htmlDir, "desarrollo-seguro", "index.html"), "<!doctype html><title>t</title>\n");
  writeFileSync(join(htmlDir, "app", "index.html"), "<!doctype html><title>t</title>\n");
  // Unreadable by the nginx worker user: open() fails and nginx logs a file error with the client address.
  const unreadablePath = join(htmlDir, "sin-permiso-ds-test.txt");
  writeFileSync(unreadablePath, "secreto\n");
  chmodSync(unreadablePath, 0o000);
  const snippetPath = join(workDir, "csp.conf");
  writeFileSync(snippetPath, "add_header Content-Security-Policy \"default-src 'self'\" always;\n");
  const caPath = join(workDir, "internal_tls_ca.crt");
  const openssl = run("openssl", [
    "req", "-x509", "-newkey", "ec", "-pkeyopt", "ec_paramgen_curve:prime256v1", "-nodes",
    "-keyout", join(workDir, "key.pem"), "-out", caPath, "-days", "1", "-subj", "/CN=ds-test-ca",
  ]);
  assert.equal(openssl.status, 0, `openssl failed: ${openssl.stderr}`);
  chmodSync(caPath, 0o644);

  // The upstream name resolves to loopback with nothing listening on 3001, so the proxy fails with 502.
  const started = docker([
    "run", "--detach", "--name", containerName, "--network", "none",
    "--add-host", "development-security-api:127.0.0.1",
    "--volume", `${CONFIG_PATH}:/etc/nginx/conf.d/default.conf:ro`,
    "--volume", `${snippetPath}:/etc/nginx/snippets/development-security-csp.conf:ro`,
    "--volume", `${htmlDir}:/usr/share/nginx/html:ro`,
    "--volume", `${caPath}:/run/secrets/internal_tls_ca.crt:ro`,
    IMAGE,
  ]);
  assert.equal(started.status, 0, `docker run failed: ${started.stderr}`);

  let ready = false;
  for (let attempt = 0; attempt < 40 && !ready; attempt += 1) {
    ready = docker(["exec", containerName, "wget", "-q", "-O", "/dev/null", "http://127.0.0.1:8080/"]).status === 0;
    if (!ready) run("sh", ["-c", "sleep 0.25"]);
  }
  assert.ok(ready, "nginx did not answer on 8080 inside the ephemeral container");

  const requests = [
    { path: "/", expected: 200 },
    { path: "/desarrollo-seguro/", expected: 200 },
    { path: "/app/", expected: 200 },
    { path: "/no-existe-ds-test", expected: 404 },
    { path: "/sin-permiso-ds-test.txt", expected: 404 },
    { path: "/api/desarrollo-seguro/v1/health", expected: 502 },
  ];
  const statuses = [];
  for (const request of requests) {
    const probe = docker([
      "exec", containerName, "sh", "-c",
      'wget -S -O /dev/null "http://127.0.0.1:8080$1" 2>&1 || true', "sh", request.path,
    ]);
    const codes = [...probe.stdout.matchAll(/HTTP\/1\.[01] (\d{3})/gu)].map((m) => Number(m[1]));
    const status = codes.at(-1);
    assert.equal(status, request.expected, `GET ${request.path} returned ${status}, expected ${request.expected}`);
    statuses.push(`${request.expected} ${request.path}`);
  }

  // Malformed request line/header provokes a 400 that nginx logs at info level.
  const malformed = docker([
    "exec", containerName, "sh", "-c",
    "printf 'GET / HTTP/1.1\\r\\nHost: x\\r\\nMalformed header line\\r\\n\\r\\n' | nc -w 2 127.0.0.1 8080 || true",
  ]);
  assert.match(malformed.stdout, /HTTP\/1\.[01] 400/u, "malformed request must provoke a 400");
  statuses.push("400 malformed header");

  const logs = run("docker", ["logs", containerName]);
  const stdoutLines = logs.stdout.split("\n");
  const stderrLines = logs.stderr.split("\n");
  // nginx prints its startup banner ("OS: Linux <kernel>") at notice level before the error_log
  // level applies. A kernel release such as 6.18.33.2 is dotted-quad shaped but is not a client
  // address, so that single banner line is excluded; every other line is checked.
  const STARTUP_BANNER = /\[notice\] \d+#\d+: OS: Linux /u;
  const leaks = (lines) =>
    lines.filter((line) => !STARTUP_BANNER.test(line) && IPV4.test(line)).map((line) => line.slice(0, 200));

  const stdoutLeaks = leaks(stdoutLines);
  const stderrLeaks = leaks(stderrLines);
  assert.deepEqual(stdoutLeaks, [], `full IPv4 address on stdout: ${stdoutLeaks.join(" | ")}`);
  assert.deepEqual(stderrLeaks, [], `full IPv4 address on stderr: ${stderrLeaks.join(" | ")}`);

  process.stdout.write(
    `nginx log output passed: no full IPv4 on stdout/stderr. Requests served: ${statuses.join("; ")}\n` +
      `stdout lines: ${stdoutLines.filter(Boolean).length}; stderr lines: ${stderrLines.filter(Boolean).length}\n`,
  );
} finally {
  cleanup();
}
