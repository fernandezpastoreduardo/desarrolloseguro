export function quoteIdentifier(value: string): string {
  return `"${value.replaceAll('"', '""')}"`;
}

export function quoteLiteral(value: string): string {
  return `'${value.replaceAll("'", "''")}'`;
}

export function isSafeDatabaseName(value: string): boolean {
  return /^[a-z][a-z0-9_]{0,62}$/u.test(value);
}
