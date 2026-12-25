import { describe, expect, it } from "vitest";
import { createTransportChecksReplaySourceV2 } from "./public-audit-transport-replay-source-v2.js";

describe("canal V2 de cabeceras", () => {
  it("añade solo a DS-HDR-01 el origen de la respuesta y la presencia que el saneado V1 no deja pasar", async () => {
    const source = createTransportChecksReplaySourceV2(
      [{ controlId: "DS-HDR-01", evidence: { finalScheme: "https", hsts: false } }, { controlId: "DS-HTTP-01", evidence: { statusCode: 200 } }] as never,
      { headersResponseHostname: "www.example.org", headersResponseStatusCode: 200 },
    );
    expect((await source.observeHeaders("example.org", new AbortController().signal)).evidence)
      .toMatchObject({ hsts: false, headersResponseHostname: "www.example.org", headersResponseStatusCode: 200 });
    expect((await source.observeHttp("example.org", "GET", new AbortController().signal)).evidence)
      .not.toHaveProperty("headersResponseHostname");
  });
});
