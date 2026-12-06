/** Runs: every Cyclone run on this phone, newest first, with how it ended and why. */
import type { GlassContext } from "../app.js";
import { routeHref } from "../core/router.js";
import { GatewayError } from "../services/gateway.js";
import { appName, causeLabel, causeTone, formatDuration, groupByGoal, listRuns, runsCsv, statusLabel, statusTone, type GoalGroup, type RunFilter, type RunSummary } from "../services/runs.js";
import { el, setChildren } from "../ui/dom.js";
import { actionButton, chip, emptyState, errorState, loadingState, pageHeader, searchInput, segmented } from "../ui/components.js";
import { icon } from "../ui/icons.js";
import { relativeTime } from "../ui/format.js";
import { deviceGate } from "./deviceGate.js";
import type { GlassPage } from "./page.js";

const FILTERS: Array<{ id: RunFilter; label: string }> = [
  { id: "all", label: "All" },
  { id: "failed", label: "Failed" },
  { id: "completed", label: "Finished" },
  { id: "stopped", label: "Stopped or waiting" },
];

type RunsView = "runs" | "goals";
type RunPanel = "owner" | "running" | "waiting" | "history";
interface RunsReturn {
  filter: RunFilter;
  query: string;
  cause: string;
  app: string;
  view: RunsView;
  moreOpen: boolean;
  runId: string;
  y: number;
}

// Session-memory only: search can contain personal details. Never encode it into a URL or persist it.
let pendingReturn: (RunsReturn & { deviceId: string }) | null = null;

function runPanel(run: RunSummary): RunPanel {
  // Finished records can retain an old approval clause. Only current, explicitly waiting runs
  // with a recognized owner prerequisite belong in the owner lane.
  if (run.status === "suspended") {
    return run.cause?.kind === "gate" || run.cause?.kind === "needs-secret"
      || run.clauses.some((clause) => clause.status === "needs-approval") ? "owner" : "waiting";
  }
  return run.status === "running" ? "running" : "history";
}

const PANELS: Array<[RunPanel, string]> = [
  ["owner", "Needs you"], ["running", "Running"], ["waiting", "Waiting"], ["history", "History"],
];

export interface RunsPageDeps {
  saveFile?: (name: string, text: string, type: string) => void;
  setTimer?: (fn: () => void, ms: number) => unknown;
  clearTimer?: (handle: unknown) => void;
}

