import { describe, expect, it } from "vitest";
import { discardReasonForHost, normalizeHostsText, renderSeedModule } from "./privacy-tracker-seed-normalizer.mjs";

const SAMPLE = [
  "# Title: sample",
  "",
  "0.0.0.0 Tracker.COM",
  "0.0.0.0 tracker.com",
  "0.0.0.0 api.tracker.com",
  "0.0.0.0 1.2.3.4",
  "0.0.0.0 localhost",
  "0.0.0.0 host.example:8080",
  "0.0.0.0 host.example/path",
  "0.0.0.0 bad_under.score.com",
  "0.0.0.0 justonelabel",
  "0.0.0.0 under.numeric.123",
  "not-a-hosts-line",
  "0.0.0.0 ok-one.net",
].join("\n");

describe("discardReasonForHost", () => {
  it("classifies hosts that cannot be domains", () => {
    expect(discardReasonForHost("1.2.3.4")).toBe("ip_literal");
    expect(discardReasonForHost("localhost")).toBe("local_name");
    expect(discardReasonForHost("a.example:80")).toBe("with_port_or_path");
    expect(discardReasonForHost("a.example/x")).toBe("with_port_or_path");
    expect(discardReasonForHost("justonelabel")).toBe("invalid_domain");
    expect(discardReasonForHost("under.numeric.123")).toBe("invalid_domain");
  });

  it("accepts valid lowercase domains", () => {
    expect(discardReasonForHost("api.tracker.com")).toBeNull();
  });
});

describe("normalizeHostsText", () => {
  const { domains, stats } = normalizeHostsText(SAMPLE);

  it("keeps lowercase, unique, sorted domains only", () => {
    expect(domains).toEqual(["api.tracker.com", "ok-one.net", "tracker.com"]);
  });

  it("counts each discard reason", () => {
    expect(stats.duplicate).toBe(1);
    expect(stats.ip_literal).toBe(1);
    expect(stats.local_name).toBe(1);
    expect(stats.with_port_or_path).toBe(2);
    expect(stats.invalid_domain).toBe(3);
    expect(stats.malformed_line).toBe(1);
    expect(stats.accepted).toBe(3);
  });

  it("returns an empty result for empty input", () => {
    expect(normalizeHostsText("")).toMatchObject({ domains: [] });
  });
});

describe("renderSeedModule", () => {
  const source = {
    sourceUrl: "https://github.com/blocklistproject/Lists",
    rawUrl: "https://raw.githubusercontent.com/blocklistproject/Lists/master/tracking.txt",
    downloadedAt: "2026-12-16",
    licenseNote: { license: "Unlicense", note: "nota de origen" },
    sha256: "a".repeat(64),
  };

  it("renders the header and one domain per line in a template literal", () => {
    const module = renderSeedModule({ domains: ["a.com", "b.net"], ...source });
    expect(module).toContain("// Fecha de descarga: 2026-12-16");
    expect(module).toContain(`// SHA-256 del fichero descargado: ${"a".repeat(64)}`);
    expect(module).toContain("// Licencia: Unlicense");
    expect(module).toContain("// Dominios: 2");
    expect(module).toContain("export const PRIVACY_TRACKER_SEED_V1_DOMAINS: string = `\na.com\nb.net\n`;");
  });
});
