import { Buffer } from "node:buffer";
import { describe, expect, it } from "vitest";
import { buildSeedModuleFromBytes, SEED_SOURCE } from "./generate-privacy-tracker-seed.mjs";
import { sha256Hex } from "./privacy-tracker-seed-normalizer.mjs";

const LIST = Buffer.from("# Title: sample\n0.0.0.0 tracker.com\n0.0.0.0 api.tracker.com\n", "utf8");

/** Fuente de prueba cuyo hash coincide con el contenido sintético, para ejercitar el camino feliz. */
const SYNTHETIC_SOURCE = { ...SEED_SOURCE, sha256: sha256Hex(LIST) };

describe("buildSeedModuleFromBytes", () => {
  it("generates the module when the bytes match the pinned SHA-256", () => {
    const { module, stats } = buildSeedModuleFromBytes(LIST, SYNTHETIC_SOURCE);
    expect(stats.accepted).toBe(2);
    expect(module).toContain(`// SHA-256 del fichero descargado: ${SYNTHETIC_SOURCE.sha256}`);
    expect(module).toContain("export const PRIVACY_TRACKER_SEED_V1_DOMAINS: string = `\napi.tracker.com\ntracker.com\n`;");
  });

  it("refuses to generate when the bytes differ from the pinned SHA-256", () => {
    const tampered = Buffer.from("# Title: sample\n0.0.0.0 evil.example\n", "utf8");
    expect(() => buildSeedModuleFromBytes(tampered, SYNTHETIC_SOURCE)).toThrow("sha256_mismatch");
  });

  it("pins the SHA-256 of the downloaded tracking list as 64 lowercase hexadecimal characters", () => {
    expect(SEED_SOURCE.sha256).toMatch(/^[0-9a-f]{64}$/u);
    expect(SEED_SOURCE.sha256).toBe("f1de1c81739ce2480b1dea890e9be6a1212008b19318b585102cc64e7013b0f1");
  });

  it("states one license: Unlicense from the repository, with the origin notice kept", () => {
    expect(SEED_SOURCE.licenseNote.license).toContain("Unlicense");
    expect(SEED_SOURCE.licenseNote.license).not.toContain("MIT");
    expect(SEED_SOURCE.licenseNote.note).toContain("MIT");
  });
});
