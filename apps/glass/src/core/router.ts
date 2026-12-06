/** Hash routes. Hash routing keeps the gateway's static mount trivial (one index.html under /glass/). */
export type AppTab = "map" | "coverage" | "skills" | "screens" | "scenarios" | "versions" | "runs" | "issues" | "dictionary" | "abilities";
const APP_TABS: AppTab[] = ["map", "coverage", "skills", "screens", "scenarios", "versions", "runs", "issues", "dictionary", "abilities"];
/** Plan 33 (C0): the Command Center's sections. */
export type CommandTab = "approvals" | "tasks" | "routines" | "results" | "accounts" | "numbers" | "vault" | "connections" | "fleet" | "health";
const COMMAND_TABS: CommandTab[] = ["approvals", "tasks", "routines", "results", "accounts", "numbers", "vault", "connections", "fleet", "health"];
/** Plan 33 (C5): the workspace's own screens: its home, one page, and the trash. */
export type WorkspaceTab = "home" | "page" | "trash" | "ai" | "ports";
const PAGE_ID = /^pg_[A-Za-z0-9_-]{8,40}$/;

export const APPS_FILTERS = ["all", "ready", "attention", "partial", "unmapped", "web", "failing"] as const;
export const APPS_SORTS = ["activity", "least", "name"] as const;
export const APPS_QUERY_LIMIT = 120;
export type AppsFilter = typeof APPS_FILTERS[number];
export type AppsSort = typeof APPS_SORTS[number];
export type AppsRoute = { name: "apps"; filter?: AppsFilter; sort?: AppsSort; query?: string };

function boundedAppsQuery(query: string): string {
  return query.slice(0, APPS_QUERY_LIMIT).replace(/[\uD800-\uDBFF]$/, "");
}

export type Route =
  | { name: "home" }
  | { name: "command"; tab: CommandTab | WorkspaceTab; pageId?: string; accountApp?: string; view?: "map" | "activity" | "install" }
  | AppsRoute
  | { name: "app"; placeId: string; tab: AppTab; route?: string[]; runId?: string; runDeviceId?: string; skill?: string }
  | { name: "runs" }
  | { name: "run"; runId: string; deviceId?: string }
  | { name: "phone"; deviceId?: string }
  | { name: "devices"; manage?: true; deviceId?: string }
  | { name: "cloudPhones" }
  | { name: "knowledge" }
  | { name: "lab"; experimentId?: string }
  | { name: "market" }
  | { name: "remote" }
  | { name: "attach" }
  | { name: "settings" }
  /** Plan 55 R3: developer previews, not in the sidebar (#/dev/cyber). */
  | { name: "dev"; view: "cyber" };

export const DEFAULT_ROUTE: Route = { name: "home" };

/** Mapper rooms (`screen:purpose:digest`) and learned screens of the Taught map (`page:<id>`). */
const ROOM_ID = /^(?:screen:[a-z_]{1,40}:[0-9a-f]{8,64}|page:[A-Za-z0-9_-]{1,160})$/;
const DEVICE_ID = /^[A-Za-z0-9_:.~-]{1,160}$/;
const SKILL_ID = /^you\.[a-f0-9]{12}$/;

