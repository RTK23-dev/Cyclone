/**
 * Glass Home (PC homes redesign): your phones first, then the selected phone's runs, what needs attention and what it
 * knows. Earlier: one look at the phone. Which apps need attention (needs remap, critical scenarios, last run failed), the
 * latest runs, and what Cyclone knows and never presses. Every fact comes from existing phone ops; each card loads
 * on its own so an older phone still shows the parts it can answer.
 */
import type { GlassContext } from "../app.js";
import { routeHref } from "../core/router.js";
import { loadApps, type PhoneApp } from "../services/apps.js";
import { getKnowledge, type KnowledgeSummary } from "../services/knowledgeSummary.js";
import { MAIN_PROFILE, profilesApi, type CloakIdentities, type ProfilesDebug } from "../services/profiles.js";
import { appName, causeLabel, listRuns, statusLabel, type RunSummary } from "../services/runs.js";
import { actionButton, card, chip, loadingState } from "../ui/components.js";
import { el, setChildren } from "../ui/dom.js";
import { relativeTime } from "../ui/format.js";
import { icon, type IconName } from "../ui/icons.js";
import { glassPanel, phoneState, statusPip, transportLabel, versionLabel, type PipTone } from "../ui/glassWorld.js";
import { workspaceBus } from "../workspace/directory.js";
import { deviceGate } from "./deviceGate.js";
import { saveWithBlob } from "./runPage.js";
import type { GlassPage } from "./page.js";

export interface Attention {
  placeId: string;
  label: string;
  reason: string;
  tone: "danger" | "warning";
  href: string;
}

/** Apps worth a look, worst first: critical scenarios, then a failed last run, then needs remap. */
export function attentionList(apps: PhoneApp[], runs: RunSummary[], deviceId?: string): Attention[] {
  const last = new Map<string, RunSummary>();
  for (const run of runs) {
    for (const place of run.places) {
      const known = last.get(place.placeId);
      if (!known || known.startedAt < run.startedAt) last.set(place.placeId, run);
    }
  }
  const rows: Array<Attention & { rank: number }> = [];
  for (const app of apps) {
    const base = { placeId: app.placeId, label: app.label || appName(app.placeId) };
    const critical = app.scenarios?.critical ?? 0;
    const run = last.get(app.placeId);
    if (critical) {
      rows.push({ ...base, rank: 0, tone: "danger", reason: `${critical} critical ${critical === 1 ? "scenario" : "scenarios"}`, href: routeHref({ name: "app", placeId: app.placeId, tab: "scenarios" }) });
    } else if (run && run.status === "failed" && run.expected !== true) {
      rows.push({ ...base, rank: 1, tone: "danger", reason: `Last run failed${run.cause ? `: ${causeLabel(run.cause.kind)}` : ""}`, href: routeHref({ name: "run", runId: run.runId, deviceId }) });
    } else if (app.needsRemap) {
      rows.push({ ...base, rank: 2, tone: "warning", reason: "App updated since it was mapped", href: routeHref({ name: "app", placeId: app.placeId, tab: "versions" }) });
    }
  }
  return rows
    .sort((a, b) => a.rank - b.rank || a.label.localeCompare(b.label))
    .map(({ rank: _rank, ...row }) => row);
}

export interface DayBar {
  label: string;
  finished: number;
  failed: number;
  other: number;
}

/** Runs per local day for the last `days` days, oldest first. Expected runs count as other, not failed. */
export function runsPerDay(runs: RunSummary[], now: number, days = 7): DayBar[] {
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  const bars: DayBar[] = [];
  for (let i = days - 1; i >= 0; i--) {
    const from = new Date(start);
    from.setDate(start.getDate() - i);
    const to = new Date(from);
    to.setDate(from.getDate() + 1);
    const inDay = runs.filter((run) => run.startedAt >= from.getTime() && run.startedAt < to.getTime());
    bars.push({
      label: i === 0 ? "Today" : from.toLocaleDateString(undefined, { weekday: "short" }),
      finished: inDay.filter((run) => run.status === "completed").length,
      failed: inDay.filter((run) => run.status === "failed" && run.expected !== true).length,
      other: inDay.filter((run) => run.status !== "completed" && !(run.status === "failed" && run.expected !== true)).length,
    });
  }
  return bars;
}

