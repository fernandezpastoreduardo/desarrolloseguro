import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { chromium, type Browser } from "playwright";
import { startConsentNoticeProbe } from "./public-audit-v2-notice-probe.js";
import type { PublicAuditV2NoticeProbe } from "./public-audit-v2-notice-probe-types.js";

/*
 * Chromium real, sin red externa: páginas servidas con `route` en hosts ficticios. La sonda se instala antes de navegar y
 * no interactúa: cubre aviso inmediato, tardío, en shadow DOM, en iframe, fuera de pantalla, oculto y por debajo del
 * pliegue, y el orden respecto a las cookies.
 */
const PAGES: Record<string, string> = {
  immediate: `<div class="cookie-banner" style="position:fixed;bottom:0;left:0;right:0;height:90px;background:#eee">
    <p>Usamos cookies para mejorar.</p><button>Aceptar todo</button><button>Rechazar todo</button><button>Configurar</button></div>`,
  late: `<script>setTimeout(()=>{document.body.insertAdjacentHTML("beforeend",
    '<div class="cookie-banner" style="position:fixed;bottom:0;left:0;right:0;height:90px"><p>Cookies</p><button>Aceptar</button></div>')},1200)</script>`,
  shadow: `<div id="h"></div><script>const r=document.getElementById("h").attachShadow({mode:"open"});
    r.innerHTML='<div role="dialog" style="position:fixed;bottom:0;left:0;width:600px;height:100px"><p>Usamos cookies</p><button>Aceptar</button><button>Rechazar</button></div>'</script>`,
  iframe: `<div id="CybotCookiebotDialog" style="position:fixed;bottom:0;left:0;width:700px;height:200px"><iframe src="http://cmp.test/frame" style="width:700px;height:200px;border:0"></iframe></div>`,
  none: `<p>Una página sin aviso.</p>`,
  homemadeDiv: `<div style="position:fixed;bottom:0;left:0;width:700px;height:90px"><p>Usamos cookies propias.</p>
    <div style="display:inline-block;width:150px;height:40px">Aceptar todo</div></div>`,
  newsletter: `<div style="position:fixed;bottom:0;left:0;width:700px;height:90px"><p>Recibe noticias. Privacidad.</p>
    <input type="email"><button>Aceptar</button></div>`,
  hidden: `<div class="cookie-banner" style="display:none"><p>Cookies</p><button>Aceptar</button></div>
    <div class="cookie-banner" style="position:fixed;left:-5000px;top:0;width:400px;height:100px"><p>Cookies</p><button>Aceptar</button></div>`,
  belowFold: `<div style="height:3000px">contenido</div><div class="cookie-banner" style="height:100px"><p>Cookies</p><button>Aceptar</button><button>Rechazar</button></div>`,
  dialogWithoutMarkers: `<dialog open class="aviso-inicial" style="position:fixed;top:100px;left:300px;width:500px;height:300px"><p>Solo usamos cookies técnicas.</p><button>Entendido</button></dialog>`,
  divButtons: `<section id="modal-cookies" style="position:fixed;inset:0"><div style="margin:100px auto;width:600px"><p>Usamos cookies propias.</p>
    <div class="modal-cookies__buttons"><div class="modal-cookies__button-container config">Configurar</div>
    <div class="modal-cookies__button-container reject">Rechazar</div><div class="modal-cookies__button-container accept">Aceptar</div></div></div></section>`,
  unmarkedOverlay: `<div style="position:fixed;bottom:0;left:0;right:0;height:80px;background:#222;color:#fff"><span>Tu privacidad nos importa: usamos datos para personalizar.</span><span role="button" tabindex="0">Vale</span></div>`,
  chatWidget: `<div style="position:fixed;right:10px;bottom:10px;width:200px;height:60px"><button>Ver disponibilidad</button></div>`,
  cookieFirst: `<script>document.cookie="_ga=GA1.1.1; path=/";setTimeout(()=>{document.body.insertAdjacentHTML("beforeend",
    '<div class="cookie-banner" style="position:fixed;bottom:0;left:0;width:600px;height:90px"><p>Cookies</p><button>Aceptar</button></div>')},1500)</script>`,
};
const FRAME = `<p>Gestionamos tus cookies y datos.</p><button>Aceptar</button><button>Configurar</button>`;

