import { createHash, randomBytes, randomUUID } from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import {
  createVisualEvidenceSealer,
  loadVisualEvidenceKey,
  openVisualEvidence,
} from "./public-audit-visual-evidence-seal.js";

const RUN = { runId: randomUUID(), reportId: randomUUID() };
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]);
const IMAGE = { load: 1 as const, region: "bottom" as const, url: "https://example.org/", capturedAt: "2026-12-25T10:00:00.000Z", jpeg: JPEG };

let directory: string;
beforeAll(async () => { directory = await mkdtemp(join(tmpdir(), "ds-evidence-key-")); });
afterAll(async () => { await rm(directory, { recursive: true, force: true }); });

async function keyFile(content: string): Promise<NodeJS.ProcessEnv> {
  const path = join(directory, randomUUID());
  await writeFile(path, content, { mode: 0o600 });
  return { DS_EVIDENCE_CAPTURE_KEY_FILE: path };
}

describe("clave de la evidencia visual", () => {
  it("lee 32 bytes en base64 de una línea", async () => {
    const key = randomBytes(32);
    const log = vi.fn();
    expect(loadVisualEvidenceKey(await keyFile(`${key.toString("base64")}\n`), log)).toEqual(key);
    expect(log).not.toHaveBeenCalled();
  });

  it.each([
    ["sin variable", async () => ({})],
    ["fichero ausente", async () => ({ DS_EVIDENCE_CAPTURE_KEY_FILE: join(directory, "no-existe") })],
    ["fichero vacío", async () => keyFile("")],
  ])("sin clave (%s) queda apagada y no avisa", async (_name, env) => {
    const log = vi.fn();
    expect(loadVisualEvidenceKey(await env(), log)).toBeNull();
    expect(log).not.toHaveBeenCalled();
  });

  it.each([
    ["corta", randomBytes(16).toString("base64")],
    ["larga", randomBytes(48).toString("base64")],
    ["no base64", "x".repeat(43) + "!"],
    ["dos líneas", `${randomBytes(32).toString("base64")}\nsobra`],
  ])("una clave inválida (%s) queda apagada y avisa sin escribir su contenido", async (_name, content) => {
    const log = vi.fn();
    expect(loadVisualEvidenceKey(await keyFile(content), log)).toBeNull();
    expect(log).toHaveBeenCalledExactlyOnceWith("public_audit_visual_evidence_key_invalid");
  });
});

describe("cifrado de la evidencia visual", () => {
  const key = randomBytes(32);

  it("cifra con un IV distinto cada vez, sin texto en claro, y se abre con la clave", () => {
    const seal = createVisualEvidenceSealer(key);
    const [first, second] = seal(RUN, [IMAGE, IMAGE]);
    expect(first!.iv).not.toBe(second!.iv);
    expect(first).toMatchObject({ load: 1, region: "bottom", url: IMAGE.url, capturedAt: IMAGE.capturedAt,
      sha256: createHash("sha256").update(JPEG).digest("hex") });
    expect(Buffer.from(first!.iv, "base64")).toHaveLength(12);
    expect(Buffer.from(first!.authTag, "base64")).toHaveLength(16);
    expect(Buffer.from(first!.ciphertext, "base64").includes(JPEG.subarray(0, 4))).toBe(false);
    expect(openVisualEvidence(key, RUN.runId, first!)).toEqual(JPEG);
  });

  it.each([
    ["otra clave", { key: randomBytes(32) }],
    ["otra ejecución", { runId: randomUUID() }],
    ["otra carga", { row: { load: 2 as const } }],
    ["otra región", { row: { region: "center" as const } }],
    ["otro hash", { row: { sha256: "0".repeat(64) } }],
  ])("no se abre con %s", (_name, change: { key?: Buffer; runId?: string; row?: object }) => {
    const [row] = createVisualEvidenceSealer(key)(RUN, [IMAGE]);
    expect(() => openVisualEvidence(change.key ?? key, change.runId ?? RUN.runId, { ...row!, ...change.row })).toThrow();
  });
});
