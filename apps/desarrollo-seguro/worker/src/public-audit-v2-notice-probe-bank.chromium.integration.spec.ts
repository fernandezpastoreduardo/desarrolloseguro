import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { chromium, type Browser } from "playwright";
import { CMP_BANK_MANAGERS } from "./public-audit-v2-cmp-bank-managers-fixtures.js";
import {
  CMP_BANK_FRAME_HOST,
  CMP_BANK_HOST,
  CMP_BANK_LATE_MS,
  CMP_BANK_VARIANTS,
  renderCmpBankFrame,
  renderCmpBankPage,
  type CmpBankVariant,
} from "./public-audit-v2-cmp-bank-pages-fixtures.js";
import { startConsentNoticeProbe } from "./public-audit-v2-notice-probe.js";
import type { PublicAuditV2NoticeProbe } from "./public-audit-v2-notice-probe-types.js";

/*
 * Banco de avisos de CMPLAB (el mismo de la búsqueda del rechazo) contra la sonda de aviso visible: ambos detectores usan el
 * mismo catálogo y vocabulario y no pueden contradecirse. Para cada variante la sonda ve el aviso con las opciones de su
 * gestor, salvo la que el propio banco oculta a navegadores automáticos, donde nunca debe acusar de más: ve un aviso o,
 * si no lo ve, no afirma otra cosa que «no vimos ninguno» en una página que de verdad no se lo muestra.
 */
const MANAGER = CMP_BANK_MANAGERS[0]!;
const VARIANTS_WITH_NOTICE = CMP_BANK_VARIANTS.filter((variant) => variant !== "oculto-a-robots");

describe("sonda de aviso visible frente al banco de avisos (CMPLAB)", () => {
  let browser: Browser;
  beforeAll(async () => { browser = await chromium.launch(); });
  afterAll(async () => { await browser.close(); });

  async function probeOf(variant: CmpBankVariant, manager = MANAGER.id): Promise<PublicAuditV2NoticeProbe> {
    const context = await browser.newContext({ viewport: { width: 1350, height: 940 } });
    try {
      await context.route("**/*", (route) => {
        const url = new URL(route.request().url());
        const body = url.hostname === CMP_BANK_FRAME_HOST || url.pathname.startsWith("/marco/") ? renderCmpBankFrame(manager, variant, "es") : renderCmpBankPage(manager, variant, "es");
        return route.fulfill({ status: 200, contentType: "text/html; charset=utf-8", body });
      });
      const page = await context.newPage();
      const probe = await startConsentNoticeProbe(context);
      await page.goto(`http://${CMP_BANK_HOST}/`, { waitUntil: "load" });
      await page.waitForTimeout(variant === "aparicion-tardia" ? CMP_BANK_LATE_MS + 1500 : 1800);
      return await probe.finish(page);
    } finally {
      await context.close();
    }
  }

  it.each(VARIANTS_WITH_NOTICE)("variante %s: la sonda ve el aviso", async (variant) => {
    const probe = await probeOf(variant);
    expect(probe.status).toBe("read");
    expect(probe.firstVisibleMs, `variante ${variant}`).not.toBeNull();
    if (variant === "aparicion-tardia") expect(probe.firstVisibleMs!).toBeGreaterThanOrEqual(CMP_BANK_LATE_MS - 500);
  }, 15_000);

  it("variante oculta a robots: sin aviso y sin superpuestos, nunca un aviso inventado", async () => {
    expect(await probeOf("oculto-a-robots")).toMatchObject({ firstVisibleMs: null, options: [] });
  });
});
