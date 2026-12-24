/**
 * Defensa en profundidad: cualquier `href` construido con datos del informe pasa por aquí.
 * Solo se acepta una URL absoluta con esquema https; javascript:, data:, http:, cadenas vacías
 * o valores que no se pueden interpretar devuelven undefined (el llamador muestra texto sin enlace).
 */
export function httpsUrlOrUndefined(value: string | null | undefined): string | undefined {
  if (typeof value !== "string" || value.trim().length === 0) return undefined;
  try {
    return new URL(value).protocol === "https:" ? value : undefined;
  } catch {
    return undefined;
  }
}
