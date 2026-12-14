const LINKS = [
  { href: "/desarrollo-seguro/", label: "Inicio" },
  { href: "/desarrollo-seguro/actualidad.html", label: "Actualidad" },
  { href: "/desarrollo-seguro/metodologia.html", label: "Metodología" },
  { href: "/desarrollo-seguro/privacidad.html", label: "Privacidad y alcance" },
  { href: "/desarrollo-seguro/sello.html", label: "Sello e informes" },
];

export function PublicNavigation({ className }: { className: string }) {
  return (
    <nav className={className} aria-label="Navegación principal">
      {LINKS.map(({ href, label }) => <a href={href} key={href}>{label}</a>)}
    </nav>
  );
}

PublicNavigation.Footer = function PublicNavigationFooter({ className }: { className: string }) {
  return (
    <footer className={className}>
      <a href="/desarrollo-seguro/">Cómo funciona este servicio</a>
      <a href="/desarrollo-seguro/politica-de-privacidad.html">Política de privacidad</a>
    </footer>
  );
};
