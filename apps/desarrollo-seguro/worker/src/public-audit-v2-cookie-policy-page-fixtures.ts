/**
 * Dobles de prueba para la lectura de la política de cookies (CP2): red simulada y reloj falso.
 * No abren conexiones. Cada puerto registra sus llamadas para que las pruebas verifiquen el número de peticiones.
 */
import type {
  PolicyBrowserPort,
  PolicyBrowserRender,
  PolicyHttpPort,
  PolicyHttpResponse,
  PolicyPortOptions,
  PolicyTimers,
} from "./public-audit-v2-cookie-policy-page-port.js";

/** Petición registrada; `signal` permite comprobar después si se canceló. */
export type RecordedHttpCall = { readonly url: string; readonly signal: AbortSignal };

export type ScriptedHttpPort = PolicyHttpPort & { readonly calls: RecordedHttpCall[] };

/**
 * Puerto HTTP que devuelve las respuestas en orden. Pedir más respuestas de las previstas es un error de la prueba.
 * Una respuesta puede ser una función para simular que el reloj avanza antes de contestar.
 */
export function scriptedHttpPort(
  steps: readonly (PolicyHttpResponse | ((options: PolicyPortOptions) => PolicyHttpResponse))[],
): ScriptedHttpPort {
  const calls: RecordedHttpCall[] = [];
  let index = 0;
  return {
    calls,
    get: async (url, options) => {
      calls.push({ url: url.href, signal: options.signal });
      const step = steps[index];
      index += 1;
      if (step === undefined) throw new Error(`Petición HTTP no prevista: ${url.href}`);
      return typeof step === "function" ? step(options) : step;
    },
  };
}

/** Puerto HTTP que no responde nunca; solo termina por el plazo de la lectura. */
export function hangingHttpPort(): ScriptedHttpPort {
  const calls: RecordedHttpCall[] = [];
  return {
    calls,
    get: (url, options) => {
      calls.push({ url: url.href, signal: options.signal });
      return new Promise<PolicyHttpResponse>(() => undefined);
    },
  };
}

export function okResponse(body: string, contentType = "text/html; charset=utf-8"): PolicyHttpResponse {
  return { kind: "response", status: 200, contentType, location: undefined, body, exceededLimit: false };
}

export function statusResponse(status: number, location?: string): PolicyHttpResponse {
  return { kind: "response", status, contentType: "text/html", location, body: "", exceededLimit: false };
}

export function redirectResponse(location: string, status = 301): PolicyHttpResponse {
  return statusResponse(status, location);
}

export const failedResponse: PolicyHttpResponse = { kind: "failed" };

export type ScriptedBrowserPort = PolicyBrowserPort & { readonly calls: string[] };

/** Puerto de navegador simulado; sin resultado previsto falla, para que una llamada inesperada se note. */
export function scriptedBrowserPort(render: PolicyBrowserRender): ScriptedBrowserPort {
  const calls: string[] = [];
  return {
    calls,
    render: async (url) => {
      calls.push(url.href);
      return render;
    },
  };
}

/** Reloj falso: los temporizadores solo se disparan al avanzar el tiempo simulado. */
export class FakeTimers implements PolicyTimers {
  private now = 0;
  private nextId = 1;
  private readonly tasks = new Map<number, { readonly dueAt: number; readonly callback: () => void }>();

  setTimeout(callback: () => void, ms: number): number {
    const id = this.nextId;
    this.nextId += 1;
    this.tasks.set(id, { dueAt: this.now + ms, callback });
    return id;
  }

  clearTimeout(handle: unknown): void {
    this.tasks.delete(handle as number);
  }

  advance(ms: number): void {
    this.now += ms;
    for (const [id, task] of [...this.tasks.entries()]) {
      if (task.dueAt <= this.now) {
        this.tasks.delete(id);
        task.callback();
      }
    }
  }

  get pendingCount(): number {
    return this.tasks.size;
  }
}

export const USABLE_HTML_WITH_TABLE = `<!doctype html><html><body>
<table><tr><th>Nombre</th><th>Categoría</th></tr><tr><td>_ga</td><td>Analítica</td></tr></table>
</body></html>`;

/** Texto visible de más de 200 caracteres, sin tablas. */
export const USABLE_HTML_TEXT = `<!doctype html><html><body><p>${"Esta política describe las cookies del sitio y su finalidad. ".repeat(6)}</p></body></html>`;

/** Cáscara sin contenido visible: necesita ejecución de scripts. */
export const SHELL_HTML = `<!doctype html><html><body><div id="root"></div><script>${"x".repeat(400)}</script></body></html>`;
