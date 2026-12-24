import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const COMPOSE_PATH = "compose.production.yaml";
const NGINX_PATH = "docker/nginx-development-security.conf";

const [compose, nginx] = await Promise.all([
  readFile(COMPOSE_PATH, "utf8"),
  readFile(NGINX_PATH, "utf8"),
]);

const anchorMatch = compose.match(/^x-json-file-logging: &json-file-logging\n((?:  .*\n)+)/mu);
assert.ok(anchorMatch, "compose must define the x-json-file-logging anchor");
const anchorBody = anchorMatch[1];
assert.match(anchorBody, /^  driver: json-file$/mu, "logging driver must be json-file");
assert.match(anchorBody, /^    max-size: "10m"$/mu, "every json-file log must set max-size");
assert.match(anchorBody, /^    max-file: "3"$/mu, "every json-file log must set max-file");

const servicesStart = compose.indexOf("\nservices:\n");
const servicesEnd = compose.indexOf("\nnetworks:\n");
assert.ok(servicesStart >= 0 && servicesEnd > servicesStart, "compose must have services and networks sections");
const servicesSection = compose.slice(servicesStart, servicesEnd);

// Each service starts with a two-space indented "name:" line inside the services section.
const serviceBlocks = servicesSection
  .split(/^(?=  [a-z][a-z0-9-]*:\n)/mu)
  .filter((block) => /^  [a-z][a-z0-9-]*:\n/u.test(block));
assert.ok(serviceBlocks.length >= 10, `expected at least 10 services, found ${serviceBlocks.length}`);

for (const block of serviceBlocks) {
  const name = block.match(/^  ([a-z][a-z0-9-]*):\n/u)[1];
  assert.match(
    block,
    /^    logging: \*json-file-logging$/mu,
    `service ${name} must use the json-file logging anchor`,
  );
  assert.doesNotMatch(block, /^    logging:(?! \*json-file-logging$)/mu, `service ${name} must not override logging`);
}

assert.match(nginx, /^    access_log off;$/mu, "nginx must not write access logs to stdout");
assert.doesNotMatch(nginx, /access_log \/dev\/stdout/u, "nginx access log must not reach stdout");
assert.match(
  nginx,
  /^    error_log \/dev\/stderr crit;$/mu,
  "nginx error log must go to stderr only at crit level",
);
assert.doesNotMatch(nginx, /error_log \/dev\/stderr warn/u, "nginx must not log warn-level client errors");

process.stdout.write(
  `Development Seguro log policy passed for ${serviceBlocks.length} Compose services and nginx.\n`,
);
