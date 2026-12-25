/**
 * Banco local de avisos de cookies: estructura de cada gestor habitual. Marcado propio, escrito para estas pruebas; solo
 * imita la forma (contenedor, clases, identificadores y tipo de control), sin código ni recursos de los proveedores.
 */

export type CmpBankAction = "accept" | "reject" | "configure" | "pay";

export type CmpBankButton = { action: CmpBankAction; label: string };

export type CmpBankManager = {
  id: string;
  /** Envuelve el texto del aviso y los controles ya renderizados. */
  banner(text: string, controls: string): string;
  /** Un control del gestor. `data-bank` solo sirve al script de la página de prueba. */
  control(button: CmpBankButton): string;
};

const data = (action: CmpBankAction): string => `data-bank="${action}"`;

/** `<button>` con las clases y, si el gestor los usa, el identificador de cada acción. */
function buttons(classes: string, ids: Partial<Record<CmpBankAction, string>> = {}): CmpBankManager["control"] {
  return ({ action, label }) => {
    const id = ids[action] === undefined ? "" : ` id="${ids[action]}"`;
    return `<button type="button"${id} class="${classes} ${classes}-${action}" ${data(action)}>${label}</button>`;
  };
}

export const CMP_BANK_MANAGERS: ReadonlyArray<CmpBankManager> = [
  {
    id: "cookiebot",
    banner: (text, controls) => `<div id="CybotCookiebotDialog" role="dialog" aria-modal="true" aria-label="Cookies">
<div id="CybotCookiebotDialogBodyContentText">${text}</div><div id="CybotCookiebotDialogBodyButtons">${controls}</div></div>`,
    control: buttons("CybotCookiebotDialogBodyButton", {
      reject: "CybotCookiebotDialogBodyButtonDecline",
      accept: "CybotCookiebotDialogBodyLevelButtonLevelOptinAllowAll",
      configure: "CybotCookiebotDialogBodyLevelButtonCustomize",
    }),
  },
  {
    id: "onetrust",
    banner: (text, controls) => `<div id="onetrust-consent-sdk"><div id="onetrust-banner-sdk" role="region" aria-label="Cookie banner">
<p id="onetrust-policy-text">${text}</p><div id="onetrust-button-group">${controls}</div></div></div>`,
    control: buttons("ot-btn", {
      reject: "onetrust-reject-all-handler",
      accept: "onetrust-accept-btn-handler",
      configure: "onetrust-pc-btn-handler",
    }),
  },
  {
    id: "didomi",
    banner: (text, controls) => `<div id="didomi-host"><div id="didomi-popup" class="didomi-popup-container" role="dialog" aria-label="Cookies">
<div id="didomi-notice"><div class="didomi-popup-notice-text">${text}</div><div class="didomi-buttons">${controls}</div></div></div></div>`,
    control: buttons("didomi-components-button", {
      reject: "didomi-notice-disagree-button",
      accept: "didomi-notice-agree-button",
      configure: "didomi-notice-learn-more-button",
    }),
  },
  {
    id: "cookieyes",
    banner: (text, controls) => `<div class="cky-consent-container cky-box-bottom-left"><div class="cky-consent-bar" data-cky-tag="notice">
<div class="cky-notice-des"><p>${text}</p></div><div class="cky-notice-btn-wrapper">${controls}</div></div></div>`,
    control: buttons("cky-btn"),
  },
  {
    id: "complianz",
    banner: (text, controls) => `<div class="cmplz-cookiebanner banner-1" role="dialog" aria-label="Cookies">
<div class="cmplz-message">${text}</div><div class="cmplz-buttons">${controls}</div></div>`,
    control: buttons("cmplz-btn"),
  },
  {
    id: "iubenda",
    banner: (text, controls) => `<div id="iubenda-cs-banner" class="iubenda-cs-default"><div class="iubenda-cs-container">
<div id="iubenda-cs-paragraph">${text}</div><div class="iubenda-cs-opt-group">${controls}</div></div></div>`,
    control: buttons("iubenda-cs-btn"),
  },
  {
    id: "usercentrics",
    banner: (text, controls) => `<div id="usercentrics-root"><div data-testid="uc-container" role="dialog" aria-modal="true" aria-label="Cookies">
<div data-testid="uc-message">${text}</div><div data-testid="uc-footer">${controls}</div></div></div>`,
    control: buttons("uc-button"),
  },
  {
    id: "quantcast",
    banner: (text, controls) => `<div id="qc-cmp2-container"><div id="qc-cmp2-ui" role="dialog" aria-modal="true" aria-label="Cookies">
<div class="qc-cmp2-summary-info">${text}</div><div class="qc-cmp2-summary-buttons">${controls}</div></div></div>`,
    control: buttons("qc-cmp2-button"),
  },
  {
    id: "borlabs",
    banner: (text, controls) => `<div id="BorlabsCookieBox" role="dialog" aria-label="Cookies"><div class="_brlbs-box">
<p class="_brlbs-text">${text}</p><div class="_brlbs-actions">${controls}</div></div></div>`,
    control: ({ action, label }) => `<a href="#" role="button" class="_brlbs-btn _brlbs-btn-${action}" ${data(action)}
style="display:inline-block;min-width:120px;min-height:32px">${label}</a>`,
  },
  {
    id: "casero-botones",
    banner: (text, controls) => `<div class="aviso-cookies"><p>${text}</p>${controls}</div>`,
    control: buttons("aviso-btn"),
  },
  {
    id: "casero-enlaces",
    banner: (text, controls) => `<div class="barra-inferior"><span>${text}</span> ${controls}</div>`,
    control: ({ action, label }) => `<a href="#" ${data(action)}
style="display:inline-block;min-width:120px;min-height:32px">${label}</a>`,
  },
  {
    id: "casero-divs",
    banner: (text, controls) => `<section class="modal-cookies"><h2>${text}</h2><div class="modal-cookies__buttons">${controls}</div></section>`,
    control: ({ action, label }) => `<div class="modal-cookies__button" ${data(action)}
style="display:inline-block;min-width:150px;min-height:40px">${label}</div>`,
  },
];
