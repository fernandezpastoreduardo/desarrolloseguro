import { describe, expect, it } from "vitest";
import { createDefaultPublicAuditTrackerCatalogV2 } from "./public-audit-v2-tracker-recognition-annotator.js";
import { beforeChoiceOfLoads } from "./public-audit-v2-before-choice-loads.js";
import type { PublicAuditV2BrowserObservation } from "./public-audit-v2-browser-observation-types.js";

const { classifier } = createDefaultPublicAuditTrackerCatalogV2();
const row = (hostname: string, identifiers: string[]) => ({
  hostname, party: "third", method: "GET", resourceType: "script", outcome: "completed",
  identifiers, data: [], contentStatus: "decoded", requests: 1,
});
const load = (rows: unknown[]) =>
  ({ status: "observed", beforeChoiceConnections: { version: 1, rows } }) as unknown as PublicAuditV2BrowserObservation;
const purposeOf = (hostname: string, identifiers: string[]) =>
  beforeChoiceOfLoads([load([row(hostname, identifiers)])], classifier)!.loads[0]!.rows[0]!.purpose;

describe("finalidad por dominio antes de elegir", () => {
  it.each(["cdn.jwpsrv.com", "ssl.p.jwpcdn.com", "cdn.jwplayer.com", "content.jwplatform.com", "www.google.com"])(
    "%s no hereda la finalidad del proveedor sin identificador de seguimiento", (hostname) => {
      expect(purposeOf(hostname, [])).toBeNull();
      expect(purposeOf(hostname, ["session", "stored_value"])).toBeNull();
      expect(purposeOf(hostname, ["user"])).not.toBeNull();
    });

  it("un dominio de medición documentado la hereda y uno desconocido no", () => {
    expect(purposeOf("prd.jwpltx.com", [])).toBe("analytics");
    expect(purposeOf("x.desconocido.example.net", ["user"])).toBeNull();
  });

  it("el identificador en el nombre del host no cuenta si el host se repite en la otra carga", () => {
    const value = load([row("0123456789abcdef0.example.net", ["hostname"])]);
    expect(beforeChoiceOfLoads([value, value], classifier)!.loads[0]!.rows[0]!.identifiers).toEqual([]);
    expect(beforeChoiceOfLoads([value], classifier)!.loads[0]!.rows[0]!.identifiers).toEqual(["hostname"]);
  });

  it("sin conexiones ni nada guardado no hay campo", () => {
    expect(beforeChoiceOfLoads([load([])], classifier)).toBeUndefined();
  });
});
