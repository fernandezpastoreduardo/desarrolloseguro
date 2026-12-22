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

// verifyCommit(localSha) -> { valid: boolean, reason?: string, tree?: string }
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
    const verdict = verifyCommit(update.localSha);
    if (!verdict.valid) {
      return {
        runGate: true,
        messages: [`pre-push: ${update.localRef} sin sello válido (${verdict.reason}); se ejecuta quality:check completo.`],
      };
    }
    messages.push(`pre-push: ${update.localRef} con sello válido para el árbol ${verdict.tree}.`);
  }
  messages.push("pre-push: se omite quality:check porque todos los árboles tienen sello válido.");
  return { runGate: false, messages };
}
