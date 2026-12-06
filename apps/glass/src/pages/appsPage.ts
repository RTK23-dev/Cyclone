/**
 * Apps (home): the fleet. Every app and web place on the phone, what Cyclone knows about it (routing ready, needs
 * attention, partial, unmapped), how fresh that map is, and what is happening now. The phone owns the list
 * (`apps.list`), the runs (`runs.list`) and the mapping job (`mapping.status`); Glass only groups and links.
 */
import type { GlassContext } from "../app.js";
import { APPS_QUERY_LIMIT, routeHref, type AppsFilter, type AppsSort, type Route } from "../core/router.js";
import {
  catalogStats,
  currentShare,
  filterApps,
  freshnessOf,
  knowledgeOf,
  KNOWLEDGE_LABEL,
  KNOWLEDGE_TONE,
  loadApps,
  scenarioSummary,
  sortApps,
  versionLabel,
  type AppCatalog,
  type AppKnowledge,
  type PhoneApp,
} from "../services/apps.js";
import { MAPPING_TERMINAL_STATES } from "../services/atlasClient.js";
import { phoneClient } from "../services/phone.js";
import { loadSkills, skillsByApp } from "../services/skills.js";
import { GatewayError } from "../services/gateway.js";
import { listRuns, statusLabel as runStatusLabel, statusTone as runStatusTone, type RunSummary } from "../services/runs.js";
import { el, setChildren } from "../ui/dom.js";
import { actionButton, chip, emptyState, errorState, loadingState, pageHeader, searchInput, segmented, statTile } from "../ui/components.js";
import { plural, relativeTime } from "../ui/format.js";
import { createAppPage } from "./appPage.js";
import { deviceGate } from "./deviceGate.js";
import type { GlassPage } from "./page.js";

type FleetFilter = AppsFilter;
type FleetSort = AppsSort;

const FILTERS: Array<{ id: FleetFilter; label: string }> = [
  { id: "all", label: "All" },
  { id: "ready", label: "Routing ready" },
  { id: "attention", label: "Needs attention" },
  { id: "partial", label: "Partial" },
  { id: "unmapped", label: "Unmapped" },
  { id: "web", label: "Web" },
  { id: "failing", label: "Last run failed" },
];

const SORTS: Array<{ id: FleetSort; label: string }> = [
  { id: "activity", label: "Activity" },
  { id: "least", label: "Least mapped" },
  { id: "name", label: "Name" },
];

interface FleetFacts {
  lastRuns: Map<string, RunSummary>;
  mappingPlaceId: string | null;
  /** Saved skills per app and how many need a re-check (plan 23). */
  skills: Map<string, { count: number; recheck: number }>;
}

const CATALOG_RETURN = "cycloneAppsReturn";

interface CatalogReturn {
  hash: string;
  deviceId: string;
  placeId: string;
  offset: number;
}

function takeCatalogReturn(deviceId: string): CatalogReturn | null {
  try {
    const history = globalThis.history;
    const state = history?.state as Record<string, unknown> | null | undefined;
    const saved = state?.[CATALOG_RETURN] as Partial<CatalogReturn> | undefined;
    if (!saved || saved.hash !== globalThis.location?.hash) return null;
    const next = { ...state };
    delete next[CATALOG_RETURN];
    history.replaceState(next, "");
    return saved.deviceId === deviceId && typeof saved.placeId === "string" && Number.isFinite(saved.offset)
      ? saved as CatalogReturn : null;
  } catch {
    return null;
  }
}

function rememberCatalogReturn(deviceId: string, placeId: string, row: HTMLAnchorElement): void {
  try {
    const history = globalThis.history;
    const hash = globalThis.location?.hash;
    if (!history || !hash) return;
    history.replaceState({
      ...history.state,
      [CATALOG_RETURN]: { hash, deviceId, placeId, offset: row.getBoundingClientRect().top },
    }, "");
  } catch {
    // Navigation must still work when history is not writable.
  }
}

