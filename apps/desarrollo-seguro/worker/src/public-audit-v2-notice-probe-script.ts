/**
 * Script de la sonda de aviso visible, que se instala en todos los marcos antes de navegar (`addInitScript`). Solo lee:
 * recorre el DOM (incluido shadow DOM abierto) y registra el primer instante en que un contenedor de consentimiento está
 * renderizado, si estaba en el viewport (sin desplazarse) y los textos de sus controles, que el ejecutor reduce a opciones
 * cerradas. Nunca modifica la página ni interactúa.
 *
 * Además, un aviso casero sin esas marcas cuenta si reúne las señales del catálogo compartido (`notice-signals`), que se
 * mira cada medio segundo mientras no se haya visto ningún aviso.
 *
 * Contenedor de consentimiento: elemento con identificador de un CMP del catálogo, o diálogo / elemento con
 * «cookie|consent|gdpr|rgpd» en su id o clases, cuyo texto menciona cookies o consentimiento, y que tiene algún control.
 * Un contenedor del catálogo sin controles pero con un iframe visible cuenta (el CMP vive en el marco).
 * En un marco hijo, el candidato es el documento si su texto menciona cookies y tiene controles.
 */

import { findFloatingNotices, floatingNoticeInput } from "./public-audit-v2-notice-signals.js";

export type NoticeProbeScriptConfig = {
  readonly containerIds: readonly string[];
  readonly attributePattern: string;
  readonly rejectIds: readonly string[];
  /** Texto de un botón con identificador de rechazo que lo contradice (p. ej. «Aceptar»). */
  readonly rejectIdContradictionPattern: string;
  /** El aviso mete analítica u opcionales entre las «necesarias». */
  readonly onlyNecessaryContradictionPattern: string;
};

export const NOTICE_PROBE_KEY = "ds.consentNoticeProbe";

