import { useEffect, useRef, useState } from "react";
import "./public-navigation.scss";

const LINKS = [
  { href: "/desarrollo-seguro/", label: "Inicio" },
  { href: "/desarrollo-seguro/metodologia.html", label: "Qué hacemos" },
  { href: "/desarrollo-seguro/para-personas.html", label: "Para personas" },
  { href: "/desarrollo-seguro/para-empresas.html", label: "Para empresas" },
  { href: "/desarrollo-seguro/actualidad.html", label: "Actualidad" },
];

const FOOTER_LINKS = [
  ...LINKS,
  { href: "/app/", label: "Analizar una web" },
  { href: "/desarrollo-seguro/politica-de-privacidad.html", label: "Política de privacidad" },
];

const BRAND_ISOTYPE = "/desarrollo-seguro/assets/desarrollo-seguro-isotype-v1.svg";
const THEME_TOGGLE_LABEL = (darkTheme: boolean) => darkTheme ? "Modo claro" : "Modo oscuro";

export function PublicNavigation({ className }: { className: string }) {
  return (
    <nav className={className} aria-label="Navegación principal">
      {LINKS.map(({ href, label }) => <a href={href} key={href}>{label}</a>)}
    </nav>
  );
}

export function PublicSiteHeader({
  darkTheme,
  onToggleTheme,
}: {
  darkTheme: boolean;
  onToggleTheme: () => void;
}) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (mobileMenuOpen) {
      if (typeof dialog.showModal === "function" && !dialog.open) dialog.showModal();
      else dialog.setAttribute("open", "");
      return;
    }
    if (!dialog.open) return;
    if (typeof dialog.close === "function") dialog.close();
    else dialog.removeAttribute("open");
  }, [mobileMenuOpen]);

  function closeMobileMenu(): void {
    setMobileMenuOpen(false);
  }

  function toggleTheme(): void {
    closeMobileMenu();
    onToggleTheme();
  }

  return (
    <header className="ds-public-shell-header">
      <BrandLink />
      <PublicNavigation className="ds-public-shell-header__nav" />
      <button
        className="ds-public-shell-header__theme"
        type="button"
        onClick={onToggleTheme}
        aria-label={`Cambiar a ${darkTheme ? "modo claro" : "modo oscuro"}`}
        aria-pressed={darkTheme}
      >
        {THEME_TOGGLE_LABEL(darkTheme)}
      </button>
      <a className="ds-public-shell-header__cta" href="/app/">Analizar una web</a>
      <button
        className="ds-public-shell-header__menu-toggle"
        type="button"
        aria-label="Abrir menú"
        aria-haspopup="dialog"
        aria-expanded={mobileMenuOpen}
        aria-controls="ds-public-mobile-navigation"
        onClick={() => setMobileMenuOpen(true)}
      >
        <span aria-hidden="true" />
        <span aria-hidden="true" />
        <span aria-hidden="true" />
      </button>
      <dialog
        ref={dialogRef}
        className="ds-public-mobile-nav"
        id="ds-public-mobile-navigation"
        aria-label="Navegación principal"
        onCancel={(event) => {
          event.preventDefault();
          closeMobileMenu();
        }}
      >
        <button
          className="ds-public-mobile-nav__close"
          type="button"
          aria-label="Cerrar menú"
          onClick={closeMobileMenu}
          autoFocus
        >
          <span aria-hidden="true">×</span>
        </button>
        <nav className="ds-public-mobile-nav__links" aria-label="Navegación principal">
          {LINKS.map(({ href, label }) => <a href={href} key={href}>{label}</a>)}
          <a href="/app/">Analizar una web</a>
        </nav>
        <button
          className="ds-public-shell-header__theme"
          type="button"
          onClick={toggleTheme}
          aria-label={`Cambiar a ${darkTheme ? "modo claro" : "modo oscuro"}`}
          aria-pressed={darkTheme}
        >
          {THEME_TOGGLE_LABEL(darkTheme)}
        </button>
      </dialog>
    </header>
  );
}

export function PublicSiteFooter() {
  return (
    <footer className="ds-public-shell-footer">
      <div className="ds-public-shell-footer__main">
        <BrandLink footer />
        <nav aria-label="Navegación del pie">
          {FOOTER_LINKS.map(({ href, label }) => <a href={href} key={href}>{label}</a>)}
        </nav>
      </div>
      <div className="ds-public-shell-footer__bottom">
        © Desarrollo Seguro · desarrolloseguro.org
      </div>
    </footer>
  );
}

function BrandLink({ footer = false }: { footer?: boolean }) {
  return (
    <a
      className={`ds-public-shell-brand${footer ? " ds-public-shell-brand--footer" : ""}`}
      href="/desarrollo-seguro/"
      aria-label="Desarrollo Seguro, inicio"
    >
      <img
        className="ds-public-shell-brand__isotype"
        src={BRAND_ISOTYPE}
        alt=""
        aria-hidden="true"
        width="1040"
        height="828"
      />
      <span className="ds-public-shell-brand__wordmark" aria-label="DesarrolloSeguro">
        <span>Desarrollo</span><strong>Seguro</strong>
      </span>
    </a>
  );
}
