import { EventEmitter } from "node:events";
import type { ClientRequest, IncomingMessage } from "node:http";
import type { RequestOptions } from "node:https";
import { describe, expect, it } from "vitest";
import {
  createCookiePolicyHttpsPort,
} from "./public-audit-v2-cookie-policy-https-port.js";
import type { HttpsRequestFactory, ResolveAddresses } from "./public-audit-v2-cookie-policy-https-port.js";

class FakeRequest extends EventEmitter {
  destroyed = false;
  ended = false;
  onResponse: ((response: IncomingMessage) => void) | undefined;
  destroy(): this {
    this.destroyed = true;
    return this;
  }
  end(): void {
    this.ended = true;
  }
}

class FakeResponse extends EventEmitter {
  resumed = false;
  constructor(
    readonly statusCode: number,
    readonly headers: Record<string, string | string[] | undefined>,
  ) {
    super();
  }
  resume(): this {
    this.resumed = true;
    return this;
  }
}

type Captured = { url: URL; options: RequestOptions; request: FakeRequest };

function fakeFactory(): { factory: HttpsRequestFactory; captured: Captured[] } {
  const captured: Captured[] = [];
  const factory: HttpsRequestFactory = (url, options, callback) => {
    const request = new FakeRequest();
    request.onResponse = callback;
    captured.push({ url, options, request });
    return request as unknown as ClientRequest;
  };
  return { factory, captured };
}

const PUBLIC_RESOLVER: ResolveAddresses = async () => [{ address: "93.184.216.34", family: 4 }];

function respond(request: FakeRequest, response: FakeResponse): void {
  request.onResponse?.(response as unknown as IncomingMessage);
}

