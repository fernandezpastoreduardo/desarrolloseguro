import type { Browser } from "playwright";

/**
 * Dobles del colector de accesibilidad para pruebas de módulo, sin Chromium (ACC1, H3 y H5). Cada contexto nuevo usa el
 * guion siguiente de `scripts` (el último se repite). El guion describe lo que la página devuelve en cada lectura y las
 * peticiones o bytes que la navegación produce. Solo son objetos en memoria; no abren red.
 */

export type FakeElementV1 = { tag: string; attributes?: Record<string, string>; hidden?: boolean };

export type FakeLoadScriptV1 = {
  /** Lo que devuelve cada lectura de la página (`page.evaluate`), en orden. */
  readonly snapshots: readonly (readonly FakeElementV1[])[];
  /** Lo que devuelve cada `DOM.querySelectorAll`, en orden. */
  readonly queryNodeIds: readonly (readonly number[])[];
  /** Cuántas veces `DOM.describeNode` falla porque el nodo ya no existe. */
  readonly goneNodes?: number;
  /** Peticiones GET que la página hace durante la navegación. */
  readonly requests?: number;
  /** Bytes que notifica `Network.dataReceived` durante la navegación. */
  readonly receivedBytes?: number;
  /** El evento `load` no llega dentro del plazo. */
  readonly loadTimesOut?: boolean;
  /** Tipos de recurso que la página pide durante la navegación y destino de cada uno. */
  readonly resources?: readonly string[];
  readonly onResource?: (outcome: string) => void;
  /** Observa las órdenes CDP. */
  readonly onSend?: (method: string) => void;
};

type Listener = (params: unknown) => void;
type FakeRoute = {
  request(): { url(): string; method(): string; resourceType(): string };
  fallback(): Promise<void>;
  abort(): Promise<void>;
  fulfill(response: unknown): Promise<void>;
};
type RouteHandler = (route: FakeRoute) => Promise<void>;

function pick<T>(items: readonly T[], index: number): T {
  const item = items[Math.min(index, items.length - 1)];
  if (item === undefined) throw new Error("fake_script_empty");
  return item;
}

/** Como Playwright: el último manejador registrado va primero y `fallback` pasa al anterior. */
async function dispatch(handlers: readonly RouteHandler[], resourceType: string): Promise<string> {
  let outcome = "continued";
  for (const handler of [...handlers].reverse()) {
    let next = false;
    await handler({
      request: () => ({ url: () => `https://example.org/asset.${resourceType}`, method: () => "GET", resourceType: () => resourceType }),
      fallback: async () => { next = true; },
      abort: async () => { outcome = "aborted"; },
      fulfill: async () => { outcome = "fulfilled"; },
    });
    if (!next) break;
  }
  return outcome;
}

function fakeContext(script: FakeLoadScriptV1) {
  const routeHandlers: RouteHandler[] = [];
  let snapshotIndex = 0;
  let queryIndex = 0;
  let goneNodes = script.goneNodes ?? 0;
  const listeners = new Map<string, Listener[]>();
  const emit = (event: string, params: unknown) => {
    for (const listener of listeners.get(event) ?? []) listener(params);
  };
  const cdp = {
    on: (event: string, listener: Listener) => {
      listeners.set(event, [...(listeners.get(event) ?? []), listener]);
    },
    send: async (method: string, params?: { nodeId?: number }) => {
      script.onSend?.(method);
      switch (method) {
        case "DOM.getDocument":
          return { root: { nodeId: 1 } };
        case "DOM.querySelectorAll": {
          const nodeIds = pick(script.queryNodeIds, queryIndex);
          queryIndex += 1;
          return { nodeIds: [...nodeIds] };
        }
        case "DOM.describeNode":
          if (goneNodes > 0) {
            goneNodes -= 1;
            throw new Error("Protocol error (DOM.describeNode): Could not find node with given id");
          }
          return { node: { nodeName: "A", backendNodeId: (params?.nodeId ?? 0) + 1000 } };
        case "Accessibility.getFullAXTree":
          return { nodes: [] };
        default:
          return {};
      }
    },
  };
  const page = {
    goto: async () => {
      for (let index = 0; index < (script.requests ?? 0); index += 1) {
        await dispatch(routeHandlers, "script");
      }
      for (const resourceType of script.resources ?? []) {
        script.onResource?.(`${resourceType}:${await dispatch(routeHandlers, resourceType)}`);
      }
      if (script.receivedBytes !== undefined) emit("Network.dataReceived", { encodedDataLength: script.receivedBytes });
      return { status: () => 200 };
    },
    evaluate: async () => {
      const elements = pick(script.snapshots, snapshotIndex);
      snapshotIndex += 1;
      return {
        htmlLang: "es",
        title: "Título",
        elements: elements.map((element) => ({ tag: element.tag, hidden: element.hidden ?? false, attributes: element.attributes ?? {} })),
      };
    },
    url: () => "https://example.org/",
    waitForFunction: async () => undefined,
    waitForLoadState: async () => {
      if (script.loadTimesOut === true) throw new Error("load_timeout");
    },
  };
  return {
    newPage: async () => page,
    newCDPSession: async () => cdp,
    route: async (_pattern: string, handler: RouteHandler) => {
      routeHandlers.push(handler);
    },
    routeWebSocket: async () => undefined,
    close: async () => undefined,
  };
}

export function fakeBrowser(scripts: readonly FakeLoadScriptV1[]): Browser {
  let contextIndex = 0;
  const browser = {
    version: () => "fake-1",
    newContext: async () => {
      const context = fakeContext(pick(scripts, contextIndex));
      contextIndex += 1;
      return context;
    },
  };
  return browser as unknown as Browser;
}
