import { describe, expect, it } from "vitest";
import { recognizeSessionCookieV1, adviseSessionCookiesV1 } from "./public-audit-recognized-session-cookies-v1.js";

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

describe("adviseSessionCookiesV1", () => {
  it("lista solo las cookies reconocidas con carencias, con los atributos que faltan en orden fijo", () => {
    const advice = adviseSessionCookiesV1([
      { name: "PHPSESSID", secure: false, httpOnly: false, sameSite: "unspecified" },
      { name: "JSESSIONID", secure: true, httpOnly: true, sameSite: "lax" },
      { name: "ASP.NET_SessionId", secure: false, httpOnly: true, sameSite: "none" },
      { name: "_ga", secure: false, httpOnly: false, sameSite: "unspecified" },
    ]);
    expect(advice).toEqual([
      { name: "PHPSESSID", technology: "PHP", missing: ["secure", "httpOnly", "sameSite"] },
      { name: "ASP.NET_SessionId", technology: "ASP.NET", missing: ["secure", "sameSite"] },
    ]);
  });
});
