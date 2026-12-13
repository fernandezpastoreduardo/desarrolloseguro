import assert from "node:assert/strict";
import test from "node:test";
import { assertLabExecutorV2EngineApiSupported } from "./lab-executor-v2-engine-api-support.mjs";

test("accepts Engine Server API 1.51 and later versions", () => {
  for (const apiVersion of ["1.51", "1.56", "1.99", "2.0"]) {
    assert.deepEqual(assertLabExecutorV2EngineApiSupported(apiVersion), {
      accepted: true,
      apiVersion,
      effectiveApiVersion: apiVersion,
      minimumApiVersion: "1.51",
    });
  }
});

test("accepts a supported override no higher than the Server API", () => {
  assert.deepEqual(assertLabExecutorV2EngineApiSupported("1.56", "1.51"), {
    accepted: true,
    apiVersion: "1.56",
    effectiveApiVersion: "1.51",
    minimumApiVersion: "1.51",
  });
});

test("rejects an unsupported or malformed effective override", () => {
  for (const override of ["1.50", "1.56.0", "1.57", "v1.56"]) {
    assert.throws(() => assertLabExecutorV2EngineApiSupported("1.56", override), {
      message: override === "1.56.0" || override === "v1.56" ? "executor_v2_engine_api_invalid" : "executor_v2_engine_api_unsupported",
    });
  }
});

test("rejects versions below the Engine API minimum", () => {
  for (const apiVersion of ["1.50", "1.49", "1.0", "0.99"]) {
    assert.throws(() => assertLabExecutorV2EngineApiSupported(apiVersion), {
      message: "executor_v2_engine_api_unsupported",
    });
  }
});

test("rejects malformed or ambiguous API versions", () => {
  for (const apiVersion of ["", "v1.56", "1.56.0", "1.x", "01.56", "1.056", " 1.56", "1.56 "]) {
    assert.throws(() => assertLabExecutorV2EngineApiSupported(apiVersion), {
      message: "executor_v2_engine_api_invalid",
    });
  }
});

test("rejects non-string API versions", () => {
  for (const apiVersion of [null, undefined, 1.56, {}, []]) {
    assert.throws(() => assertLabExecutorV2EngineApiSupported(apiVersion), {
      message: "executor_v2_engine_api_invalid",
    });
  }
});
