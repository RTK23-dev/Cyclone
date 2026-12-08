/**
 * Home: the shortest path back to a real run or a reported phone issue. Existing phone
 * operations load independently so an older phone still shows the parts it can answer.
 * Reports and profile diagnostics remain available without competing with everyday work.
 */
import type { GlassContext } from "../app.js";
import { routeHref } from "../core/router.js";
import { phoneDisplayLabel } from "../services/devices.js";
import { phoneState, statusPip, transportLabel, versionLabel } from "../ui/glassWorld.js";
import { workspaceBus } from "../workspace/directory.js";
import { loadApps, type PhoneApp } from "../services/apps.js";
import { getKnowledge, type KnowledgeSummary } from "../services/knowledgeSummary.js";
import { MAIN_PROFILE, profilesApi, type CloakIdentities, type ProfilesDebug } from "../services/profiles.js";
import { appName, causeLabel, listRuns, statusLabel, statusTone, type RunSummary } from "../services/runs.js";
import { actionButton, card, chip, loadingState, statTile } from "../ui/components.js";
import { el, setChildren } from "../ui/dom.js";
import { relativeTime } from "../ui/format.js";
import { icon, type IconName } from "../ui/icons.js";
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
  const element = el("div", "page page-home gw-home v6-home");
  const refresh = actionButton("Refresh", { icon: "refresh", variant: "ghost" });
  const download = actionButton("Download report", { icon: "download" });
  download.disabled = true;
  const links = el("nav", "companion-shortcuts");
  links.setAttribute("aria-label", "Home shortcuts");
  const shortcuts: Array<[string, IconName, "phone" | "apps" | "runs" | "devices"]> = [
    ["Phone", "phone", "phone"], ["Apps", "apps", "apps"], ["Runs", "runs", "runs"], ["Devices", "plug", "devices"],
  ];
  for (const [label, glyph, name] of shortcuts) {
    const link = el("a", "companion-shortcut");
    link.href = routeHref({ name });
    const bubble = el("span", "companion-shortcut-icon");
    bubble.append(icon(glyph));
    link.append(bubble, el("span", undefined, label));
    links.append(link);
  }
  const ask = actionButton("Ask Cyclone", { icon: "chat", variant: "primary" });
  ask.classList.add("gw-ask-button");
  ask.addEventListener("click", () => workspaceBus.askAi(null));
  const hero = el("header", "gw-hero");
  const heroText = el("div", "gw-hero-text");
  const summary = el("p", "gw-hero-line");
  heroText.append(el("h1", "gw-hero-title page-title", "Home"), summary);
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
  const gate = deviceGate(ctx);
  if (gate || !ctx.device) {
    const holder = el("div", "gw-panel gw-gate");
    holder.append(gate ?? el("div"));
    element.append(...(ctx.devices.length ? [fleet] : []), holder);
    refresh.addEventListener("click", () => void ctx.refreshDevices());
    return { element, destroy() {} };
  }
  element.append(fleet);
  const device = ctx.device;
  const stats = el("div", "stats stats-4");
  const attention = card("home-attention");
  const recent = card("home-runs");
  const featured = el("section", "v6-home-feature");
  const runNotice = el("p", "muted v6-home-notice");
  runNotice.setAttribute("role", "status");
  const appsNotice = el("p", "muted v6-home-notice");
  appsNotice.setAttribute("role", "status");
  const known = card("home-knowledge");
  const cloak = card("home-cloak-profiles");
  const health = card("home-profile-health");
  const trend = card("home-trend");
  trend.hidden = true;
  const activity = el("section", "v6-home-activity");
  activity.setAttribute("aria-label", "Continue your work");
  activity.append(featured, runNotice, attention, appsNotice, recent);
  const diagnostics = el("details", "v3-home-diagnostics v6-home-diagnostics");
  const detailGrid = el("div", "v6-home-detail-grid");
  detailGrid.append(known, stats, trend, cloak, health);
  diagnostics.append(el("summary", "v3-disclosure-label", "Phone details and report"), detailGrid, download);
  element.append(activity, links, diagnostics);
  let controller = new AbortController();
  let destroyed = false;
  let checkingHealth = false;
  let apps: PhoneApp[] | null = null;
  let runs: RunSummary[] | null = null;
  let appsSettled = false;
  let runsSettled = false;
  let runsOutdated = false;
  let knownSettled = false;
  let cloakSettled = false;
  let knowledge: KnowledgeSummary | null = null;
  let cloakOverview: CloakIdentities | null = null;
  attention.dataset.attention = "checking";
  setChildren(attention, el("h2", "card-title", "Needs attention"), loadingState("Checking apps…"));
  setChildren(featured, loadingState("Loading runs…"));
  setChildren(known, el("h2", "card-title", "Knowledge"), loadingState("Checking knowledge…"));
  setChildren(cloak, el("h2", "card-title", "Cyclone Cloak profiles"), loadingState("Checking profile bindings…"));
  renderHealthIdle();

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
    if (!ctx.devices.length || ctx.devicesError) {
      fleet.hidden = true;
      return;
    }
    const cards = ctx.devices.map((d) => {
      const state = phoneState(d);
      const selected = ctx.device?.id === d.id;
      const phoneLabel = phoneDisplayLabel(d, ctx.devices);
      const tile = el("article", `gw-phone${selected ? " is-selected" : ""}${state.ready ? "" : " is-unready"}`);
      tile.dataset.deviceId = d.id;
      const pick = el("button", "gw-phone-pick");
      pick.type = "button";
      pick.setAttribute("aria-pressed", String(selected));
      pick.setAttribute("aria-label", selected ? `${phoneLabel}, shown below` : `Show ${phoneLabel} below`);
      const glyph = el("span", "gw-phone-icon");
      glyph.append(icon("phone"));
      const names = el("span", "gw-phone-names");
      names.append(el("span", "gw-phone-name", phoneLabel), el("span", "gw-phone-model", d.model && d.model !== d.name ? d.model : versionLabel(d)));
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
      go.href = routeHref(state.ready ? { name: "phone", deviceId: d.id } : { name: "devices" });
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
    refresh.setAttribute("aria-busy", "true");
    let fetchedApps: PhoneApp[] | null = null;
    let fetchedRuns: RunSummary[] | null = null;
    let fetchedKnowledge: KnowledgeSummary | null = null;
    await Promise.all([
      loadApps(ctx.client, device.id, signal).then((c) => c.apps).catch(() => null).then((value) => {
        if (signal.aborted) return;
        fetchedApps = value;
        appsNotice.textContent = value === null && apps !== null ? "Apps could not refresh. Showing the last loaded data." : "";
        if (value !== null || !appsSettled) apps = value;
        appsSettled = true;
        renderAttention(apps, runsOutdated ? null : runs, runsSettled);
        renderStats(apps, runs);
      }),
      listRuns(ctx.client, device.id, "all", 100, signal).catch(() => null).then((value) => {
        if (signal.aborted) return;
        fetchedRuns = value;
        runNotice.textContent = value === null && runs !== null ? "Runs could not refresh. Showing the last loaded data." : "";
        runsOutdated = value === null;
        const wasSettled = runsSettled;
        runsSettled = true;
        if (value !== null || !wasSettled) {
          runs = value;
          renderRuns(runs);
          renderTrend(runs);
        }
        summary.textContent = fleetLine(runsOutdated ? null : runs);
        renderFleet(runsOutdated ? null : runs);
        if (appsSettled) renderAttention(apps, value, true);
        renderStats(apps, runs);
      }),
      getKnowledge(ctx.client, device.id, signal).catch(() => null).then((value) => {
        if (signal.aborted) return;
        fetchedKnowledge = value;
        if (value !== null || !knownSettled) {
          knowledge = value;
          renderKnowledge(knowledge);
        } else if (knowledge) {
          renderKnowledge(knowledge, true);
        }
        knownSettled = true;
      }),
      profilesApi.cloakIdentities(ctx.client, device.id, signal).catch(() => null).then((value) => {
        if (signal.aborted) return;
        if (value !== null || !cloakSettled) {
          cloakOverview = value;
          renderCloakProfiles(cloakOverview);
        } else if (cloakOverview) {
          renderCloakProfiles(cloakOverview);
          cloak.append(el("p", "muted v6-home-notice", "Profile bindings could not refresh. Showing the last loaded data."));
        }
        cloakSettled = true;
      }),
    ]);
    if (signal.aborted) return;
    latest = homeReport(ctx.version, { name: device.name, mobileVersion: device.mobileVersion ?? null }, fetchedApps, fetchedRuns, fetchedKnowledge, Date.now());
    download.disabled = false;
    refresh.removeAttribute("aria-busy");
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
    if (checkingHealth) return;
    checkingHealth = true;
    setChildren(health, el("h2", "card-title", "Profiles health"), loadingState("Collecting the debug file on the phone…"));
    const result = await profilesApi.debug(ctx.client, device.id).then((value) => ({ value }), (error: unknown) => ({ error }));
    checkingHealth = false;
    if (destroyed) return;
    if ("error" in result) {
      renderHealthIdle();
      health.append(el("p", "muted", "The phone couldn't send its profile debug file. Try again when it's ready."));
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
      trend.hidden = true;
      return;
    }
    const bars = runsPerDay(runs, Date.now());
    const most = Math.max(1, ...bars.map((bar) => bar.finished + bar.failed + bar.other));
    const chart = el("div", "trend-chart");
    chart.setAttribute("role", "img");
    const chartSummary = bars.map((bar) =>
      `${bar.label}: ${bar.finished} finished, ${bar.failed} failed${bar.other ? `, ${bar.other} other` : ""}`,
    );
    chart.setAttribute("aria-label", chartSummary.join("; "));
    for (const bar of bars) {
      const column = el("div", "trend-day");
      const stack = el("div", "trend-stack");
      for (const [kind, count] of [["other", bar.other], ["failed", bar.failed], ["finished", bar.finished]] as const) {
        if (!count) continue;
        const segment = el("div", `trend-seg trend-${kind}`);
        segment.style.height = `${Math.round((count / most) * 100)}%`;
        segment.title = `${count} ${kind === "other" ? "stopped or expected" : kind}`;
        stack.append(segment);
      }
      column.append(stack, el("span", "trend-label", bar.label));
      chart.append(column);
    }
    const legend = el("div", "trend-legend");
    legend.append(chip("Finished", "success"), chip("Failed", "danger"), chip("Stopped or expected", "neutral"));
    setChildren(trend, el("h2", "card-title", "Runs, last 7 days"), chart, legend);
    trend.hidden = false;
  }

  function renderStats(apps: PhoneApp[] | null, runs: RunSummary[] | null): void {
    const mapped = apps?.filter((a) => a.mapStatus !== "unmapped").length;
    const day = Date.now() - 86_400_000;
    const today = runs?.filter((r) => r.startedAt >= day) ?? null;
    const failed = today?.filter((r) => r.status === "failed" && r.expected !== true).length;
    setChildren(
      stats,
      statTile("Apps mapped", apps ? `${mapped} of ${apps.length}` : "—"),
      statTile("Runs today", today ? String(today.length) : "—"),
      statTile("Failed today", failed == null ? "—" : String(failed), failed ? "danger" : "neutral"),
    );
  }

  function renderAttention(apps: PhoneApp[] | null, runs: RunSummary[] | null, settled: boolean): void {
    attention.hidden = false;
    const title = el("h2", "card-title", "Needs attention");
    if (!apps) {
      attention.dataset.attention = "unavailable";
      if (attention.nextElementSibling !== appsNotice) activity.insertBefore(attention, appsNotice);
      setChildren(attention, title, el("p", "muted", "The phone did not list its apps. Try Refresh."));
      return;
    }
    const rows = attentionList(apps, runs ?? [], device.id);
    if (!rows.length) {
      if (!settled) {
        attention.dataset.attention = "checking";
        setChildren(attention, title, loadingState("Checking runs…"));
        return;
      }
      attention.dataset.attention = runs && apps.length ? "clear" : "partial";
      // The exact Runs notice already carries failed/partial state. Do not duplicate it under “Needs attention”.
      attention.hidden = true;
      return;
    }
    const list = el("ul", "home-list");
    for (const row of rows.slice(0, 3)) {
      const item = el("li", "home-row");
      item.dataset.placeId = row.placeId;
      const open = el("a", "home-link");
      open.href = row.href;
      open.append(el("strong", undefined, row.label), chip(row.reason, row.tone));
      item.append(open);
      list.append(item);
    }
    attention.dataset.attention = "actionable";
    if (attention.nextElementSibling !== featured) activity.insertBefore(attention, featured);
    setChildren(attention, title, list);
    if (rows.length > 3) {
      const more = el("a", "home-more", `See ${rows.length - 3} more in Apps`);
      more.href = routeHref({ name: "apps", filter: "attention" });
      attention.append(more);
    }
  }

  function runLink(run: RunSummary, prominent = false): HTMLAnchorElement {
    const open = el("a", prominent ? "home-link v6-home-feature-link" : "home-link");
    open.href = routeHref({ name: "run", runId: run.runId, deviceId: device.id });
    const names = el("span", "device-names");
    names.append(el("span", "device-name", run.goal || "Run"),
      el("span", "muted", prominent ? `${device.name} · ${relativeTime(run.startedAt)}` : relativeTime(run.startedAt)));
    open.append(names, chip(run.expected ? "Expected" : statusLabel(run.status), run.expected ? "neutral" : statusTone(run.status)));
    if (prominent) open.append(icon("chevron"));
    return open;
  }

  function renderRuns(runs: RunSummary[] | null): void {
    const active = document.activeElement;
    const runHref = active?.tagName === "A" && (featured.contains(active) || recent.contains(active))
      ? (active as HTMLAnchorElement).href : null;
    recent.hidden = true;
    if (!runs) {
      setChildren(featured, el("h2", "card-title", "Runs"), el("p", "muted", "Runs are not available from this phone yet."));
      return;
    }
    if (!runs.length) {
      const open = el("a", "home-more", "Open Phone");
      open.href = routeHref({ name: "phone", deviceId: device.id });
      setChildren(featured, el("h2", "card-title", "No runs yet"), open);
      return;
    }
    const ordered = [...runs].sort((a, b) => b.startedAt - a.startedAt || a.runId.localeCompare(b.runId));
    const current = ordered.find((run) => run.status === "running" || run.status === "suspended");
    const focusRun = current ?? ordered[0]!;
    const title = current?.status === "suspended" ? "Waiting run" : current ? "Current run" : "Latest run";
    setChildren(featured, el("h2", "card-title", title), runLink(focusRun, true));
    const remaining = ordered.filter((run) => run.runId !== focusRun.runId);
    const isActive = (run: RunSummary) => run.status === "running" || run.status === "suspended";
    const runList = (rows: RunSummary[]) => {
      const list = el("ul", "home-list");
      for (const run of rows.slice(0, 3)) {
        const item = el("li", "home-row");
        item.append(runLink(run));
        list.append(item);
      }
      return list;
    };
    const recentParts: HTMLElement[] = [];
    if (current) {
      // The focused active run is shown once above; retain the approved live count and list any other active work.
      const activeCount = ordered.filter(isActive).length;
      recentParts.push(el("h2", "card-title", `In progress · ${activeCount}`));
      const otherActive = runList(remaining.filter(isActive));
      if (otherActive.childNodes.length) recentParts.push(otherActive);
    }
    const history = runList(remaining.filter((run) => !isActive(run)));
    if (history.childNodes.length) recentParts.push(el("h2", "card-title", "Recent runs"), history);
    const all = el("a", "home-more", "All runs");
    all.href = routeHref({ name: "runs" });
    setChildren(recent, ...recentParts, all);
    recent.hidden = false;
    if (runHref) {
      const replacement = [...featured.querySelectorAll("a"), ...recent.querySelectorAll("a")]
        .find((link) => link.href === runHref);
      (replacement ?? all).focus({ preventScroll: true });
    }
  }

  function renderKnowledge(summary: KnowledgeSummary | null, stale = false): void {
    const title = el("h2", "card-title", "Knowledge");
    if (!summary) {
      setChildren(known, title, el("p", "muted", "Update Cyclone on the phone to see what it knows."));
      return;
    }
    const facts = el("ul", "home-facts");
    const fact = (name: Parameters<typeof icon>[0], text: string): void => {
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
    const more = el("a", "home-more", "Open Knowledge");
    more.href = routeHref({ name: "knowledge" });
    setChildren(known, title, facts, more);
    if (stale) known.append(el("p", "muted v6-home-notice", "Knowledge could not refresh. Showing the last loaded data."));
  }

  refresh.addEventListener("click", () => void load());
  void load();
  return { element, destroy: () => { destroyed = true; controller.abort(); } };
}
