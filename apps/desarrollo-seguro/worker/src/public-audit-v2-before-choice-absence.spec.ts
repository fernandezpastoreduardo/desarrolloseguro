/** «Sin cookies» y «no persistente» solo se anotan si la observación lo comprueba. Dobles: ninguna web real. */
import type { Page, Request } from "playwright";
import { describe, expect, it } from "vitest";
import { beforeChoiceAbsence } from "./public-audit-v2-before-choice-absence.js";
import { BeforeChoiceConnectionLedger } from "./public-audit-v2-connection-ledger.js";

const SITE = "sitio.example.org";
const CID = "812345671.1700000001";

async function row({ cookies = [], stored = [], storageRead = true, header }: {
  cookies?: { name: string; domain: string }[]; stored?: string[]; storageRead?: boolean; header?: string;
}) {
  const handlers: Record<string, (value: unknown) => void> = {};
  const page = { on: (event: string, handler: (value: unknown) => void) => { handlers[event] = handler; } } as unknown as Page;
  const ledger = new BeforeChoiceConnectionLedger(SITE);
  ledger.attach(page);
  const request = {
    url: () => `https://region1.google-analytics.com/g/collect?v=2&cid=${CID}`, method: () => "POST",
    resourceType: () => "ping", postDataBuffer: () => null, headers: () => ({}),
    allHeaders: async () => (header === undefined ? {} : { cookie: header }),
  } as unknown as Request;
  handlers.request!(request);
  handlers.requestfinished!(request);
  const { rows } = await ledger.snapshot(new Set(stored), undefined, undefined, false,
    beforeChoiceAbsence(cookies, SITE, storageRead));
  return rows[0]!;
}

describe("lo que se puede afirmar de un envío antes de elegir", () => {
  it("sin cookies del proveedor y sin el valor guardado: las dos cosas", async () => {
    expect(await row({ cookies: [{ name: "consent", domain: SITE }], stored: ["otra-cosa"] }))
      .toMatchObject({ cookieless: true, notPersisted: true });
  });

  it.each([
    ["una cookie _ga del sitio", { cookies: [{ name: "_ga", domain: `.${SITE}` }] }],
    ["una cookie en el dominio de destino", { cookies: [{ name: "x", domain: ".google-analytics.com" }] }],
    ["la petición lleva cabecera Cookie", { header: "a=1" }],
  ])("con %s no dice «sin cookies»", async (_case, input) => {
    expect(await row(input)).not.toHaveProperty("cookieless");
  });

  it.each([
    ["el valor está guardado", { stored: [`GA1.1.${CID}`] }],
    ["no se pudo leer el almacenamiento", { storageRead: false }],
  ])("si %s no dice «no persistente»", async (_case, input) => {
    expect(await row(input)).not.toHaveProperty("notPersisted");
  });
});
