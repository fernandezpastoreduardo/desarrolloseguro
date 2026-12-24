import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { findTinySafeUrlChunks, MIN_CHUNK_BYTES } from "./check-app-chunks.mjs";

async function withAssets(files, run) {
  const directory = await mkdtemp(join(tmpdir(), "ds-app-chunks-"));
  try {
    for (const [name, content] of Object.entries(files)) await writeFile(join(directory, name), content);
    return await run(directory);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

const TINY_HELPER = 'function r(t){try{return new URL(t).protocol==="https:"?t:void 0}catch{}}export{r as h};';

test("un chunk pequeño con el helper https se marca como infracción", async () => {
  const offenders = await withAssets({ "https-url-abc.js": TINY_HELPER, "index-x.js": "x".repeat(MIN_CHUNK_BYTES * 4) }, findTinySafeUrlChunks);
  assert.deepEqual(offenders.map(({ name }) => name), ["https-url-abc.js"]);
});

test("el helper dentro de un chunk de tamaño normal es válido", async () => {
  const big = `${TINY_HELPER}${"a".repeat(MIN_CHUNK_BYTES * 2)}`;
  assert.deepEqual(await withAssets({ "index-x.js": big }, findTinySafeUrlChunks), []);
});

test("un chunk pequeño sin el esquema https no se marca", async () => {
  assert.deepEqual(await withAssets({ "boot-1.js": "console.log(1)" }, findTinySafeUrlChunks), []);
});