describe("sonda de aviso de consentimiento visible, Chromium real", () => {
  let browser: Browser;
  beforeAll(async () => { browser = await chromium.launch(); });
  afterAll(async () => { await browser.close(); });

  async function probeOf(name: string, waitMs = 2600): Promise<PublicAuditV2NoticeProbe> {
    const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    try {
      await context.route("**/*", (route) => {
        const url = new URL(route.request().url());
        const body = url.hostname === "cmp.test" ? FRAME : `<!doctype html><html><body>${PAGES[name]}</body></html>`;
        return route.fulfill({ status: 200, contentType: "text/html", body });
      });
      const page = await context.newPage();
      const probe = await startConsentNoticeProbe(context);
      await page.goto("http://notice.test/", { waitUntil: "load" });
      await page.waitForTimeout(waitMs);
      return await probe.finish(page);
    } finally {
      await context.close();
    }
  }

  it("aviso inmediato: visible sin desplazarse, con sus tres opciones", async () => {
    const probe = await probeOf("immediate");
    expect(probe).toMatchObject({ status: "read", withoutScrolling: true, options: ["accept", "reject", "configure"] });
    expect(probe.firstVisibleMs).not.toBeNull();
    expect(probe.firstVisibleMs!).toBeLessThan(1500);
  });

  it("aviso casero hecho con DIV, sin clases ni identificadores (catálogo de señales compartido)", async () => {
    expect(await probeOf("homemadeDiv")).toMatchObject({ options: ["accept"], withoutScrolling: true });
  });

  it("una ventana de boletín no es un aviso", async () => {
    expect((await probeOf("newsletter")).firstVisibleMs).toBeNull();
  });

  it("aviso tardío: el instante refleja la aparición tardía", async () => {
    const probe = await probeOf("late");
    expect(probe.firstVisibleMs).not.toBeNull();
    expect(probe.firstVisibleMs!).toBeGreaterThanOrEqual(1100);
    expect(probe.options).toEqual(["accept"]);
  });

  it("aviso en shadow DOM abierto", async () => {
    expect(await probeOf("shadow")).toMatchObject({ options: ["accept", "reject"], withoutScrolling: true });
  });

  it("aviso de un CMP dentro de un iframe", async () => {
    const probe = await probeOf("iframe");
    expect(probe.firstVisibleMs).not.toBeNull();
    expect(probe.options).toEqual(["accept", "configure"]);
  });

  it("sin aviso: no se ve ninguno y no hay opciones", async () => {
    expect(await probeOf("none")).toMatchObject({ status: "read", firstVisibleMs: null, withoutScrolling: null, options: [] });
  });

  it("aviso oculto o fuera de pantalla no cuenta", async () => {
    expect(await probeOf("hidden")).toMatchObject({ firstVisibleMs: null, options: [] });
  });

  it("aviso por debajo del pliegue: se ve pero hace falta desplazarse", async () => {
    expect(await probeOf("belowFold")).toMatchObject({ withoutScrolling: false, options: ["accept", "reject"] });
  });

  it("un diálogo nativo sin marcas de cookies en id ni clases cuenta si habla de cookies; sin opciones reconocibles", async () => {
    const probe = await probeOf("dialogWithoutMarkers");
    expect(probe).toMatchObject({ withoutScrolling: true, options: [] });
    expect(probe.firstVisibleMs).not.toBeNull();
  });

  it("botones hechos con div (sin rol ni href) se reconocen por su aspecto de botón", async () => {
    expect(await probeOf("divButtons")).toMatchObject({ options: ["accept", "reject", "configure"] });
  });

  it("un elemento fijo con texto de privacidad que no se sabe clasificar se señala como superpuesto, no como aviso", async () => {
    expect(await probeOf("unmarkedOverlay")).toMatchObject({ firstVisibleMs: null, unclassifiedOverlay: true });
  });

  it("un widget fijo sin texto de cookies o privacidad no se señala", async () => {
    expect(await probeOf("chatWidget")).toMatchObject({ firstVisibleMs: null, unclassifiedOverlay: false });
  });

  it("orden: la cookie se ve antes de que el aviso sea visible", async () => {
    const probe = await probeOf("cookieFirst", 3000);
    const ga = probe.cookieFirstSeen.find((cookie) => cookie.name === "_ga");
    expect(ga).toBeDefined();
    expect(probe.firstVisibleMs).not.toBeNull();
    expect(ga!.atMs).toBeLessThan(probe.firstVisibleMs!);
  });
});
