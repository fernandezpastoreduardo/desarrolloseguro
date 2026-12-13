import { execFile as execFileCallback } from "node:child_process";
import { mkdtemp, open, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { isAbsolute, join } from "node:path";
import { promisify } from "node:util";
import process from "node:process";
import { createLabExecutorV2ImageBuildContext, LAB_EXECUTOR_V2_BASE_IMAGE } from "./lab-executor-v2-image-context.mjs";
import { assertLabExecutorV2EngineApiSupported } from "./lab-executor-v2-engine-api-support.mjs";
import {
  assertLabExecutorV2DockerContextName,
  assertLabExecutorV2LocalDockerEndpoint,
  parseLabExecutorV2ContextEndpoint,
} from "./lab-executor-v2-docker-endpoint.mjs";

const execFile = promisify(execFileCallback);
const RUN_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;
const IMAGE_REPOSITORY = "desarrolloseguro-public-audit-executor-v2";
const BASE_REPOSITORY_DIGEST = LAB_EXECUTOR_V2_BASE_IMAGE.replace(/:[^/@]+@/u, "@");
const MAX_BUFFER = 64 * 1024;
const BUILD_TIMEOUT_MS = 5 * 60 * 1000;

/** Checks the pinned local base first, builds one run-tagged image, and always removes its temporary context. */
export async function buildLabExecutorV2Image({
  runId,
  repositoryRoot,
  workerDirectory,
  pnpmStoreDirectory,
  signal,
  createContext = createLabExecutorV2ImageBuildContext,
  createIidFile = createTemporaryIidFile,
  executeDocker = executeDockerDefault,
  dockerEnvironment = process.env,
} = {}) {
  if (typeof runId !== "string" || !RUN_ID_PATTERN.test(runId)) throw new Error("executor_v2_image_build_run_id_invalid");
  if (typeof createContext !== "function" || typeof createIidFile !== "function" || typeof executeDocker !== "function") {
    throw new Error("executor_v2_image_build_configuration_invalid");
  }
  if (!isRecord(dockerEnvironment)) throw new Error("executor_v2_image_build_configuration_invalid");
  const initialDockerEnvironment = Object.freeze({ ...dockerEnvironment });
  assertNotAborted(signal);
  const dockerApiVersionOverride = initialDockerEnvironment.DOCKER_API_VERSION;
  if (dockerApiVersionOverride !== undefined) assertLabExecutorV2EngineApiSupported(dockerApiVersionOverride);
  const dockerContextOverride = initialDockerEnvironment.DOCKER_CONTEXT;
  const dockerHostOverride = initialDockerEnvironment.DOCKER_HOST;
  if (dockerContextOverride !== undefined) assertLabExecutorV2DockerContextName(dockerContextOverride);
  const contextEnvironment = { ...initialDockerEnvironment };
  delete contextEnvironment.DOCKER_HOST;
  const contextDocker = (args, options = {}) => executeDocker(args, { ...options, env: Object.freeze(contextEnvironment) });
  const dockerEndpoint = await preflightDockerEndpoint(contextDocker, signal, dockerHostOverride, dockerContextOverride);
  const engineEnvironment = { ...initialDockerEnvironment, DOCKER_HOST: dockerEndpoint };
  delete engineEnvironment.DOCKER_CONTEXT;
  const effectiveDockerEnvironment = Object.freeze(engineEnvironment);
  const executeDockerAtLocalEndpoint = (args, options = {}) => executeDocker(args, { ...options, env: effectiveDockerEnvironment });
  await preflightEngineApi(executeDockerAtLocalEndpoint, signal, dockerApiVersionOverride);

  try {
    const inspection = await executeDockerAtLocalEndpoint(
      ["image", "inspect", `--format={{json .RepoDigests}}`, LAB_EXECUTOR_V2_BASE_IMAGE],
      dockerOptions(signal),
    );
    assertNotAborted(signal);
    if (!hasPinnedBaseDigest(inspection?.stdout)) throw new Error("executor_v2_base_image_missing");
  } catch (error) {
    if (signal?.aborted) throw new Error("executor_v2_image_build_aborted", { cause: error });
    throw new Error("executor_v2_base_image_missing", { cause: error });
  }

  const image = `${IMAGE_REPOSITORY}:${runId}`;
  try {
    const existing = await inspectTaggedImageIds(image, executeDockerAtLocalEndpoint, signal);
    if (existing.length > 0) throw new Error("executor_v2_image_tag_preexisting");
  } catch (error) {
    if (error?.message === "executor_v2_image_tag_preexisting") throw error;
    throw new Error("executor_v2_image_tag_check_failed", { cause: error });
  }

  let context;
  let iidFile;
  let buildAttempted = false;
  let builtImageId;
  let result;
  let failure;
  try {
    context = await createContext({ repositoryRoot, workerDirectory, pnpmStoreDirectory });
    assertNotAborted(signal);
    if (!context || typeof context.root !== "string" || typeof context.dockerfilePath !== "string" || typeof context.destroy !== "function") {
      throw new Error("executor_v2_image_context_invalid");
    }
    iidFile = await createIidFile();
    if (!iidFile || typeof iidFile.path !== "string" || !isAbsolute(iidFile.path) ||
        typeof iidFile.read !== "function" || typeof iidFile.destroy !== "function") {
      throw new Error("executor_v2_iidfile_invalid");
    }
    buildAttempted = true;
    await executeDockerAtLocalEndpoint([
      "build", "--quiet", "--pull=false", "--iidfile", iidFile.path, "--tag", image,
      "--label", `org.desarrolloseguro.lab.run=${runId}`,
      "--label", "org.desarrolloseguro.lab.role=image-v2",
      "--file", context.dockerfilePath, context.root,
    ], { ...dockerOptions(signal), timeout: BUILD_TIMEOUT_MS });
    assertNotAborted(signal);
    builtImageId = (await iidFile.read()).trim();
    if (!isImageId(builtImageId)) throw new Error("executor_v2_image_id_invalid");
    await assertOwnedImage({ image, runId, imageId: builtImageId, executeDocker: executeDockerAtLocalEndpoint, signal });
    assertNotAborted(signal);
    result = Object.freeze({ image, imageId: builtImageId, runId });
  } catch (error) {
    failure = signal?.aborted
      ? new Error("executor_v2_image_build_aborted", { cause: error })
      : error?.message === "executor_v2_image_context_invalid"
        ? error
        : new Error("executor_v2_image_build_failed", { cause: error });
  }
  if (context && typeof context.destroy === "function") {
    try {
      await context.destroy();
    } catch (error) {
      failure = new Error("executor_v2_image_context_cleanup_failed", { cause: error });
    }
  }
  if (buildAttempted && !builtImageId && iidFile) {
    try {
      const recoveredImageId = (await iidFile.read()).trim();
      if (isImageId(recoveredImageId)) builtImageId = recoveredImageId;
    } catch { /* Missing/unreadable iidfile means ownership cannot be proven. */ }
  }
  if (iidFile) {
    try {
      await iidFile.destroy();
    } catch (error) {
      failure = new Error("executor_v2_iidfile_cleanup_failed", { cause: error });
    }
  }
  if (failure && buildAttempted) {
    try {
      await removeOwnedImageIfPresent({ image, runId, imageId: builtImageId, executeDocker: executeDockerAtLocalEndpoint });
    } catch (error) {
      failure = new Error("executor_v2_image_cleanup_failed", { cause: error });
    }
  }
  if (failure) throw failure;
  return result;
}

async function preflightDockerEndpoint(executeDocker, signal, dockerHostOverride, dockerContextOverride) {
  if (dockerContextOverride === undefined && dockerHostOverride !== undefined) {
    assertLabExecutorV2LocalDockerEndpoint(dockerHostOverride);
    return dockerHostOverride;
  }

  const args = ["context", "inspect", "--format={{json .Endpoints.docker.Host}}"];
  if (dockerContextOverride !== undefined) args.push(dockerContextOverride);
  let result;
  try {
    result = await executeDocker(args, dockerOptions(signal));
    assertNotAborted(signal);
  } catch {
    if (signal?.aborted) throw new Error("executor_v2_image_build_aborted");
    throw new Error("executor_v2_docker_context_inspection_failed");
  }
  return parseLabExecutorV2ContextEndpoint(result?.stdout);
}

async function preflightEngineApi(executeDocker, signal, dockerApiVersionOverride) {
  let output;
  try {
    output = await executeDocker(["version", "--format={{json .Server}}"], dockerOptions(signal));
    assertNotAborted(signal);
  } catch {
    if (signal?.aborted) throw new Error("executor_v2_image_build_aborted");
    throw new Error("executor_v2_engine_api_preflight_failed");
  }

  let server;
  try {
    server = JSON.parse(output?.stdout ?? "");
  } catch {
    throw new Error("executor_v2_engine_api_invalid");
  }
  if (!server || typeof server !== "object" || Array.isArray(server)) {
    throw new Error("executor_v2_engine_api_invalid");
  }
  assertLabExecutorV2EngineApiSupported(server.ApiVersion, dockerApiVersionOverride);
}

function hasPinnedBaseDigest(stdout) {
  if (typeof stdout !== "string") return false;
  try {
    const digests = JSON.parse(stdout.trim());
    return Array.isArray(digests) && digests.includes(BASE_REPOSITORY_DIGEST);
  } catch {
    return false;
  }
}

function assertNotAborted(signal) {
  if (signal?.aborted) throw new Error("executor_v2_image_build_aborted");
}

async function assertOwnedImage({ image, runId, imageId, executeDocker, signal }) {
  const metadata = await inspectImage({ imageId, executeDocker, signal });
  if (metadata.Id !== imageId || !hasExactRunImageOwnership(metadata, image, runId)) {
    throw new Error("executor_v2_image_ownership_invalid");
  }
}

async function removeOwnedImageIfPresent({ image, runId, imageId, executeDocker }) {
  if (!isImageId(imageId)) throw new Error("executor_v2_image_id_unavailable");
  const metadata = await inspectImage({ imageId, executeDocker });
  if (metadata.Id !== imageId || !hasExactRunImageOwnership(metadata, image, runId)) {
    throw new Error("executor_v2_image_ownership_invalid");
  }
  await executeDocker(["image", "rm", "--no-prune", imageId], dockerOptions());
  if ((await inspectTaggedImageIds(image, executeDocker)).length !== 0) throw new Error("executor_v2_image_removal_unverified");
}

async function inspectTaggedImageIds(image, executeDocker, signal) {
  const result = await executeDocker(
    ["image", "ls", "--quiet", "--no-trunc", "--filter", `reference=${image}`],
    dockerOptions(signal),
  );
  return typeof result?.stdout === "string" ? result.stdout.trim().split(/\s+/u).filter(Boolean) : [];
}

async function inspectImage({ imageId, executeDocker, signal }) {
  const result = await executeDocker(
    ["image", "inspect", `--format={{json .}}`, imageId],
    dockerOptions(signal),
  );
  if (typeof result?.stdout !== "string") throw new Error("executor_v2_image_inspection_invalid");
  const metadata = JSON.parse(result.stdout);
  if (!metadata || typeof metadata !== "object" || Array.isArray(metadata)) throw new Error("executor_v2_image_inspection_invalid");
  return metadata;
}

function hasExactRunImageOwnership(metadata, image, runId) {
  return Array.isArray(metadata.RepoTags) && metadata.RepoTags.length === 1 && metadata.RepoTags[0] === image &&
    metadata.Config?.Labels?.["org.desarrolloseguro.lab.run"] === runId &&
    metadata.Config?.Labels?.["org.desarrolloseguro.lab.role"] === "image-v2";
}

function isImageId(value) {
  return typeof value === "string" && /^sha256:[0-9a-f]{64}$/u.test(value);
}

async function createTemporaryIidFile() {
  const directory = await mkdtemp(join(tmpdir(), "ds-executor-v2-iid-"));
  const path = join(directory, "image.iid");
  try {
    const handle = await open(path, "wx", 0o600);
    await handle.close();
  } catch (error) {
    await rm(directory, { recursive: true, force: true });
    throw error;
  }
  return {
    path,
    read: () => readFile(path, "utf8"),
    destroy: () => rm(directory, { recursive: true, force: true }),
  };
}

function dockerOptions(signal) {
  return {
    encoding: "utf8",
    maxBuffer: MAX_BUFFER,
    shell: false,
    signal,
  };
}

async function executeDockerDefault(args, options) {
  return execFile("docker", args, {
    ...options,
    env: options.env,
  });
}

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}