export function createRunsPage(ctx: GlassContext, deps: RunsPageDeps = {}): GlassPage {
  const element = el("div", "page page-runs v6-runs");
  const refresh = actionButton("Refresh", { icon: "refresh" });
  const exportCsv = actionButton("Export CSV", { icon: "download" });
  element.append(pageHeader("Runs", ctx.device?.name, [refresh]));
  let inView: RunSummary[] = [];
  exportCsv.disabled = true;
  exportCsv.addEventListener("click", () => {
    const save = deps.saveFile ?? saveText;
    save(`cyclone-runs-${new Date().toISOString().slice(0, 10)}.csv`, runsCsv(inView), "text/csv");
  });
  const gate = deviceGate(ctx);
  if (gate || !ctx.device) {
    element.append(gate ?? el("div"));
    return { element, destroy() {} };
  }
  const deviceId = ctx.device.id;
  const previous = pendingReturn?.deviceId === deviceId ? pendingReturn : null;
  pendingReturn = null;
  let restoration: RunsReturn | null = previous;
  let filter: RunFilter = previous?.filter ?? "all";
  let query = previous?.query ?? "";
  let causeFilter = previous?.cause ?? "";
  let appFilter = previous?.app ?? "";
  let runs: RunSummary[] | null = null;
  let view: RunsView = previous?.view ?? "runs";
  let controller: AbortController | null = null;

  const filters = segmented(FILTERS, filter, (id) => {
    filter = id;
    filters.set(filter);
    void load();
  });
  const toolbar = el("div", "toolbar run-workbench-toolbar v6-runs-toolbar");
  const search = searchInput("Search goals", (value) => {
    query = value;
    render();
  });
  const searchField = search.querySelector("input");
  if (searchField) searchField.value = query;
  const causeSelect = el("select", "picker-select runs-select");
  causeSelect.setAttribute("aria-label", "Why it ended");
  causeSelect.addEventListener("change", () => {
    causeFilter = causeSelect.value;
    render();
  });
  const appSelect = el("select", "picker-select runs-select");
  appSelect.setAttribute("aria-label", "App");
  appSelect.addEventListener("change", () => {
    appFilter = appSelect.value;
    render();
  });
  const views = segmented<RunsView>([
    { id: "runs", label: "Runs" }, { id: "goals", label: "Goals" },
  ], view, (id) => {
    view = id;
    views.set(view);
    render();
  });
  views.element.setAttribute("aria-label", "Group results");
  const openPhone = el("a", "home-more", "Open Phone");
  openPhone.href = routeHref({ name: "phone" });
  const narrowing = el("div", "run-workbench-filters");
  narrowing.append(causeSelect, appSelect);
  const more = el("details", "runs-more");
  more.open = previous?.moreOpen ?? false;
  const moreHeading = el("summary", "run-disclosure", "Filters & tools");
  const utility = el("div", "v6-runs-utility");
  utility.append(views.element, exportCsv, openPhone);
  more.append(moreHeading, filters.element, narrowing, utility);
  toolbar.append(search, more);

  const body = el("div", "runs-body");
  const count = el("p", "run-workbench-count");
  count.setAttribute("role", "status");
  const stale = el("p", "v6-runs-stale");
  stale.setAttribute("role", "status");
  stale.hidden = true;
  const history = el("section", "v3-run-history");
  history.setAttribute("aria-label", "Run library");
  history.append(toolbar, count, stale, body);
  element.append(history);

  function remember(link: HTMLAnchorElement, runId: string): void {
    link.addEventListener("click", (event) => {
      if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey
          || (typeof event.button === "number" && event.button !== 0)) return;
      pendingReturn = { deviceId, filter, query, cause: causeFilter, app: appFilter, view, moreOpen: more.open,
        runId, y: globalThis.window?.scrollY ?? 0 };
    });
  }

  function restoreFocus(runId: string | null, y?: number): void {
    const link = [...body.querySelectorAll<HTMLAnchorElement>("a[data-run-id]")].find((item) => item.dataset.runId === runId);
    (link ?? searchField)?.focus?.({ preventScroll: true });
    if (y !== undefined) globalThis.window?.scrollTo?.(0, y);
  }

  const render = (): void => {
    if (!runs) return;
    const focused = document.activeElement;
    const previousLink = focused?.getAttribute("data-run-id") ?? null;
    const q = query.trim().toLowerCase();
    fillOptions(causeSelect, "Any reason", [...new Set(runs.map((run) => run.cause?.kind).filter((k): k is string => !!k))].map((kind) => [kind, causeLabel(kind)]), causeFilter);
    fillOptions(appSelect, "Any app", [...new Set(runs.flatMap((run) => run.places.map((place) => place.placeId)))].map((id) => [id, appName(id)]), appFilter);
    appSelect.hidden = appSelect.children.length <= 1;
    const visible = runs.filter(
      (run) =>
        (!q || run.goal.toLowerCase().includes(q)) &&
        (!causeFilter || run.cause?.kind === causeFilter) &&
        (!appFilter || run.places.some((place) => place.placeId === appFilter)),
    );
    inView = visible;
    exportCsv.disabled = !visible.length;
    const countLabel = `${visible.length} of ${runs.length} loaded ${runs.length === 1 ? "run" : "runs"}`;
    if (count.textContent !== countLabel) count.textContent = countLabel;
    moreHeading.textContent = filter !== "all" || causeFilter || appFilter || view !== "runs" ? "Filters & tools · On" : "Filters & tools";
    if (!visible.length) {
      setChildren(body, emptyState({
        icon: "runs",
        title: runs.length ? "No runs match" : filter === "all" ? "No runs yet" : "No runs in this view",
        body: runs.length ? "Clear a filter or try another search." : "Ask Cyclone on the phone or from the Phone page.",
      }));
    } else if (view === "goals") {
      const table = goalTable(groupByGoal(visible), deviceId);
      for (const link of table.querySelectorAll<HTMLAnchorElement>("a[data-run-id]")) remember(link, link.dataset.runId!);
      setChildren(body, table);
    } else {
      const lanes = PANELS.flatMap(([id, label]) => {
        const members = visible.filter((run) => runPanel(run) === id).sort((a, b) => b.startedAt - a.startedAt);
        if (!members.length) return [];
        const section = el("section", `v6-runs-lane v6-runs-${id}`);
        section.setAttribute("aria-label", label);
        const title = el("h2", "v6-runs-lane-title", label);
        const laneCount = el("span", "v6-runs-lane-count", String(members.length));
        laneCount.setAttribute("aria-label", `${members.length} ${members.length === 1 ? "run" : "runs"}`);
        title.append(" ", laneCount);
        const table = el("div", "run-table");
        table.setAttribute("role", "list");
        table.setAttribute("aria-label", `${label} runs`);
        if (id === "history") {
          const head = el("div", "run-row run-row-head");
          head.setAttribute("aria-hidden", "true");
          head.append(el("span", undefined, "Goal"), el("span", undefined, "Status"), el("span", undefined, "Reason"), el("span", undefined, "Steps"), el("span", undefined, "Started"), el("span", undefined, "Took"), el("span"));
          table.append(head);
        }
        for (const run of members) {
          const item = el("div", "v4-global-run-item");
          item.setAttribute("role", "listitem");
          const link = runRow(run, deviceId, runPanel(run) === "owner");
          link.removeAttribute("role");
          remember(link, run.runId);
          item.append(link);
          table.append(item);
        }
        section.append(title, table);
        return [section];
      });
      setChildren(body, ...lanes);
    }
    const restore = restoration;
    if (restore) {
      restoration = null;
      restoreFocus(restore.runId, restore.y);
    } else if (previousLink) restoreFocus(previousLink);
  };

  const setTimer = deps.setTimer ?? ((fn: () => void, ms: number) => setTimeout(fn, ms));
  const clearTimer = deps.clearTimer ?? ((handle: unknown) => clearTimeout(handle as ReturnType<typeof setTimeout>));
  let timer: unknown = null;

  const clearReadView = (): void => {
    runs = null;
    inView = [];
    count.textContent = "";
    exportCsv.disabled = true;
  };

  const load = async (quiet = false): Promise<void> => {
    controller?.abort();
    const request = new AbortController();
    controller = request;
    if (timer !== null) clearTimer(timer);
    timer = null;
    if (!quiet) {
      clearReadView();
      stale.hidden = true;
      setChildren(body, loadingState("Loading runs…"));
    }
    try {
      const result = await listRuns(ctx.client, deviceId, filter, 100, request.signal);
      if (request.signal.aborted || controller !== request) return;
      runs = result;
      stale.hidden = true;
      render();
      if (runs.some((run) => run.status === "running")) timer = setTimer(() => void load(true), 5_000);
      else if (runs.some((run) => runPanel(run) === "owner")) timer = setTimer(() => void load(true), 15_000);
    } catch (error) {
      if (request.signal.aborted || controller !== request || (error as { name?: string })?.name === "AbortError") return;
      if (quiet && runs) {
        stale.textContent = "Couldn’t refresh. Showing the last loaded runs.";
        stale.hidden = false;
        timer = setTimer(() => void load(true), 15_000);
        return;
      }
      clearReadView();
      setChildren(body, runsError(error, () => void load()));
    }
  };

  refresh.addEventListener("click", () => void load());
  void load();
  return {
    element,
    destroy: () => {
      controller?.abort();
      if (timer !== null) clearTimer(timer);
    },
  };
}

