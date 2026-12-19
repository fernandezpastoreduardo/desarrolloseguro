/**
 * Constructor del catálogo de tecnologías y finalidades (pieza B). Valida la lista completa de entradas, rechaza
 * duplicados entre entradas y devuelve un catálogo inmutable solo si todo es válido (fail-closed).
 */
import { validateTechCatalogEntry } from "./public-audit-v2-tech-catalog-entry-validator.js";
import { PUBLIC_AUDIT_V2_TECH_CATALOG_VERSION } from "./public-audit-v2-tech-catalog-version.js";
import type { TechCatalogEntry, TechCatalogValidationError } from "./public-audit-v2-tech-catalog-types.js";

export type TechCatalog = {
  readonly version: string;
  readonly entries: readonly TechCatalogEntry[];
};

export type TechCatalogBuild =
  | { ok: true; catalog: TechCatalog }
  | { ok: false; errors: TechCatalogValidationError[] };

const MAX_ENTRIES = 200;

export function createTechCatalog(rawEntries: unknown): TechCatalogBuild {
  if (!Array.isArray(rawEntries)) {
    return { ok: false, errors: [{ path: "entries", code: "invalid_type" }] };
  }
  if (rawEntries.length === 0) {
    return { ok: false, errors: [{ path: "entries", code: "invalid_value" }] };
  }
  if (rawEntries.length > MAX_ENTRIES) {
    return { ok: false, errors: [{ path: "entries", code: "too_many_items" }] };
  }

  const errors: TechCatalogValidationError[] = [];
  const entries: TechCatalogEntry[] = [];
  rawEntries.forEach((raw, index) => {
    const validated = validateTechCatalogEntry(`entries[${index}]`, raw);
    if (validated.ok) entries.push(validated.entry);
    else errors.push(...validated.errors);
  });
  if (errors.length > 0) return { ok: false, errors };

  const duplicates = findDuplicates(entries);
  if (duplicates.length > 0) return { ok: false, errors: duplicates };

  return {
    ok: true,
    catalog: Object.freeze({ version: PUBLIC_AUDIT_V2_TECH_CATALOG_VERSION, entries: Object.freeze(entries) }),
  };
}

/**
 * Duplicados que harían ambigua la búsqueda: mismo proveedor y producto, mismo nombre de cookie o clave (exacto o
 * patrón) en el mismo tipo de almacenamiento, o mismo endpoint (host y prefijo de ruta).
 */
function findDuplicates(entries: readonly TechCatalogEntry[]): TechCatalogValidationError[] {
  const errors: TechCatalogValidationError[] = [];
  const products = new Set<string>();
  const storageKeys = new Set<string>();
  const endpointKeys = new Set<string>();

  entries.forEach((entry, index) => {
    const path = `entries[${index}]`;
    const productKey = `${entry.providerId}|${entry.product}`;
    if (products.has(productKey)) errors.push({ path, code: "duplicate" });
    products.add(productKey);

    entry.storage.names.forEach((name, nameIndex) => {
      const key = `${entry.storage.type}|${name}`;
      if (storageKeys.has(key)) errors.push({ path: `${path}.storage.names[${nameIndex}]`, code: "duplicate" });
      storageKeys.add(key);
    });

    entry.endpoints.forEach((endpoint, endpointIndex) => {
      const key = `${endpoint.hostname}|${endpoint.pathPrefix}`;
      if (endpointKeys.has(key)) errors.push({ path: `${path}.endpoints[${endpointIndex}]`, code: "duplicate" });
      endpointKeys.add(key);
    });
  });
  return errors;
}
