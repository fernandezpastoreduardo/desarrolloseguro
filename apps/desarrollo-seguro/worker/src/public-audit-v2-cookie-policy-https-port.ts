/**
 * Adaptador HTTPS directo para la lectura de la política de cookies (CP2, R8 y Q7).
 * Una petición GET por llamada, sin cookies, sin cabeceras de sesión, sin cuerpo y sin seguir redirecciones
 * (las sigue el lector). La resolución DNS rechaza cualquier dirección no pública, incluidas las de metadata.
 */
import { lookup as dnsLookup } from "node:dns";
import type { LookupAddress } from "node:dns";
import type { LookupFunction } from "node:net";
import type { ClientRequest, IncomingMessage } from "node:http";
import { request as defaultHttpsRequest } from "node:https";
import type { RequestOptions } from "node:https";
import { isNonPublicIpAddress } from "./public-audit-v2-cookie-policy-address-policy.js";
import type {
  PolicyHttpPort,
  PolicyHttpResponse,
  PolicyPortOptions,
} from "./public-audit-v2-cookie-policy-page-port.js";

export type ResolveAddresses = (hostname: string) => Promise<readonly LookupAddress[]>;

export type HttpsRequestFactory = (
  url: URL,
  options: RequestOptions,
  callback: (response: IncomingMessage) => void,
) => ClientRequest;

export type CookiePolicyHttpsPortDependencies = {
  readonly requestFactory?: HttpsRequestFactory;
  readonly resolve?: ResolveAddresses;
};

const REQUEST_HEADERS = {
  accept: "text/html,text/plain;q=0.9",
  "accept-encoding": "identity",
} as const;

export function createCookiePolicyHttpsPort(
  dependencies: CookiePolicyHttpsPortDependencies = {},
): PolicyHttpPort {
  const requestFactory: HttpsRequestFactory =
    dependencies.requestFactory ?? ((url, options, callback) => defaultHttpsRequest(url, options, callback));
  const resolve: ResolveAddresses = dependencies.resolve ?? resolvePublicDnsAddresses;
  return {
    get: (url, options) => getOnce(url, options, requestFactory, resolve),
  };
}

function getOnce(
  url: URL,
  options: PolicyPortOptions,
  requestFactory: HttpsRequestFactory,
  resolve: ResolveAddresses,
): Promise<PolicyHttpResponse> {
  return new Promise((settle) => {
    if (options.signal.aborted) {
      settle({ kind: "failed" });
      return;
    }
    let settled = false;
    const finish = (response: PolicyHttpResponse): void => {
      if (settled) return;
      settled = true;
      settle(response);
    };

    const request = requestFactory(
      url,
      {
        method: "GET",
        headers: REQUEST_HEADERS,
        signal: options.signal,
        lookup: guardedLookup(resolve),
      },
      (response) => readResponse(response, request, options.maxBytes, finish),
    );
    request.on("error", () => finish({ kind: "failed" }));
    request.end();
  });
}

function readResponse(
  response: IncomingMessage,
  request: ClientRequest,
  maxBytes: number,
  finish: (result: PolicyHttpResponse) => void,
): void {
  const status = response.statusCode ?? 0;
  const contentType = headerValue(response.headers["content-type"]);
  const location = headerValue(response.headers.location) || undefined;
  if (status < 200 || status > 299) {
    finish({ kind: "response", status, contentType, location, body: "", exceededLimit: false });
    // El cuerpo no se usa: se corta la conexión. Vaciarlo lo descargaría sin tope de bytes.
    request.destroy();
    return;
  }

  const chunks: Buffer[] = [];
  let received = 0;
  let exceededLimit = false;
  response.on("data", (chunk: Buffer) => {
    if (exceededLimit) return;
    chunks.push(chunk);
    received += chunk.length;
    if (received > maxBytes) {
      exceededLimit = true;
      request.destroy();
      finish({
        kind: "response",
        status,
        contentType,
        location,
        body: Buffer.concat(chunks).subarray(0, maxBytes).toString("utf8"),
        exceededLimit,
      });
    }
  });
  response.on("end", () => {
    if (exceededLimit) return;
    finish({
      kind: "response",
      status,
      contentType,
      location,
      body: Buffer.concat(chunks).toString("utf8"),
      exceededLimit: false,
    });
  });
  response.on("error", () => finish({ kind: "failed" }));
}

/** Resuelve el nombre y rechaza el destino si alguna dirección no es pública (SSRF y DNS rebinding). */
function guardedLookup(resolve: ResolveAddresses): LookupFunction {
  return (hostname, options, callback) => {
    const wantsAll = options.all === true;
    resolve(hostname).then(
      (addresses) => {
        if (addresses.length === 0 || addresses.some((entry) => isNonPublicIpAddress(entry.address))) {
          failLookup(new Error("Destino no público rechazado"), wantsAll, callback);
          return;
        }
        if (wantsAll) callback(null, [...addresses]);
        else callback(null, addresses[0].address, addresses[0].family);
      },
      (error: Error) => failLookup(error, wantsAll, callback),
    );
  };
}

function failLookup(
  error: Error,
  wantsAll: boolean,
  callback: (error: NodeJS.ErrnoException | null, address: string | LookupAddress[], family?: number) => void,
): void {
  if (wantsAll) callback(error, []);
  else callback(error, "", 4);
}

function resolvePublicDnsAddresses(hostname: string): Promise<readonly LookupAddress[]> {
  return new Promise((resolvePromise, rejectPromise) => {
    dnsLookup(hostname, { all: true, verbatim: true }, (error, addresses) => {
      if (error) rejectPromise(error);
      else resolvePromise(addresses);
    });
  });
}

function headerValue(value: string | string[] | undefined): string {
  if (Array.isArray(value)) return value[0] ?? "";
  return value ?? "";
}
