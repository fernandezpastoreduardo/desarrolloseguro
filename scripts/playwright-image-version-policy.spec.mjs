import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

// Each Playwright base image in the Dockerfile must match the Playwright package
// that resolves the bundled Chromium in that stage. A mismatch means the image
// ships browser builds the stage does not use, so it must fail here before CI.

const dockerfile = await readFile(new URL("../Dockerfile", import.meta.url), "utf8");
const lockfile = await readFile(new URL("../pnpm-lock.yaml", import.meta.url), "utf8");
const webPackage = JSON.parse(await readFile(new URL("../apps/desarrollo-seguro/web/package.json", import.meta.url), "utf8"));
const workerPackage = JSON.parse(await readFile(new URL("../apps/desarrollo-seguro/worker/package.json", import.meta.url), "utf8"));

function imageVersionForStage(stage) {
  const match = dockerfile.match(
    new RegExp(`^FROM mcr\\.microsoft\\.com/playwright:v([\\d.]+)-noble AS ${stage}$`, "mu"),
  );
  assert.ok(match, `the ${stage} stage must be based on an official Playwright image`);
  return match[1];
}

test("the Lighthouse stage image matches the web @playwright/test pin", () => {
  assert.equal(
    imageVersionForStage("development-security-lighthouse"),
    webPackage.devDependencies["@playwright/test"],
    "image and @playwright/test must share a version so the bundled Chromium exists",
  );
});

test("the privacy browser stage image matches the worker playwright pin", () => {
  assert.equal(
    imageVersionForStage("development-security-privacy-browser"),
    workerPackage.dependencies.playwright,
    "image and worker playwright must share a version so the bundled Chromium exists",
  );
});

test("the lockfile resolves the pinned Playwright versions", () => {
  const resolvesPackage = (name, version) => {
    const escaped = `${name}@${version}`.replaceAll(".", "\\.").replaceAll("/", "\\/");
    return new RegExp(`^  '?${escaped}'?:$`, "mu").test(lockfile);
  };
  assert.ok(resolvesPackage("@playwright/test", webPackage.devDependencies["@playwright/test"]), "pnpm-lock.yaml must resolve the web @playwright/test pin");
  assert.ok(resolvesPackage("playwright", workerPackage.dependencies.playwright), "pnpm-lock.yaml must resolve the worker playwright pin");
});
