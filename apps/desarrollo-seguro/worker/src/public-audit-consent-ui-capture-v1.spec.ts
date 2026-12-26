import { describe, expect, it } from "vitest";
import { createServer } from "node:https";
import { createRequire } from "node:module";
import { chromium, type CDPSession, type Locator } from "playwright";
import { repeatOnHostNetworkChange } from "./public-audit-host-network-change-fixtures.js";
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

  it("marks checkbox and switch visibility only when one exact accessible control is visible", async () => {
    const page = new FakePage(new Uint8Array([1]));
    page.accessibleControls.set("checkbox:Optional analytics", { count: 1, visible: true });
    page.accessibleControls.set("switch:Advertising", { count: 1, visible: false });
    page.accessibleControls.set("checkbox:Marketing", { count: 2, visible: true });
    page.accessibleControls.set("switch:Unknown", { count: 1, fail: true });
    const result = await capturePublicAuditConsentUiV1({
      page,
      session: new FakeSession(tree([
        node("1", "checkbox", "Optional analytics", [{ name: "checked", value: { value: true } }]),
        node("2", "switch", "Advertising", [{ name: "checked", value: { value: false } }]),
        node("3", "checkbox", "Marketing", [{ name: "checked", value: { value: true } }]),
        node("4", "switch", "Unknown", [{ name: "selected", value: { value: true } }]),
        node("5", "checkbox", "Unmapped", [{ name: "checked", value: { value: false } }]),
        node("6", "checkbox", "  ", [{ name: "checked", value: { value: false } }]),
        node("7", "radio", "Radio option", [{ name: "checked", value: { value: true } }]),
      ])),
    });

    expect(result.nodes.map(({ role, text, states }) => ({ role, text, states }))).toEqual([
      { role: "checkbox", text: "Optional analytics", states: { checked: true, visible: true } },
      { role: "switch", text: "Advertising", states: { checked: false, visible: false } },
      { role: "checkbox", text: "Marketing", states: { checked: true, visible: false } },
      { role: "switch", text: "Unknown", states: { selected: true, visible: false } },
      { role: "checkbox", text: "Unmapped", states: { checked: false, visible: false } },
      { role: "checkbox", text: "  ", states: { checked: false, visible: false } },
      { role: "radio", text: "Radio option", states: { checked: true } },
    ]);
    expect(page.accessibleControlLookups).toEqual([
      { role: "checkbox", name: "Optional analytics", exact: true },
      { role: "switch", name: "Advertising", exact: true },
      { role: "checkbox", name: "Marketing", exact: true },
      { role: "switch", name: "Unknown", exact: true },
      { role: "checkbox", name: "Unmapped", exact: true },
    ]);
    expect(JSON.stringify(result)).not.toContain("checkbox:");
    expect(JSON.stringify(result)).not.toContain("input");
  });

  it("maps only explicit CDP checked tristates to booleans", async () => {
    const page = new FakePage(new Uint8Array([1]));
    page.accessibleControls.set("checkbox:Off", { count: 1, visible: true });
    page.accessibleControls.set("switch:On", { count: 1, visible: true });
    page.accessibleControls.set("checkbox:Mixed", { count: 1, visible: true });
    const result = await capturePublicAuditConsentUiV1({
      page,
      session: new FakeSession(tree([
        node("1", "checkbox", "Off", [{ name: "checked", value: { type: "tristate", value: "false" } }]),
        node("2", "switch", "On", [{ name: "checked", value: { type: "tristate", value: "true" } }]),
        node("3", "checkbox", "Mixed", [{ name: "checked", value: { type: "tristate", value: "mixed" } }]),
      ])),
    });

    expect(result.nodes.map(({ states }) => states)).toEqual([
      { checked: false, visible: true },
      { checked: true, visible: true },
      { visible: true },
    ]);
  });

  it("marks controls invisible if the accessible locator API is unavailable", async () => {
    const page = new FakePage(new Uint8Array([1]));
    page.getByRole = undefined;
    const result = await capturePublicAuditConsentUiV1({
      page,
      session: new FakeSession(tree([node("1", "checkbox", "Necessary", [{ name: "checked", value: { value: true } }])])),
    });

    expect(result.nodes[0]?.states).toEqual({ checked: true, visible: false });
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

  it("skips the screenshot entirely when includeScreenshot is false and does not count its bytes", async () => {
    const page = new FakePage(new Uint8Array(512 * 1024 + 1));
    const session = new FakeSession(tree([node("1", "button", "Reject all")]));
    const result = await capturePublicAuditConsentUiV1({ page, session, includeScreenshot: false });

    expect(result).toMatchObject({ status: "complete", causeCode: null, screenshot: null });
    expect(result.nodes).toEqual([{ role: "button", text: "Reject all", states: {} }]);
    expect(page.screenshotOptions).toBeUndefined();
    expect(session.methods).toEqual(["Accessibility.getFullAXTree"]);
  });

  it("keeps the standard projection by default byte for byte the same as an explicit standard projection", async () => {
    const build = () => [
      node("1", "dialog", "Cookie settings"),
      node("2", "button", "Reject optional cookies"),
      node("3", "link", "Privacy"),
    ];
    const byDefault = await capturePublicAuditConsentUiV1({
      page: new FakePage(new Uint8Array([1])),
      session: new FakeSession(tree(build())),
    });
    const explicit = await capturePublicAuditConsentUiV1({
      page: new FakePage(new Uint8Array([1])),
      session: new FakeSession(tree(build())),
      includeScreenshot: true,
      projection: "standard",
    });

    expect(JSON.stringify(explicit)).toBe(JSON.stringify(byDefault));
    expect(byDefault.nodes.map(({ role }) => role)).toEqual(["dialog", "button", "link"]);
  });

  it("standard projection still reports budget exceeded when a late banner sits beyond 256 nodes", async () => {
    const nodes = [
      ...Array.from({ length: 300 }, (_, index) => node(String(index), "heading", `heading-${index}`)),
      node("banner", "button", "Reject All"),
    ];
    const result = await capturePublicAuditConsentUiV1({ page: new FakePage(new Uint8Array([1])), session: new FakeSession(tree(nodes)) });

    expect(result).toMatchObject({ status: "incomplete", causeCode: "capture_budget_exceeded" });
    expect(result.nodes.some(({ text }) => text === "Reject All")).toBe(false);
  });

  it("reject_controls projection captures a late button beyond 256 total nodes and ignores other roles", async () => {
    const nodes = [
      ...Array.from({ length: 300 }, (_, index) => node(String(index), "heading", `heading-${index}`)),
      node("text", "text", "Some paragraph"),
      node("link", "link", "Privacy policy"),
      node("banner", "button", "Reject All"),
    ];
    const session = new FakeSession(tree(nodes));
    const page = new FakePage(new Uint8Array([1]));
    const result = await capturePublicAuditConsentUiV1({ page, session, includeScreenshot: false, projection: "reject_controls" });

    expect(result).toMatchObject({ status: "complete", causeCode: null, screenshot: null });
    expect(result.nodes).toEqual([
      { role: "link", text: "Privacy policy", states: {} },
      { role: "button", text: "Reject All", states: {} },
    ]);
    expect(page.screenshotOptions).toBeUndefined();
  });

  it("reject_controls projection reports budget exceeded above its own 512 control limit", async () => {
    const nodes = Array.from({ length: 513 }, (_, index) => node(String(index), "button", `Button ${index}`));
    const result = await capturePublicAuditConsentUiV1({
      page: new FakePage(new Uint8Array([1])),
      session: new FakeSession(tree(nodes)),
      includeScreenshot: false,
      projection: "reject_controls",
    });

    expect(result).toMatchObject({ status: "incomplete", causeCode: "capture_budget_exceeded" });
    expect(result.nodes).toHaveLength(512);
  });

  it("reject_controls projection keeps its own 64 KB text budget for controls (B4)", async () => {
    // Cada nombre se trunca a 512 caracteres; 129 nodos de 512 bytes superan los 64 KiB de texto propio (128 caben).
    const nodes = Array.from({ length: 129 }, (_, index) => node(String(index), "button", "y".repeat(512)));
    const result = await capturePublicAuditConsentUiV1({
      page: new FakePage(new Uint8Array([1])),
      session: new FakeSession(tree(nodes)),
      includeScreenshot: false,
      projection: "reject_controls",
    });

    expect(result).toMatchObject({ status: "incomplete", causeCode: "capture_budget_exceeded" });
  });

  it("B4: reject_controls encuentra el banner tras 200 enlaces largos aunque el texto de los enlaces supere 16 KB", async () => {
    // 200 enlaces de ~100 bytes (~20 KB, 200 nodos < 512) delante del banner: el tope de 16 KB de texto lo cortaba antes.
    const links = Array.from({ length: 200 }, (_, index) => node(`link-${index}`, "link", `Enlace legal de politica ${index} ${"x".repeat(80)}`));
    const nodes = [...links, node("banner", "button", "Rechazar todo")];
    const result = await capturePublicAuditConsentUiV1({
      page: new FakePage(new Uint8Array([1])),
      session: new FakeSession(tree(nodes)),
      includeScreenshot: false,
      projection: "reject_controls",
    });

    expect(result).toMatchObject({ status: "complete", causeCode: null });
    expect(result.nodes.at(-1)).toEqual({ role: "button", text: "Rechazar todo", states: {} });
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

  it("captures a consent view in local Chromium with input and iframe masking", () => repeatOnHostNetworkChange(async () => {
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
  }), 30_000);
});

class FakePage implements PublicAuditConsentUiPageV1 {
  screenshotOptions: Parameters<PublicAuditConsentUiPageV1["screenshot"]>[0] | undefined;
  viewport: { width: number; height: number } | null = { width: 1280, height: 800 };
  accessibleControls = new Map<string, { count: number; visible?: boolean; fail?: boolean }>();
  accessibleControlLookups: Array<{ role: "checkbox" | "switch"; name: string; exact: true }> = [];
  constructor(private readonly bytes: Uint8Array) {}
  locator(selector: string): Locator { return { selector } as unknown as Locator; }
  getByRole: PublicAuditConsentUiPageV1["getByRole"] = (role, options) => {
    this.accessibleControlLookups.push({ role, name: options.name, exact: options.exact });
    const control = this.accessibleControls.get(`${role}:${options.name}`) ?? { count: 0, visible: false };
    return {
      count: async () => { if (control.fail) throw new Error("private locator failure"); return control.count; },
      isVisible: async () => { if (control.fail) throw new Error("private visibility failure"); return control.visible ?? false; },
    };
  }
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
