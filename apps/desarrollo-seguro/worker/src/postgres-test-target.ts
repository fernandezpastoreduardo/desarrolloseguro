import {
  assertSafePostgresTestTarget,
  POSTGRES_TEST_OPT_IN_VALUE,
} from "@desarrolloseguro/persistence/postgres-test-safety";

// Las pruebas de integración del worker solo se activan con el opt-in explícito.
// Sin opt-in se omiten. Con opt-in, cualquier destino inseguro o mal formado lanza
// PostgresTestTargetError con su código (nunca con la URI) en vez de omitirse en silencio.
// La comprobación del nombre de base la hace persistence, igual que pg (decodeURI).
export function hasSafeTestTarget(
  optIn: string | undefined,
  databaseUrl: string | undefined,
): boolean {
  if (optIn !== POSTGRES_TEST_OPT_IN_VALUE) return false;
  assertSafePostgresTestTarget(databaseUrl, optIn);
  return true;
}
