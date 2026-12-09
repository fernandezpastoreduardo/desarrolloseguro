import { describe, expect, it } from "vitest";
import { createServer } from "node:https";
import { createRequire } from "node:module";
import { chromium, type CDPSession, type Locator } from "playwright";
import type { PublicAuditCdpSessionV1 } from "./public-audit-cdp-network-interceptor-v1.js";
import {
  capturePublicAuditConsentUiV1,
  type PublicAuditConsentUiPageV1,
} from "./public-audit-consent-ui-capture-v1.js";

const { createEphemeralHttpsFixture } = createRequire(import.meta.url)(
  "../test/fixtures/https-fixture.cjs",
) as { createEphemeralHttpsFixture: () => { certificate: string; privateKey: string } };

describe("public audit consent UI capture v1", () => {
  it("returns only allowlisted accessibility content and bounded screenshot bytes", async () => {
    const page = new FakePage(new Uint8Array([1, 2, 3]));
    const session = new FakeSession(tree([
      node("1", "dialog", "Cookie settings", [{ name: "focusable", value: { value: true } }]),
      node("2", "button", "Reject optional cookies", [{ name: "value", value: { value: "secret-form-value" } }]),
      node("4", "link", "https://public.example/path?token=url-canary"),
      node("3", "generic", "hidden-dom-canary", [], true),
    ]));

    const result = await capturePublicAuditConsentUiV1({ page, session });

    expect(result).toMatchObject({ status: "complete", phase: "before_consent", screenshot: new Uint8Array([1, 2, 3]) });
    expect(result.nodes).toEqual([
      { role: "dialog", text: "Cookie settings", states: {} },
      { role: "button", text: "Reject optional cookies", states: {} },
      { role: "link", text: "[URL omitida]", states: {} },
    ]);
    expect(JSON.stringify(result)).not.toContain("secret-form-value");
    expect(JSON.stringify(result)).not.toContain("url-canary");
    expect(JSON.stringify(result)).not.toContain("public.example");
    expect(JSON.stringify(result)).not.toContain("hidden-dom-canary");
    expect(session.methods).toEqual(["Accessibility.getFullAXTree"]);
    expect(page.screenshotOptions).toMatchObject({
      fullPage: false,
      type: "png",
      animations: "disabled",
      caret: "hide",
      maskColor: "#000000",
    });
    expect(page.screenshotOptions?.mask?.map((locator) => (locator as Locator & { selector: string }).selector)).toEqual([
      "input", "textarea", "select", "[contenteditable]", "iframe",
    ]);
  });

  it("omits an oversized image and reports incomplete coverage", async () => {
    const result = await capturePublicAuditConsentUiV1({
      page: new FakePage(new Uint8Array(512 * 1024 + 1)),
      session: new FakeSession(tree([])),
    });

    expect(result).toMatchObject({ status: "incomplete", causeCode: "capture_budget_exceeded", screenshot: null });
  });

  it("bounds nodes and text and never returns CDP identifiers or arbitrary properties", async () => {
    const nodes = Array.from({ length: 258 }, (_, index) => node(String(index), "heading", `heading-${index}`));
    nodes[0] = node("private-id", "heading", "x".repeat(600), [{ name: "url", value: { value: "https://canary.invalid/?token=secret" } }]);
    const result = await capturePublicAuditConsentUiV1({
      page: new FakePage(new Uint8Array([1])),
      session: new FakeSession(tree(nodes)),
    });

    expect(result.status).toBe("incomplete");
    expect(result.nodes).toHaveLength(256);
    expect(result.nodes[0]?.text).toHaveLength(512);
    expect(JSON.stringify(result)).not.toContain("private-id");
    expect(JSON.stringify(result)).not.toContain("canary.invalid");
    expect(JSON.stringify(result)).not.toContain("secret");
  });

  it("returns a categorical failure without leaking protocol errors", async () => {
    const session = new FakeSession(tree([]));
    session.failAccessibility = true;
    const result = await capturePublicAuditConsentUiV1({ page: new FakePage(new Uint8Array([1])), session });

    expect(result).toMatchObject({ status: "failed", causeCode: "capture_protocol_failed", screenshot: null, nodes: [] });
    expect(JSON.stringify(result)).not.toContain("secret CDP detail");
  });

  it("fails closed when viewport dimensions are unavailable", async () => {
    const page = new FakePage(new Uint8Array([1]));
    page.viewport = null;
    const session = new FakeSession(tree([]));
    const result = await capturePublicAuditConsentUiV1({ page, session });

    expect(result).toMatchObject({ status: "failed", causeCode: "capture_protocol_failed" });
    expect(page.screenshotOptions).toBeUndefined();
    expect(session.methods).toEqual([]);
  });

  it("captures a consent view in local Chromium with input and iframe masking", async () => {
    const fixture = createEphemeralHttpsFixture();
    const server = createServer({ key: fixture.privateKey, cert: fixture.certificate }, (_request, response) => {
      response.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      response.end("<main><h1>Cookie choices</h1><button>Reject optional cookies</button><input value='input-canary'><iframe srcdoc='<p>frame-canary</p>'></iframe></main>");
    });
    let browser: Awaited<ReturnType<typeof chromium.launch>> | undefined;
    let context: Awaited<ReturnType<Awaited<ReturnType<typeof chromium.launch>>["newContext"]>> | undefined;
    let cdp: CDPSession | undefined;
    try {
      await new Promise<void>((resolve, reject) => {
        server.once("error", reject);
        server.listen(0, "127.0.0.1", resolve);
      });
      const address = server.address();
      if (!address || typeof address === "string") throw new Error("fixture_listener_invalid");
      browser = await chromium.launch({ headless: true, args: ["--ignore-certificate-errors"] });
      context = await browser.newContext({ ignoreHTTPSErrors: true });
      const page = await context.newPage();
      await page.goto(`https://127.0.0.1:${address.port}/`, { waitUntil: "domcontentloaded" });
      cdp = await context.newCDPSession(page);
      const result = await capturePublicAuditConsentUiV1({
        page,
        session: {
          send: (method, params) => cdp!.send(method as never, params as never),
          on: (eventName, listener) => cdp!.on(eventName as never, listener as never),
          off: (eventName, listener) => cdp!.off(eventName as never, listener as never),
        },
      });

      expect(result.status).toBe("complete");
      expect(result.screenshot?.subarray(0, 8)).toEqual(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
      expect(result.nodes.some(({ text }) => text.includes("Cookie choices"))).toBe(true);
      expect(JSON.stringify(result.nodes)).not.toContain("input-canary");
      expect(JSON.stringify(result.nodes)).not.toContain("frame-canary");
      await cdp.detach();
    } finally {
      await context?.close().catch(() => undefined);
      await browser?.close().catch(() => undefined);
      if (server.listening) await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  }, 30_000);
});

class FakePage implements PublicAuditConsentUiPageV1 {
  screenshotOptions: Parameters<PublicAuditConsentUiPageV1["screenshot"]>[0] | undefined;
  viewport: { width: number; height: number } | null = { width: 1280, height: 800 };
  constructor(private readonly bytes: Uint8Array) {}
  locator(selector: string): Locator { return { selector } as unknown as Locator; }
  async screenshot(options: Parameters<PublicAuditConsentUiPageV1["screenshot"]>[0]): Promise<Uint8Array> {
    this.screenshotOptions = options;
    return this.bytes;
  }
  viewportSize(): { width: number; height: number } | null { return this.viewport; }
}

class FakeSession implements PublicAuditCdpSessionV1 {
  failAccessibility = false;
  methods: string[] = [];
  constructor(private readonly response: unknown) {}
  async send(method: string): Promise<unknown> {
    this.methods.push(method);
    if (method === "Accessibility.getFullAXTree" && this.failAccessibility) throw new Error("secret CDP detail");
    return this.response;
  }
  on(): void {}
  off(): void {}
}

function tree(nodes: unknown[]): unknown { return { nodes }; }
function node(nodeId: string, role: string, name: string, properties: unknown[] = [], ignored = false): Record<string, unknown> {
  return {
    nodeId,
    ignored,
    role: { value: role },
    name: { value: name },
    properties,
    parentId: "parent-canary",
    childIds: ["child-canary"],
  };
}
