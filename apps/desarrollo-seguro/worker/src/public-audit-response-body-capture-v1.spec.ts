import { createServer } from "node:https";
import { createRequire } from "node:module";
import { gzipSync } from "node:zlib";
import { beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import { chromium, type CDPSession, type Page } from "playwright";
import {
  PublicAuditResponseBodyCaptureV1,
  type PublicAuditResponseCaptureMetadataV1,
  type PublicAuditResponseBodyCaptureDependenciesV1,
  type PublicAuditResponsePausedEventV1,
} from "./public-audit-response-body-capture-v1.js";

const HTML_HEADERS = [{ name: "content-type", value: "text/html; charset=utf-8" }];
const { createEphemeralHttpsFixture } = createRequire(import.meta.url)(
  "../test/fixtures/https-fixture.cjs",
) as { createEphemeralHttpsFixture: () => { certificate: string; privateKey: string } };

describe("public audit HTTP response body capture v1", () => {
  let send: Mock<(method: string, params: Record<string, unknown>) => Promise<unknown>>;
  let inspect: Mock<(metadata: PublicAuditResponseCaptureMetadataV1, bytes: Uint8Array) => Promise<void>>;
  let dependencies: PublicAuditResponseBodyCaptureDependenciesV1;

  beforeEach(() => {
    send = vi.fn<(method: string, params: Record<string, unknown>) => Promise<unknown>>();
    inspect = vi.fn<(metadata: PublicAuditResponseCaptureMetadataV1, bytes: Uint8Array) => Promise<void>>(async () => undefined);
    dependencies = {
      session: { send: (method, params) => send(method, params) },
      isRelevant: () => true,
      inspectChunk: (metadata, chunk) => inspect(metadata, chunk),
      maxRunBytes: 8,
      maxArtifactBytes: 8,
    };
  });

  it("streams selected text in bounded reads, analyzes in memory, and replays without returning bytes", async () => {
    const body = Buffer.from("hello");
    const inspectedPayloads: string[] = [];
    const inspectedBuffers: Uint8Array[] = [];
    inspect.mockImplementation(async (_metadata: unknown, bytes: Uint8Array) => {
      inspectedPayloads.push(Buffer.from(bytes).toString("utf8"));
      inspectedBuffers.push(bytes);
    });
    configureStream(body);
    const capture = new PublicAuditResponseBodyCaptureV1(dependencies);

    const result = await capture.handle(event(), "before_consent");

    expect(result).toEqual({ status: "captured", byteLength: 5 });
    expect(inspect).toHaveBeenCalledOnce();
    expect(inspect.mock.calls[0]?.[0]).toEqual({
      hostname: "example.com",
      method: "GET",
      resourceType: "Document",
      statusCode: 200,
      contentType: "text/html",
      phase: "before_consent",
    });
    expect(inspectedPayloads).toEqual(["hello"]);
    expect([...(inspectedBuffers[0] ?? [])]).toEqual([0, 0, 0, 0, 0]);
    expect(send).toHaveBeenCalledWith("Fetch.takeResponseBodyAsStream", { requestId: "request-1" });
    expect(send).toHaveBeenCalledWith("IO.read", { handle: "stream-1", size: 65_536 });
    expect(send).toHaveBeenCalledWith("Fetch.fulfillRequest", expect.objectContaining({
      requestId: "request-1",
      responseCode: 200,
      body: body.toString("base64"),
    }));
    expect(send).toHaveBeenCalledWith("IO.close", { handle: "stream-1" });
    expect(JSON.stringify(result)).not.toContain("hello");
  });

  it("replays base64 correctly when CDP splits bytes across one and two byte chunks", async () => {
    const chunks = [Buffer.from([1]), Buffer.from([2, 3]), Buffer.from([4, 5, 6]), Buffer.from([7, 8])];
    let readIndex = 0;
    send.mockImplementation(async (method) => {
      if (method === "Fetch.takeResponseBodyAsStream") return { stream: "stream-1" };
      if (method === "IO.read") {
        const chunk = chunks[readIndex++];
        return chunk
          ? { data: chunk.toString("base64"), base64Encoded: true, eof: false }
          : { data: "", base64Encoded: true, eof: true };
      }
      return {};
    });
    const capture = new PublicAuditResponseBodyCaptureV1(dependencies);

    await expect(capture.handle(event(), "before_consent"))
      .resolves.toEqual({ status: "captured", byteLength: 8 });

    expect(send).toHaveBeenCalledWith("Fetch.fulfillRequest", expect.objectContaining({
      body: Buffer.from([1, 2, 3, 4, 5, 6, 7, 8]).toString("base64"),
    }));
  });

  it("continues a response without reading its body when the deterministic selector declines it", async () => {
    configureStream(Buffer.from("ignored"));
    const capture = new PublicAuditResponseBodyCaptureV1({
      ...dependencies,
      isRelevant: () => false,
    });

    await expect(capture.handle(event(), "accepted")).resolves.toEqual({ status: "continued" });

    expect(send).toHaveBeenCalledWith("Fetch.continueResponse", { requestId: "request-1" });
    expect(send).not.toHaveBeenCalledWith("Fetch.takeResponseBodyAsStream", expect.anything());
    expect(inspect).not.toHaveBeenCalled();
  });

  it("does not read redirect bodies", async () => {
    const capture = new PublicAuditResponseBodyCaptureV1(dependencies);

    await expect(capture.handle(event({ responseStatusCode: 302 }), "before_consent"))
      .resolves.toEqual({ status: "continued" });

    expect(send).toHaveBeenCalledWith("Fetch.continueResponse", { requestId: "request-1" });
    expect(send).not.toHaveBeenCalledWith("Fetch.takeResponseBodyAsStream", expect.anything());
  });

  it("captures relevant HTML error responses because they still affect the observed page", async () => {
    configureStream(Buffer.from("error!"));
    const capture = new PublicAuditResponseBodyCaptureV1(dependencies);

    await expect(capture.handle(event({ responseStatusCode: 500 }), "before_consent"))
      .resolves.toEqual({ status: "captured", byteLength: 6 });

    expect(inspect).toHaveBeenCalledOnce();
    expect(send).toHaveBeenCalledWith("Fetch.fulfillRequest", expect.objectContaining({ responseCode: 500 }));
  });

  it("rejects content types outside the text allowlist without consuming their bodies", async () => {
    const capture = new PublicAuditResponseBodyCaptureV1(dependencies);

    await expect(capture.handle(event({ responseHeaders: [{ name: "content-type", value: "image/png" }] }), "rejected"))
      .resolves.toEqual({ status: "continued" });

    expect(send).toHaveBeenCalledWith("Fetch.continueResponse", { requestId: "request-1" });
    expect(send).not.toHaveBeenCalledWith("Fetch.takeResponseBodyAsStream", expect.anything());
  });

  it("fails a body at its per-artifact limit without silently truncating it", async () => {
    const body = Buffer.alloc(9, 0x61);
    configureStream(body);
    const capture = new PublicAuditResponseBodyCaptureV1(dependencies);

    await expect(capture.handle(event(), "before_consent"))
      .resolves.toEqual({ status: "incomplete", reasonCode: "capture_budget_exceeded" });

    expect(inspect).not.toHaveBeenCalled();
    expect(send).toHaveBeenCalledWith("Fetch.failRequest", { requestId: "request-1", errorReason: "Aborted" });
    expect(send).toHaveBeenCalledWith("IO.close", { handle: "stream-1" });
    expect(send).not.toHaveBeenCalledWith("Fetch.fulfillRequest", expect.anything());
  });

  it("accounts for the run budget across consent phases before copying the next body", async () => {
    configureStream(Buffer.from("12345678"));
    const capture = new PublicAuditResponseBodyCaptureV1(dependencies);
    await expect(capture.handle(event(), "before_consent")).resolves.toMatchObject({ status: "captured" });
    send.mockClear();
    configureStream(Buffer.from("abcdefgh"));

    await expect(capture.handle(event({ requestId: "request-2" }), "withdrawn"))
      .resolves.toEqual({ status: "incomplete", reasonCode: "capture_budget_exceeded" });

    expect(inspect).toHaveBeenCalledOnce();
    expect(send).toHaveBeenCalledWith("Fetch.failRequest", { requestId: "request-2", errorReason: "Aborted" });
    expect(capture.getCapturedByteCount()).toBe(8);
  });

  it("closes the stream and fails the paused request when analysis is cancelled", async () => {
    configureStream(Buffer.from("hello"));
    const controller = new AbortController();
    inspect.mockImplementationOnce(async () => controller.abort());
    const capture = new PublicAuditResponseBodyCaptureV1(dependencies);

    await expect(capture.handle(event(), "accepted", controller.signal))
      .resolves.toEqual({ status: "incomplete", reasonCode: "capture_cancelled" });

    expect(send).toHaveBeenCalledWith("IO.close", { handle: "stream-1" });
    expect(send).toHaveBeenCalledWith("Fetch.failRequest", { requestId: "request-1", errorReason: "Aborted" });
    expect(send).not.toHaveBeenCalledWith("Fetch.fulfillRequest", expect.anything());
  });

  it("fails a paused response promptly when close aborts an in-flight CDP read", async () => {
    let readStarted!: () => void;
    const started = new Promise<void>((resolve) => { readStarted = resolve; });
    send.mockImplementation(async (method) => {
      if (method === "Fetch.takeResponseBodyAsStream") return { stream: "stream-1" };
      if (method === "IO.read") {
        readStarted();
        return new Promise<never>(() => undefined);
      }
      return {};
    });
    const capture = new PublicAuditResponseBodyCaptureV1(dependencies);
    const handling = capture.handle(event(), "before_consent");
    await started;
    capture.close();

    await expect(handling).resolves.toEqual({ status: "incomplete", reasonCode: "capture_cancelled" });
    expect(send).toHaveBeenCalledWith("Fetch.failRequest", { requestId: "request-1", errorReason: "Aborted" });
    expect(send).toHaveBeenCalledWith("IO.close", { handle: "stream-1" });
  });

  it("times out a stalled CDP read and closes its stream", async () => {
    send.mockImplementation(async (method) => {
      if (method === "Fetch.takeResponseBodyAsStream") return { stream: "stream-1" };
      if (method === "IO.read") return new Promise<never>(() => undefined);
      return {};
    });
    const capture = new PublicAuditResponseBodyCaptureV1({ ...dependencies, operationTimeoutMs: 5 });

    await expect(capture.handle(event(), "before_consent"))
      .resolves.toEqual({ status: "incomplete", reasonCode: "capture_timeout" });

    expect(send).toHaveBeenCalledWith("Fetch.failRequest", { requestId: "request-1", errorReason: "Aborted" });
    expect(send).toHaveBeenCalledWith("IO.close", { handle: "stream-1" });
  });

  it("fails closed and closes the stream if the inspector throws", async () => {
    configureStream(Buffer.from("hello"));
    inspect.mockRejectedValueOnce(new Error("synthetic-inspector-error"));
    const capture = new PublicAuditResponseBodyCaptureV1(dependencies);

    await expect(capture.handle(event(), "accepted"))
      .resolves.toEqual({ status: "incomplete", reasonCode: "capture_inspection_failed" });

    expect(send).toHaveBeenCalledWith("IO.close", { handle: "stream-1" });
    expect(send).toHaveBeenCalledWith("Fetch.failRequest", { requestId: "request-1", errorReason: "Aborted" });
    expect(JSON.stringify(capture)).not.toContain("synthetic-inspector-error");
  });

  it("contains no request URL, response header values, or payload in diagnostics", async () => {
    configureStream(Buffer.from("private-canary"));
    const capture = new PublicAuditResponseBodyCaptureV1(dependencies);

    const result = await capture.handle(event({
      request: { url: "https://example.com/private/path?token=secret", method: "GET" },
      responseHeaders: [
        { name: "content-type", value: "text/html; charset=utf-8" },
        { name: "set-cookie", value: "session=secret" },
      ],
    }), "accepted");

    expect(JSON.stringify(result)).not.toMatch(/private|token|secret|canary/iu);
  });

  it("captures and replays a chunked HTTPS document through Chromium", () => repeatOnHostNetworkChange(async () => {
    const fixtureHostname = "scan-fixture.example.net";
    const canary = "response-body-canary";
    const body = `<html><body>${canary}</body></html>`;
    const fixtureCertificate = createEphemeralHttpsFixture();
    const server = createServer({ key: fixtureCertificate.privateKey, cert: fixtureCertificate.certificate }, (_request, response) => {
      response.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      response.write("<html><body>response-body-");
      response.end("canary</body></html>");
    });
    let browser: Awaited<ReturnType<typeof chromium.launch>> | undefined;
    try {
      await new Promise<void>((resolve, reject) => {
        server.once("error", reject);
        server.listen(0, "127.0.0.1", resolve);
      });
      const address = server.address();
      if (!address || typeof address === "string") throw new Error("fixture_listener_invalid");
      browser = await chromium.launch({
        headless: true,
        args: ["--ignore-certificate-errors", `--host-resolver-rules=MAP ${fixtureHostname} 127.0.0.1`],
      });
      const context = await browser.newContext({ ignoreHTTPSErrors: true });
      const page = await context.newPage();
      const session = await context.newCDPSession(page);
      const observedChunks: string[] = [];
      const capture = new PublicAuditResponseBodyCaptureV1({
        session: { send: (method, params) => session.send(method as never, params as never) },
        isRelevant: ({ resourceType, contentType }) => resourceType === "Document" && contentType === "text/html",
        inspectChunk: async (_metadata, chunk) => { observedChunks.push(Buffer.from(chunk).toString("utf8")); },
      });
      const captureResult = await navigateAndCapture(
        session, page, `https://${fixtureHostname}:${address.port}/`, capture,
      );

      expect(captureResult).toEqual({ status: "captured", byteLength: Buffer.byteLength(body) });
      expect(observedChunks.join("")).toBe(body);
      expect(await page.locator("body").innerText()).toBe(canary);
      expect(JSON.stringify(captureResult)).not.toContain(canary);
      capture.close();
      await session.send("Fetch.disable");
      await session.detach();
      await context.close();
    } finally {
      await browser?.close().catch(() => undefined);
      if (server.listening) await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  }), 30_000);

  it("replays a gzip-encoded HTTPS response with the original content intact", () => repeatOnHostNetworkChange(async () => {
    const fixtureHostname = "scan-fixture.example.net";
    const canary = "compressed-response-canary";
    const body = `<html><body>${canary}</body></html>`;
    const fixtureCertificate = createEphemeralHttpsFixture();
    const server = createServer({ key: fixtureCertificate.privateKey, cert: fixtureCertificate.certificate }, (_request, response) => {
      response.writeHead(200, { "content-type": "text/html; charset=utf-8", "content-encoding": "gzip" });
      response.end(gzipSync(body));
    });
    let browser: Awaited<ReturnType<typeof chromium.launch>> | undefined;
    let capture: PublicAuditResponseBodyCaptureV1 | undefined;
    try {
      await new Promise<void>((resolve, reject) => {
        server.once("error", reject);
        server.listen(0, "127.0.0.1", resolve);
      });
      const address = server.address();
      if (!address || typeof address === "string") throw new Error("fixture_listener_invalid");
      browser = await chromium.launch({
        headless: true,
        args: ["--ignore-certificate-errors", `--host-resolver-rules=MAP ${fixtureHostname} 127.0.0.1`],
      });
      const context = await browser.newContext({ ignoreHTTPSErrors: true });
      const page = await context.newPage();
      const session = await context.newCDPSession(page);
      const observedChunks: Buffer[] = [];
      capture = new PublicAuditResponseBodyCaptureV1({
        session: { send: (method, params) => session.send(method as never, params as never) },
        isRelevant: ({ resourceType, contentType }) => resourceType === "Document" && contentType === "text/html",
        inspectChunk: async (_metadata, chunk) => { observedChunks.push(Buffer.from(chunk)); },
      });
      const captureResult = await navigateAndCapture(
        session, page, `https://${fixtureHostname}:${address.port}/`, capture,
      );

      expect(captureResult).toEqual({ status: "captured", byteLength: Buffer.byteLength(body) });
      expect(Buffer.concat(observedChunks).toString("utf8")).toBe(body);
      expect(await page.locator("body").innerText()).toBe(canary);
      await session.send("Fetch.disable");
      await session.detach();
      await context.close();
    } finally {
      capture?.close();
      await browser?.close().catch(() => undefined);
      if (server.listening) await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  }), 30_000);

  it("repeats a browser scenario only when the host network changed under Chromium", async () => {
    const scenario = vi.fn<() => Promise<void>>()
      .mockRejectedValueOnce(new Error("page.goto: net::ERR_NETWORK_CHANGED at https://scan-fixture.example.net/"))
      .mockResolvedValue(undefined);
    const report = vi.fn<(line: string) => void>();
    await repeatOnHostNetworkChange(scenario, report);
    expect(scenario).toHaveBeenCalledTimes(2);
    expect(report.mock.calls).toEqual([["fixture_host_network_changed: intento 1 anulado por net::ERR_NETWORK_CHANGED"]]);

    const otherFailure = vi.fn<() => Promise<void>>().mockRejectedValue(new Error("page.goto: net::ERR_CONNECTION_REFUSED"));
    await expect(repeatOnHostNetworkChange(otherFailure, report)).rejects.toThrow("net::ERR_CONNECTION_REFUSED");
    expect(otherFailure).toHaveBeenCalledOnce();
  });

  it("gives up with a precise error when the host network keeps changing", async () => {
    const scenario = vi.fn<() => Promise<void>>().mockRejectedValue(new Error("page.goto: net::ERR_NETWORK_CHANGED"));
    await expect(repeatOnHostNetworkChange(scenario, () => undefined))
      .rejects.toThrow("fixture_host_network_unstable: net::ERR_NETWORK_CHANGED en los 3 intentos");
    expect(scenario).toHaveBeenCalledTimes(3);
  });

  function configureStream(body: Buffer): void {
    let read = false;
    send.mockImplementation(async (method: string) => {
      if (method === "Fetch.takeResponseBodyAsStream") return { stream: "stream-1" };
      if (method === "IO.read") {
        if (read) return { data: "", eof: true };
        read = true;
        return { data: body.toString("base64"), base64Encoded: true, eof: false };
      }
      return {};
    });
  }
});

function event(overrides: Partial<PublicAuditResponsePausedEventV1> = {}): PublicAuditResponsePausedEventV1 {
  return {
    requestId: "request-1",
    request: { url: "https://example.com/index.html", method: "GET" },
    resourceType: "Document",
    responseStatusCode: 200,
    responseHeaders: HTML_HEADERS,
    ...overrides,
  };
}

const HOST_NETWORK_CHANGE_ATTEMPTS = 3;

/**
 * Chromium anula las peticiones en vuelo con net::ERR_NETWORK_CHANGED, tambien las de 127.0.0.1, cuando cambian las
 * direcciones del equipo (p. ej. arranca o para un contenedor). Solo esa causa repite el escenario completo.
 */
async function repeatOnHostNetworkChange(
  scenario: () => Promise<void>,
  report: (line: string) => void = (line) => { process.stderr.write(`${line}\n`); },
): Promise<void> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await scenario();
    } catch (error) {
      if (!String(error).includes("net::ERR_NETWORK_CHANGED")) throw error;
      if (attempt === HOST_NETWORK_CHANGE_ATTEMPTS) {
        throw new Error(`fixture_host_network_unstable: net::ERR_NETWORK_CHANGED en los ${attempt} intentos`, { cause: error });
      }
      report(`fixture_host_network_changed: intento ${attempt} anulado por net::ERR_NETWORK_CHANGED`);
    }
  }
}

