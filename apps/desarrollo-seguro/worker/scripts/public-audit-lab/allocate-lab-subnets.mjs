import { createHash } from "node:crypto";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import process from "node:process";

const LAB_NETWORK_COUNT = 4;
const BLOCK_COUNT = 2 ** 12;

/** Allocates four unused /24 blocks from the private RFC 1918 range 10.240.0.0/12. */
export function allocateLabSubnets(networks, runId) {
  if (!Array.isArray(networks) || typeof runId !== "string" || !/^[a-f0-9]{16,64}$/iu.test(runId)) {
    throw new Error("lab_subnet_input_invalid");
  }
  const occupied = networks.flatMap((network) =>
    (network?.IPAM?.Config ?? []).map(({ Subnet }) => parseCidr(Subnet)).filter(Boolean),
  );
  const hash = createHash("sha256").update(runId).digest();
  const start = hash.readUInt16BE(0);
  const selected = [];
  for (let offset = 0; offset < BLOCK_COUNT && selected.length < LAB_NETWORK_COUNT; offset += 1) {
    const index = (start + offset) % BLOCK_COUNT;
    const subnet = `10.${240 + (index >> 8)}.${index & 255}.0/24`;
    const block = parseCidr(subnet);
    if (![...occupied, ...selected.map(parseCidr)].some((other) => overlaps(block, other))) selected.push(subnet);
  }
  if (selected.length !== LAB_NETWORK_COUNT) throw new Error("lab_subnet_space_exhausted");
  return Object.freeze({ backend: selected[0], egress: selected[1], ingress: selected[2], edge: selected[3] });
}

function parseCidr(value) {
  if (value === undefined || value === null) return null;
  if (typeof value !== "string") throw new Error("lab_subnet_cidr_invalid");
  const match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})\/(\d{1,2})$/u.exec(value);
  if (!match) throw new Error("lab_subnet_cidr_invalid");
  const octets = match.slice(1, 5).map(Number);
  const prefix = Number(match[5]);
  if (octets.some((octet) => octet > 255) || prefix > 32) throw new Error("lab_subnet_cidr_invalid");
  const address = octets.reduce((total, octet) => (total << 8n) | BigInt(octet), 0n);
  const size = 1n << BigInt(32 - prefix);
  const start = (address / size) * size;
  return { start, end: start + size - 1n };
}

function overlaps(left, right) {
  return left && right && left.start <= right.end && right.start <= left.end;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  let input = "";
  for await (const chunk of process.stdin) input += chunk;
  try {
    process.stdout.write(`${JSON.stringify(allocateLabSubnets(JSON.parse(input), process.argv[2]))}\n`);
  } catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : "lab_subnet_allocation_failed"}\n`);
    process.exitCode = 1;
  }
}
