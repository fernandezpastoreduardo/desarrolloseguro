import { createChromiumSmokeDockerPlan } from "./docker-plan.mjs";
import { createChromiumSmokeNetworkAddresses } from "./network-addresses.mjs";

const BASE_IMAGE_PATTERN = /^mcr\.microsoft\.com\/playwright:v1\.65\.0-noble@sha256:[0-9a-f]{64}$/u;
const RUN_LABEL = "org.desarrolloseguro.lab.run";
const ROLE_LABEL = "org.desarrolloseguro.lab.role";

export function createChromiumSmokeImagePlan({ baseImage, runId, imageName }) {
  if (typeof baseImage !== "string" || !BASE_IMAGE_PATTERN.test(baseImage)) throw new TypeError("base image must be the pinned Playwright digest");
  if (typeof runId !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu.test(runId)) throw new TypeError("runId must be a UUID v4");
  if (imageName !== `desarrolloseguro-public-audit-smoke-v2:${runId.toLowerCase()}`) throw new TypeError("image must be run-scoped");
  return {
    dockerfilePath: "Dockerfile.chromium-smoke-v2",
    sourceDockerfilePath: "scripts/public-audit-lab/images/Dockerfile.chromium-smoke-v2",
    contextPath: "curated_temporary_context",
    baseImage,
    imageName,
    labels: { [RUN_LABEL]: runId.toLowerCase(), [ROLE_LABEL]: "image-v2" },
    buildArgs: ["--pull=false", "--file", "Dockerfile.chromium-smoke-v2", "--label", `${RUN_LABEL}=${runId.toLowerCase()}`, "--label", `${ROLE_LABEL}=image-v2`, "--tag", imageName],
    dockerfile: [
      `FROM ${baseImage}`,
      "USER root",
      "RUN apt-get update && DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends libnss3-tools && rm -rf /var/lib/apt/lists/*",
      "COPY node_modules/playwright/ /opt/public-audit-lab-v2/node_modules/playwright/",
      "COPY node_modules/playwright-core/ /opt/public-audit-lab-v2/node_modules/playwright-core/",
      "COPY scripts/public-audit-lab/chromium-smoke-v2/ /opt/public-audit-lab-v2/",
      "COPY playwright-bundle-manifest.json /opt/public-audit-lab-v2/playwright-bundle-manifest.json",
      "RUN chown -R 10001:10001 /opt/public-audit-lab-v2 && chmod -R a-w /opt/public-audit-lab-v2",
      "USER 10001:10001",
      "ENV HOME=/tmp/public-audit-lab-v2",
      "WORKDIR /opt/public-audit-lab-v2",
      "RUN node verify-playwright-bundle.mjs",
    ].join("\n"),
    pull: false,
    npmDependencyChanges: false,
  };
}

export function createChromiumSmokeRunnerPlan({ runId, baseImage, dockerNetworkInventory = [], certificateDirectory = `/tmp/public-audit-smoke-${runId}`, fixtureIdentity }) {
  const networkAddresses = createChromiumSmokeNetworkAddresses(dockerNetworkInventory, runId);
  const docker = createChromiumSmokeDockerPlan({ runId, baseImage, certificateDirectory, networkAddresses, fixtureIdentity });
  return {
    runId: docker.runId,
    pull: false,
    baseImage: docker.baseImage,
    image: createChromiumSmokeImagePlan({ baseImage, runId, imageName: docker.names.image }),
    networks: docker.networks,
    resources: docker.resources,
    names: docker.names,
    proxyFixtureConnection: docker.proxyFixtureConnection,
    sentinel: docker.sentinel,
    browserHasWorkspaceMount: false,
    browserHasDockerSocket: false,
    cleanupOrder: ["owned_containers", "owned_networks", "owned_image", "verify_no_run_resources", "verify_sentinel_present", "remove_sentinel_exact_id", "verify_sentinel_absent"],
    neverRunPrune: true,
  };
}
