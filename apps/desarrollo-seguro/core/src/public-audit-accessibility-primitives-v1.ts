/** Primitivas de validación propias de accesibilidad. Las de fecha, objeto plano y claves exactas se reutilizan de rendimiento. */

const TECHNICAL_CODE = /^[a-z][a-z0-9]*(?:_[a-z0-9]+){0,15}$/u;
const TAG_NAME = /^[a-z][a-z0-9-]{0,31}$/u;
const ATTRIBUTE_NAME = /^[a-z][a-z0-9-]{0,31}$/u;

export function isAccessibilityOneOf<const T extends readonly string[]>(input: unknown, allowed: T): input is T[number] {
  return typeof input === "string" && (allowed as readonly string[]).includes(input);
}

/** Cadena no vacía, de longitud acotada. */
export function isAccessibilityBoundedText(input: unknown, maxLength: number): input is string {
  return typeof input === "string" && input.length > 0 && input.length <= maxLength;
}

/** Entero dentro de un intervalo cerrado. */
export function isAccessibilityInteger(input: unknown, minimum: number, maximum: number): input is number {
  return typeof input === "number" && Number.isInteger(input) && input >= minimum && input <= maximum;
}

/** Código técnico en minúsculas con guiones bajos (sin texto libre). */
export function isAccessibilityTechnicalCode(input: unknown): input is string {
  return typeof input === "string" && TECHNICAL_CODE.test(input);
}

/** Nombre de etiqueta HTML en minúsculas. */
export function isAccessibilityTagName(input: unknown): input is string {
  return typeof input === "string" && TAG_NAME.test(input);
}

/** Nombre de atributo en minúsculas. Nunca el valor. */
export function isAccessibilityAttributeName(input: unknown): input is string {
  return typeof input === "string" && ATTRIBUTE_NAME.test(input);
}

/** URL absoluta http o https, acotada en longitud. */
export function isAccessibilityHttpUrl(input: unknown): input is string {
  return isAccessibilityBoundedText(input, 2048) && /^https?:\/\//u.test(input);
}
