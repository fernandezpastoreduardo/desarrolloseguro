import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const scriptPath = fileURLToPath(
  new URL("./run-sonarqube-scan.sh", import.meta.url),
);

// Carga el script sin ejecutar el escaneo ni tocar Docker o Sonar.
function callScanFunction(name, os) {
  const result = spawnSync(
    "bash",
    ["-c", `source "$1" && ${name} "$2"`, "bash", scriptPath, os],
    { encoding: "utf8" },
  );
  assert.equal(result.status, 0, result.stderr);
  return result.stdout.trim();
}

test("Linux usa la red del host y SonarQube en 127.0.0.1", () => {
  assert.equal(callScanFunction("docker_network_for_os", "Linux"), "host");
  assert.equal(
    callScanFunction("sonar_host_url_for_os", "Linux"),
    "http://127.0.0.1:9000",
  );
});

test("macOS y otros SO mantienen bridge y host.docker.internal", () => {
  for (const os of ["Darwin", "Windows_NT"]) {
    assert.equal(callScanFunction("docker_network_for_os", os), "bridge");
    assert.equal(
      callScanFunction("sonar_host_url_for_os", os),
      "http://host.docker.internal:9000",
    );
  }
});
