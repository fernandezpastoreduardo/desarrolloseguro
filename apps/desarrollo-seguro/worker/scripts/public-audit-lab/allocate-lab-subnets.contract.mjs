import test from "node:test";
import assert from "node:assert/strict";
import { allocateLabSubnets } from "./allocate-lab-subnets.mjs";

test("allocates four repeatable private lab subnets outside existing Docker networks", () => {
  const runId = "f8542f27cbe6c820a12622582626145b";
  const occupied = [{ IPAM: { Config: [{ Subnet: "10.240.0.0/24" }, { Subnet: "172.18.0.0/16" }] } }];
  const first = allocateLabSubnets(occupied, runId);
  const second = allocateLabSubnets(occupied, runId);
  assert.deepEqual(first, second);
  assert.deepEqual(Object.keys(first), ["backend", "egress", "ingress", "edge"]);
  assert.equal(new Set(Object.values(first)).size, 4);
  assert.ok(Object.values(first).every((subnet) => /^10\.(?:24[0-9]|25[0-5])\./u.test(subnet)));
  assert.ok(Object.values(first).every((subnet) => subnet !== "10.240.0.0/24"));
});

test("fails closed on malformed Docker IPAM inventory", () => {
  assert.throws(() => allocateLabSubnets([{ IPAM: { Config: [{ Subnet: "not-a-cidr" }] } }], "f8542f27cbe6c820"),
    { message: "lab_subnet_cidr_invalid" });
  assert.throws(() => allocateLabSubnets([], "bad"), { message: "lab_subnet_input_invalid" });
});
