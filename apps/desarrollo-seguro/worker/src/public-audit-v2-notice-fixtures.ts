import type { PublicAuditV2NoticeNode, PublicAuditV2NoticeSnapshot } from "./public-audit-v2-notice-snapshot.js";

/** Fixtures sintéticos del detector negativo de aviso. No contienen datos reales de sitios. */

export function clearPage(): PublicAuditV2NoticeSnapshot {
  return {
    truncation: null,
    tcfApiPresent: false,
    scopes: [{ kind: "document", nodes: [{ tag: "main", children: [{ tag: "p", labelText: "Contenido" }] }] }],
  };
}

export function bannerWithRejectControl(): PublicAuditV2NoticeSnapshot {
  return {
    ...clearPage(),
    scopes: [
      {
        kind: "document",
        nodes: [
          {
            tag: "div",
            role: "dialog",
            classes: ["notice"],
            children: [
              { tag: "button", labelText: "Rechazar todo" },
              { tag: "button", labelText: "Aceptar" },
            ],
          },
        ],
      },
    ],
  };
}

export function acceptOnlyBanner(): PublicAuditV2NoticeSnapshot {
  return {
    ...clearPage(),
    scopes: [
      {
        kind: "document",
        nodes: [{ tag: "div", classes: ["cookie-bar"], children: [{ tag: "button", labelText: "Aceptar" }] }],
      },
    ],
  };
}

export function noticeInIframe(cmpDomId: string | null): PublicAuditV2NoticeSnapshot {
  const frameNodes: PublicAuditV2NoticeNode[] =
    cmpDomId === null
      ? [{ tag: "div", role: "dialog", children: [{ tag: "button", labelText: "Rechazar" }] }]
      : [{ tag: "button", id: cmpDomId, labelText: "Rechazar" }];
  return {
    ...clearPage(),
    scopes: [clearPage().scopes[0], { kind: "frame", nodes: frameNodes }],
  };
}

export function noticeInOpenShadowRoot(): PublicAuditV2NoticeSnapshot {
  return {
    ...clearPage(),
    scopes: [
      {
        kind: "document",
        nodes: [
          {
            tag: "div",
            id: "host",
            shadowRoot: [{ tag: "section", classes: ["cookie-consent"], children: [{ tag: "button", labelText: "Configurar" }] }],
          },
        ],
      },
    ],
  };
}

export function knownCmpBanner(cmpDomId: string): PublicAuditV2NoticeSnapshot {
  return {
    ...clearPage(),
    scopes: [{ kind: "document", nodes: [{ tag: "button", id: cmpDomId, labelText: "Rechazar todo" }] }],
  };
}

export function unknownCmpWithSignals(): PublicAuditV2NoticeSnapshot {
  return { ...clearPage(), tcfApiPresent: true };
}

export function truncatedClearPage(truncation: NonNullable<PublicAuditV2NoticeSnapshot["truncation"]>): PublicAuditV2NoticeSnapshot {
  return { ...clearPage(), truncation };
}

export function clearPageWithInaccessibleFrame(): PublicAuditV2NoticeSnapshot {
  return { ...clearPage(), scopes: [...clearPage().scopes, { kind: "frame_inaccessible" }] };
}

export function multipleRejectControls(): PublicAuditV2NoticeSnapshot {
  return {
    ...clearPage(),
    scopes: [
      {
        kind: "document",
        nodes: [
          {
            tag: "div",
            role: "dialog",
            children: [
              { tag: "button", labelText: "Rechazar" },
              { tag: "button", labelText: "Rechazar todo" },
            ],
          },
        ],
      },
    ],
  };
}