const SCRIPT_BODY = `(function (cfg, findFloatingNotices) {
  var KEY = Symbol.for(${JSON.stringify(NOTICE_PROBE_KEY)});
  if (window[KEY]) return;
  var ids = new Set(cfg.containerIds);
  var attrRx = new RegExp(cfg.attributePattern, "iu");
  var textRx = new RegExp(cfg.floating.cookie, "iu");
  var buttonLabels = new Set(cfg.floating.button);
  var lastFloatingAt = 0;
  function normalized(text) {
    return text.normalize("NFD").replace(/\\p{M}+/gu, "").toLowerCase().replace(/[\\p{P}\\s]+$/u, "");
  }
  var CONTROL = 'button, a[href], [role="button"], input[type="button"], input[type="submit"]';
  var isTop = window === window.top;
  // Raíces shadow cerradas: la sonda se instala antes que el código de la página y guarda la referencia que devuelve
  // attachShadow para poder leerlas (solo lectura). Sin esto, un aviso en shadow cerrado quedaría como «sin aviso».
  var closedRoots = new WeakMap();
  try {
    var originalAttach = Element.prototype.attachShadow;
    Element.prototype.attachShadow = function (init) {
      var root = originalAttach.call(this, init);
      if (init && init.mode === "closed") closedRoots.set(this, root);
      return root;
    };
  } catch (e) {}
  function shadowOf(el) { return el.shadowRoot || closedRoots.get(el) || null; }
  var state = { overlay: false, firstAt: null, inView: false, texts: [], frameFirstAt: null, frameTexts: [], truncated: false, framed: false, rejectId: false, contradicted: false };
  function visInfo(el) {
    var r = el.getBoundingClientRect();
    if (!(r.width >= 40 && r.height >= 20)) return null;
    var opacity = 1, fixed = false;
    for (var a = el, d = 0; a && d < 64; d++) {
      var cs = getComputedStyle(a);
      if (cs.display === "none") return null;
      opacity *= Number(cs.opacity);
      if (cs.position === "fixed" || cs.position === "sticky") fixed = true;
      a = a.parentElement || (a.getRootNode && a.getRootNode().host) || null;
    }
    if (!(opacity >= 0.1)) return null;
    if (getComputedStyle(el).visibility !== "visible") return null;
    var vw = window.innerWidth, vh = window.innerHeight;
    var inView = r.x < vw && r.x + r.width > 0 && r.y < vh && r.y + r.height > 0;
    if (!inView) {
      if (fixed) return null;
      var x = r.x + window.scrollX, y = r.y + window.scrollY;
      if (x < 0 || y < 0 || x >= Math.max(document.documentElement.scrollWidth, vw)) return null;
    }
    return { inView: inView };
  }
  function each(root, visit, depth) {
    var all = root.querySelectorAll("*");
    for (var i = 0; i < all.length; i++) {
      visit(all[i]);
      var sr = shadowOf(all[i]);
      if (sr && depth < 8) each(sr, visit, depth + 1);
    }
  }
  function controlTexts(container) {
    var out = [];
    function collect(root, depth) {
      var found = root.querySelectorAll(CONTROL);
      for (var i = 0; i < found.length && out.length < 64; i++) {
        var c = found[i], r = c.getBoundingClientRect();
        if (!(r.width > 0 && r.height > 0)) continue;
        if (getComputedStyle(c).visibility !== "visible") continue;
        var t = (c.innerText || c.value || c.getAttribute("aria-label") || "").replace(/\\s+/g, " ").trim().slice(0, 128);
        if (t !== "") out.push(t);
      }
      var leaves = root.querySelectorAll("div, span, li, p, label");
      for (var k = 0; k < leaves.length && out.length < 64; k++) {
        var leaf = leaves[k];
        if (leaf.children.length !== 0) continue;
        var lt = (leaf.textContent || "").replace(/\\s+/g, " ").trim();
        if (lt.length < 1 || lt.length > 40) continue;
        var lr = leaf.getBoundingClientRect();
        if (!(lr.width > 0 && lr.height > 0)) continue;
        var cls = typeof leaf.className === "string" ? leaf.className : "";
        var pointer = getComputedStyle(leaf).cursor === "pointer" && !(leaf.parentElement && getComputedStyle(leaf.parentElement).cursor === "pointer");
        if (pointer || /(^|[\\s_-])(btn|button)/i.test(cls) || buttonLabels.has(normalized(lt))) out.push(lt);
      }
      if (depth < 8) {
        var all = root.querySelectorAll("*");
        for (var j = 0; j < all.length; j++) { var nested = shadowOf(all[j]); if (nested) collect(nested, depth + 1); }
      }
    }
    collect(container, 0);
    if (out.length >= 64) state.truncated = true;
    return out;
  }
  function contradicts(container) {
    var text = normalized((container.innerText || "").slice(0, 8000));
    return new RegExp(cfg.onlyNecessaryContradictionPattern, "u").test(text);
  }
  function hasRejectId(container) {
    for (var i = 0; i < cfg.rejectIds.length; i++) {
      var found = container.querySelector('[id="' + cfg.rejectIds[i] + '"]');
      if (!found || !(found.getBoundingClientRect().width > 0) || getComputedStyle(found).visibility !== "visible") continue;
      var label = normalized((found.innerText || found.value || found.getAttribute("aria-label") || "").trim());
      if (label === "" || !new RegExp(cfg.rejectIdContradictionPattern, "u").test(label)) return true;
    }
    return false;
  }
  function hasVisibleFrame(container) {
    var frames = container.querySelectorAll("iframe");
    for (var i = 0; i < frames.length; i++) if (visInfo(frames[i]) !== null) return true;
    return false;
  }
  function isCandidate(el) {
    if (el === document.body || el === document.documentElement) return false;
    var id = typeof el.id === "string" ? el.id : "";
    var cls = typeof el.className === "string" ? el.className : "";
    var role = el.getAttribute("role");
    var dialog = el.tagName === "DIALOG" || role === "dialog" || role === "alertdialog" || el.getAttribute("aria-modal") === "true";
    var catalog = id !== "" && ids.has(id.toLowerCase());
    if (!catalog && !dialog && !attrRx.test(id + " " + cls)) return false;
    var text = (el.innerText || el.textContent || "").slice(0, 600);
    return catalog || textRx.test(text);
  }
  function scan() {
    if (!document.documentElement) return;
    var now = Date.now();
    if (!isTop) {
      var body = document.body;
      if (!body || state.frameFirstAt !== null) return;
      if (!textRx.test((body.innerText || "").slice(0, 600))) return;
      var texts = controlTexts(body);
      if (texts.length === 0) return;
      if (hasRejectId(body)) state.rejectId = true;
      if (contradicts(body)) state.contradicted = true;
      state.frameFirstAt = now; state.frameTexts = texts;
      return;
    }
    function record(el, floating) {
      var v = visInfo(el);
      if (v === null) return;
      var texts = controlTexts(el);
      if (!floating && texts.length === 0 && !hasVisibleFrame(el)) return;
      if (state.firstAt === null) state.firstAt = now;
      if (v.inView) state.inView = true;
      if (hasVisibleFrame(el)) state.framed = true;
      if (hasRejectId(el)) state.rejectId = true;
      if (contradicts(el)) state.contradicted = true;
      for (var i = 0; i < texts.length; i++) if (state.texts.indexOf(texts[i]) < 0 && state.texts.length < 64) state.texts.push(texts[i]);
    }
    each(document, function (el) { if (isCandidate(el)) record(el, false); }, 0);
    if (state.firstAt === null && now - lastFloatingAt >= 500) {
      lastFloatingAt = now;
      var found = findFloatingNotices(cfg.floating);
      for (var f = 0; f < found.length; f++) record(found[f], true);
    }
    if (state.firstAt === null) overlayCheck();
  }
  var privRx = /cookies?|privacidad|privacy|consentimiento|consent|datos personales|rastre|tracking/iu;
  var SKIP = { HEADER: 1, NAV: 1, FOOTER: 1, SCRIPT: 1, STYLE: 1, NOSCRIPT: 1 };
  function overlayCheck() {
    if (!document.body || state.overlay) return;
    var vw = window.innerWidth, vh = window.innerHeight;
    (function walk(parent, depth) {
      var kids = parent.children;
      for (var i = 0; i < kids.length && !state.overlay; i++) {
        var c = kids[i];
        if (SKIP[c.tagName]) continue;
        var pos = getComputedStyle(c).position;
        if (pos === "fixed" || pos === "sticky") {
          var r = c.getBoundingClientRect();
          if ((r.width * r.height >= 0.1 * vw * vh || (r.width >= 0.6 * vw && r.height >= 40)) && visInfo(c) !== null &&
              privRx.test((c.innerText || "").slice(0, 600)) && c.querySelector(CONTROL) !== null) state.overlay = true;
        }
        if (depth < 3) walk(c, depth + 1);
      }
    })(document.body, 0);
  }
  var scheduled = false;
  function schedule() {
    if (scheduled) return;
    scheduled = true;
    setTimeout(function () { scheduled = false; try { scan(); } catch (e) {} }, 50);
  }
  try {
    new MutationObserver(schedule).observe(document, { subtree: true, childList: true, attributes: true, characterData: false });
  } catch (e) {}
  var timer = setInterval(function () { try { scan(); } catch (e) {} }, 150);
  setTimeout(function () { clearInterval(timer); }, 60000);
  window[KEY] = {
    scanNow: function () { scan(); },
    read: function () { return { overlay: state.overlay, isTop: isTop, firstAt: state.firstAt, inView: state.inView, texts: state.texts.slice(), frameFirstAt: state.frameFirstAt, frameTexts: state.frameTexts.slice(), truncated: state.truncated, framed: state.framed, rejectId: state.rejectId, contradicted: state.contradicted }; },
    visInfo: visInfo,
  };
})`;

/** Contenido del script de inicio con la configuración ya serializada. */
export function buildNoticeProbeScript(config: NoticeProbeScriptConfig): string {
  const input = JSON.stringify({ ...config, floating: floatingNoticeInput(false) });
  return `${SCRIPT_BODY}(${input}, ${findFloatingNotices.toString()});`;
}
