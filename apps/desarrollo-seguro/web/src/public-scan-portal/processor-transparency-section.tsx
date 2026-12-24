import { ExternalLink } from "../safe-url/safe-external-link.js";
import { normalizePublicServiceProviderId } from "@desarrolloseguro/core/public-service-comparison";
import { PUBLIC_SERVICE_PROVIDER_INFO } from "@desarrolloseguro/core/public-service-catalog";
import {
  getPublicServiceComparisonSummary,
  PublicServiceComparisonSection,
} from "./public-service-comparison-section.js";
import {
  type ProcessorServiceEntry,
  type PublicProcessorDisclosure,
  type PublicProcessorTransparencyAssessment,
  type PublicServiceComparison,
} from "./public-scan-contract.js";

export function ProcessorTransparencySection({
  assessment,
  comparison,
  observedDomains,
  catalogVersion,
}: {
  assessment: PublicProcessorTransparencyAssessment;
  comparison: PublicServiceComparison | null;
  observedDomains: string[];
  catalogVersion?: string | null;
}) {
  const inventory = assessment.inventory;
  const entries = getProcessorServiceEntries(inventory?.processors ?? [], comparison);
  const classifiedDomains = new Set(comparison?.items.flatMap(({ observedDomains: domains }) => domains) ?? []);
  const otherObservedDomains = comparison
    ? observedDomains.filter((domain) => !classifiedDomains.has(domain))
    : [];
  const owner = (inventory?.hostname ?? "grumphya.com") === "desarrolloseguro.org"
    ? "Desarrollo Seguro"
    : "Grumphya";

  return (
    <section className="ds-portal__processors" aria-labelledby="processor-transparency-heading">
      <h3 id="processor-transparency-heading">Servicios externos utilizados por {owner}</h3>
      {inventory && (
        <>
          {inventory.processors.length === 0 && (
            <p>El inventario completo no encontró procesadores backend externos activos en el registro cubierto.</p>
          )}
          {entries.length > 0 && (
            <ul className="ds-portal__processor-list">
              {entries.map((entry) => {
                const entryComparison = comparison && (entry.comparisonItems.length > 0 || entry.providerDocumentation.length > 0)
                  ? {
                    ...comparison,
                    items: entry.comparisonItems,
                    providerDocumentation: entry.providerDocumentation,
                  }
                  : null;
                return (
                  <li key={entry.providerId}>
                    <details>
                      <summary>
                        <strong>{entry.displayName}</strong>
                        {entry.products.length > 0 && <span>({entry.products.join(", ")})</span>}
                      </summary>
                      <div className="ds-portal__processor-details">
                        {entry.processors.map((processor, index) => (
                          <div key={`${processor.providerId}-${index}`}>
                            {entry.processors.length > 1 && <p><strong>Producto:</strong> {processor.product}</p>}
                            {processor.disclosureStatus === "published" ? (
                              <>
                                {processor.purpose && <p><strong>Propósito declarado:</strong> {processor.purpose}</p>}
                                {processor.declaredStatements && processor.declaredStatements.length > 0 && (
                                  <>
                                    <p className="ds-portal__declared-label">
                                      Declaraciones de {owner}:
                                    </p>
                                    <ul>
                                      {processor.declaredStatements.map((statement, index) => (
                                        <li key={`${processor.providerId}-${index}`}>{statement}</li>
                                      ))}
                                    </ul>
                                  </>
                                )}
                                {processor.policyUrl && (
                                  <ExternalLink url={processor.policyUrl}>
                                    Ver política de privacidad de {owner}
                                    {entry.processors.length > 1 ? ` (${processor.product})` : ""}
                                  </ExternalLink>
                                )}
                              </>
                            ) : (
                              <p>Proveedor activo sin propósito ni condiciones declarados en la política.</p>
                            )}
                          </div>
                        ))}
                        {entryComparison && (
                          <PublicServiceComparisonSection
                            comparison={entryComparison}
                            observedDomains={[]}
                            embedded
                          />
                        )}
                      </div>
                    </details>
                  </li>
                );
              })}
            </ul>
          )}
          <details className="ds-portal__processor-evidence-disclosure">
            <summary>Cómo se revisa la información</summary>
            <div className="ds-portal__processor-evidence-note">
              <h4>Lo que declara el sitio</h4>
              <p>Esta lista procede de la información publicada por {owner}. El análisis comprueba que incluya los servicios identificados; no confirma que cada proveedor cumpla lo declarado.</p>
              <h4>Lo que observamos desde fuera</h4>
              <p>Las conexiones y páginas descritas en el informe muestran señales visibles durante la revisión. No permiten conocer todo lo que cada proveedor hace con la información recibida.</p>
              {comparison && (
                <>
                  <h4>Resultado general de la comparación</h4>
                  <p>{getPublicServiceComparisonSummary(comparison)}</p>
                  {catalogVersion && <p>Versión del catálogo oficial aplicado: <code>{catalogVersion}</code></p>}
                </>
              )}
              {otherObservedDomains.length > 0 && (
                <>
                  <h4>Otros dominios externos observados</h4>
                  <p>No se atribuyen a una empresa ni a un tratamiento sin evidencia que los vincule.</p>
                  <ul>{otherObservedDomains.map((domain) => <li key={domain}>{domain}</li>)}</ul>
                </>
              )}
            </div>
          </details>
        </>
      )}
    </section>
  );
}

function getProcessorServiceEntries(
  processors: PublicProcessorDisclosure[],
  comparison: PublicServiceComparison | null,
): ProcessorServiceEntry[] {
  const entries = new Map<string, ProcessorServiceEntry>();
  const ensureEntry = (providerId: string, displayName?: string): ProcessorServiceEntry => {
    const canonicalProviderId = normalizePublicServiceProviderId(providerId) ??
      (displayName ? normalizePublicServiceProviderId(displayName) : null) ??
      providerId;
    const existing = entries.get(canonicalProviderId);
    if (existing) return existing;
    const entry: ProcessorServiceEntry = {
      providerId: canonicalProviderId,
      displayName: PUBLIC_SERVICE_PROVIDER_INFO[canonicalProviderId]?.displayName ?? displayName ??
        (providerId.startsWith("dst_") ? "Destino externo sin proveedor atribuido" : providerId),
      products: [],
      processors: [],
      comparisonItems: [],
      providerDocumentation: [],
    };
    entries.set(canonicalProviderId, entry);
    return entry;
  };

  processors.forEach((processor) => {
    const entry = ensureEntry(processor.providerId, processor.displayName);
    if (entry.processors.length === 0) entry.displayName = processor.displayName;
    entry.processors.push(processor);
    if (!entry.products.some((product) => product.toLowerCase() === processor.product.toLowerCase())) {
      entry.products.push(processor.product);
    }
  });
  comparison?.items.forEach((item) => {
    ensureEntry(item.providerId, PUBLIC_SERVICE_PROVIDER_INFO[item.providerId]?.displayName).comparisonItems.push(item);
  });
  comparison?.providerDocumentation?.forEach((finding) => {
    ensureEntry(finding.providerId, PUBLIC_SERVICE_PROVIDER_INFO[finding.providerId]?.displayName)
      .providerDocumentation.push(finding);
  });
  return [...entries.values()];
}
