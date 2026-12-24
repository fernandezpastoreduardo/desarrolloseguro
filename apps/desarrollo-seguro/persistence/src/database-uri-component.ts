// Decodifica un componente de userinfo (usuario o contraseña) de una URI de base
// de datos. Un escape mal formado lanza URIError sin código; aquí se convierte en
// un Error con el código del contexto. El código es un identificador del catálogo
// del llamador: nunca se incluyen la URI, el usuario ni la contraseña.
export function decodeUriComponentOrThrow(value: string, errorCode: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    throw new Error(errorCode);
  }
}
