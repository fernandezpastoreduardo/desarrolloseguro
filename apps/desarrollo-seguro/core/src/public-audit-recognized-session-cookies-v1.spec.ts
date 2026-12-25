import { describe, expect, it } from "vitest";
import { recognizeSessionCookieV1 } from "./public-audit-recognized-session-cookies-v1.js";

describe("recognizeSessionCookieV1", () => {
  it("reconoce nombres exactos y prefijos con fuente", () => {
    expect(recognizeSessionCookieV1("PHPSESSID")?.source).toMatch(/^https:\/\//);
    expect(recognizeSessionCookieV1("ASP.NET_SessionId")?.purpose).toBe("session");
    expect(recognizeSessionCookieV1("wordpress_logged_in_abc")?.purpose).toBe("authentication");
  });
  it("no reconoce cookies desconocidas ni el prefijo solo", () => {
    expect(recognizeSessionCookieV1("ServerID")).toBeNull();
    expect(recognizeSessionCookieV1("__RequestVerificationToken")).toBeNull();
    expect(recognizeSessionCookieV1("SESS")).toBeNull();
    expect(recognizeSessionCookieV1("toString")).toBeNull();
  });
});