export function createAppsPage(ctx: GlassContext, route: Route): GlassPage {
  if (route.name === "app") return createAppPage(ctx, route);

  const element = el("div", "page page-apps");
  const refresh = actionButton("Refresh", { icon: "refresh" });
  element.append(pageHeader("Apps", "Every app on this phone: what Cyclone knows, how fresh it is, and what it is doing.", [refresh]));

  const gate = deviceGate(ctx);
  if (gate || !ctx.device) {
    element.append(gate ?? el("div"));
    return { element, destroy() {} };
  }
  const deviceId = ctx.device.id;
  let returnTo = takeCatalogReturn(deviceId);
  let runFactsPending = true;
  let runFactsUnavailable = false;
  element.addEventListener("focusin", () => {
    if (runFactsPending) returnTo = null;
  });

  let catalog: AppCatalog | null = null;
  /** Latest run per app (phones from alpha.11 record which apps a run entered) and the app being mapped. Optional. */
  const facts: FleetFacts = { lastRuns: new Map(), mappingPlaceId: null, skills: new Map() };
  const restored = route.name === "apps" ? route : null;
  let filter: FleetFilter = restored?.filter ?? "all";
  let sort: FleetSort = restored?.sort ?? "activity";
  let query = restored?.query ?? "";
  let controller: AbortController | null = null;

  const saveCatalog = (): void => ctx.replaceAppsCatalog?.({ name: "apps", filter, sort, query });
  const stats = el("div", "stats");
  const quickIds: FleetFilter[] = ["all", "attention"];
  const setFilter = (id: FleetFilter): void => {
    filter = id;
    syncFilters();
    saveCatalog();
    render();
  };
  const filters = segmented(FILTERS.filter((item) => quickIds.includes(item.id)), filter, setFilter);
  filters.element.setAttribute("aria-label", "Quick filters");
  const alternate = segmented(FILTERS.filter((item) => !quickIds.includes(item.id)), filter, setFilter);
  alternate.element.setAttribute("aria-label", "More app filters");
  const sorter = segmented(SORTS, sort, (id) => {
    sort = id;
    sorter.set(sort);
    syncFilters();
    saveCatalog();
    render();
  });
  sorter.element.classList.add("fleet-sort");
  sorter.element.setAttribute("aria-label", "Sort apps");
  const advanced = el("details", "v4-app-filter-tools");
  const more = el("summary", "v3-disclosure-label");
  const extra = el("div", "v4-app-filter-extra");
  extra.append(alternate.element, sorter.element);
  advanced.append(more, extra);
  const syncFilters = (counts?: Partial<Record<FleetFilter, number>>): void => {
    filters.set(filter, counts);
    alternate.set(filter, counts);
    const selected = !quickIds.includes(filter) ? FILTERS.find((item) => item.id === filter)?.label : "";
    const sorting = sort !== "activity" ? SORTS.find((item) => item.id === sort)?.label : "";
    more.textContent = [selected && `Filter: ${selected}`, sorting && `Sort: ${sorting}`].filter(Boolean).join(" · ") || "More filters and sort";
  };
  syncFilters();
  const toolbar = el("div", "toolbar fleet-toolbar");
  const search = searchInput("Search apps", (value) => {
    query = value.slice(0, APPS_QUERY_LIMIT).replace(/[\uD800-\uDBFF]$/, "");
    saveCatalog();
    render();
  });
  const searchField = search.querySelector("input")!;
  searchField.value = query;
  searchField.maxLength = APPS_QUERY_LIMIT;
  toolbar.append(search, filters.element, advanced);
  const body = el("div", "apps-body");
  const inventory = el("section", "app-inventory");
  inventory.setAttribute("aria-label", "App inventory");
  inventory.append(toolbar, body);
  const overview = el("details", "v3-app-overview");
  overview.append(el("summary", "v3-disclosure-label", "Catalog totals"), stats);
  element.append(inventory, overview);

  const knowledge = (app: PhoneApp): AppKnowledge => knowledgeOf(app, facts.lastRuns.get(app.placeId)?.status === "failed");

  function restoreCatalogPlace(previousFocus?: string): void {
    const trip = returnTo;
    const needsRunFacts = filter !== "all" && filter !== "web";
    if (trip && needsRunFacts && runFactsPending && catalog?.apps.some((app) => app.placeId === trip.placeId)) return;
    returnTo = null;
    if (!element.isConnected || (trip && globalThis.location?.hash !== trip.hash)) return;
    const focused = document.activeElement;
    // Don't interrupt a deliberate focus change while the catalogue was loading.
    if (trip && !previousFocus && focused !== document.body && focused !== element.closest("main")) return;
    const placeId = trip?.placeId ?? previousFocus;
    if (!placeId) return;
    const row = [...body.querySelectorAll<HTMLAnchorElement>("a.app-row")].find((link) => link.dataset.placeId === placeId);
    if (!row) {
      searchField.focus?.({ preventScroll: false });
      return;
    }
    row.focus?.({ preventScroll: true });
    if (trip) {
      const offset = Math.max(0, Math.min(trip.offset, innerHeight - row.getBoundingClientRect().height));
      window.scrollBy(0, row.getBoundingClientRect().top - offset);
    }
  }

  const render = (): void => {
    if (!catalog) return;
    const focused = document.activeElement as HTMLElement | null;
    const previousFocus = focused && body.contains(focused) && focused.matches("a.app-row") ? focused.dataset.placeId : undefined;
    const all = catalog.apps;
    const s = catalogStats(all);
    const counts: Partial<Record<FleetFilter, number>> = { all: all.length, ready: 0, attention: 0, partial: 0, unmapped: 0 };
    for (const app of all) counts[knowledge(app)] = (counts[knowledge(app)] ?? 0) + 1;
    counts.web = all.filter((app) => app.kind === "chrome-origin").length;
    counts.failing = all.filter((app) => facts.lastRuns.get(app.placeId)?.status === "failed").length;
    setChildren(
      stats,
      statTile("Apps", String(s.total)),
      statTile("Routing ready", String(counts.ready ?? 0), "success"),
      statTile("Needs attention", String(counts.attention ?? 0), counts.attention ? "warning" : "neutral"),
      statTile("Places known", String(s.rooms), "accent"),
    );
    syncFilters(counts);
    const matching = filterApps(all, "all", query).filter((app) => {
      switch (filter) {
        case "all":
          return true;
        case "web":
          return app.kind === "chrome-origin";
        case "failing":
          return facts.lastRuns.get(app.placeId)?.status === "failed";
        default:
          return knowledge(app) === filter;
      }
    });
    const visible = sortFleet(matching, sort, facts);
    if (!visible.length && filter === "failing" && (runFactsPending || runFactsUnavailable)) {
      setChildren(body, runFactsPending
        ? loadingState("Checking recent runs…")
        : emptyState({ icon: "alert", title: "Couldn’t check recent runs" }));
      restoreCatalogPlace(previousFocus);
      return;
    }
    if (!visible.length) {
      setChildren(body, emptyState({ icon: "search", title: all.length ? "No apps match" : "No apps reported", body: all.length ? "Try another filter or search." : "The phone did not report any launchable apps." }));
      restoreCatalogPlace(previousFocus);
      return;
    }
    const table = el("div", "app-table fleet-table");
    table.setAttribute("role", "list");
    const header = tableHeader();
    header.setAttribute("aria-hidden", "true");
    table.append(header);
    for (const app of visible) {
      const item = el("div", "v4-app-inventory-item");
      item.setAttribute("role", "listitem");
      const link = appRow(app, knowledge(app), facts);
      link.addEventListener("click", (event) => {
        if (event.detail === 0 && !event.defaultPrevented && !event.metaKey && !event.altKey && !event.shiftKey && !event.ctrlKey) {
          rememberCatalogReturn(deviceId, app.placeId, link);
        }
      });
      item.append(link);
      table.append(item);
    }
    const freshness = filter === "failing" && runFactsUnavailable
      ? el("p", "muted v4-app-run-freshness", "Showing last known run status.")
      : null;
    freshness?.setAttribute("role", "status");
    setChildren(body, freshness, table, catalog.truncated ? el("p", "muted table-note", "Showing the first 600 apps the phone reported.") : null);
    restoreCatalogPlace(previousFocus);
  };

  const load = async (): Promise<void> => {
    controller?.abort();
    const current = new AbortController();
    controller = current;
    runFactsPending = true;
    if (!catalog) setChildren(body, loadingState("Asking the phone for its apps…"));
    try {
      const fresh = await loadApps(ctx.client, deviceId, current.signal);
      if (current.signal.aborted) return;
      catalog = fresh;
      render();
      void loadLastRuns(current.signal);
      void loadMapping(current.signal);
      void loadSkillCounts(current.signal);
    } catch (error) {
      if ((error as { name?: string })?.name === "AbortError") return;
      catalog = null;
      setChildren(stats);
      setChildren(body, appsError(error, () => void load()));
    }
  };

  async function loadLastRuns(signal: AbortSignal): Promise<void> {
    try {
      const runs = await listRuns(ctx.client, deviceId, "all", 200, signal);
      const latest = new Map<string, RunSummary>();
      for (const run of runs) {
        for (const place of run.places) {
          const known = latest.get(place.placeId);
          if (!known || known.startedAt < run.startedAt) latest.set(place.placeId, run);
        }
      }
      if (!signal.aborted) {
        facts.lastRuns = latest;
        runFactsUnavailable = false;
      }
    } catch {
      if (!signal.aborted) runFactsUnavailable = true;
    } finally {
      if (!signal.aborted) {
        runFactsPending = false;
        if (catalog) render();
      }
    }
  }

  async function loadSkillCounts(signal: AbortSignal): Promise<void> {
    try {
      const list = await loadSkills(ctx.client, deviceId, signal);
      if (signal.aborted) return;
      facts.skills = skillsByApp(list.skills);
      if (catalog) render();
    } catch {
      /* Phones before alpha.39 have no skills.list; the table works without it. */
    }
  }

  async function loadMapping(signal: AbortSignal): Promise<void> {
    try {
      const job = await phoneClient(ctx, deviceId, fetchFrom(ctx)).mappingStatus(null);
      if (signal.aborted) return;
      facts.mappingPlaceId = job.placeId && !MAPPING_TERMINAL_STATES.has(job.state) ? job.placeId : null;
      if (catalog) render();
    } catch {
      /* A phone without mapping.status (or not reachable for it): no live activity, the table still works. */
    }
  }

  refresh.addEventListener("click", () => void load());
  void load();
  return {
    element,
    destroy() {
      controller?.abort();
    },
  };
}

