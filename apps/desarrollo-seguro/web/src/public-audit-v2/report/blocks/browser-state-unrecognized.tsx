import type { BrowserStateCounts } from "./browser-state-presenter.js";

/** Resumen de lo no reconocido: solo recuentos, sin atribuir finalidad ni acusación. */
export function BrowserStateUnrecognized({ idPrefix, counts }: { idPrefix: string; counts: BrowserStateCounts }) {
  const headingId = `${idPrefix}-unrecognized`;
  const total = counts.cookies + counts.storageKeys + counts.requests;
  return (
    <section className="ds-browser-state__block" aria-labelledby={headingId}>
      <h3 id={headingId}>No reconocidos en nuestro catálogo</h3>
      {total === 0
        ? <p className="ds-browser-state__muted">No se observaron elementos sin reconocimiento.</p>
        : (
          <p>
            {counts.cookies} cookie(s), {counts.storageKeys} clave(s) de almacenamiento y {counts.requests} petición(es) a terceros
            no figuran en nuestro catálogo. Aparecen en el detalle sin atribuirles finalidad ni acusación. Las claves de
            almacenamiento aparecen con su etiqueta numerada, no con su nombre.
          </p>
        )}
    </section>
  );
}
