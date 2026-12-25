import { brotliCompressSync, deflateSync, gzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { readRequestContent, type RequestContentInput } from "./public-audit-v2-request-content.js";

const ID = "a81f0c93b7d24e10";
/** Sin `trace` (nombres y huellas), que tiene sus pruebas en la de falsos positivos. */
const read = (change: Partial<RequestContentInput> = {}) => {
  const content = readRequestContent({
    url: "https://collect.example.net/c", method: "POST", body: null, contentType: null, contentEncoding: null,
    cookieHeader: null, storedValues: new Set(), ...change,
  });
  Reflect.deleteProperty(content, "trace");
  return content;
};
const json = JSON.stringify({ client_id: ID, events: [{ page_location: "https://sitio.example/", page_title: "Portada" }] });
const found = { identifiers: ["user"], data: ["page_url", "page_title"], contentStatus: "decoded" };

describe("lectura en memoria del contenido de una petición", () => {
  it.each([
    ["JSON", Buffer.from(json), "application/json", null],
    ["beacon text/plain con JSON", Buffer.from(json), "text/plain;charset=UTF-8", null],
    ["gzip", gzipSync(json), "application/octet-stream", null],
    ["deflate declarado", deflateSync(json), "application/json", "deflate"],
    ["brotli declarado", brotliCompressSync(json), "application/json", "br"],
    ["JSON por líneas", Buffer.from(`{"page_location":"x","page_title":"y"}\n{"client_id":"${ID}"}`), "text/plain", null],
  ])("lee %s", (_case, body, contentType, contentEncoding) => {
    expect(read({ body, contentType, contentEncoding })).toEqual(found);
  });

  it("lee urlencoded, también una línea por evento, y JSON dentro de un campo", () => {
    expect(read({ body: Buffer.from(`en=page_view&sid=${ID}\nen=scroll&dl=https%3A%2F%2Fsitio.example`), contentType: "text/plain" }))
      .toEqual({ identifiers: ["session"], data: ["page_url"], contentStatus: "decoded" });
    expect(read({ body: Buffer.from(`payload=${encodeURIComponent(json)}`), contentType: "application/x-www-form-urlencoded" }))
      .toEqual(found);
  });

  it("lee multipart", () => {
    const body = Buffer.from(`--x\r\nContent-Disposition: form-data; name="device_id"\r\n\r\n${ID}\r\n--x--\r\n`);
    expect(read({ body, contentType: "multipart/form-data; boundary=x" }))
      .toEqual({ identifiers: ["device"], data: [], contentStatus: "decoded" });
  });

  it("lee la consulta de un GET", () => {
    expect(read({ method: "GET", url: `https://collect.example.net/p?gclid=${ID}&sr=1350x940` }))
      .toEqual({ identifiers: ["click"], data: ["browser_device"], contentStatus: "decoded" });
  });

  it("reconoce por el valor una cookie guardada, en el campo, en la cabecera o dentro de un JSON", () => {
    const storedValues = new Set([ID]);
    const expected = { identifiers: ["stored_value"], data: [], contentStatus: "decoded" };
    expect(read({ method: "GET", url: `https://collect.example.net/p?x=${ID}`, storedValues })).toEqual(expected);
    expect(read({ method: "GET", cookieHeader: `z=${ID}`, storedValues })).toEqual(expected);
    expect(read({ body: Buffer.from(`{"k":{"z":"${ID}"}}`), storedValues })).toEqual(expected);
  });

  it("marca la medición cuando viaja el valor de una cookie de medición", () => {
    const measurementValues = new Map([[ID, "analytics" as const]]);
    expect(read({ method: "GET", url: `https://sitio.example/p?x=${ID}`, storedValues: new Set([ID]), measurementValues }))
      .toEqual({ identifiers: ["stored_value"], data: [], contentStatus: "decoded", measurement: "analytics" });
  });

  it("reconoce el envío documentado de Matomo por la ruta propia, también sin cookie", () => {
    const url = "https://sitio.example.org/estadisticas?idsite=3&rec=1&_id=0123456789abcdef";
    expect(read({ method: "GET", url })).toEqual({ identifiers: ["user"], data: [], contentStatus: "decoded", measurement: "analytics" });
    expect(read({ method: "GET", url: url.replace("rec=1", "rec=0") }).measurement).toBeUndefined();
    expect(read({ method: "GET", url: url.split("&_id")[0]! }))
      .toEqual({ identifiers: [], data: [], contentStatus: "decoded", measurement: "anonymous" });
  });

  it("un valor corto, o un campo que identifica la web, no es un identificador del visitante", () => {
    expect(read({ method: "GET", url: "https://collect.example.net/p?uid=1&site_id=abcdefgh12345&tid=G-ABCDEFG123" }))
      .toEqual({ identifiers: [], data: [], contentStatus: "decoded" });
  });

  it("marca el host con etiqueta con forma de identificador", () => {
    expect(read({ method: "GET", url: "https://bd0d60c1a2f34b5c9d8e7f6a5b4c3d2e.trk.example.net/c" }))
      .toEqual({ identifiers: ["hostname"], data: [], contentStatus: "none" });
  });

  it.each([
    ["binario", Buffer.from([0, 159, 146, 150, 1, 2]), "application/octet-stream"],
    ["gzip roto", Buffer.from([0x1f, 0x8b, 1, 2, 3]), null],
    ["demasiado grande", Buffer.alloc(1024 * 1024 + 1, 97), "text/plain"],
    ["texto sin forma", Buffer.from("SGVsbG8gd29ybGQ"), "text/plain"],
  ])("no afirma nada de un cuerpo %s", (_case, body, contentType) => {
    expect(read({ body, contentType })).toEqual({ identifiers: [], data: [], contentStatus: "not_decoded" });
  });

  it("un POST sin cuerpo entregado no es un recurso sin datos", () => {
    expect(read().contentStatus).toBe("not_decoded");
    expect(read({ method: "GET" })).toEqual({ identifiers: [], data: [], contentStatus: "none" });
  });
});