/** Navega con la intercepcion activa y devuelve el resultado de la captura. */
async function navigateAndCapture(
  session: CDPSession,
  page: Page,
  url: string,
  capture: PublicAuditResponseBodyCaptureV1,
): Promise<unknown> {
  let incompleteEvent: string | undefined;
  const captured = new Promise<unknown>((resolve, reject) => {
    session.on("Fetch.requestPaused", (payload) => {
      if (payload.responseStatusCode === undefined || payload.responseHeaders === undefined) {
        incompleteEvent = `fixture_response_event_incomplete: resourceType=${payload.resourceType} ` +
          `responseErrorReason=${payload.responseErrorReason ?? "ausente"}`;
        // Se libera la peticion para que la navegacion diga el codigo net:: concreto.
        session.send("Fetch.continueRequest", { requestId: payload.requestId }).catch(reject);
        return;
      }
      void capture.handle(payload as unknown as PublicAuditResponsePausedEventV1, "before_consent").then((result) => {
        if (result.status === "captured") resolve(result);
        else if (result.status !== "continued") {
          reject(new Error(`fixture_response_capture_failed: status=${result.status} reasonCode=${result.reasonCode}`));
        }
      }, reject);
    });
  });
  await session.send("Fetch.enable", { patterns: [{ urlPattern: "*", requestStage: "Response" }] });
  const navigation = page.goto(url, { waitUntil: "domcontentloaded" }).then(
    () => {
      if (incompleteEvent) throw new Error(incompleteEvent);
    },
    (error: unknown) => {
      if (incompleteEvent) throw new Error(`${incompleteEvent} navigationError=${String(error)}`, { cause: error });
      throw error;
    },
  );
  const [captureResult] = await Promise.all([captured, navigation]);
  return captureResult;
}
