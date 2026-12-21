// Petición anticipada de datos (UI-19). Se carga como script clásico antes del paquete de la
// aplicación y, solo en las vistas V2 de informe (?audit-report=) y progreso (?audit-job=),
// lanza la misma petición GET de lectura que haría la aplicación, sin esperar a que cargue y se
// ejecute el JS. Mismo origen, sin cookies (credentials: omit), sin almacenamiento del navegador.
// La aplicación consume la respuesta una sola vez (src/early-data); si la ruta no coincide o la
// petición falla, hace su petición normal. Contrato y límites: agentic-guidelines/desarrollo-seguro/lighthouse-laboratory.md.
(function () {
  var API_ROOT = "/api/desarrollo-seguro/v1/public-audit-v2";
  var GLOBAL_KEY = "__dsEarlyData";
  var UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
  var HOSTNAME = /^[a-z0-9](?:[a-z0-9.-]{0,251}[a-z0-9])?$/;

  function earlyPath(pathname, search) {
    var route = pathname.toLowerCase();
    if (route !== "/app/v2" && route.indexOf("/app/v2/") !== 0) return null;
    var params = new URLSearchParams(search);
    var reportId = params.get("audit-report");
    var jobId = params.get("audit-job");
    var host = params.get("audit-host");
    if (reportId !== null) {
      reportId = reportId.toLowerCase();
      return UUID.test(reportId) ? API_ROOT + "/reports/" + encodeURIComponent(reportId) : null;
    }
    if (jobId === null || host === null) return null;
    jobId = jobId.toLowerCase();
    host = host.toLowerCase();
    return UUID.test(jobId) && HOSTNAME.test(host)
      ? API_ROOT + "/domains/" + encodeURIComponent(host) + "/jobs/" + encodeURIComponent(jobId)
      : null;
  }

  var path = earlyPath(window.location.pathname, window.location.search);
  if (path === null) return;
  var response = window.fetch(path, {
    method: "GET",
    headers: { Accept: "application/json" },
    credentials: "omit",
    cache: "no-store",
  });
  // Evita un rechazo sin tratar si la aplicación no llega a consumirla; quien la consume la espera por su cuenta.
  response.catch(function () {});
  window[GLOBAL_KEY] = { path: path, response: response };
})();
