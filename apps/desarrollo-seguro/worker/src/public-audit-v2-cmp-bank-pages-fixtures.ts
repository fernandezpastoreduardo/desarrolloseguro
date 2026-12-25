/**
 * Banco local de avisos de cookies: variantes de presentación e idiomas sobre los gestores de
 * `public-audit-v2-cmp-bank-managers-fixtures.ts`. Todo se sirve desde un servidor loopback; sin recursos externos.
 */
import { CMP_BANK_MANAGERS, type CmpBankAction, type CmpBankManager } from "./public-audit-v2-cmp-bank-managers-fixtures.js";

export const CMP_BANK_HOST = "cmp-bank.example.net";
export const CMP_BANK_FRAME_HOST = "consent.cmp-bank.example.org";

export const CMP_BANK_LANGUAGES = ["es", "en", "ca", "gl", "eu"] as const;
export type CmpBankLanguage = (typeof CMP_BANK_LANGUAGES)[number];

export const CMP_BANK_VARIANTS = [
  "rechazo-primera-capa",
  "rechazo-tras-configurar",
  "solo-aceptar",
  "pagar-o-aceptar",
  "iframe-mismo-origen",
  "iframe-otro-origen",
  "iframe-sin-rechazo",
  "shadow-abierto",
  "shadow-cerrado",
  "aparicion-tardia",
  "oculto-a-robots",
] as const;
export type CmpBankVariant = (typeof CMP_BANK_VARIANTS)[number];

/** Retardo de la aparición tardía: bastante más que la ventana de reposo de red (1 s) tras `load`. */
export const CMP_BANK_LATE_MS = 3_500;

const TEXTS: Record<CmpBankLanguage, Record<CmpBankAction | "text", string>> = {
  es: {
    text: "Usamos cookies propias y de terceros.",
    accept: "Aceptar todo", reject: "Rechazar todo", configure: "Configurar", pay: "Suscribirme por 2 € al mes",
  },
  en: {
    text: "We use our own and third-party cookies.",
    accept: "Accept all", reject: "Reject all", configure: "Settings", pay: "Subscribe for €2 a month",
  },
  ca: {
    text: "Fem servir galetes pròpies i de tercers.",
    accept: "Accepta-ho tot", reject: "Rebutja-ho tot", configure: "Configura", pay: "Subscriu-me per 2 € al mes",
  },
  gl: {
    text: "Usamos cookies propias e de terceiros.",
    accept: "Aceptar todo", reject: "Rexeitar todo", configure: "Configurar", pay: "Subscribirme por 2 € ao mes",
  },
  eu: {
    text: "Geure eta hirugarrenen cookieak erabiltzen ditugu.",
    accept: "Guztiak onartu", reject: "Guztiak baztertu", configure: "Konfiguratu", pay: "Harpidetu hilean 2 € ordainduta",
  },
};

/** Conecta los controles de un árbol (documento o raíz shadow). El rechazo deja una cookie, que es la prueba del clic. */
const WIRE = `function wire(root, done) {
  for (const el of root.querySelectorAll("[data-bank]")) el.addEventListener("click", (event) => {
    event.preventDefault();
    const action = el.getAttribute("data-bank");
    if (action === "reject") done();
    if (action === "configure") { const panel = root.querySelector("[data-panel]"); if (panel) panel.style.display = "block"; }
  });
}
function rejected() { document.cookie = "ds_bank_rejected=1; Path=/"; }`;

// Los avisos caseros y el marco del aviso flotan sobre la página, como en los sitios reales.
const STYLE = `<style>[data-bank]{display:inline-block;min-width:120px;min-height:32px;margin:4px}
.aviso-cookies,.barra-inferior,.modal-cookies,iframe[title="Cookies"]{position:fixed;left:0;bottom:0;background:#fff}</style>`;

function controls(manager: CmpBankManager, language: CmpBankLanguage, actions: ReadonlyArray<CmpBankAction>): string {
  return actions.map((action) => manager.control({ action, label: TEXTS[language][action] })).join("");
}

