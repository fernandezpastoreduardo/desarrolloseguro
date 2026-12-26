const NOTICE_COOKIE = "ds-first-entry-notice-dismissed";
const ONE_YEAR_IN_SECONDS = 60 * 60 * 24 * 365;
const PRIVACY_POLICY_PATH = "/desarrollo-seguro/politica-de-privacidad.html";

function removeLegacyDismissal() {
  try {
    window.localStorage.removeItem(NOTICE_COOKIE);
  } catch {
    // The preference cookie remains the source of truth when storage is disabled.
  }
}

function hasDismissedNotice() {
  return document.cookie
    .split(";")
    .map((part) => part.trim())
    .includes(`${NOTICE_COOKIE}=1`);
}

function rememberDismissal() {
  const secure = window.location.protocol === "https:" ? "; Secure" : "";
  document.cookie = `${NOTICE_COOKIE}=1; Path=/; Max-Age=${ONE_YEAR_IN_SECONDS}; SameSite=Lax${secure}`;
}

function createNotice() {
  const dialog = document.createElement("dialog");
  dialog.className = "ds-first-entry-notice";
  dialog.setAttribute("aria-label", "Aviso informativo sobre cookies");
  dialog.setAttribute("aria-describedby", "ds-first-entry-copy");

  const content = document.createElement("div");
  content.className = "ds-first-entry-notice__content";

  const logo = document.createElement("img");
  logo.className = "ds-first-entry-notice__logo";
  logo.src = "/desarrollo-seguro/assets/desarrollo-seguro-logo-v1.svg";
  logo.alt = "DesarrolloSeguro.org";
  // Dimensiones intrínsecas del SVG: reservan el alto antes de cargarlo y evitan desplazar el aviso.
  logo.width = 1448;
  logo.height = 1086;

  const copy = document.createElement("p");
  copy.id = "ds-first-entry-copy";
  copy.className = "ds-first-entry-notice__copy";
  copy.textContent = "Solo usamos cookies propias técnicas: una recuerda el tema que eliges (claro u oscuro) y otra que ya viste este aviso. No usamos cookies de terceros, publicidad ni analítica. No guardan datos sensibles y no vendemos datos personales. Responsable: Eduardo Fernández Pastor (contacto@desarrolloseguro.org).";

  const policyLink = document.createElement("a");
  policyLink.className = "ds-first-entry-notice__policy-link";
  policyLink.href = PRIVACY_POLICY_PATH;
  policyLink.textContent = "Política de privacidad";
  policyLink.target = "_blank";
  policyLink.rel = "noopener noreferrer";

  const button = document.createElement("button");
  button.className = "ds-first-entry-notice__dismiss";
  button.type = "button";
  button.textContent = "Entendido";
  button.addEventListener("click", () => {
    rememberDismissal();
    dialog.close();
    dialog.remove();
  });

  content.append(logo, copy, policyLink, button);
  dialog.append(content);
  document.body.append(dialog);
  // Escape cierra sin aceptar: no se guarda nada y el aviso vuelve en la siguiente visita.
  dialog.addEventListener("close", () => dialog.remove());
  dialog.showModal();
  button.focus();
}

removeLegacyDismissal();

if (!hasDismissedNotice()) {
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", createNotice, { once: true });
  } else {
    createNotice();
  }
}