function plural(count: number, word: string): string {
  return `${count} ${word}${count === 1 ? "" : "s"}`;
}

export interface HomeReport {
  kind: "cyclone-glass-home-report";
  version: 1;
  glass: string;
  phone: { name: string; mobileVersion: string | null };
  createdAt: string;
  apps: Array<{ placeId: string; label: string; mapStatus: string; rooms: number; doors: number; needsRemap: boolean; scenarios: PhoneApp["scenarios"] }> | null;
  attention: Attention[] | null;
  runs: Array<{ runId: string; goal: string; status: string; cause: string | null; startedAt: number; expected: boolean | null }> | null;
  knowledge: { atlas: KnowledgeSummary["atlas"]; secretsSet: number; secretSlots: number; skills: number; automations: number; guarded: KnowledgeSummary["guarded"] } | null;
}

/** A shareable snapshot of Home: structure, counts and run outcomes. Secret slots appear only as counts. */
export function homeReport(glass: string, phone: { name: string; mobileVersion: string | null }, apps: PhoneApp[] | null, runs: RunSummary[] | null, knowledge: KnowledgeSummary | null, now: number): HomeReport {
  return {
    kind: "cyclone-glass-home-report",
    version: 1,
    glass,
    phone,
    createdAt: new Date(now).toISOString(),
    apps: apps?.map((a) => ({ placeId: a.placeId, label: a.label, mapStatus: a.mapStatus, rooms: a.rooms, doors: a.doors, needsRemap: a.needsRemap, scenarios: a.scenarios })) ?? null,
    attention: apps ? attentionList(apps, runs ?? []) : null,
    runs: runs?.map((r) => ({ runId: r.runId, goal: r.goal, status: r.status, cause: r.cause?.kind ?? null, startedAt: r.startedAt, expected: r.expected })) ?? null,
    knowledge: knowledge
      ? {
          atlas: knowledge.atlas,
          secretsSet: knowledge.vault.setCount,
          secretSlots: knowledge.vault.slotCount,
          skills: knowledge.skills.length,
          automations: knowledge.automations.length,
          guarded: knowledge.guarded,
        }
      : null,
  };
}

export interface HomePageDeps {
  saveFile?: (name: string, text: string) => void;
}

