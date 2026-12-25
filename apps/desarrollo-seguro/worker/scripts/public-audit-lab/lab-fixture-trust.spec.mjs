import { describe, expect, it, vi } from "vitest";
import { trustFixtureCertificate } from "./lab-fixture-trust.mjs";

describe("public audit lab fixture trust for the V2 browser", () => {
  it("adds the fixture certificate flag to every launch, keeping the caller's own arguments", async () => {
    const launched = [];
    const browserType = { launch: vi.fn(async (options) => { launched.push(options); return {}; }) };

    trustFixtureCertificate(browserType);
    await browserType.launch({ headless: true, args: ["--disable-sync"] });
    await browserType.launch({ headless: true });

    expect(launched[0].args).toEqual(["--disable-sync", "--ignore-certificate-errors"]);
    expect(launched[0].headless).toBe(true);
    expect(launched[1].args).toEqual(["--ignore-certificate-errors"]);
  });
});
