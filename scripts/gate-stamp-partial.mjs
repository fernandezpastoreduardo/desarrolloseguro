// Decisión pura de aceptación de un sello parcial en el pre-push (git-hooks.md, regla 21).
// Entrada ya resuelta: veredicto del sello, ref remota, base y ficheros del diff. Sin E/S.
// Cualquier duda devuelve accepted: false, y el pre-push ejecuta el gate completo.

import { isGateInputPath } from "./gate-stamp-model.mjs";
import { selectPreCommitScope } from "./pre-commit-scope.mjs";

const PROTECTED_REF = "refs/heads/main";
const INTEGRATION_PREFIX = "refs/heads/integracion/";

function rejected(reason) {
  return { accepted: false, reason };
}

// verdict: resultado de checkPartialStamp ({ valid, packages } o { valid: false, reason }).
// base: commit base calculado (string) o null. diffFiles: ficheros del diff base..tip o null.
export function assessPartialStamp({ verdict, remoteRef, base, diffFiles }) {
  if (!verdict.valid) return rejected(verdict.reason);
  if (remoteRef === PROTECTED_REF) return rejected("rama main: el sello parcial no se acepta, gate completo");
  if (remoteRef.startsWith(INTEGRATION_PREFIX)) {
    return rejected("rama integracion/*: el sello parcial no se acepta, gate completo");
  }
  if (base === null) return rejected("base no calculable, gate completo");
  if (diffFiles === null) return rejected("diff no calculable, gate completo");
  if (diffFiles.length === 0) return rejected("diff vacío (alcance none), gate completo");
  const gateFile = diffFiles.find((path) => isGateInputPath(path));
  if (gateFile !== undefined) return rejected(`${gateFile} forma parte de la huella del gate, gate completo`);
  const scope = selectPreCommitScope(diffFiles);
  if (scope.kind === "none") return rejected("diff solo documental (alcance none), gate completo");
  if (scope.kind === "full") return rejected("diff con ficheros fuera de los paquetes (alcance full), gate completo");
  const outside = scope.packages.filter((name) => !verdict.packages.includes(name));
  if (outside.length > 0) {
    return rejected(
      `el diff toca ${outside.join(", ")}, fuera de los paquetes del sello (${verdict.packages.join(", ")}), gate completo`,
    );
  }
  return { accepted: true, reason: `sello parcial aceptado: diff solo en ${scope.packages.join(", ")}` };
}
