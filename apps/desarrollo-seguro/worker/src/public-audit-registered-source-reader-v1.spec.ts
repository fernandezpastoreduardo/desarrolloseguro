import { describe, expect, it, vi } from "vitest";
import type { ClientRequest, IncomingMessage } from "node:http";
import type { LookupAddress } from "node:dns";
import type { RequestOptions } from "node:https";
import { PassThrough } from "node:stream";
import { PUBLIC_AUDIT_SOURCES_V2 } from "@desarrolloseguro/core";
import type { PublicPolicyFetchDocument } from "./public-policy-document-fetch-contract.js";
import type { PublicPolicyDocumentResponse } from "./public-policy-response-policy.js";
import { createPublicAuditRegisteredSourceReaderV1 } from "./public-audit-registered-source-reader-v1.js";
import { createPublicPolicyHttpsFetcher } from "./public-policy-https-fetcher.js";
import type { HttpsRequestFactory } from "./pinned-https-transport.js";

const source = PUBLIC_AUDIT_SOURCES_V2.sources.find(({ sourceRef }) => sourceRef === "es-lssi");
if (!source) throw new Error("fixture_source_missing");

function makeFetcher(response: PublicPolicyDocumentResponse) {
  const fetchDocument = vi.fn<PublicPolicyFetchDocument>().mockResolvedValue(response);
  return { fetchDocument, reader: createPublicAuditRegisteredSourceReaderV1({ fetchDocument }) };
}

const request = {
  sourceRef: source.sourceRef,
  version: source.version,
  runSources: [{ sourceRef: source.sourceRef, version: source.version }],
  signal: new AbortController().signal,
};

