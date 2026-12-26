/**
 * Corpus de validación de las seis comprobaciones de accesibilidad (V0 de
 * agentic-guidelines/desarrollo-seguro/public-audit-v5-weights-accessibility-transparency.md). Cada caso lleva la
 * verdad según la regla de la spec de accesibilidad o, donde esta difiere del navegador o de HTML, según estos.
 * `knownDefect` describe en qué se aparta hoy el detector: la prueba lo exige como fallo y avisa cuando se corrija.
 */
import type { PublicAuditAccessibilityCheckCodeV1 } from "@desarrolloseguro/core";

export type AccessibilityValidationCaseV1 = {
  readonly id: string;
  readonly check: PublicAuditAccessibilityCheckCodeV1;
  readonly expected: "issue" | "pass";
  readonly html: string;
  readonly knownDefect?: string;
};

const HEAD = `<meta charset="utf-8"><title>T</title>`;
const page = (body: string, head = HEAD, root = `<html lang="es">`) =>
  `<!doctype html>${root}<head>${head}</head><body><h1>Portada</h1>${body}</body></html>`;
const GIF = "data:image/gif;base64,R0lGODlhAQABAAAAACw=";
const viewport = (content: string) => page("", `${HEAD}<meta name="viewport" content="${content}">`);

type Row = readonly [id: string, expected: "issue" | "pass", html: string, knownDefect?: string];
const cases = (check: PublicAuditAccessibilityCheckCodeV1, rows: readonly Row[]): AccessibilityValidationCaseV1[] =>
  rows.map(([id, expected, html, knownDefect]) => ({
    id, check, expected, html, ...(knownDefect === undefined ? {} : { knownDefect }),
  }));