export function parseRoute(hash: string): Route {
  const raw = hash.replace(/^#/, "");
  const path = raw.split(/[?&]/, 1)[0] ?? "";
  const query = new URLSearchParams(raw.includes("?") ? raw.slice(raw.indexOf("?") + 1) : "");
  const parts = path.split("/").filter(Boolean);
  if (parts[0] === "apps" && parts.length >= 2) {
    const placeId = safeDecode(parts[1] ?? "");
    if (!placeId) return { name: "apps" };
    const route = (query.get("route") ?? "").split(",").filter((id) => ROOM_ID.test(id)).slice(0, 60);
    const runId = query.get("run") ?? "";
    const runDeviceId = query.get("runDevice") ?? "";
    const skill = query.get("skill") ?? "";
    const tab = APP_TABS.includes(parts[2] as AppTab) ? (parts[2] as AppTab) : "map";
    return {
      name: "app",
      placeId,
      tab,
      ...(route.length ? { route } : {}),
      ...(/^[A-Za-z0-9_-]{4,120}$/.test(runId) ? { runId, ...(DEVICE_ID.test(runDeviceId) ? { runDeviceId } : {}) } : {}),
      ...(SKILL_ID.test(skill) ? { skill } : {}),
    };
  }
  if (parts[0] === "runs" && parts.length >= 2) {
    const runId = safeDecode(parts[1] ?? "");
    const deviceId = query.get("device") ?? "";
    return /^[A-Za-z0-9_-]{4,120}$/.test(runId)
      ? { name: "run", runId, ...(DEVICE_ID.test(deviceId) ? { deviceId } : {}) }
      : { name: "runs" };
  }
  if (parts[0] === "lab") {
    const id = safeDecode(parts[1] ?? "");
    return /^exp-[0-9]{8}-[0-9]{6}-[a-z0-9]{4}$/.test(id) ? { name: "lab", experimentId: id } : { name: "lab" };
  }
  if (parts[0] === "command") {
    if (parts[1] === "accounts" && parts[2]) {
      const accountApp = safeDecode(parts[2]);
      if (/^[a-z0-9_-]+(?:\.[a-z0-9_-]+)+$/i.test(accountApp) && accountApp.length<=160) return {name:"command",tab:"accounts",accountApp};
    }
    if (parts[1] === "page") {
      const pageId = safeDecode(parts[2] ?? "");
      return PAGE_ID.test(pageId) ? { name: "command", tab: "page", pageId } : { name: "command", tab: "home" };
    }
    if (parts[1] === "trash") return { name: "command", tab: "trash" };
    if (parts[1] === "ai") return { name: "command", tab: "ai" };
    if (parts[1] === "ports") return parts[2] === "map" || parts[2] === "activity" || parts[2] === "install" ? { name: "command", tab: "ports", view: parts[2] } : { name: "command", tab: "ports" };
    const tab = COMMAND_TABS.includes(parts[1] as CommandTab) ? (parts[1] as CommandTab) : "home";
    return { name: "command", tab };
  }
  if (parts[0] === "market") return { name: "market" };
  if (parts[0] === "remote") return { name: "remote" };
  if (parts[0] === "attach") return { name: "attach" };
  if (parts[0] === "apps") {
    const filter = query.get("filter") as AppsFilter | null;
    const sort = query.get("sort") as AppsSort | null;
    const text = boundedAppsQuery(query.get("q") ?? "");
    return {
      name: "apps",
      ...(filter && filter !== "all" && APPS_FILTERS.includes(filter) ? { filter } : {}),
      ...(sort && sort !== "activity" && APPS_SORTS.includes(sort) ? { sort } : {}),
      ...(text ? { query: text } : {}),
    };
  }
  if (parts[0] === "runs") return { name: "runs" };
  if (parts[0] === "phone") {
    const id = safeDecode(parts[1] ?? "");
    return DEVICE_ID.test(id) ? { name: "phone", deviceId: id } : { name: "phone" };
  }
  if (parts[0] === "settings") return { name: "settings" };
  if (parts[0] === "dev" && parts[1] === "cyber") return { name: "dev", view: "cyber" };
  if (parts[0] === "devices") {
    if (parts[1] === "cloud") return { name: "cloudPhones" };
    if (parts[1] === "manage") {
      const id = safeDecode(parts[2] ?? "");
      return { name: "devices", manage: true, ...(DEVICE_ID.test(id) ? { deviceId: id } : {}) };
    }
    return { name: "devices" };
  }
  if (parts[0] === "knowledge") return { name: "knowledge" };
  return DEFAULT_ROUTE;
}

export function routeHref(route: Route): string {
  switch (route.name) {
    case "home":
      return "#/home";
    case "command":
      if (route.tab === "accounts" && route.accountApp) return `#/command/accounts/${encodeURIComponent(route.accountApp)}`;
      if (route.tab === "ports" && route.view) return `#/command/ports/${route.view}`;
      return route.tab === "page" && route.pageId ? `#/command/page/${encodeURIComponent(route.pageId)}` : `#/command/${route.tab}`;
    case "apps": {
      const params = new URLSearchParams();
      if (route.filter && route.filter !== "all") params.set("filter", route.filter);
      if (route.sort && route.sort !== "activity") params.set("sort", route.sort);
      const query = boundedAppsQuery(route.query ?? "");
      if (query) params.set("q", query);
      const text = params.toString();
      return text ? `#/apps?${text}` : "#/apps";
    }
    case "app": {
      const base = `#/apps/${encodeURIComponent(route.placeId)}/${route.tab}`;
      const query = new URLSearchParams();
      if (route.route?.length) query.set("route", route.route.join(","));
      if (route.runId) {
        query.set("run", route.runId);
        if (route.runDeviceId) query.set("runDevice", route.runDeviceId);
      }
      if (route.skill) query.set("skill", route.skill);
      const text = query.toString();
      return text ? `${base}?${text}` : base;
    }
    case "runs":
      return "#/runs";
    case "run":
      return `#/runs/${encodeURIComponent(route.runId)}${route.deviceId ? `?device=${encodeURIComponent(route.deviceId)}` : ""}`;
    case "phone":
      return route.deviceId ? `#/phone/${encodeURIComponent(route.deviceId)}` : "#/phone";
    case "devices":
      return route.manage ? `#/devices/manage${route.deviceId ? "/" + encodeURIComponent(route.deviceId) : ""}` : "#/devices";
    case "cloudPhones":
      return "#/devices/cloud";
    case "knowledge":
      return "#/knowledge";
    case "lab":
      return route.experimentId ? `#/lab/${encodeURIComponent(route.experimentId)}` : "#/lab";
    case "market":
      return "#/market";
    case "remote":
      return "#/remote";
    case "attach":
      return "#/attach";
    case "settings":
      return "#/settings";
    case "dev":
      return `#/dev/${route.view}`;
  }
}

/** Glass has two faces: the Command Center workspace, and the Glass screens (phones, apps, runs, settings…). */
export type Mode = "command" | "glass";

export function modeOf(route: Route): Mode {
  return route.name === "command" ? "command" : "glass";
}

export function isCommandTab(tab: string): tab is CommandTab {
  return COMMAND_TABS.includes(tab as CommandTab);
}

/** Sidebar section that owns a route. */
export function sectionOf(route: Route): "home" | "command" | "apps" | "runs" | "phone" | "devices" | "knowledge" | "lab" | "market" | "remote" | "attach" | "settings" {
  if (route.name === "app") return "apps";
  if (route.name === "phone" || route.name === "cloudPhones") return "devices";
  if (route.name === "run") return "runs";
  if (route.name === "dev") return "settings";
  return route.name;
}

function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return "";
  }
}
