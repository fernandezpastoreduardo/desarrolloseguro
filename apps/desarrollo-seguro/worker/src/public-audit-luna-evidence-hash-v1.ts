/**
 * Huella SHA-256 en hexadecimal de un fragmento de texto de evidencia de Luna (LV5b, dictamen #13 §3.c).
 * Módulo puro. El texto se codifica en UTF-8 antes de calcular el hash.
 *
 * Un hash no es información anónima por sí mismo y no demuestra por sí solo la correspondencia con un original
 * eliminado; por eso se conserva junto con los metadatos de transformación.
 */

import { createHash } from "node:crypto";

export function sha256HexV1(text: string): string {
  if (typeof text !== "string") {
    throw new TypeError("sha256_input_must_be_text");
  }
  return createHash("sha256").update(text, "utf8").digest("hex");
}
