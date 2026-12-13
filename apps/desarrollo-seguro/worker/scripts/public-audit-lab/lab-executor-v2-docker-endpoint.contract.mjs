import assert from "node:assert/strict";
import test from "node:test";
import {
  assertLabExecutorV2DockerContextName,
  assertLabExecutorV2LocalDockerEndpoint,
  parseLabExecutorV2ContextEndpoint,
} from "./lab-executor-v2-docker-endpoint.mjs";

test("accepts canonical local Unix socket and Windows named-pipe endpoints", () => {
  assert.deepEqual(assertLabExecutorV2LocalDockerEndpoint("unix:///var/run/docker.sock"), {
    endpoint: "unix:///var/run/docker.sock",
    transport: "unix",
  });
  assert.deepEqual(assertLabExecutorV2LocalDockerEndpoint("npipe:////./pipe/docker_engine"), {
    endpoint: "npipe:////./pipe/docker_engine",
    transport: "npipe",
  });
});

test("rejects remote, malformed and non-local endpoint schemes", () => {
  for (const endpoint of [
    "tcp://127.0.0.1:2375", "ssh://builder@example.net", "http://localhost", "unix://host/tmp/docker.sock",
    "unix:relative.sock", "unix:////tmp/docker.sock", "unix:///tmp/../run/docker.sock", "npipe://remote/pipe/docker_engine",
    "", "  unix:///var/run/docker.sock", null,
  ]) {
    assert.throws(() => assertLabExecutorV2LocalDockerEndpoint(endpoint), {
      message: "executor_v2_docker_endpoint_not_local",
    });
  }
});

test("accepts Docker context names without allowing option injection", () => {
  for (const contextName of ["default", "desktop-linux", "local+aks", "context_1.v2"]) {
    assert.equal(assertLabExecutorV2DockerContextName(contextName), contextName);
  }
  for (const contextName of ["", "--help", "../remote", "context name", "context\nname", null]) {
    assert.throws(() => assertLabExecutorV2DockerContextName(contextName), {
      message: "executor_v2_docker_context_invalid",
    });
  }
});

test("parses only JSON string output containing a local context endpoint", () => {
  assert.equal(parseLabExecutorV2ContextEndpoint(JSON.stringify("unix:///Users/dev/.docker/run/docker.sock")),
    "unix:///Users/dev/.docker/run/docker.sock");
  for (const output of ["not-json", JSON.stringify({ Host: "unix:///var/run/docker.sock" }), JSON.stringify("tcp://daemon:2375")]) {
    assert.throws(() => parseLabExecutorV2ContextEndpoint(output), {
      message: "executor_v2_docker_endpoint_not_local",
    });
  }
});
