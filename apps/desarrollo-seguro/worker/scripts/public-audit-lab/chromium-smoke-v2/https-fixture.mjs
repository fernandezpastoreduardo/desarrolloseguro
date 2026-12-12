import https from "node:https";
import { Buffer } from "node:buffer";

const ROUTES = Object.freeze([
  { method: "GET", path: "/redirect", status: 302, location: "/final" },
  { method: "GET", path: "/final", status: 200, body: "public-audit-lab-v2-final" },
]);

export function createChromiumSmokeFixture({ hostname, certificatePath, privateKeyPath }) {
  if (typeof hostname !== "string" || !/^scan-[0-9a-f-]+\.example\.net$/u.test(hostname)) throw new TypeError("hostname must be a synthetic LAB host");
  if (certificatePath !== "/run/public-audit-lab/leaf.pem" || privateKeyPath !== "/run/public-audit-lab/leaf.key") throw new TypeError("fixture certificates must use the read-only LAB mount");
  return {
    hostname,
    listenHost: "0.0.0.0",
    port: 8443,
    certificatePath,
    privateKeyPath,
    routes: ROUTES.map((route) => ({ ...route })),
    tls: { rejectUnauthorized: true, minVersion: "TLSv1.2" },
    unknownRouteStatus: 404,
  };
}

export function createChromiumSmokeHttpsServer(fixture, { readFile = (path) => import("node:fs/promises").then(({ readFile: read }) => read(path)) } = {}) {
  return Promise.all([readFile(fixture.certificatePath), readFile(fixture.privateKeyPath)]).then(([cert, key]) => https.createServer({ cert, key, minVersion: fixture.tls.minVersion }, (request, response) => {
    const route = fixture.routes.find(({ method, path }) => request.method === method && request.url === path);
    if (!route) {
      response.writeHead(fixture.unknownRouteStatus, { "content-length": "0", "cache-control": "no-store" });
      response.end();
      return;
    }
    if (route.status === 302) {
      response.writeHead(route.status, { location: route.location, "content-length": "0", "cache-control": "no-store" });
      response.end();
      return;
    }
    response.writeHead(route.status, { "content-type": "text/plain; charset=utf-8", "content-length": Buffer.byteLength(route.body), "cache-control": "no-store" });
    response.end(route.body);
  }));
}
