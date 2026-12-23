// Decisión pura del pre-push: ¿hay que ejecutar quality:check completo?
// Parsea las líneas que Git entrega por stdin (<ref local> <sha local> <ref remoto> <sha remoto>).

const ZERO_SHA = /^0+$/u;

export function parsePushLines(text) {
  return text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const [localRef, localSha, remoteRef, remoteSha] = line.split(/\s+/u);
      return { localRef, localSha, remoteRef, remoteSha };
    });
}

export function isZeroSha(sha) {
  return ZERO_SHA.test(sha);
}

// verifyCommit(localSha, push) -> { valid: boolean, reason?: string, tree?: string, scope?: "full" | "packages" }
// push es la línea completa de Git ({ localRef, localSha, remoteRef, remoteSha }) para evaluar la base del sello parcial.
export function decidePrePush(pushes, verifyCommit) {
  const updates = pushes.filter((push) => push.localRef !== "(delete)");
  if (updates.length === 0) {
    return { runGate: false, messages: ["pre-push: solo se borran referencias; quality:check no se ejecuta."] };
  }
  const messages = [];
  for (const update of updates) {
    if (ZERO_SHA.test(update.localSha)) {
      return { runGate: true, messages: [`pre-push: ${update.localRef} sin commit local; se ejecuta quality:check.`] };
    }
    const verdict = verifyCommit(update.localSha, update);
    if (!verdict.valid) {
      return {
        runGate: true,
        messages: [`pre-push: ${update.localRef} sin sello válido (${verdict.reason}); se ejecuta quality:check completo.`],
      };
    }
    const partial = verdict.scope === "packages" ? ` (parcial: ${verdict.reason})` : "";
    messages.push(`pre-push: ${update.localRef} con sello válido para el árbol ${verdict.tree}${partial}.`);
  }
  messages.push("pre-push: se omite quality:check porque todos los árboles tienen sello válido.");
  return { runGate: false, messages };
}