describe("adaptador HTTPS de la política de cookies", () => {
  it("hace una GET sin cookies ni cuerpo y devuelve el cuerpo de una respuesta 200", async () => {
    const { factory, captured } = fakeFactory();
    const port = createCookiePolicyHttpsPort({ requestFactory: factory, resolve: PUBLIC_RESOLVER });
    const controller = new AbortController();
    const pending = port.get(new URL("https://tienda.example.es/cookies"), {
      signal: controller.signal,
      maxBytes: 1024,
    });

    const [{ options, request }] = captured;
    expect(options.method).toBe("GET");
    expect(Object.keys(options.headers ?? {}).map((name) => name.toLowerCase())).toEqual(["accept", "accept-encoding"]);
    expect(options.signal).toBe(controller.signal);
    expect(request.ended).toBe(true);

    const response = new FakeResponse(200, { "content-type": "text/html; charset=utf-8" });
    respond(request, response);
    response.emit("data", Buffer.from("<p>Hola "));
    response.emit("data", Buffer.from("cookies</p>"));
    response.emit("end");

    expect(await pending).toEqual({
      kind: "response",
      status: 200,
      contentType: "text/html; charset=utf-8",
      location: undefined,
      body: "<p>Hola cookies</p>",
      exceededLimit: false,
    });
  });

  it("trunca el cuerpo en el límite, marca el exceso y cancela la lectura", async () => {
    const { factory, captured } = fakeFactory();
    const port = createCookiePolicyHttpsPort({ requestFactory: factory, resolve: PUBLIC_RESOLVER });
    const pending = port.get(new URL("https://tienda.example.es/cookies"), {
      signal: new AbortController().signal,
      maxBytes: 5,
    });
    const [{ request }] = captured;
    const response = new FakeResponse(200, { "content-type": "text/plain" });
    respond(request, response);
    response.emit("data", Buffer.from("abc"));
    response.emit("data", Buffer.from("defgh"));

    expect(await pending).toMatchObject({ kind: "response", body: "abcde", exceededLimit: true });
    expect(request.destroyed).toBe(true);
  });

  it("no lee el cuerpo de una redirección y devuelve la cabecera Location", async () => {
    const { factory, captured } = fakeFactory();
    const port = createCookiePolicyHttpsPort({ requestFactory: factory, resolve: PUBLIC_RESOLVER });
    const pending = port.get(new URL("https://tienda.example.es/cookies"), {
      signal: new AbortController().signal,
      maxBytes: 1024,
    });
    const response = new FakeResponse(301, { location: "https://tienda.example.es/politica" });
    respond(captured[0].request, response);

    expect(await pending).toEqual({
      kind: "response",
      status: 301,
      contentType: "",
      location: "https://tienda.example.es/politica",
      body: "",
      exceededLimit: false,
    });
    expect(captured[0].request.destroyed).toBe(true);
  });

  // Vaciar el cuerpo con resume() lo descargaba entero, sin tope de bytes ni de tiempo una vez respondido.
  it.each([301, 404, 500])("corta la conexión de una respuesta %i en vez de descargar su cuerpo", async (status) => {
    const { factory, captured } = fakeFactory();
    const port = createCookiePolicyHttpsPort({ requestFactory: factory, resolve: PUBLIC_RESOLVER });
    const pending = port.get(new URL("https://example.org/cookies"), { signal: new AbortController().signal, maxBytes: 8 });
    const response = new FakeResponse(status, {});
    respond(captured[0].request, response);

    await expect(pending).resolves.toMatchObject({ kind: "response", status, body: "" });
    expect(captured[0].request.destroyed).toBe(true);
    expect(response.resumed).toBe(false);
  });

  it("un error de la petición es un fallo de transporte", async () => {
    const { factory, captured } = fakeFactory();
    const port = createCookiePolicyHttpsPort({ requestFactory: factory, resolve: PUBLIC_RESOLVER });
    const pending = port.get(new URL("https://tienda.example.es/cookies"), {
      signal: new AbortController().signal,
      maxBytes: 1024,
    });
    captured[0].request.emit("error", new Error("ECONNRESET"));
    expect(await pending).toEqual({ kind: "failed" });
  });

  it("si la señal ya está cancelada no se abre ninguna conexión", async () => {
    const { factory, captured } = fakeFactory();
    const port = createCookiePolicyHttpsPort({ requestFactory: factory, resolve: PUBLIC_RESOLVER });
    const controller = new AbortController();
    controller.abort();
    expect(
      await port.get(new URL("https://tienda.example.es/cookies"), { signal: controller.signal, maxBytes: 1 }),
    ).toEqual({ kind: "failed" });
    expect(captured).toHaveLength(0);
  });

  describe("búsqueda DNS protegida", () => {
    type LookupCallback = (error: Error | null, address: unknown, family?: number) => void;
    type Lookup = (hostname: string, options: { all?: boolean }, callback: LookupCallback) => void;

    function lookupFrom(resolve: ResolveAddresses): Lookup {
      const { factory, captured } = fakeFactory();
      const port = createCookiePolicyHttpsPort({ requestFactory: factory, resolve });
      void port.get(new URL("https://tienda.example.es/cookies"), {
        signal: new AbortController().signal,
        maxBytes: 1,
      });
      return captured[0].options.lookup as unknown as Lookup;
    }

    function callLookup(lookup: Lookup, options: { all?: boolean }): Promise<unknown[]> {
      return new Promise((resolvePromise) => {
        lookup("tienda.example.es", options, (...args) => resolvePromise(args));
      });
    }

    it("entrega una dirección pública con la forma de respuesta simple", async () => {
      const lookup = lookupFrom(PUBLIC_RESOLVER);
      expect(await callLookup(lookup, {})).toEqual([null, "93.184.216.34", 4]);
    });

    it("entrega la lista completa cuando la petición la pide", async () => {
      const lookup = lookupFrom(PUBLIC_RESOLVER);
      expect(await callLookup(lookup, { all: true })).toEqual([
        null,
        [{ address: "93.184.216.34", family: 4 }],
      ]);
    });

    it("rechaza el destino si alguna dirección resuelta no es pública", async () => {
      const lookup = lookupFrom(async () => [
        { address: "93.184.216.34", family: 4 },
        { address: "169.254.169.254", family: 4 },
      ]);
      const [error, address, family] = await callLookup(lookup, {});
      expect((error as Error).message).toBe("Destino no público rechazado");
      expect(address).toBe("");
      expect(family).toBe(4);
    });

    it("rechaza una resolución sin direcciones", async () => {
      const lookup = lookupFrom(async () => []);
      const [error, list] = await callLookup(lookup, { all: true });
      expect((error as Error).message).toBe("Destino no público rechazado");
      expect(list).toEqual([]);
    });

    it("propaga el error de resolución sin ocultarlo", async () => {
      const lookup = lookupFrom(async () => {
        throw new Error("ENOTFOUND");
      });
      const [error] = await callLookup(lookup, {});
      expect((error as Error).message).toBe("ENOTFOUND");
    });
  });
});
