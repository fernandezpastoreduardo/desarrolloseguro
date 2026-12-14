const MAX_DOMAIN_V5_TARGET_PATH_LENGTH = 2_048;

export function sanitizeDomainV5Scope(scope: unknown): readonly string[] {
  if (
    !Array.isArray(scope) ||
    scope.length !== 1 ||
    typeof scope[0] !== "string" ||
    !isSafeDomainV5TargetPath(scope[0])
  ) {
    throw new Error("scan_scope_not_allowlisted");
  }
  return [scope[0]];
}

export function isSafeDomainV5TargetPath(value: string): boolean {
  return value.length <= MAX_DOMAIN_V5_TARGET_PATH_LENGTH &&
    value.startsWith("/") &&
    !value.startsWith("//") &&
    !value.includes("#") &&
    !value.includes("\\") &&
    !hasAsciiControlCharacter(value);
}

export function hasAsciiControlCharacter(value: string): boolean {
  return Array.from(value).some((character) => {
    const codePoint = character.codePointAt(0) ?? 0;
    return codePoint <= 0x1f || codePoint === 0x7f;
  });
}
