import { createHash } from "node:crypto";

const BLOCK_COUNT = 4096;
const PRIVATE_BASE = (10n << 24n) | (240n << 16n);

function parseCidr(value) {
  if (typeof value !== "string") throw new Error("chromium_smoke_ipam_invalid");
  const match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})\/(\d{1,2})$/u.exec(value);
  if (!match) throw new Error("chromium_smoke_ipam_invalid");
  const octets = match.slice(1, 5).map(Number);
  const prefix = Number(match[5]);
  if (octets.some((octet) => octet > 255) || prefix < 0 || prefix > 32) throw new Error("chromium_smoke_ipam_invalid");
  const address = octets.reduce((total, octet) => (total << 8n) | BigInt(octet), 0n);
  const size = 1n << BigInt(32 - prefix);
  const start = (address / size) * size;
  return { start, end: start + size - 1n };
}

function overlaps(left, right) {
  return left.start <= right.end && right.start <= left.end;
}

function address(value) {
  return [24n, 16n, 8n, 0n].map((shift) => Number((value >> shift) & 255n)).join(".");
}

function networkAt(index) {
  return PRIVATE_BASE | (BigInt(index) << 8n);
}

export function createChromiumSmokeNetworkAddresses(networks, runId) {
  if (!Array.isArray(networks) || typeof runId !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu.test(runId)) throw new Error("chromium_smoke_ipam_input_invalid");
  const occupied = networks.flatMap((network) => (network?.IPAM?.Config ?? []).map(({ Subnet }) => parseCidr(Subnet)));
  const digest = createHash("sha256").update(runId.toLowerCase()).digest();
  const start = digest.readUInt16BE(0) % BLOCK_COUNT;
  const selected = [];
  for (let offset = 0; offset < BLOCK_COUNT && selected.length < 2; offset += 1) {
    const candidate = networkAt((start + offset) % BLOCK_COUNT);
    const block = { start: candidate, end: candidate + 255n };
    if (!occupied.some((entry) => overlaps(block, entry)) && !selected.some((entry) => overlaps(block, entry))) selected.push(block);
  }
  if (selected.length !== 2) throw new Error("chromium_smoke_ipam_exhausted");
  const [fixture, browser] = selected.map((block) => ({
    subnet: `${address(block.start)}/24`,
    gateway: address(block.start + 1n),
    proxy: address(block.start + 2n),
    fixtureAddress: address(block.start + 3n),
    browserAddress: address(block.start + 3n),
  }));
  return Object.freeze({ fixture: Object.freeze(fixture), browser: Object.freeze(browser) });
}
