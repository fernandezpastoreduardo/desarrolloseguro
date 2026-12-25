import { describe, expect, it } from "vitest";
import { visibleUserAgentFor } from "./public-audit-v2-browser-user-agent.js";

describe("visibleUserAgentFor", () => {
  it("usa la versión mayor real y no anuncia HeadlessChrome", () => {
    const agent = visibleUserAgentFor({ version: () => "131.0.6778.33" });
    expect(agent).toBe("Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36");
    expect(agent).not.toContain("Headless");
  });
  it("no inventa un agente si la versión no se puede leer", () => {
    expect(visibleUserAgentFor({ version: () => "desconocida" })).toBeUndefined();
    expect(visibleUserAgentFor({} as never)).toBeUndefined();
  });
});
