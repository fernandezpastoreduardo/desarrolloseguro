import { useEffect, useRef, useState } from "react";
import "./first-entry-notice.scss";

const NOTICE_COOKIE = "ds-first-entry-notice-dismissed";
const ONE_YEAR_IN_SECONDS = 60 * 60 * 24 * 365;
const PRIVACY_POLICY_PATH = "/desarrollo-seguro/politica-de-privacidad.html";

function removeLegacyDismissal(): void {
  try {
    window.localStorage.removeItem(NOTICE_COOKIE);
  } catch {
    // The preference cookie remains the source of truth when storage is disabled.
  }
}

function hasDismissedNotice(): boolean {
  removeLegacyDismissal();
  return document.cookie
    .split(";")
    .map((part) => part.trim())
    .includes(`${NOTICE_COOKIE}=1`);
}

function rememberDismissal(): void {
  const secure = window.location.protocol === "https:" ? "; Secure" : "";
  document.cookie = `${NOTICE_COOKIE}=1; Path=/; Max-Age=${ONE_YEAR_IN_SECONDS}; SameSite=Lax${secure}`;
}

export function FirstEntryNotice() {
  const [isOpen, setIsOpen] = useState(() => !hasDismissedNotice());
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog || !isOpen) return;
    if (typeof dialog.showModal === "function") dialog.showModal();
    else dialog.setAttribute("open", "");
    return () => {
      if (!dialog.open) return;
      if (typeof dialog.close === "function") dialog.close();
      else dialog.removeAttribute("open");
    };
  }, [isOpen]);

  if (!isOpen) return null;

  return (
    <dialog
      ref={dialogRef}
      className="ds-first-entry-notice"
      aria-label="Aviso informativo sobre cookies"
      aria-describedby="ds-first-entry-copy"
      // Escape cierra sin aceptar: no se guarda nada y el aviso vuelve en la siguiente visita.
      // Un `close` atrasado de un diálogo ya reabierto (StrictMode) no cuenta.
      onClose={(event) => {
        if (!event.currentTarget.open) setIsOpen(false);
      }}
    >
      <div className="ds-first-entry-notice__content">
        <img
          className="ds-first-entry-notice__logo"
          src="/app/assets/desarrollo-seguro-logo-v1.svg"
          alt="DesarrolloSeguro.org"
          width={1448}
          height={1086}
        />
        <p id="ds-first-entry-copy" className="ds-first-entry-notice__copy">
          Solo usamos cookies propias técnicas: una recuerda el tema que eliges (claro u oscuro) y otra que ya viste este aviso. No usamos cookies de terceros, publicidad ni analítica. No guardan datos sensibles y no vendemos datos personales. Responsable: Eduardo Fernández Pastor (contacto@desarrolloseguro.org).
        </p>
        <a
          className="ds-first-entry-notice__policy-link"
          href={PRIVACY_POLICY_PATH}
          target="_blank"
          rel="noopener noreferrer"
        >
          Política de privacidad
        </a>
        <button
          className="ds-first-entry-notice__dismiss"
          type="button"
          onClick={() => {
            rememberDismissal();
            setIsOpen(false);
          }}
          autoFocus
        >
          Entendido
        </button>
      </div>
    </dialog>
  );
}