/** Mapping passes are recorded as runs by the phone's mapper (model name `cyclone-mapper`). */
export const MAPPER = "cyclone-mapper";

export function runRow(run: RunSummary, deviceId?: string, ownerLane = false): HTMLAnchorElement {
  const row = el("a", `run-row status-${run.status}`);
  row.href = routeHref({ name: "run", runId: run.runId, deviceId });
  row.setAttribute("role", "listitem");
  row.dataset.runId = run.runId;
  row.setAttribute("data-mgr-target", `run:${run.runId}`);
  const goal = el("span", "run-goal");
  const sub = [
    run.places.length ? run.places.map((place) => appName(place.placeId)).join(" → ") : "",
    run.mapSteps ? `${run.mapSteps} ${run.mapSteps === 1 ? "step" : "steps"} from the map` : "",
    run.model === MAPPER ? "" : run.model,
  ].filter(Boolean).join(" · ");
  goal.append(el("span", "run-goal-text", run.goal), el("span", "run-sub", sub));
  if (run.model === MAPPER) goal.append(chip("Mapping pass", "accent"));
  if (run.expected) goal.append(chip("Expected", "neutral"));
  const result = el("span", "run-result");
  result.append(ownerLane ? chip(run.cause?.kind==="needs-secret" ? "Sign-in needed" : "Needs approval", "warning") : chip(statusLabel(run.status), statusTone(run.status)));
  const why = el("span", run.cause ? "run-why has-cause" : "run-why");
  if (run.cause) {
    if (!ownerLane) why.append(chip(causeLabel(run.cause.kind), causeTone(run.cause.kind)));
    why.title = run.cause.headline;
  } else if (!ownerLane) why.append(el("span", "muted", run.status === "completed" ? "Done" : "—"));
  const failures = run.metrics.toolFailures + run.metrics.verificationFailures;
  const steps = el("span", "run-steps", String(run.stepCount));
  if (failures) steps.append(el("span", "run-failures", ` · ${failures} failed`));
  const go = el("span", "col-go");
  go.append(icon("chevron"));
  row.append(goal, result, why, steps, el("span", "muted run-when", relativeTime(run.startedAt)), el("span", "muted run-duration", formatDuration(run.durationMs)), go);
  return row;
}