/** The gateway client's transport, so the mapping probe goes where the app list came from. */
function fetchFrom(ctx: GlassContext): typeof fetch {
  return (input, init) => ctx.client.authorizedFetch(input, init);
}

/** Activity: mapping now, then most recent run, then most places. Least mapped: fewest places first. Name: A→Z. */
export function sortFleet(apps: PhoneApp[], sort: FleetSort, facts: FleetFacts): PhoneApp[] {
  const byName = (a: PhoneApp, b: PhoneApp): number => a.label.localeCompare(b.label, undefined, { sensitivity: "base" });
  if (sort === "name") return [...apps].sort(byName);
  if (sort === "least") {
    return [...apps].sort((a, b) => {
      const mappedA = a.rooms > 0 ? 0 : 1;
      const mappedB = b.rooms > 0 ? 0 : 1;
      if (mappedA !== mappedB) return mappedA - mappedB;
      return a.rooms - b.rooms || byName(a, b);
    });
  }
  const base = sortApps(apps);
  const rank = new Map(base.map((app, i) => [app.placeId, i]));
  return base.sort((a, b) => {
    const liveA = a.placeId === facts.mappingPlaceId ? 1 : 0;
    const liveB = b.placeId === facts.mappingPlaceId ? 1 : 0;
    if (liveA !== liveB) return liveB - liveA;
    const runA = facts.lastRuns.get(a.placeId)?.startedAt ?? 0;
    const runB = facts.lastRuns.get(b.placeId)?.startedAt ?? 0;
    if (runA !== runB) return runB - runA;
    return rank.get(a.placeId)! - rank.get(b.placeId)!;
  });
}

