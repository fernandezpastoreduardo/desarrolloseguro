/** Leyenda de reconocimiento: qué significa «Reconocido» y «No reconocido». */
export function BrowserStateLegend() {
  return (
    <dl className="ds-browser-state__legend" aria-label="Leyenda">
      <div>
        <dt><span className="ds-browser-state__badge" data-recognized="true">Reconocido</span></dt>
        <dd>Figura en nuestro catálogo curado de proveedores de seguimiento, con su categoría.</dd>
      </div>
      <div>
        <dt><span className="ds-browser-state__badge" data-recognized="false">No reconocido</span></dt>
        <dd>No figura en nuestro catálogo curado. Se lista sin atribuirle finalidad ni acusación.</dd>
      </div>
    </dl>
  );
}
