import { ASSEMBLY_VALIDATOR_CODES_V2 } from "./public-audit-assembly-validator-codes-v2.js";

/**
 * Causa cerrada de un fallo de ensamblado: código del validador que rechaza y ruta del campo. Solo valores de los
 * vocabularios cerrados salen del worker; cualquier otro (mensaje libre, URL, host, valor) se publica como
 * `undetermined`. Ver `public-audit-assembly-rejection-v2.spec.ts`.
 */

/** Campos que un validador puede declarar al rechazar. Añadir uno exige su prueba. */
export const ASSEMBLY_FIELDS_V2 = ["thirdPartyRequests.outcome"] as const;

export type AssemblyValidatorCodeV2 = (typeof ASSEMBLY_VALIDATOR_CODES_V2)[number] | "undetermined";
export type AssemblyFieldV2 = (typeof ASSEMBLY_FIELDS_V2)[number] | "undetermined";

export type AssemblyRejectionV2 = {
  validator: AssemblyValidatorCodeV2;
  field: AssemblyFieldV2;
};

const UNDETERMINED: AssemblyRejectionV2 = { validator: "undetermined", field: "undetermined" };

/** Forma exacta y valores cerrados de una causa de ensamblado recibida de un procesador. */
export function isAssemblyRejectionV2(value: unknown): value is AssemblyRejectionV2 {
  if (typeof value !== "object" || value === null || Object.keys(value).length !== 2) return false;
  const { validator, field } = value as { validator?: unknown; field?: unknown };
  return ((ASSEMBLY_VALIDATOR_CODES_V2 as readonly unknown[]).includes(validator) || validator === "undetermined") &&
    ((ASSEMBLY_FIELDS_V2 as readonly unknown[]).includes(field) || field === "undetermined");
}

/** Código y campo cerrados del error de ensamblado; nunca el mensaje ni el valor del campo tal cual. */
export function assemblyRejectionOf(error: unknown): AssemblyRejectionV2 {
  if (!(error instanceof Error)) return UNDETERMINED;
  const validator = (ASSEMBLY_VALIDATOR_CODES_V2 as readonly string[]).includes(error.message)
    ? error.message as AssemblyValidatorCodeV2
    : "undetermined";
  const declared = (error as { validationField?: unknown }).validationField;
  const field = typeof declared === "string" && (ASSEMBLY_FIELDS_V2 as readonly string[]).includes(declared)
    ? declared as AssemblyFieldV2
    : "undetermined";
  return { validator, field };
}
