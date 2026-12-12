import { createChromiumSmokeResourceNames } from "./docker-plan.mjs";

export function createChromiumSmokeCleanupPlan({ runId }) {
  if (typeof runId !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu.test(runId)) throw new TypeError("runId must be a UUID v4");
  const id = runId.toLowerCase();
  const names = createChromiumSmokeResourceNames(id);
  const resources = [
    ["fixture-network", "network", names.fixtureNetwork],
    ["browser-network", "network", names.browserNetwork],
    ["fixture", "container", names.fixture],
    ["proxy", "container", names.proxy],
    ["browser", "container", names.browser],
    ["image-v2", "image_v2", names.image],
  ];
  return resources.map(([expectedRole, resourceType, resourceName]) => ({
    operation: "inspect_owned_then_remove",
    resourceType,
    resourceName,
    expectedRunId: id,
    expectedRole,
  }));
}
