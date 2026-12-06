/** A workspace receipt says what happened; detailed evidence still belongs to the exact phone-run route. */
import { parseRoute, routeHref } from "../core/router.js";
import { taskStatusTone, type CcResult, type RunStatus } from "../services/command.js";
import type { GatewayClient } from "../services/gateway.js";
import { chip, emptyState } from "../ui/components.js";
import { el, link, setChildren } from "../ui/dom.js";
import { relativeTime } from "../ui/format.js";
import { icon } from "../ui/icons.js";

type Filter = "all" | "failed" | "succeeded";
type ReceiptPreference = { filter: Filter; expanded: Set<string> };
const preferences = new WeakMap<GatewayClient, ReceiptPreference>();
const FILTERS: ReadonlyArray<{ id: Filter; label: string }> = [
  { id: "all", label: "All" }, { id: "failed", label: "Failed" }, { id: "succeeded", label: "Done" },
];
const STATUS: Record<RunStatus, string> = { running: "Running", succeeded: "Done", failed: "Failed", cancelled: "Cancelled" };

export function receiptEvidenceHref(result: CcResult): string | null {
  const { evidenceRunId: traceId, deviceId } = result;
  if (!traceId || !deviceId || traceId === result.id || traceId === result.missionId) return null;
  const href = routeHref({ name: "run", runId: traceId, deviceId });
  const route = parseRoute(href);
  return route.name === "run" && route.runId === traceId && route.deviceId === deviceId ? href : null;
}

export function receiptCostLabel(result: CcResult): string {
  const value = result.recordedCostUsd;
  if (result.status === "running" && (value == null || value === 0)) return "Cost still measuring";
  if (value == null || !Number.isFinite(value) || value < 0) return "Cost not recorded";
  const amount = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 3 }).format(value);
  return result.status === "running" ? `${amount} so far` : amount;
}

export interface WorkspaceResults {
  element: HTMLElement;
  update(results: CcResult[]): void;
}

export function createWorkspaceResults(client: GatewayClient, deviceName: (id: string) => string): WorkspaceResults {
  let pref = preferences.get(client);
  if (!pref) { pref = { filter: "all", expanded: new Set<string>() }; preferences.set(client, pref); }
  const state = pref;
  const element = el("section", "v6-receipts");
  element.setAttribute("aria-label", "Task results");
  const toolbar = el("header", "v6-receipts-toolbar");
  const count = el("span", "v6-receipts-count");
  count.setAttribute("role", "status");
  const list = el("div", "v6-receipts-list");
  let rows: CcResult[] = [];
  let previous = "";
  const filters = el("div", "segmented");
  filters.setAttribute("role", "group");
  filters.setAttribute("aria-label", "Filter task results");
  const controls = new Map<Filter, HTMLButtonElement>();
  for (const { id, label } of FILTERS) {
    const control = el("button", "segment", label);
    control.type = "button";
    control.setAttribute("data-mgr-filter", id);
    control.addEventListener("click", () => { state.filter = id; render(); });
    filters.append(control);
    controls.set(id, control);
  }
  toolbar.append(filters, count);
  element.append(toolbar, list);

  function render(): void {
    const active = document.activeElement as HTMLElement | null;
    const focusKey = active && list.contains?.(active) ? active.dataset.receiptFocus : undefined;
    const visible = rows.filter((r) => state.filter === "all" || r.status === state.filter);
    const labels = visible.map((r) => r.deviceId ? deviceName(r.deviceId) : "Phone not recorded");
    const snapshot = JSON.stringify([state.filter, rows.length, visible, labels]);
    if (snapshot === previous) return;
    previous = snapshot;
    for (const [id, control] of controls) {
      control.classList.toggle("active", id === state.filter);
      control.setAttribute("aria-pressed", String(id === state.filter));
    }
    count.textContent = `${visible.length} ${visible.length === 1 ? "receipt" : "receipts"}`;
    toolbar.hidden = rows.length === 0;
    if (!rows.length) {
      setChildren(list, emptyState({ icon: "runs", title: "No results yet", body: "Results appear here when a phone starts work." }));
      return;
    }
    if (!visible.length) {
      setChildren(list, emptyState({ icon: "runs", title: state.filter === "failed" ? "No failed results" : "No completed results", body: "Switch to All to see other results." }));
    } else {
      setChildren(list, ...visible.map((row, i) => resultReceipt(row, labels[i], state.expanded)));
    }
    if (focusKey) {
      const next = Array.from(list.querySelectorAll<HTMLElement>("[data-receipt-focus]")).find((item) => item.dataset.receiptFocus === focusKey);
      if (next) next.focus?.({ preventScroll: true });
      else controls.get(state.filter)?.focus?.({ preventScroll: true });
    }
  }

  return { element, update(results) { rows = results; render(); } };
}

function resultReceipt(r: CcResult, phone: string, expanded: Set<string>): HTMLElement {
  const row = el("article", "v6-receipt");
  const id = `${r.deviceId}:${r.id}`;
  row.setAttribute("data-mgr-target", `task:${r.taskId}`);
  const head = el("header", "v6-receipt-head");
  const fact = el("div", "v6-receipt-context");
  const phoneIcon = icon("phone");
  phoneIcon.setAttribute("aria-hidden", "true");
  fact.append(phoneIcon, el("span", undefined, phone));
  if (r.startedAt > 0) {
    const started = el("time", undefined, relativeTime(r.startedAt));
    const date = new Date(r.startedAt);
    if (!Number.isNaN(date.valueOf())) started.dateTime = date.toISOString();
    fact.append(started);
  }
  head.append(chip(STATUS[r.status], taskStatusTone(r.status)), fact);
  const title = el("h2", "v6-receipt-title", r.title || "Untitled task");
  const summary = el("p", "v6-receipt-summary", r.summary || r.cause || (r.status === "running" ? "No result yet." : "No summary recorded."));
  row.append(head, title, summary);
  if (r.cause && r.summary && r.cause !== r.summary) row.append(el("p", "v6-receipt-cause", r.cause));
  const actions = el("div", "v6-receipt-actions");
  const href = receiptEvidenceHref(r);
  if (href) {
    const open = link("Open run evidence", href, "v6-receipt-evidence");
    open.setAttribute("aria-label", `Open run evidence for ${r.title || "this task"} on ${phone}`);
    open.dataset.receiptFocus = `${id}:evidence`;
    open.append(icon("chevron"));
    actions.append(open);
  } else {
    actions.append(el("span", "v6-receipt-unlinked", "No run evidence link"));
  }
  const cost = receiptCostLabel(r);
  actions.append(el("span", "v6-receipt-cost", cost.startsWith("$") ? `Reported cost ${cost}` : cost));
  row.append(actions);
  const details = el("details", "v6-receipt-details");
  const disclosure = el("summary", "v3-disclosure-label", "Run details");
  disclosure.dataset.receiptFocus = `${id}:details`;
  details.open = expanded.has(id);
  details.addEventListener("toggle", () => { if (details.open) expanded.add(id); else expanded.delete(id); });
  const duration = r.endedAt != null && r.startedAt > 0 && r.endedAt >= r.startedAt
    ? `${Math.round((r.endedAt - r.startedAt) / 1000)} s elapsed`
    : r.status === "running" ? "Still measuring" : "Elapsed time not recorded";
  details.append(disclosure, el("p", "muted", `${r.turns} ${r.turns === 1 ? "turn" : "turns"} · ${duration}`));
  row.append(details);
  return row;
}
