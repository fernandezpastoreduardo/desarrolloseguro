import { createHash } from "node:crypto";

/** SHA-256 hexadecimal del texto normalizado de la política (Q11). El texto no se almacena. */
export function sha256OfPolicyText(normalizedText: string): string {
  return createHash("sha256").update(normalizedText, "utf8").digest("hex");
}
