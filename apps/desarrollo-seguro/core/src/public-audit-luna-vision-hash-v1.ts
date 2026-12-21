import { createHash } from "node:crypto";
import { decodeLunaVisionJpegDataUrlV1 } from "./public-audit-luna-vision-jpeg-v1.js";

/** SHA-256 en hexadecimal minúsculas. */
export function sha256HexLunaVisionV1(bytes: Uint8Array | string): string {
  return createHash("sha256").update(bytes).digest("hex");
}

/** Hash del texto de instrucciones versionadas (`promptHash`, decisión P14). */
export function promptSha256LunaVisionV1(instructions: string): string {
  return sha256HexLunaVisionV1(Buffer.from(instructions, "utf8"));
}

/** Hash del JPEG exacto enviado al proveedor (`imageHash`). Valida la imagen antes de hashearla. */
export function imageSha256LunaVisionV1(jpegDataUrl: unknown): string {
  return sha256HexLunaVisionV1(decodeLunaVisionJpegDataUrlV1(jpegDataUrl));
}