function tableHeader(): HTMLElement {
  const row = el("div", "app-row app-row-head");
  row.append(
    el("span", "col-app", "App"),
    el("span", "col-status", "Knowledge"),
    el("span", "col-size", "Places · doors"),
    el("span", "col-conf", "Confidence"),
    el("span", "col-version", "Freshness"),
    el("span", "col-when", "Activity"),
    el("span", "col-go"),
  );
  return row;
}

function appRow(app: PhoneApp, known: AppKnowledge, facts: FleetFacts): HTMLAnchorElement {
  const row = el("a", `app-row knowledge-${known}`);
  row.href = routeHref({ name: "app", placeId: app.placeId, tab: "map" });
  row.dataset.placeId = app.placeId;
  row.setAttribute("data-mgr-target", `app:${app.placeId}`);
  row.dataset.knowledge = known;

  const who = el("span", "col-app");
  const avatar = el("span", `app-avatar${app.kind === "chrome-origin" ? " web" : ""}`, (app.label[0] ?? "?").toUpperCase());
  const names = el("span", "app-names");
  const sub = app.kind === "chrome-origin" ? `Web · ${app.origin ?? ""}` : `${app.packageName ?? ""}${app.installedVersion ? ` · ${versionLabel(app.installedVersion)}` : ""}`;
  names.append(el("span", "app-name", app.label), el("span", "app-sub", sub));
  who.append(avatar, names);

  const statusCell = el("span", "col-status");
  statusCell.append(chip(KNOWLEDGE_LABEL[known], KNOWLEDGE_TONE[known]));
  const skills = facts.skills.get(app.placeId);
  if (skills?.count) {
    const skillChip = chip(skills.recheck ? `${skills.recheck} skill${skills.recheck === 1 ? "" : "s"} to re-check` : `${skills.count} skill${skills.count === 1 ? "" : "s"}`,
      skills.recheck ? "warning" : "accent");
    skillChip.classList.add("fleet-skills");
    statusCell.append(skillChip);
  }
  if (app.installed === false) statusCell.append(chip("Uninstalled", "neutral"));

  const go = el("span", "col-go");
  const live = app.placeId === facts.mappingPlaceId;
  const action = el("span", `fleet-action${known === "unmapped" && !live ? " primary" : ""}`, live ? "Watch" : known === "unmapped" ? "Open map" : "Open");
  go.append(action);

  const fresh = freshnessOf(app);
  const freshCell = el("span", "col-version");
  freshCell.append(fresh.text === "—" ? el("span", "muted", "—") : chip(fresh.text, fresh.tone));

  row.append(who, statusCell, sizeCell(app), confidenceCell(app), freshCell, activityCell(app, facts), go);
  return row;
}

