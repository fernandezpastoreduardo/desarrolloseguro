import { describe, expect, it } from "vitest";
import { addHungHost } from "./public-audit-v2-browser-page-load-watch.js";

describe("addHungHost", () => {
  it("anota solo nombres de host publicables y sin repetir", () => {
    const hosts = new Set<string>();
    for (const url of [
      "https://cdn.tracker.example/a.js?x=1", "https://cdn.tracker.example:8443/b", "https://xn--p1ai.xn--p1ai/",
      "https://[2001:db8::1]/c", "http://intranet/d", "data:text/plain,x", "no es una url",
    ]) addHungHost(hosts, url);
    expect([...hosts]).toEqual(["cdn.tracker.example", "xn--p1ai.xn--p1ai"]);
  });
});
