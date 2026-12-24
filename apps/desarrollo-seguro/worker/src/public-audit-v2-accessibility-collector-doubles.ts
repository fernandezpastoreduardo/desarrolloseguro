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
  /** Peticiones GET que la página hace durante la navegación. */
  readonly requests?: number;
  /** Bytes que notifica `Network.dataReceived` durante la navegación. */
  readonly receivedBytes?: number;
};

type Listener = (params: unknown) => void;
type FakeRoute = {
  request(): { url(): string; method(): string };
  fallback(): Promise<void>;
  abort(): Promise<void>;
};
type RouteHandler = (route: FakeRoute) => Promise<void>;

function pick<T>(items: readonly T[], index: number): T {
  const item = items[Math.min(index, items.length - 1)];
  if (item === undefined) throw new Error("fake_script_empty");
  return item;
}

function fakeRoute(url: string): FakeRoute {
  return {
    request: () => ({ url: () => url, method: () => "GET" }),
    fallback: async () => undefined,
    abort: async () => undefined,
  };
}

function fakeContext(script: FakeLoadScriptV1) {
  let routeHandler: RouteHandler | undefined;
  let snapshotIndex = 0;
  let queryIndex = 0;
  const listeners = new Map<string, Listener[]>();
  const emit = (event: string, params: unknown) => {
    for (const listener of listeners.get(event) ?? []) listener(params);
  };
  const cdp = {
    on: (event: string, listener: Listener) => {
      listeners.set(event, [...(listeners.get(event) ?? []), listener]);
    },
    send: async (method: string, params?: { nodeId?: number }) => {
      switch (method) {
        case "DOM.getDocument":
          return { root: { nodeId: 1 } };
        case "DOM.querySelectorAll": {
          const nodeIds = pick(script.queryNodeIds, queryIndex);
          queryIndex += 1;
          return { nodeIds: [...nodeIds] };
        }
        case "DOM.describeNode":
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
        await routeHandler?.(fakeRoute(`https://example.org/asset-${index}.js`));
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
  };
  return {
    newPage: async () => page,
    newCDPSession: async () => cdp,
    route: async (_pattern: string, handler: RouteHandler) => {
      routeHandler = handler;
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