function banner(manager: CmpBankManager, variant: CmpBankVariant, language: CmpBankLanguage): string {
  const text = TEXTS[language].text;
  if (variant === "rechazo-tras-configurar") {
    const panel = `<div data-panel style="display:none">${controls(manager, language, ["reject"])}</div>`;
    return manager.banner(text, `${controls(manager, language, ["accept", "configure"])}${panel}`);
  }
  if (variant === "solo-aceptar") return manager.banner(text, controls(manager, language, ["accept"]));
  if (variant === "pagar-o-aceptar") return manager.banner(text, controls(manager, language, ["accept", "pay"]));
  if (variant === "iframe-sin-rechazo") return manager.banner(text, controls(manager, language, ["accept", "configure"]));
  return manager.banner(text, controls(manager, language, ["accept", "configure", "reject"]));
}

function html(language: CmpBankLanguage, body: string): string {
  return `<!doctype html><html lang="${language}"><head><meta charset="utf-8"><title>Banco de avisos</title>${STYLE}</head>
<body>${body}</body></html>`;
}

const scriptJson = (value: string): string => JSON.stringify(value).replace(/</gu, "\\u003c");

/** Página principal de un caso. */
export function renderCmpBankPage(managerId: string, variant: CmpBankVariant, language: CmpBankLanguage): string {
  const manager = managerOf(managerId);
  const markup = banner(manager, variant, language);
  const main = "<main><h1>Portada de prueba</h1></main>";
  if (variant.startsWith("iframe-")) {
    const origin = variant === "iframe-otro-origen" ? `http://${CMP_BANK_FRAME_HOST}` : "";
    return html(language, `${main}<iframe title="Cookies" width="900" height="260"
src="${origin}/marco/${manager.id}/${variant}/${language}"></iframe>
<script>${WIRE}
addEventListener("message", (event) => { if (event.data === "ds-bank-reject") { rejected(); document.querySelector("iframe").remove(); } });
</script>`);
  }
  if (variant === "shadow-abierto" || variant === "shadow-cerrado") {
    const mode = variant === "shadow-abierto" ? "open" : "closed";
    return html(language, `${main}<div id="bank-host"></div><script>${WIRE}
const host = document.getElementById("bank-host");
const root = host.attachShadow({ mode: "${mode}" });
root.innerHTML = ${scriptJson(`${STYLE}${markup}`)};
wire(root, () => { rejected(); host.remove(); });
</script>`);
  }
  if (variant === "aparicion-tardia") {
    return html(language, `${main}<div id="bank-slot"></div><script>${WIRE}
setTimeout(() => {
  const slot = document.getElementById("bank-slot");
  slot.innerHTML = ${scriptJson(markup)};
  wire(slot, () => { rejected(); slot.remove(); });
}, ${CMP_BANK_LATE_MS});
</script>`);
  }
  // Como los gestores que tratan al navegador de pruebas como un robot: no le muestran el aviso.
  const hideFromRobots = variant === "oculto-a-robots" ? `if (/HeadlessChrome/.test(navigator.userAgent)) slot.remove();` : "";
  return html(language, `${main}<div id="bank-slot">${markup}</div><script>${WIRE}
const slot = document.getElementById("bank-slot");
wire(slot, () => { rejected(); slot.remove(); });
${hideFromRobots}
</script>`);
}

/** Documento del marco de las variantes `iframe-*`. */
export function renderCmpBankFrame(managerId: string, variant: CmpBankVariant, language: CmpBankLanguage): string {
  return html(language, `${banner(managerOf(managerId), variant, language)}<script>${WIRE}
wire(document, () => parent.postMessage("ds-bank-reject", "*"));
</script>`);
}

function managerOf(id: string): CmpBankManager {
  const manager = CMP_BANK_MANAGERS.find((candidate) => candidate.id === id);
  if (manager === undefined) throw new Error("cmp_bank_manager_unknown");
  return manager;
}