export function runsError(error: unknown, retry: () => void): HTMLElement {
  if (error instanceof GatewayError && (error.code === "PROTOCOL_MISMATCH" || error.code === "CAPABILITY_UNAVAILABLE")) {
    return emptyState({
      icon: "alert",
      tone: "warning",
      title: "Update Cyclone on the phone",
      body: "This phone's Cyclone does not share its runs yet. The run inspector needs Cyclone Mobile 5.0.0-alpha.8 or newer.",
    });
  }
  if (error instanceof GatewayError && error.code === "RUN_NOT_FOUND") {
    return emptyState({ icon: "search", title: "Run not found", body: "The phone no longer has this run." });
  }
  return errorState("Couldn't load runs", { message: error instanceof Error ? error.message : String(error) }, retry);
}

function fillOptions(select: HTMLSelectElement, anyLabel: string, options: Array<[string, string]>, selected: string): void {
  const any = el("option", undefined, anyLabel);
  any.value = "";
  const rows = [any, ...options.sort((a, b) => a[1].localeCompare(b[1])).map(([value, label]) => {
    const option = el("option", undefined, label);
    option.value = value;
    return option;
  })];
  rows.forEach((option) => (option.selected = option.value === selected));
  select.replaceChildren(...rows);
}

/** One row per sentence: how often it worked and how the last run ended. */
function goalTable(groups: GoalGroup[], deviceId: string): HTMLElement {
  const table = el("div", "run-table goal-table");
  table.setAttribute("role", "list");
  const head = el("div", "goal-row run-row-head");
  head.append(el("span", undefined, "Goal"), el("span", undefined, "Runs"), el("span", undefined, "Worked"), el("span", undefined, "Last run"), el("span"));
  table.append(head);
  for (const group of groups) {
    const row = el("a", "goal-row");
    row.href = routeHref({ name: "run", runId: group.last.runId, deviceId });
    row.setAttribute("role", "listitem");
    row.dataset.runId = group.last.runId;
    const rate = group.successRate;
    const tone = rate === null ? "neutral" : rate >= 0.8 ? "success" : rate >= 0.5 ? "warning" : "danger";
    const last = el("span", "goal-last");
    last.append(chip(group.last.expected ? "Expected" : statusLabel(group.last.status), group.last.expected ? "neutral" : statusTone(group.last.status)), el("span", "muted", relativeTime(group.last.startedAt)));
    row.append(
      el("span", "run-goal-text", group.goal),
      el("span", undefined, String(group.runs)),
      chip(rate === null ? "—" : `${Math.round(rate * 100)}% · ${group.finished} of ${group.finished + group.failed}`, tone),
      last,
      icon("chevron"),
    );
    table.append(row);
  }
  return table;
}

function saveText(name: string, text: string, type: string): void {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const anchor = el("a");
  anchor.href = url;
  anchor.download = name;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1_000);
}
