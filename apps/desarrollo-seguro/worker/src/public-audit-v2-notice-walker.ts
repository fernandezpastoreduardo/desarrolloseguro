import { findCmpIdsByDomId } from "./public-audit-v2-cmp-signature-catalog.js";
import {
  NOTICE_ACCEPT_LABELS,
  NOTICE_CONSENT_ATTRIBUTE_PATTERN,
  NOTICE_CONTROL_ROLES,
  NOTICE_CONTROL_TAGS,
  NOTICE_DIALOG_ROLES,
  NOTICE_GENERIC_CONTAINER_TAGS,
  NOTICE_REJECT_LABELS,
  NOTICE_SETTINGS_LABELS,
  normalizeNoticeLabel,
} from "./public-audit-v2-notice-vocabulary.js";
import type { PublicAuditV2NoticeNode, PublicAuditV2NoticeSnapshot } from "./public-audit-v2-notice-snapshot.js";

/** Orden por unidades de código UTF-16, el mismo que usa `.sort()` sin comparador para cadenas. */
const compareByCodeUnit = (a: string, b: string): number => Number(a > b) - Number(a < b);

/** Señales observadas en todo el snapshot. Sin textos: solo indicadores, identificadores del catálogo y recuentos. */
export type PublicAuditV2NoticeSignals = {
  scopesWalked: number;
  nodesWalked: number;
  inaccessibleFrames: number;
  recognizedCmpIds: readonly string[];
  tcfApiPresent: boolean;
  genericNoticeSignal: boolean;
  acceptControl: boolean;
  settingsControl: boolean;
  rejectControl: boolean;
  multipleRejectControls: boolean;
};

type Accumulator = {
  scopesWalked: number;
  nodesWalked: number;
  inaccessibleFrames: number;
  cmpIds: Set<string>;
  genericNoticeSignal: boolean;
  acceptControl: boolean;
  settingsControl: boolean;
  rejectLabels: Set<string>;
};

/** Recorre todos los ámbitos del snapshot (documento, iframes accesibles, shadow DOM abierto) y reúne las señales. */
export function collectNoticeSignals(snapshot: PublicAuditV2NoticeSnapshot): PublicAuditV2NoticeSignals {
  const documentScopes = snapshot.scopes.filter((scope) => scope.kind === "document").length;
  if (documentScopes !== 1) {
    throw new Error("notice_snapshot_document_scope_invalid");
  }
  const acc: Accumulator = {
    scopesWalked: 0,
    nodesWalked: 0,
    inaccessibleFrames: 0,
    cmpIds: new Set<string>(),
    genericNoticeSignal: false,
    acceptControl: false,
    settingsControl: false,
    rejectLabels: new Set<string>(),
  };
  for (const scope of snapshot.scopes) {
    if (scope.kind === "frame_inaccessible") {
      acc.inaccessibleFrames += 1;
      continue;
    }
    acc.scopesWalked += 1;
    walkNodes(scope.nodes, acc);
  }
  return {
    scopesWalked: acc.scopesWalked,
    nodesWalked: acc.nodesWalked,
    inaccessibleFrames: acc.inaccessibleFrames,
    recognizedCmpIds: [...acc.cmpIds].sort(compareByCodeUnit),
    tcfApiPresent: snapshot.tcfApiPresent,
    genericNoticeSignal: acc.genericNoticeSignal,
    acceptControl: acc.acceptControl,
    settingsControl: acc.settingsControl,
    rejectControl: acc.rejectLabels.size > 0,
    multipleRejectControls: acc.rejectLabels.size > 1,
  };
}

function walkNodes(nodes: readonly PublicAuditV2NoticeNode[], acc: Accumulator): void {
  for (const node of nodes) {
    acc.nodesWalked += 1;
    observeNode(node, acc);
    walkNodes(node.children ?? [], acc);
    walkNodes(node.shadowRoot ?? [], acc);
  }
}

function observeNode(node: PublicAuditV2NoticeNode, acc: Accumulator): void {
  const tag = node.tag.toLowerCase();
  const role = node.role?.toLowerCase() ?? "";

  if (node.id !== undefined) {
    for (const cmpId of findCmpIdsByDomId(node.id)) acc.cmpIds.add(cmpId);
  }

  if (isGenericNoticeContainer(node, tag, role)) {
    acc.genericNoticeSignal = true;
  }

  const isControl = NOTICE_CONTROL_TAGS.has(tag) || NOTICE_CONTROL_ROLES.has(role);
  if (isControl && node.labelText !== undefined) {
    const label = normalizeNoticeLabel(node.labelText);
    if (NOTICE_ACCEPT_LABELS.has(label)) acc.acceptControl = true;
    if (NOTICE_SETTINGS_LABELS.has(label)) acc.settingsControl = true;
    if (NOTICE_REJECT_LABELS.has(label)) acc.rejectLabels.add(label);
  }
}

function isGenericNoticeContainer(node: PublicAuditV2NoticeNode, tag: string, role: string): boolean {
  if (NOTICE_DIALOG_ROLES.has(role) || node.ariaModal === true) return true;
  if (!NOTICE_GENERIC_CONTAINER_TAGS.has(tag)) return false;
  const attributes = [node.id ?? "", ...(node.classes ?? [])].join(" ");
  return NOTICE_CONSENT_ATTRIBUTE_PATTERN.test(attributes);
}