export function createHomePage(ctx: GlassContext, deps: HomePageDeps = {}): GlassPage {
  const element = el("div", "page page-home gw-home");
  const refresh = actionButton("Refresh", { icon: "refresh", variant: "ghost" });
  const ask = actionButton("Ask Cyclone", { icon: "sparkles", variant: "primary" });
  ask.classList.add("gw-ask-button");
  ask.addEventListener("click", () => workspaceBus.askAi(null));
  const download = actionButton("Download report", { icon: "download" });
  download.disabled = true;

  // The hero: what this PC sees across your phones, in one factual line, with Ask and Refresh.
  const hero = el("header", "gw-hero");
  const heroText = el("div", "gw-hero-text");
  const summary = el("p", "gw-hero-line");
  heroText.append(el("p", "gw-eyebrow", "Monitor"), el("h1", "gw-hero-title page-title", "Home"), summary);
  const heroActions = el("div", "gw-hero-actions");
  heroActions.append(ask, refresh);
  hero.append(heroText, heroActions);
  element.append(hero);

  const fleet = el("section", "gw-fleet");
  fleet.setAttribute("aria-label", "Phones");
  renderFleet(null);
  summary.textContent = fleetLine(null);

  let latest: HomeReport | null = null;
  download.addEventListener("click", () => {
    if (!latest) return;
    (deps.saveFile ?? saveWithBlob)(`cyclone-home-${latest.createdAt.slice(0, 10)}.json`, JSON.stringify(latest, null, 2));
  });
  refresh.addEventListener("click", () => {
    if (gate || !ctx.device) void ctx.refreshDevices();
    else void load();
  });

  const gate = deviceGate(ctx);
  if (gate || !ctx.device) {
    const holder = el("div", "gw-panel gw-gate");
    holder.append(gate ?? el("div"));
    element.append(...(ctx.devices.length ? [fleet] : []), holder);
    return { element, destroy() {} };
  }
  element.append(fleet);
  const device = ctx.device;

  const recent = glassPanel("home-runs", `Runs on ${device.name}`, { link: { label: "All runs", href: routeHref({ name: "runs" }) } });
  const trendSlot = el("div", "gw-trend");
  trendSlot.hidden = true;
  recent.head.insertBefore(trendSlot, recent.head.lastChild);
  const attention = glassPanel("home-attention", "Needs attention");
  const today = glassPanel("home-today", "Today");
  const known = glassPanel("home-knowledge", "Knowledge", { link: { label: "Open", href: routeHref({ name: "knowledge" }) } });
  const cloak = card("home-cloak-profiles");
  const health = card("home-profile-health");

  const grid = el("div", "gw-grid");
  const main = el("div", "gw-col gw-col-main");
  main.setAttribute("aria-label", "Activity");
  main.append(recent.panel);
  const side = el("aside", "gw-col gw-col-side");
  side.setAttribute("aria-label", `${device.name} at a glance`);
  const diagnostics = el("details", "gw-panel gw-disclosure v3-home-diagnostics");
  const diagnosticsBody = el("div", "gw-disclosure-body");
  diagnosticsBody.append(download, cloak, health);
  diagnostics.append(el("summary", "gw-disclosure-label", "Profile details and report"), diagnosticsBody);
  side.append(attention.panel, today.panel, known.panel, diagnostics);
  grid.append(main, side);
  element.append(grid);
  let controller = new AbortController();

  function fleetLine(runs: RunSummary[] | null): string {
    if (ctx.devicesError) return "Cyclone's gateway is not answering.";
    if (!ctx.devices.length) return "No phone is connected to this PC yet.";
    const ready = ctx.devices.filter((d) => phoneState(d).ready).length;
    const parts = [plural(ctx.devices.length, "phone"), `${ready} ready`];
    const live = runs?.filter((r) => r.status === "running").length ?? 0;
    if (live && ctx.device) parts.push(`${plural(live, "run")} in progress on ${ctx.device.name}`);
    return parts.join(" · ");
  }

  function renderFleet(runs: RunSummary[] | null): void {
    if (!ctx.devices.length) {
      fleet.hidden = true;
      return;
    }
    const cards = ctx.devices.map((d) => {
      const state = phoneState(d);
      const selected = ctx.device?.id === d.id;
      const tile = el("article", `gw-phone${selected ? " is-selected" : ""}${state.ready ? "" : " is-unready"}`);
      tile.dataset.deviceId = d.id;
      const pick = el("button", "gw-phone-pick");
      pick.type = "button";
      pick.setAttribute("aria-pressed", String(selected));
      pick.setAttribute("aria-label", selected ? `${d.name}, shown below` : `Show ${d.name} below`);
      const glyph = el("span", "gw-phone-icon");
      glyph.append(icon("phone"));
      const names = el("span", "gw-phone-names");
      names.append(el("span", "gw-phone-name", d.name), el("span", "gw-phone-model", d.model && d.model !== d.name ? d.model : versionLabel(d)));
      pick.append(glyph, names);
      pick.addEventListener("click", () => { if (!selected) ctx.selectDevice(d.id); });
      const meta = el("div", "gw-phone-meta");
      meta.append(statusPip(state.label, state.tone));
      const transport = transportLabel(d);
      if (transport) meta.append(el("span", "gw-phone-fact", transport));
      if (d.model && d.model !== d.name && d.mobileVersion) meta.append(el("span", "gw-phone-fact", versionLabel(d)));
      tile.append(pick, meta);
      const running = selected ? runs?.find((r) => r.status === "running") : undefined;
      if (running) {
        const now = el("a", "gw-phone-now");
        now.href = routeHref({ name: "run", runId: running.runId, deviceId: d.id });
        now.append(statusPip("Running", "live"), el("span", "gw-phone-now-goal", running.goal || "Run"));
        tile.append(now);
      }
      const go = el("a", "gw-phone-go");
      go.href = routeHref({ name: state.ready ? "phone" : "devices" });
      go.append(el("span", undefined, state.ready ? "Open phone" : "Fix in Devices"), icon("chevron"));
      tile.append(go);
      return tile;
    });
    setChildren(fleet, ...cards);
    fleet.hidden = false;
  }

  const load = async (): Promise<void> => {
    controller.abort();
    controller = new AbortController();
    const signal = controller.signal;
    attention.panel.dataset.attention = "checking";
    setChildren(attention.body, loadingState("Checking apps…"));
    setChildren(recent.body, loadingState("Loading runs…"));
    setChildren(today.body, loadingState("Counting…"));
    setChildren(known.body, loadingState("Asking the phone…"));
    setChildren(cloak, el("h2", "card-title", "Cyclone Cloak profiles"), loadingState("Checking profile bindings…"));
    const [apps, runs, knowledge, cloakOverview] = await Promise.all([
      loadApps(ctx.client, device.id, signal).then((c) => c.apps).catch(() => null),
      listRuns(ctx.client, device.id, "all", 100, signal).catch(() => null),
      getKnowledge(ctx.client, device.id, signal).catch(() => null),
      profilesApi.cloakIdentities(ctx.client, device.id, signal).catch(() => null),
    ]);
    if (signal.aborted) return;
    latest = homeReport(ctx.version, { name: device.name, mobileVersion: device.mobileVersion ?? null }, apps, runs, knowledge, Date.now());
    download.disabled = false;
    summary.textContent = fleetLine(runs);
    renderFleet(runs);
    renderToday(apps, runs);
    renderAttention(apps, runs);
    renderRuns(runs);
    renderTrend(runs);
    renderKnowledge(knowledge);
    renderCloakProfiles(cloakOverview);
    renderHealthIdle();
  };

  // Plan 57 P3: each profile's health and the phone's profile debug file. On demand: the phone collects it fresh.
  function renderHealthIdle(): void {
    const check = actionButton("Check profiles", { icon: "refresh" });
    check.addEventListener("click", () => void checkHealth());
    setChildren(health, el("h2", "card-title", "Profiles health"),
      el("p", "muted", "What each profile has (Cyclone, root, Shizuku, Cloak, your apps) as the phone last saw it, and the debug file to download."),
      check);
  }

  async function checkHealth(): Promise<void> {
    setChildren(health, el("h2", "card-title", "Profiles health"), loadingState("Collecting the debug file on the phone…"));
    const result = await profilesApi.debug(ctx.client, device.id).then((value) => ({ value }), (error: unknown) => ({ error }));
    if ("error" in result) {
      setChildren(health, el("h2", "card-title", "Profiles health"),
        el("p", "muted", "The phone couldn't send its profile debug file. Update Cyclone on the phone, then try again."));
      return;
    }
    renderHealth(result.value);
  }

  function renderHealth(debug: ProfilesDebug | null): void {
    const title = el("h2", "card-title", "Profiles health");
    if (!debug) {
      setChildren(health, title, el("p", "muted", "Update Cyclone on the phone to see each profile's health."));
      return;
    }
    const rows = el("ul", "home-list profile-health-list");
    for (const item of debug.health) {
      const row = el("li", "home-row profile-health-row");
      const heading = el("div", "cloak-profile-heading");
      heading.append(el("strong", undefined, item.label), chip(item.ok ? "Complete" : "Needs a look", item.ok ? "success" : "warning"));
      row.append(heading, el("p", "muted profile-health-line", item.line || "Nothing checked yet."),
        el("p", "muted", `Checked ${relativeTime(item.checkedAt)}`));
      rows.append(row);
    }
    const save = actionButton("Download debug file", { icon: "download" });
    save.addEventListener("click", () => {
      (deps.saveFile ?? saveWithBlob)(`cyclone-profiles-debug-${new Date().toISOString().slice(0, 19).replace(/:/g, "-")}.json`,
        JSON.stringify(debug.raw, null, 2));
    });
    setChildren(health, title,
      debug.health.length ? rows : el("p", "muted", "No profile has been switched into yet; health shows after the first switch."),
      debug.trimmedSteps ? el("p", "muted", `The oldest ${debug.trimmedSteps} steps were left out to keep the file small.`) : el("span"),
      save,
      el("p", "muted cloak-profile-footnote", "The file is redacted on the phone and again by your PC: no keys, codes, passwords or app data."));
  }

  function renderCloakProfiles(overview: CloakIdentities | null): void {
    const title = el("h2", "card-title", "Cyclone Cloak profiles");
    if (!overview) {
      setChildren(cloak, title, el("p", "muted", "Update Cyclone on the phone and Cyclone Glass to view profile identity bindings."));
      return;
    }
    const { profiles, identities } = overview;
    const rows = profiles.filter((profile) => profile.id !== MAIN_PROFILE && !profile.inTrash).sort((a, b) =>
      a.label.localeCompare(b.label) || (a.androidUserId ?? -1) - (b.androidUserId ?? -1));
    if (!rows.length) {
      setChildren(cloak, title, el("p", "muted", "No Cyclone profiles are available on this phone."));
      return;
    }
    const byProfile = new Map(identities.map((identity) => [`${identity.profileId}\0${identity.androidUserId}`, identity]));
    const list = el("ul", "home-list cloak-profile-list");
    for (const profile of rows) {
      const identity = profile.androidUserId == null ? undefined : byProfile.get(`${profile.id}\0${profile.androidUserId}`);
      const item = el("li", "home-row cloak-profile-row");
      const heading = el("div", "cloak-profile-heading");
      const name = el("strong", "cloak-profile-name", `${profile.emoji ? `${profile.emoji} ` : ""}${profile.label}`);
      const status = !profile.ready || profile.androidUserId == null
        ? chip("Unavailable", "neutral")
        : identity ? chip("Rooted", "success") : chip("Native", "neutral");
      heading.append(name, status);
      const meta = el("p", "muted cloak-profile-meta");
      meta.textContent = profile.androidUserId == null ? "Android user unavailable" : `Android user ${profile.androidUserId}${profile.current ? " · Active" : ""}`;
      item.append(heading, meta);
      if (identity) {
        const details = el("details", "cloak-profile-details");
        details.append(el("summary", undefined, "Cloak device info"));
        const fields = el("dl", "cloak-identity-fields");
        const field = (label: string, value: string | number | null): void => {
          if (value == null || value === "") return;
          fields.append(el("dt", undefined, label), el("dd", undefined, String(value)));
        };
        const hasMajority = identity.boundApps > identity.conflictingApps;
        if (identity.identityVersion === 1 && hasMajority) {
          field("Name", identity.name);
          field("Manufacturer", identity.manufacturer);
          field("Model", identity.model);
          field("Android", identity.androidRelease);
          field("SDK", identity.sdkInt);
        }
        field("Bound apps", identity.boundApps);
        if (identity.conflictingApps) field("Different identity on", `${identity.conflictingApps} ${identity.conflictingApps === 1 ? "app" : "apps"}`);
        if (!fields.childNodes.length) {
          fields.append(el("dd", "muted", hasMajority
            ? "Identity details are unavailable for this Cloak version."
            : "The app bindings disagree; no majority identity is shown."));
        }
        details.append(fields);
        item.append(details);
        if (identity.conflictingApps && hasMajority) {
          item.append(el("p", "muted cloak-profile-note", `The most common identity is bound on ${identity.boundApps} apps; ${identity.conflictingApps} ${identity.conflictingApps === 1 ? "app differs" : "apps differ"}.`));
        } else if (!hasMajority) {
          item.append(el("p", "muted cloak-profile-note", "The app bindings disagree; no majority identity is shown."));
        }
      } else if (profile.ready && profile.androidUserId != null) {
        item.append(el("p", "muted cloak-profile-note", "No Cyclone Cloak identity is bound to this profile."));
      } else {
        item.append(el("p", "muted cloak-profile-note", "Cyclone cannot confirm this profile's Android user yet."));
      }
      list.append(item);
    }
    setChildren(cloak, title, list, el("p", "muted cloak-profile-footnote", "Rooted means an identity is configured; it does not report live root, module, or route health."));
  }

  function renderTrend(runs: RunSummary[] | null): void {
    if (!runs?.length) {
      trendSlot.hidden = true;
      return;
    }
    const bars = runsPerDay(runs, Date.now());
    const most = Math.max(1, ...bars.map((bar) => bar.finished + bar.failed + bar.other));
    const chart = el("div", "gw-spark");
    chart.setAttribute("role", "img");
    chart.setAttribute("aria-label", `Runs, last 7 days. ${bars.map((bar) =>
      `${bar.label}: ${bar.finished} finished, ${bar.failed} failed${bar.other ? `, ${bar.other} other` : ""}`).join("; ")}`);
    for (const bar of bars) {
      const column = el("span", "gw-spark-day");
      column.title = `${bar.label}: ${bar.finished} finished, ${bar.failed} failed${bar.other ? `, ${bar.other} stopped or expected` : ""}`;
      for (const [kind, count] of [["other", bar.other], ["failed", bar.failed], ["finished", bar.finished]] as const) {
        if (!count) continue;
        const segment = el("span", `gw-spark-seg gw-spark-${kind}`);
        segment.style.height = `${Math.max(8, Math.round((count / most) * 100))}%`;
        column.append(segment);
      }
      chart.append(column);
    }
    setChildren(trendSlot, el("span", "gw-trend-label", "7 days"), chart);
    trendSlot.hidden = false;
  }

  function renderToday(apps: PhoneApp[] | null, runs: RunSummary[] | null): void {
    const mapped = apps?.filter((a) => a.mapStatus !== "unmapped").length;
    const day = Date.now() - 86_400_000;
    const recentRuns = runs?.filter((r) => r.startedAt >= day) ?? null;
    const failed = recentRuns?.filter((r) => r.status === "failed" && r.expected !== true).length;
    const metric = (label: string, value: string, tone: "plain" | "problem" = "plain"): HTMLElement => {
      const node = el("div", `gw-metric${tone === "problem" ? " is-problem" : ""}`);
      node.append(el("span", "gw-metric-value", value), el("span", "gw-metric-label", label));
      return node;
    };
    const row = el("div", "gw-metrics");
    row.append(
      metric("Apps mapped", apps ? `${mapped} of ${apps.length}` : "—"),
      metric("Runs, 24 h", recentRuns ? String(recentRuns.length) : "—"),
      metric("Failed, 24 h", failed == null ? "—" : String(failed), failed ? "problem" : "plain"),
    );
    setChildren(today.body, row);
  }

  function renderAttention(apps: PhoneApp[] | null, runs: RunSummary[] | null): void {
    if (!apps) {
      attention.panel.dataset.attention = "unavailable";
      attention.heading.textContent = "Needs attention";
      setChildren(attention.body, el("p", "gw-quiet", "The phone did not list its apps. Try Refresh."));
      return;
    }
    const rows = attentionList(apps, runs ?? [], device.id);
    if (!rows.length) {
      attention.panel.dataset.attention = runs && apps.length ? "clear" : "partial";
      attention.heading.textContent = runs && apps.length ? "No current issues" : "Needs attention";
      const copy = !runs ? "No app issues reported. Runs could not be checked."
        : apps.length === 0 ? "No apps were reported. Open Apps to check what's available."
        : "No app or run issues in the latest data.";
      setChildren(attention.body, el("p", "gw-quiet", copy));
      return;
    }
    attention.panel.dataset.attention = "actionable";
    attention.heading.textContent = "Needs attention";
    const list = el("ul", "gw-list");
    for (const row of rows.slice(0, 6)) {
      const item = el("li", "gw-item");
      item.dataset.placeId = row.placeId;
      const open = el("a", "gw-row");
      open.href = row.href;
      const text = el("span", "gw-row-text");
      text.append(el("span", "gw-row-title", row.label), el("span", "gw-row-meta", row.reason));
      open.append(statusPip("", row.tone === "danger" ? "problem" : "waiting", "gw-status-dot"), text, icon("chevron", "icon gw-row-chevron"));
      item.append(open);
      list.append(item);
    }
    setChildren(attention.body, list);
    if (rows.length > 6) {
      const more = el("a", "gw-more", `${rows.length - 6} more in Apps`);
      more.href = routeHref({ name: "apps" });
      attention.body.append(more);
    }
  }

  function runRow(run: RunSummary): HTMLElement {
    const item = el("li", "gw-item");
    const open = el("a", "gw-row");
    open.href = routeHref({ name: "run", runId: run.runId, deviceId: device.id });
    const text = el("span", "gw-row-text");
    const where = run.places[0]?.placeId ? appName(run.places[0].placeId) : "";
    const cause = run.status === "failed" && run.cause && run.expected !== true ? causeLabel(run.cause.kind) : "";
    text.append(el("span", "gw-row-title", run.goal || "Run"),
      el("span", "gw-row-meta", [where, relativeTime(run.startedAt), cause].filter(Boolean).join(" · ")));
    const tone = run.expected ? "idle" : pipOfRun(run.status);
    open.append(text, statusPip(run.expected ? "Expected" : statusLabel(run.status), tone, "gw-row-status"));
    item.append(open);
    return item;
  }

  function renderRuns(runs: RunSummary[] | null): void {
    if (!runs) {
      setChildren(recent.body, el("p", "gw-quiet", "Runs are not available from this phone yet."));
      return;
    }
    if (!runs.length) {
      setChildren(recent.body, el("p", "gw-quiet", "No runs yet. Ask the phone something from the Phone page."));
      return;
    }
    const sorted = [...runs].sort((a, b) => b.startedAt - a.startedAt);
    const live = sorted.filter((r) => r.status === "running");
    const done = sorted.filter((r) => r.status !== "running").slice(0, Math.max(3, 7 - live.length));
    const parts: HTMLElement[] = [];
    if (live.length) {
      parts.push(el("h3", "gw-sub", "In progress"));
      const list = el("ul", "gw-list");
      list.append(...live.slice(0, 3).map(runRow));
      parts.push(list);
      parts.push(el("h3", "gw-sub", "Latest"));
    }
    const list = el("ul", "gw-list");
    list.append(...done.map(runRow));
    parts.push(list);
    setChildren(recent.body, ...parts);
  }

  function renderKnowledge(summary: KnowledgeSummary | null): void {
    if (!summary) {
      setChildren(known.body, el("p", "gw-quiet", "Update Cyclone on the phone to see what it knows."));
      return;
    }
    const facts = el("ul", "gw-facts");
    const fact = (name: IconName, text: string): void => {
      const item = el("li");
      item.append(icon(name), el("span", undefined, text));
      facts.append(item);
    };
    fact("map", `${summary.atlas.rooms} rooms and ${summary.atlas.doors} doors in ${summary.atlas.places} places`);
    fact("lock", `${summary.vault.setCount} of ${summary.vault.slotCount} secrets set (values stay on the phone)`);
    fact("book", `${plural(summary.skills.length, "skill")}, ${plural(summary.automations.length, "automation")}`);
    if (summary.guarded) {
      const total = summary.guarded.reduce((sum, row) => sum + row.doors + row.rooms, 0);
      const apps = new Set(summary.guarded.map((row) => row.placeId)).size;
      fact("shield", total ? `${total} guarded doors in ${apps} ${apps === 1 ? "app" : "apps"}, never pressed` : "No guarded doors found yet");
    }
    setChildren(known.body, facts);
  }

  void load();
  return { element, destroy: () => controller.abort() };
}

function pipOfRun(status: string): PipTone {
  if (status === "completed") return "done";
  if (status === "failed") return "problem";
  if (status === "running") return "live";
  if (status === "suspended") return "waiting";
  return "idle";
}
