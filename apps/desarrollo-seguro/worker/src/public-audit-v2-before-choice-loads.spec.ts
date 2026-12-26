import { describe, expect, it } from "vitest";
import { createDefaultPublicAuditTrackerCatalogV2 } from "./public-audit-v2-tracker-recognition-annotator.js";
import { beforeChoiceOfLoads, beforeChoiceTracesOfLoads } from "./public-audit-v2-before-choice-loads.js";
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

describe("carga sin comprobar (proxy de egreso)", () => {
  const unverified = (rows: unknown[], extra: Record<string, unknown> = {}) =>
    ({ ...load(rows), ...extra, egressUnverified: true }) as PublicAuditV2BrowserObservation;

  it("se publica marcada aunque no se viera nada: no se afirma la ausencia", () => {
    expect(beforeChoiceOfLoads([unverified([])], classifier)).toEqual({
      version: 1, loads: [{ rows: [], stored: [], unverified: true }],
    });
  });

  it("no afirma «sin cookies», «no persistente» ni «sin nada que proteger»", () => {
    const sent = { ...row("example.net", ["user"]), cookieless: true, notPersisted: true };
    const [published] = beforeChoiceOfLoads([unverified([sent], {
      beforeChoiceStored: { stored: [], recaptcha: { persistentCookie: true, protectedAction: "absent" } },
    })], classifier)!.loads;
    expect(published!.rows[0]).not.toHaveProperty("cookieless");
    expect(published!.rows[0]).not.toHaveProperty("notPersisted");
    expect(published!.recaptcha).toEqual({ persistentCookie: true, protectedAction: "unknown" });
  });
});

describe("P6 y P7 sin lectura completa", () => {
  const failed = { status: "failed" } as PublicAuditV2BrowserObservation;
  const unread = { rows: [], stored: [], unverified: true };

  it("una carga fallida se publica sin comprobar, en su posición", () => {
    const seen = load([row("example.net", ["user"])]);
    const published = beforeChoiceOfLoads([failed, seen], classifier)!;
    expect(published.loads[0]).toEqual(unread);
    expect(published.loads[1]!.rows).toHaveLength(1);
    expect(beforeChoiceTracesOfLoads([failed, seen])).toHaveLength(2);
    expect(beforeChoiceOfLoads([failed, failed], classifier)).toEqual({ version: 1, loads: [unread, unread] });
  });

  it("una lista de conexiones truncada no permite afirmar ausencias y conserva los rasgos de lo visto", () => {
    const sent = { ...row("example.net", ["user"]), cookieless: true };
    const truncated = { status: "observed", beforeChoiceConnections: { version: 1, rows: [sent], truncated: true } };
    const [published] = beforeChoiceOfLoads([truncated as unknown as PublicAuditV2BrowserObservation], classifier)!.loads;
    expect(published).toMatchObject({ truncated: true, unverified: true });
    expect(published!.rows[0]).toMatchObject({ cookieless: true });
  });
});