describe("public registered source reader v1", () => {
  it("fetches only the catalog URL for a source bound to this run and extracts visible untrusted text", async () => {
    const html = "<html><head><title>Hidden</title><script>ignore me</script></head><body><nav>Nav</nav><span hidden>Hidden span</span><p style=\"display:none\">Hidden style</p><main><h1>Artículo 22</h1><p>Consentimiento antes de instalar.</p><form>Secret</form><iframe>Embedded</iframe></main></body></html>";
    const { fetchDocument, reader } = makeFetcher({
      statusCode: 200, contentType: "text/html; charset=utf-8", html,
      requestsCount: 1, bytesCount: Buffer.byteLength(html), redirectCount: 0,
    });

    const result = await reader(request);

    expect(fetchDocument).toHaveBeenCalledWith(expect.objectContaining({
      method: "GET",
      hostname: new URL(source.url).hostname,
      path: new URL(source.url).pathname,
      signal: request.signal,
    }));
    expect(result).toMatchObject({
      status: "retrieved",
      sourceRef: source.sourceRef,
      version: source.version,
      title: source.title,
      untrustedText: "Artículo 22 Consentimiento antes de instalar.",
      sha256: expect.stringMatching(/^[a-f0-9]{64}$/u),
    });
    expect(result).not.toHaveProperty("html");
  });

  it.each([
    ["not-in-run", source.version, [{ sourceRef: "other-source", version: source.version }]],
    [source.sourceRef, "es-lssi-v9", [{ sourceRef: source.sourceRef, version: "es-lssi-v9" }]],
  ])("rejects an unbound or unknown reference without making a request", async (sourceRef, version, runSources) => {
    const { fetchDocument, reader } = makeFetcher({
      statusCode: 200, contentType: "text/html", html: "<p>not fetched</p>",
      requestsCount: 1, bytesCount: 20, redirectCount: 0,
    });
    await expect(reader({ ...request, sourceRef, version, runSources })).resolves.toEqual({ status: "unavailable", reason: "source_not_registered_for_run" });
    expect(fetchDocument).not.toHaveBeenCalled();
  });

  it("rejects a PDF source without fetching it as HTML", async () => {
    const pdfSource = PUBLIC_AUDIT_SOURCES_V2.sources.find(({ sourceRef }) => sourceRef === "aepd-cookie-guide-may-2024");
    if (!pdfSource) throw new Error("fixture_pdf_source_missing");
    const { fetchDocument, reader } = makeFetcher({
      statusCode: 200, contentType: "application/pdf", html: "", requestsCount: 1, bytesCount: 100, redirectCount: 0,
      failureCode: "unsupported_content_type",
    });
    await expect(reader({
      sourceRef: pdfSource.sourceRef, version: pdfSource.version,
      runSources: [{ sourceRef: pdfSource.sourceRef, version: pdfSource.version }], signal: request.signal,
    })).resolves.toEqual({ status: "unavailable", reason: "unsupported_content_type" });
    expect(fetchDocument).toHaveBeenCalledWith(expect.objectContaining({ hostname: new URL(pdfSource.url).hostname }));
  });

  it("returns only safe failure codes and never includes the received body", async () => {
    const { reader } = makeFetcher({
      contentType: "text/html", html: "<p>private response body</p>", requestsCount: 1, bytesCount: 40,
      redirectCount: 0, failureCode: "cross_host_redirect",
    });
    const result = await reader(request);
    expect(result).toEqual({ status: "unavailable", reason: "cross_host_redirect" });
    expect(JSON.stringify(result)).not.toContain("private response body");
  });

  it("integrates the reader with the pinned HTTPS transport and follows only same-host redirects", async () => {
    const captured: RequestOptions[] = [];
    const plans = [
      { statusCode: 302, headers: { location: "/eli/es/l/2002/07/11/34/consolidated" } },
      { statusCode: 200, headers: { "content-type": "text/html; charset=utf-8" }, body: "<main><p>Texto oficial</p></main>" },
    ];
    const requestFactory = ((options, callback) => {
      captured.push(options);
      const requestStream = new PassThrough();
      const plan = plans.shift();
      if (plan) queueMicrotask(() => {
        const responseStream = new PassThrough();
        Object.assign(responseStream, { statusCode: plan.statusCode, headers: plan.headers, socket: { bytesRead: 0 } });
        callback(responseStream as unknown as IncomingMessage);
        responseStream.end("body" in plan ? plan.body : undefined);
      });
      return requestStream as unknown as ClientRequest;
    }) as HttpsRequestFactory;
    const dnsResolver = async (): Promise<LookupAddress[]> => [{ address: "93.184.216.34", family: 4 }];
    const reader = createPublicAuditRegisteredSourceReaderV1({
      fetchDocument: createPublicPolicyHttpsFetcher({ dnsResolver, requestFactory }),
    });

    const result = await reader(request);

    expect(result).toMatchObject({ status: "retrieved", untrustedText: "Texto oficial" });
    expect(captured).toHaveLength(2);
    expect(captured.map(({ hostname, path }) => [hostname, path])).toEqual([
      [new URL(source.url).hostname, new URL(source.url).pathname],
      [new URL(source.url).hostname, "/eli/es/l/2002/07/11/34/consolidated"],
    ]);
    expect(captured.every(({ protocol, port, rejectUnauthorized, lookup, headers }) =>
      protocol === "https:" && port === 443 && rejectUnauthorized === true && typeof lookup === "function" &&
      (headers as Record<string, string | undefined> | undefined)?.cookie === undefined &&
      (headers as Record<string, string | undefined> | undefined)?.authorization === undefined,
    )).toBe(true);
  });

  it("bounds extracted text and honors cancellation before fetching", async () => {
    const html = `<main>${"x".repeat(70_000)}</main>`;
    const { fetchDocument, reader } = makeFetcher({
      statusCode: 200, contentType: "text/html", html, requestsCount: 1,
      bytesCount: Buffer.byteLength(html), redirectCount: 0,
    });
    const result = await reader(request);
    expect(result).toMatchObject({ status: "unavailable", reason: "response_too_large" });

    const controller = new AbortController();
    controller.abort();
    await expect(reader({ ...request, signal: controller.signal })).resolves.toEqual({ status: "unavailable", reason: "request_cancelled" });
    expect(fetchDocument).toHaveBeenCalledTimes(1);
  });

  it("aborts an in-flight pinned request and returns no document content", async () => {
    const captured: RequestOptions[] = [];
    const requestFactory = ((options) => {
      captured.push(options);
      return new PassThrough() as unknown as ClientRequest;
    }) as HttpsRequestFactory;
    const dnsResolver = async (): Promise<LookupAddress[]> => [{ address: "93.184.216.34", family: 4 }];
    const reader = createPublicAuditRegisteredSourceReaderV1({
      fetchDocument: createPublicPolicyHttpsFetcher({ dnsResolver, requestFactory }),
    });
    const controller = new AbortController();
    const resultPromise = reader({ ...request, signal: controller.signal });
    await Promise.resolve();
    expect(captured).toHaveLength(1);

    controller.abort();

    await expect(resultPromise).resolves.toEqual({ status: "unavailable", reason: "request_cancelled" });
  });
});
