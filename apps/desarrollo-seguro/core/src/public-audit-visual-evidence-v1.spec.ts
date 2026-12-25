import { describe, expect, it } from "vitest";
import {
  accreditsVisualAbsenceV1,
  parsePublicAuditPublishedVisualEvidenceV1,
  publishVisualEvidenceV1,
} from "./public-audit-visual-evidence-v1.js";

const load = (number: 1 | 2) => ({
  load: number, equivalentLayer: false,
  images: [{ region: "center" as const, sha256: "b".repeat(64) }, { region: "bottom" as const, sha256: "a".repeat(64) }],
});
const published = () => publishVisualEvidenceV1({ loads: [load(1), load(2)] });

describe("evidencia visual de la primera capa", () => {
  it("publica solo carga, zona y hash, en orden fijo", () => {
    const result = publishVisualEvidenceV1({ loads: [load(2), load(1)] });
    expect(result.images.map(({ load: number, region }) => `${number}-${region}`)).toEqual(["1-bottom", "1-center", "2-bottom", "2-center"]);
    expect(Object.keys(result.images[0]!)).toEqual(["load", "region", "sha256"]);
  });

  it("no acredita con un hash mal formado", () => {
    const bad = { ...load(2), images: [{ region: "bottom" as const, sha256: "x" }, load(2).images[0]!] };
    expect(accreditsVisualAbsenceV1({ loads: [load(1), bad] })).toBe(false);
  });

  it.each([
    ["campo de más", { ...published(), image: "x" }],
    ["falta una zona", { ...published(), images: published().images.slice(1) }],
    ["imagen dentro", { ...published(), images: published().images.map((image) => ({ ...image, jpegBase64: "AA" })) }],
  ])("rechaza %s", (_name, value) => {
    expect(() => parsePublicAuditPublishedVisualEvidenceV1(value)).toThrow("public_audit_visual_evidence_invalid");
  });
});