function appsError(error: unknown, retry: () => void): HTMLElement {
  if (error instanceof GatewayError && (error.code === "PROTOCOL_MISMATCH" || error.code === "CAPABILITY_UNAVAILABLE")) {
    return emptyState({
      icon: "alert",
      tone: "warning",
      title: "Update Cyclone on the phone",
      body: "This phone's Cyclone does not share its app list yet. Glass needs Cyclone Mobile 5.0.0-alpha.7 or newer.",
    });
  }
  const message = error instanceof Error ? error.message : String(error);
  return errorState("Couldn't load the phone's apps", { message }, retry);
}

function sizeCell(app: PhoneApp): HTMLElement {
  const cell = el("span", "col-size", app.rooms ? `${plural(app.rooms, "place")} · ${plural(app.doors, "door")}` : "—");
  const summary = scenarioSummary(app);
  if (summary) {
    cell.append(el("br"), chip(summary.text, summary.tone));
  }
  return cell;
}

function confidenceCell(app: PhoneApp): HTMLElement {
  const cell = el("span", "col-conf");
  const share = currentShare(app);
  if (share == null) {
    cell.append(el("span", "muted", app.rooms ? "not versioned" : "—"));
    return cell;
  }
  const pct = Math.round(share * 100);
  const bar = el("span", "conf-bar");
  const fill = el("span", `conf-fill ${share >= 0.85 ? "high" : share >= 0.6 ? "mid" : "low"}`);
  fill.style.width = `${Math.max(2, pct)}%`;
  bar.append(fill);
  cell.append(bar, el("span", "conf-pct", `${pct}%`));
  cell.title = "Share of this app's doors seen on the installed version";
  return cell;
}

function activityCell(app: PhoneApp, facts: FleetFacts): HTMLElement {
  const cell = el("span", "col-when");
  if (app.placeId === facts.mappingPlaceId) {
    const live = el("span", "fleet-live");
    live.append(el("span", "live-dot"), el("span", undefined, "Mapping…"));
    cell.append(live);
    return cell;
  }
  const lastRun = facts.lastRuns.get(app.placeId);
  if (lastRun) {
    cell.append(chip(`Last run ${runStatusLabel(lastRun.status).toLowerCase()}`, runStatusTone(lastRun.status)), el("span", "app-sub", relativeTime(lastRun.startedAt)));
    cell.title = lastRun.goal;
    return cell;
  }
  cell.append(el("span", "muted", app.rooms ? `verified ${relativeTime(app.lastVerifiedAt)}` : "—"));
  return cell;
}