export const ACCESSIBILITY_VALIDATION_CASES_V1: readonly AccessibilityValidationCaseV1[] = [
  ...cases("language_not_declared", [
    ["sin lang", "issue", page("", HEAD, "<html>")],
    ["lang vacío", "issue", page("", HEAD, `<html lang="">`)],
    ["lang solo espacios", "issue", page("", HEAD, `<html lang="   ">`)],
    ["solo xml:lang en text/html", "issue", page("", HEAD, `<html xml:lang="es">`)],
    ["lang=es", "pass", page("")],
    ["lang=es-ES", "pass", page("", HEAD, `<html lang="es-ES">`)],
    ["lang puesto por script", "pass", page(`<script>document.documentElement.lang="es"</script>`, HEAD, "<html>")],
  ]),
  ...cases("page_title_missing", [
    ["sin title", "issue", page("", `<meta charset="utf-8">`)],
    ["title vacío", "issue", page("", `<title></title>`)],
    ["title solo espacios", "issue", page("", `<title>   </title>`)],
    ["solo el title de un svg", "issue", page(`<svg width="8" height="8"><title>Icono</title></svg>`, `<meta charset="utf-8">`), "toma como título el title de un svg"],
    ["title presente", "pass", page("")],
    ["title puesto por script", "pass", page(`<script>document.title="Portada"</script>`, `<meta charset="utf-8">`)],
  ]),
  ...cases("viewport_zoom_restricted", [
    ["user-scalable=no", "issue", viewport("width=device-width, user-scalable=no")],
    ["maximum-scale=1", "issue", viewport("width=device-width, maximum-scale=1")],
    ["maximum-scale=1.0 con espacios", "issue", viewport("width=device-width, maximum-scale = 1.0")],
    ["maximum-scale=1.5", "issue", viewport("maximum-scale=1.5")],
    ["user-scalable=0", "issue", viewport("width=device-width, user-scalable=0"), "solo reconoce user-scalable=no"],
    ["separado por punto y coma", "issue", viewport("width=device-width; maximum-scale=1"), "solo separa por comas"],
    ["la última metaetiqueta restringe", "issue", page("", `${HEAD}<meta name="viewport" content="width=device-width">` +
      `<meta name="viewport" content="user-scalable=no">`), "solo lee la primera metaetiqueta"],
    ["sin metaetiqueta", "pass", page("")],
    ["adaptable normal", "pass", viewport("width=device-width, initial-scale=1")],
    ["maximum-scale=2", "pass", viewport("maximum-scale=2")],
    ["maximum-scale=5", "pass", viewport("maximum-scale=5, user-scalable=yes")],
    ["maximum-scale negativo (el navegador lo ignora)", "pass", viewport("maximum-scale=-1"), "cuenta un valor negativo como restrictivo"],
  ]),
  ...cases("image_text_alternative_missing", [
    ["img sin alt", "issue", page(`<img src="${GIF}" width="50" height="50">`)],
    ["img sin alt dentro de enlace con texto", "issue", page(`<a href="/a"><img src="${GIF}">Inicio</a>`)],
    ["input image sin alt", "issue", page(`<input type="image" src="${GIF}">`)],
    ["img con title vacío y sin alt", "issue", page(`<img src="${GIF}" title="">`)],
    ["píxel de 1x1 sin alt", "issue", page(`<img src="${GIF}" width="1" height="1">`)],
    ["img con alt", "pass", page(`<img src="${GIF}" alt="Logotipo">`)],
    ["img decorativa alt vacío", "pass", page(`<img src="${GIF}" alt="">`)],
    ["img con aria-label", "pass", page(`<img src="${GIF}" aria-label="Logotipo">`), "la variante alt_attribute_only acusa una imagen con nombre"],
    ["img con aria-labelledby", "pass", page(`<span id="t">Logotipo</span><img src="${GIF}" aria-labelledby="t">`), "la variante alt_attribute_only acusa una imagen con nombre"],
    ["img con title", "pass", page(`<img src="${GIF}" title="Logotipo">`), "la variante alt_attribute_only acusa una imagen con nombre"],
    ["img role=presentation", "pass", page(`<img src="${GIF}" role="presentation">`)],
    ["img aria-hidden", "pass", page(`<img src="${GIF}" alt="Uno"><img src="${GIF}" alt="Dos"><img src="${GIF}" aria-hidden="true">`)],
    ["img dentro de display:none", "pass", page(`<div style="display:none"><img src="${GIF}"></div>`)],
    ["img visibility:hidden", "pass", page(`<img src="${GIF}" style="visibility:hidden">`)],
    ["img con hidden", "pass", page(`<img src="${GIF}" hidden>`)],
    ["input image con alt", "pass", page(`<input type="image" src="${GIF}" alt="Enviar">`)],
    ["img sin alt en shadow DOM abierto", "issue", page(`<div id="h"></div><script>document.getElementById("h")
      .attachShadow({mode:"open"}).innerHTML='<img src="${GIF}">'</script>`), "no lee shadow DOM"],
    ["img sin alt en iframe del mismo origen", "issue", page(`<iframe srcdoc="<img src='${GIF}'>"></iframe>`), "no lee iframes"],
  ]),
  ...cases("form_field_name_missing", [
    ["texto sin nombre", "issue", page(`<input type="text">`)],
    ["input sin type", "issue", page(`<input>`)],
    ["textarea sin nombre", "issue", page(`<textarea></textarea>`)],
    ["select sin nombre", "issue", page(`<select><option>Uno</option></select>`)],
    ["casilla sin etiqueta", "issue", page(`<input type="checkbox">`)],
    ["solo placeholder (regla de la spec)", "issue", page(`<input type="search" placeholder="Buscar">`)],
    ["solo title (regla de la spec)", "issue", page(`<input type="text" title="Buscar">`)],
    ["label vacía", "issue", page(`<label for="a"></label><input id="a">`)],
    ["aria-labelledby a un id que no existe", "issue", page(`<input aria-labelledby="nada">`)],
    ["solo aria-describedby", "issue", page(`<span id="d">Ayuda</span><input aria-describedby="d">`)],
    ["label for", "pass", page(`<label for="a">Nombre</label><input id="a">`)],
    ["label anidada", "pass", page(`<label>Nombre <input></label>`)],
    ["label anidada en select", "pass", page(`<label>País <select><option>ES</option></select></label>`)],
    ["aria-label", "pass", page(`<input aria-label="Buscar">`)],
    ["aria-labelledby", "pass", page(`<span id="t">Buscar</span><input aria-labelledby="t">`)],
    ["label visualmente oculta", "pass", page(`<label for="a" style="position:absolute;left:-9999px">Correo</label><input id="a">`)],
    ["label con display:none (Chromium no calcula nombre)", "issue", page(`<label for="a" style="display:none">Correo</label><input id="a">`)],
    ["label y placeholder", "pass", page(`<label for="a">Correo</label><input id="a" placeholder="tu@correo">`)],
    ["botones y ocultos no son campos", "pass",
      page(`<input type="hidden"><input type="submit"><input type="button" value="A"><input type="reset">`)],
    ["campo en contenedor oculto", "pass", page(`<div hidden><input></div><input style="display:none">`)],
    ["campo aria-hidden", "pass", page(`<input aria-label="Uno"><input aria-label="Dos"><input aria-hidden="true" tabindex="-1">`)],
  ]),
  ...cases("link_or_button_name_missing", [
    ["enlace vacío", "issue", page(`<a href="/a"></a>`)],
    ["enlace con imagen decorativa", "issue", page(`<a href="/a"><img src="${GIF}" alt=""></a>`)],
    ["enlace con imagen sin alt", "issue", page(`<a href="/a"><img src="${GIF}"></a>`)],
    ["enlace con svg sin nombre", "issue", page(`<a href="/a"><svg width="8" height="8"><path d="M0 0h8v8z"/></svg></a>`)],
    ["enlace con icono de fuente sin texto", "issue", page(`<a href="/a"><i class="icon"></i></a>`)],
    ["enlace solo con espacio duro", "issue", page(`<a href="/a">&nbsp;</a>`)],
    ["botón vacío", "issue", page(`<button></button>`)],
    ["div role=button vacío", "issue", page(`<div role="button" tabindex="0"></div>`)],
    ["role=link vacío", "issue", page(`<span role="link" tabindex="0"></span>`)],
    ["input button sin value", "issue", page(`<input type="button">`), "los input de tipo botón no se consideran botones"],
    ["texto", "pass", page(`<a href="/a">Contacto</a><button>Buscar</button>`)],
    ["aria-label", "pass", page(`<a href="/a" aria-label="Carrito"><svg width="8" height="8"></svg></a>`)],
    ["aria-labelledby", "pass", page(`<span id="t">Carrito</span><button aria-labelledby="t"></button>`)],
    ["title", "pass", page(`<a href="/a" title="Carrito"></a>`)],
    ["imagen con alt", "pass", page(`<a href="/a"><img src="${GIF}" alt="Inicio"></a>`)],
    ["svg con title", "pass", page(`<a href="/a"><svg width="8" height="8"><title>Inicio</title></svg></a>`)],
    ["texto solo para lector", "pass", page(`<a href="/a"><span style="position:absolute;left:-9999px">Inicio</span></a>`)],
    ["texto por CSS", "pass", page(`<style>.x::before{content:"Inicio"}</style><a class="x" href="/a"></a>`)],
    ["ancla sin href", "pass", page(`<a></a><a name="arriba"></a>`)],
    ["oculto con display:none", "pass", page(`<a href="/a" style="display:none"></a>`)],
    ["aria-hidden", "pass", page(`<a href="/b">Uno</a><a href="/c">Dos</a><a href="/a" aria-hidden="true" tabindex="-1"></a>`)],
    ["fondo inerte", "pass", page(`<div inert><a href="/a"></a></div><a href="/b">Uno</a><a href="/c">Dos</a>`)],
  ]),
];
