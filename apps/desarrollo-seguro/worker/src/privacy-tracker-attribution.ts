import type { PrivacyTrackerCuratedEntry } from "./privacy-tracker-catalog-types.js";

/**
 * Atribución publicable del proveedor de una tecnología (dictamen n.º 13, 5.c).
 *
 * Función pura: no lee el informe ni la evidencia. El llamador declara qué evidencia tiene; esta función solo
 * devuelve el texto admitido para ese nivel. Las tres últimas evidencias exigen que el llamador haya comprobado
 * la evidencia técnica explícita: el catálogo nunca las produce por sí mismo.
 */

export type ProviderAttributionEvidence =
  /** Coincidencia de nombre y dominio con el catálogo de referencia. */
  | "catalog_match"
  /** Coincidencia y documentación oficial que declara la finalidad. Solo produce texto con finalidad publicitaria. */
  | "official_documentation"
  /** Proveedor técnicamente identificado durante la auditoría. */
  | "technical_identification"
  /** Comunicación efectiva con infraestructura identificada del proveedor. */
  | "observed_communication"
  /** Transmisión de datos concretos acreditada en la evidencia (el texto no nombra al proveedor). */
  | "observed_transmission";

export type ProviderAttributionSource = Pick<PrivacyTrackerCuratedEntry, "referenceProvider" | "referencePurpose">;

/** Texto general para la tabla de tecnologías, tal como lo fija el dictamen n.º 13, 5.c. */
export const TECHNOLOGY_TABLE_GENERAL_NOTE: readonly string[] = [
  "La identificación de proveedores y finalidades de referencia se fundamenta en las coincidencias obtenidas mediante el catálogo de tecnologías de DesarrolloSeguro y sus fuentes documentales.",
  "Estas asociaciones no acreditan por sí solas la intervención efectiva del proveedor en la sesión analizada, la recepción de información por su parte ni la finalidad concreta con la que el titular del sitio utiliza la tecnología.",
];

/**
 * Devuelve el texto de atribución admitido para la evidencia declarada, o `null` si no hay texto admitido: documentación
 * oficial sin finalidad publicitaria (el dictamen no fija texto para ese caso) o proveedor de referencia vacío o solo con
 * espacios (una entrada del catálogo sin proveedor nombrado no produce atribución para ninguna evidencia).
 */
export function buildProviderAttributionText(
  source: ProviderAttributionSource,
  evidence: ProviderAttributionEvidence,
): string | null {
  const provider = source.referenceProvider;
  if (provider.trim().length === 0) return null;
  switch (evidence) {
    case "catalog_match":
      return `Tecnología asociada a ${provider} en el catálogo de referencia.`;
    case "official_documentation":
      return source.referencePurpose === "advertising"
        ? `Tecnología documentada por ${provider} con finalidad publicitaria.`
        : null;
    case "technical_identification":
      return `Tecnología de ${provider} identificada durante la auditoría.`;
    case "observed_communication":
      return `Se ha observado una comunicación con infraestructura identificada de ${provider}.`;
    case "observed_transmission":
      return "Se ha observado la transmisión de los datos identificados en la evidencia.";
  }
}
