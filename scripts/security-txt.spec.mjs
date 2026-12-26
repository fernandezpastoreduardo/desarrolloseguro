// security.txt (RFC 9116). Contrato: agentic-guidelines/desarrollo-seguro/security-txt.md.
// La comprobación de Expires usa el reloj real a propósito: cuando el fichero caduque, la suite falla.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";

const securityTxtUrl = new URL("../docker/security.txt", import.meta.url);

function expiresProblem(text, now) {
  const values = [...text.matchAll(/^Expires: (.*)$/gmu)].map((match) => match[1]);
  if (values.length !== 1) return "Expires must appear exactly once";
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/u.test(values[0])) return "Expires is not an RFC 3339 UTC date";
  const expires = Date.parse(values[0]);
  if (Number.isNaN(expires)) return "Expires is not a real date";
  if (expires <= now.getTime()) return "Expires has passed";
  const oneYearAhead = new Date(now);
  oneYearAhead.setUTCFullYear(oneYearAhead.getUTCFullYear() + 1);
  if (expires > oneYearAhead.getTime()) return "Expires is more than one year ahead";
  return null;
}

test("the published file declares the contact and nothing beyond the required fields", async () => {
  const lines = (await readFile(securityTxtUrl, "utf8")).split("\n");
  assert.equal(lines.length, 3, "two fields and a final newline");
  assert.equal(lines[0], "Contact: mailto:contacto@desarrolloseguro.org");
  assert.match(lines[1], /^Expires: /u);
  assert.equal(lines[2], "");
});

test("the published Expires is in the future and at most one year ahead", async () => {
  assert.equal(expiresProblem(await readFile(securityTxtUrl, "utf8"), new Date()), null);
});

test("an expired or too distant Expires is rejected", () => {
  const now = new Date("2026-12-26T00:00:00Z");
  const check = (value) => expiresProblem(`Expires: ${value}\n`, now);
  assert.equal(check("2026-12-25T23:59:59Z"), "Expires has passed");
  assert.equal(check("2026-12-26T00:00:00Z"), "Expires has passed");
  assert.equal(check("2026-12-26T00:00:01Z"), null);
  assert.equal(check("2027-12-26T00:00:00Z"), null);
  assert.equal(check("2027-12-26T00:00:01Z"), "Expires is more than one year ahead");
  assert.equal(check("pronto"), "Expires is not an RFC 3339 UTC date");
  assert.equal(expiresProblem("Contact: mailto:a@example.org\n", now), "Expires must appear exactly once");
});
