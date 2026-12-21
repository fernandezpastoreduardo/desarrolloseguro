import { BrowserStateCategoryIcon } from "./browser-state-icon.js";
import type { BrowserStateModel, BrowserStateProviderSummary } from "./browser-state-presenter.js";

/** Tarjetas de los proveedores reconocidos en el catálogo curado. */
export function BrowserStateProviders({ idPrefix, model }: { idPrefix: string; model: BrowserStateModel }) {
  const headingId = `${idPrefix}-providers`;
  return (
    <section className="ds-browser-state__block" aria-labelledby={headingId}>
      <h3 id={headingId}>Reconocidos en nuestro catálogo</h3>
      {model.providers.length === 0
        ? <p className="ds-browser-state__muted">Ningún elemento observado coincide con un proveedor de nuestro catálogo curado.</p>
        : (
          <ul className="ds-browser-state__providers">
            {model.providers.map((provider) => <BrowserStateProviderCard key={provider.providerId} provider={provider} />)}
          </ul>
        )}
    </section>
  );
}

function BrowserStateProviderCard({ provider }: { provider: BrowserStateProviderSummary }) {
  return (
    <li className="ds-browser-state__provider" data-category={provider.category}>
      <BrowserStateCategoryIcon category={provider.category} />
      <h4>{provider.name}</h4>
      <p className="ds-browser-state__category">{provider.categoryLabel}</p>
      <dl className="ds-browser-state__provider-counts">
        <div><dt>Cookies</dt><dd>{provider.cookieCount}</dd></div>
        <div><dt>Claves</dt><dd>{provider.storageCount}</dd></div>
        <div><dt>Peticiones</dt><dd>{provider.requestCount}</dd></div>
      </dl>
    </li>
  );
}
