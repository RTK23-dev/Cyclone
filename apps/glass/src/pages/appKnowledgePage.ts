/**
 * App → Scenarios and App → Versions (V5 plan 04). The phone computes both: scenarios are known routes from the app's
 * entry room to each destination, with health from the runs that went there; versions say which app versions the map
 * was learned on and which doors may be stale after an update. Glass lays them out and links into the Map and Runs.
 */
import { appIdentityIcon } from "../ui/appIdentity.js";
import { dictionaryView, type DictionaryViewState } from "../ui/dictionaryView.js";
import { abilitiesView, tryItGoal } from "../ui/abilitiesView.js";
import { loadManual, manualFileName } from "../services/manual.js";
import { editDictionary, loadDictionary, type AppDictionaryView } from "../services/dictionary.js";
import type { GlassContext } from "../app.js";
import { routeHref, type AppTab, type Route } from "../core/router.js";
import { loadApps, scenarioSummary, statusLabel as appStatusLabel, statusTone as appStatusTone, versionLabel, type PhoneApp } from "../services/apps.js";
import { GatewayError } from "../services/gateway.js";
import {
  getScenarios,
  getVersions,
  healthLabel,
  kindLabel,
  staleDays,
  healthTone,
  versionText,
  type AppVersions,
  type Scenario,
  type ScenarioList,
} from "../services/knowledge.js";
import { listRuns, roomLabel, statusLabel as runStatusLabel, statusTone as runStatusTone, type RunSummary } from "../services/runs.js";
import { phoneClient } from "../services/phone.js";
import { toMapsDocument } from "../maps/atlasDocument.js";
import { toViewModel, type AtlasScreen, type AtlasViewModel, type Persona } from "../maps/atlasViewModel.js";
import { coverageReport, deriveZones } from "../maps/zones.js";
import { actionButton, card, chip, emptyState, errorState, loadingState, searchInput, segmented, statTile } from "../ui/components.js";
import { runRow, runsError } from "./runsPage.js";
import { getKnowledge, type VaultSlot } from "../services/knowledgeSummary.js";
import { GROUND_LABEL, GROUND_TONE, loadSkills, skillScreens, type SkillView } from "../services/skills.js";
import { runListing } from "../services/market.js";
import { appIssues } from "../services/issues.js";
import { el, link, setChildren } from "../ui/dom.js";
import { relativeTime } from "../ui/format.js";
import { icon } from "../ui/icons.js";
import { deviceGate } from "./deviceGate.js";
import type { GlassPage } from "./page.js";

type KnowledgeTab = Exclude<AppTab, "map">;
type ScreensViewState = {
  query: string;
  persona: Persona;
  selected: Partial<Record<Persona, string>>;
  returnFocus?: string;
};
// UI-only return state, isolated by the in-memory gateway session, device and app.
const screensByClient = new WeakMap<GlassContext["client"], Map<string, ScreensViewState>>();
function screensState(client: GlassContext["client"], deviceId: string, placeId: string): ScreensViewState {
  let views = screensByClient.get(client);
  if (!views) screensByClient.set(client, views = new Map());
  const key = JSON.stringify([deviceId, placeId]);
  let view = views.get(key);
  if (!view) {
    if (views.size >= 24) views.delete(views.keys().next().value!);
    views.set(key, view = { query: "", persona: "mapping", selected: {} });
  }
  return view;
}

function screenSeen(value: string | null): string | null {
  const ms = value ? Date.parse(value) : NaN;
  return Number.isFinite(ms) && ms > 0 ? relativeTime(ms) : null;
}

function pathKey(from: string, to: string): string {
  return `${from}>${to}`;
}

function pathEvidence(
  scenario: Scenario, versions: AppVersions | null, edges: Map<string, { guarded: boolean; outdated: boolean }>,
): { label: string; tone: "success" | "warning" | "neutral"; detail: string } {
  const relevant = scenario.route.slice(1).map((room, i) => edges.get(pathKey(scenario.route[i]!, room)));
  if (scenario.danger || relevant.some((edge) => edge?.guarded)) {
    return { label: "Review", tone: "warning", detail: "Includes a guarded action" };
  }
  if (scenario.health === "warning" || scenario.health === "critical") {
    return { label: "Review", tone: "warning", detail: "Recent runs need review" };
  }
  if (scenario.health !== "passing" || !Number.isFinite(scenario.lastVerifiedAt) || (scenario.lastVerifiedAt ?? 0) <= 0) {
    return { label: "Unknown", tone: "neutral", detail: "No confirmed run recorded" };
  }
  const installed = versions?.installedVersion?.versionName;
  if (!scenario.appVersion || !installed) return { label: "Unknown", tone: "neutral", detail: "Version match not known" };
  if (scenario.appVersion !== installed || relevant.some((edge) => edge?.outdated)) {
    return { label: "Review", tone: "warning", detail: "Checked on a different version" };
  }
  if (relevant.some((edge) => !edge)) return { label: "Unknown", tone: "neutral", detail: "Some steps aren't in this map" };
  if (staleDays(scenario.lastVerifiedAt, Date.now()) != null) {
    return { label: "Review", tone: "warning", detail: `Last worked ${relativeTime(scenario.lastVerifiedAt)}; check again` };
  }
  return { label: "Verified", tone: "success", detail: `Last worked ${relativeTime(scenario.lastVerifiedAt)} · version ${scenario.appVersion}` };
}

const TAB_PURPOSE: Record<KnowledgeTab, [string, string]> = {
  coverage: ["Coverage", ""],
  skills: ["Saved skills", "Check whether a learned route is verified or needs another look."],
  screens: ["Screens", ""],
  scenarios: ["Scenarios", "Compare paths to a destination and review the last recorded outcome."],
  versions: ["App changes", "Compare installed and recorded versions before relying on an old map."],
  runs: ["Runs in this app", "Open a recorded run to see its outcome and evidence for this phone."],
  issues: ["Open issues", "Find what is still broken and review the linked evidence."],
  dictionary: ["Dictionary", "Find the terms Cyclone recognizes for this app."],
  abilities: ["Abilities", "Check the scope and evidence before asking Cyclone to use one."],
};

export function appTabs(placeId: string, active: AppTab): HTMLElement {
  const tabs = el("nav", "tabs");
  tabs.setAttribute("aria-label", "App views");
  const items: Array<[AppTab, string]> = [["map", "Map"], ["coverage", "Coverage"]];
  if (placeId.startsWith("package:")) items.push(["abilities", "Abilities"], ["skills", "Skills"], ["runs", "Runs"], ["versions", "Changes"], ["scenarios", "Scenarios"], ["screens", "Screens"], ["dictionary", "Dictionary"], ["issues", "Issues"]);
  else items.push(["screens", "Screens"]);
  for (const [tab, label] of items) {
    if (tab === active) {
      const current = el("span", "tab active", label);
      current.setAttribute("aria-current", "page");
      tabs.append(current);
    } else {
      tabs.append(link(label, `#/apps/${encodeURIComponent(placeId)}/${tab}`, "tab"));
    }
  }
  return tabs;
}

export function createAppKnowledgePage(
  ctx: GlassContext,
  route: Extract<Route, { name: "app" }> & { tab: KnowledgeTab },
  deps: { fetch?: typeof fetch } = {},
): GlassPage {
  const placeId = route.placeId;
  const element = el("div", "page page-app page-knowledge");
  const back = link("", ctx.appsBackHref ?? "#/apps", "back-link");
  back.append(icon("back"), el("span", undefined, "Apps"));
  element.append(back);
  const gate = deviceGate(ctx);
  if (gate || !ctx.device) {
    element.append(gate ?? el("div"));
    return { element, destroy() {} };
  }
  const deviceId = ctx.device.id;
  const controller = new AbortController();
  const header = el("header", "app-header");
  const body = el("div", "knowledge-body");
  const [viewTitle, viewPurpose] = TAB_PURPOSE[route.tab];
  const intro = el("section", "v3-app-view-intro");
  element.dataset.appTab = route.tab;
  intro.append(el("h2", "v3-section-title", viewTitle));
  if (viewPurpose) intro.append(el("p", "muted", viewPurpose));
  element.append(header, appTabs(placeId, route.tab), intro, body);
  renderHeader(null);
  setChildren(body, loadingState(`Loading ${route.tab} from the phone…`));
  let scenarioView: "cards" | "board" = "cards";
  const screenView: ScreensViewState = route.tab === "screens" ? screensState(ctx.client, deviceId, placeId) : { query: "", persona: "mapping" as Persona, selected: {} };
  let screensPersona: Persona = screenView.persona;
  let scenariosPersona: Persona = "mapping";

  function supporting(label: string, ...content: HTMLElement[]): HTMLDetailsElement {
    const details = el("details", "v4-app-supporting");
    details.append(el("summary", "v3-disclosure-label", label), ...content);
    return details;
  }
  function renderHeader(app: PhoneApp | null): void {
    const title = el("div", "app-title-row");
    const label = app?.label ?? placeId.slice(placeId.indexOf(":") + 1);
    const avatar = appIdentityIcon(placeId, "header");
    const names = el("div", "app-names");
    names.append(el("h1", "page-title", label), el("p", "page-subtitle", app?.packageName ?? placeId));
    title.append(avatar, names);
    if (app) {
      const facts = el("div", "app-facts");
      if (app.installedVersion) facts.append(chip(`Installed ${versionLabel(app.installedVersion)}`, "neutral"));
      facts.append(chip(appStatusLabel(app), appStatusTone(app)));
      const scenarios = scenarioSummary(app);
      if (scenarios) facts.append(chip(scenarios.text, scenarios.tone));
      names.append(facts);
    }
    setChildren(header, title);
  }

  const showMap = (rooms: string[]): void => ctx.navigate({ name: "app", placeId, tab: "map", route: rooms });

  const load = async (): Promise<void> => {
    void loadApps(ctx.client, deviceId)
      .then((catalog) => renderHeader(catalog.apps.find((app) => app.placeId === placeId) ?? null))
      .catch(() => undefined);
    try {
      if (route.tab === "scenarios") await loadScenarios();
      else if (route.tab === "versions") renderVersions(await getVersions(ctx.client, deviceId, placeId, controller.signal));
      else if (route.tab === "screens") await loadScreens();
      else if (route.tab === "coverage") await loadCoverage();
      else if (route.tab === "issues") await loadIssues();
      else if (route.tab === "skills") await loadSkillsTab();
      else if (route.tab === "dictionary") await loadDictionaryTab();
      else if (route.tab === "abilities") await loadAbilitiesTab();
      else await loadRuns();
    } catch (error) {
      if ((error as { name?: string })?.name === "AbortError") return;
      setChildren(body, route.tab === "runs" ? runsError(error, () => void load()) : knowledgeError(error, () => void load()));
    }
  };

  async function loadIssues(): Promise<void> {
    const signal = controller.signal;
    const [versions, scenarios, runs, rooms] = await Promise.all([
      getVersions(ctx.client, deviceId, placeId, signal).catch(() => null),
      getScenarios(ctx.client, deviceId, placeId, "mapping", signal).catch(() => null),
      listRuns(ctx.client, deviceId, "failed", 100, signal).catch(() => null),
      phoneClient(ctx, deviceId, deps.fetch)
        .get(placeId as never, "mapping")
        .then((document) => toViewModel(toMapsDocument(document)).screens.map((screen) => ({ screenId: screen.screenId, confidence: screen.confidence })))
        .catch(() => null),
    ]);
    if (signal.aborted) return;
    if (!versions && !scenarios && !runs && !rooms) throw new GatewayError("PHONE_UNAVAILABLE", "The phone did not answer.", 0, true);
    const unavailable = [
      versions === null ? "versions" : "",
      scenarios === null ? "scenarios" : "",
      runs === null ? "run history" : "",
      rooms === null ? "map" : "",
    ].filter(Boolean);
    const issues = appIssues({ placeId, versions, scenarios, runs, rooms });
    if (!issues.length) {
      const complete = !!versions && !!scenarios && !!runs && !!rooms;
      setChildren(body, emptyState({icon: "map", tone: complete ? "success" : "neutral",
        title: complete ? "No open issues" : "No issues in available data",
        body: complete ? "The latest checks found no map, scenario or run issues." : "One or more checks did not answer. Refresh the page to try again."}));
      return;
    }
    const counts = { critical: 0, warning: 0, info: 0 };
    issues.forEach((issue) => counts[issue.severity]++);
    const stats = el("div", "stats stats-4");
    stats.append(
      statTile("Critical", String(counts.critical), counts.critical ? "danger" : "neutral"),
      statTile("Warnings", String(counts.warning), counts.warning ? "warning" : "neutral"),
      statTile("Notes", String(counts.info)),
      statTile(unavailable.length ? "Reported issues" : "Open issues", String(issues.length)),
    );
    const list = el("div", "issue-list");
    for (const issue of issues) {
      const node = card(`issue-card issue-${issue.severity}`);
      node.dataset.issueId = issue.id;
      const top = el("div", "scenario-top");
      top.append(el("h2", "scenario-title", issue.title), chip(issue.severity === "critical" ? "Critical" : issue.severity === "warning" ? "Warning" : "Note", issue.severity === "critical" ? "danger" : issue.severity === "warning" ? "warning" : "neutral"));
      const act = actionButton(issue.action.label, { icon: issue.action.kind === "run" ? "runs" : "map" });
      const action = issue.action;
      act.addEventListener("click", () => {
        if (action.kind === "run") ctx.navigate({ name: "run", runId: action.runId, deviceId });
        else if (action.kind === "map") ctx.navigate({ name: "app", placeId, tab: "map", route: action.rooms });
        else ctx.navigate({ name: "app", placeId, tab: action.tab });
      });
      node.append(top, el("p", "muted", issue.detail), act);
      list.append(node);
    }
    const partial = unavailable.length
      ? el("p", "muted v4-issues-partial", `Some checks did not answer: ${unavailable.join(", ")}.`)
      : null;
    setChildren(body, partial, list, supporting("Issue totals", stats));
  }

  /**
   * Skills (plan 23): the owner's saved skills that work in this app, each with its health on the map and the saved way
   * to where it works. Show on the map draws that way on the Taught map; Run starts it on the phone like any Ask.
   */
  const dictionaryState: DictionaryViewState = { showHidden: false, renaming: null };
  let dictionary: AppDictionaryView | null = null;

  async function loadDictionaryTab(): Promise<void> {
    dictionary = await loadDictionary(ctx.client, deviceId, placeId, controller.signal);
    if (controller.signal.aborted) return;
    paintDictionary();
  }

  function paintDictionary(message?: string): void {
    if (!dictionary) return;
    const view = dictionaryView(dictionary, dictionaryState, {
      edit: (action, id, extra) => {
        void editDictionary(ctx.client, deviceId, placeId, action, id, extra)
          .then((next) => { dictionary = next; paintDictionary(); })
          .catch((error: unknown) => paintDictionary((error as { message?: string })?.message ?? "The phone refused that change."));
      },
    }, () => paintDictionary());
    setChildren(body, message ? el("p", "form-error", message) : null, view);
  }

  /** Abilities (plan 36 §10): what you can do in the app, the self-quiz, Map deeper, Try it and Export. */
  let abilityQuery = "";
  let abilityGeneration = 0;
  async function loadAbilitiesTab(note?: string): Promise<void> {
    const generation = ++abilityGeneration;
    let view;
    try {
      view = await loadManual(ctx.client, deviceId, placeId, abilityQuery, controller.signal);
    } catch (error) {
      if (controller.signal.aborted || generation !== abilityGeneration) return;
      throw error;
    }
    if (controller.signal.aborted || generation !== abilityGeneration) return;
    const searchForm = body.querySelector(".ability-search");
    const focusBefore = globalThis.document?.activeElement;
    const oldInput = searchForm?.querySelector("input");
    const oldSubmit = searchForm?.querySelector("button");
    const focus = focusBefore && focusBefore === oldInput ? "input" : focusBefore && focusBefore === oldSubmit ? "button" : null;
    const caret = focus === "input" ? oldInput?.selectionEnd : null;
    setChildren(body, abilitiesView(view, abilityQuery, {
      search: (query) => {
        abilityQuery = query.trim();
        void loadAbilitiesTab().catch((error) => setChildren(body, knowledgeError(error, () => void load())));
      },
      mapDeeper: () => {
        void phoneClient(ctx, deviceId, deps.fetch).mappingStart(placeId as never, { identity: "own", budget: "30m", deeper: true })
          .then(() => ctx.navigate({ name: "app", placeId, tab: "map" }))
          .catch((error: unknown) => void loadAbilitiesTab(error instanceof Error ? error.message : String(error)));
      },
      tryIt: (ability) => {
        void phoneClient(ctx, deviceId, deps.fetch).askStart(tryItGoal(ability, view.appLabel || placeId))
          .then(() => void loadAbilitiesTab(`Started on the phone: ${ability.name}. Follow it on the Phone page.`))
          .catch((error: unknown) => void loadAbilitiesTab(error instanceof Error ? error.message : String(error)));
      },
      exportManual: () => downloadText(manualFileName(view), view.markdown),
    }, note));
    if (focus) {
      const current = body.querySelector<HTMLElement>(`.ability-search ${focus}`);
      current?.focus({ preventScroll: true });
      if (focus === "input" && caret != null) (current as HTMLInputElement | null)?.setSelectionRange(caret, caret);
    }
  }

  async function loadSkillsTab(): Promise<void> {
    const list = await loadSkills(ctx.client, deviceId, controller.signal);
    if (controller.signal.aborted) return;
    const here = list.skills.filter((skill) => skill.placeId === placeId);
    const loose = list.skills.filter((skill) => !skill.placeId).length;
    if (!here.length) {
      setChildren(body, emptyState({
        icon: "star",
        title: "No skills in this app yet",
        body: "Finish a run in this app on the phone and press Save skill. Cyclone remembers where the skill works on the map and keeps it there.",
      }), loose ? el("p", "muted table-note", `${loose} saved ${loose === 1 ? "skill is" : "skills are"} not tied to an app yet (saved before skills were grounded).`) : null);
      return;
    }
    const counts = { grounded: 0, partial: 0, "needs-recheck": 0, "not-grounded": 0 };
    here.forEach((skill) => counts[skill.ground]++);
    const stats = el("div", "stats stats-4");
    stats.append(
      statTile("Skills", String(here.length)),
      statTile("Route known", String(counts.grounded), "success"),
      statTile("Destination known", String(counts.partial), "accent"),
      statTile("Needs re-check", String(counts["needs-recheck"]), counts["needs-recheck"] ? "warning" : "neutral"),
    );
    const cards = el("div", "skill-list");
    const rank = { "needs-recheck": 0, "not-grounded": 1, partial: 2, grounded: 3 };
    for (const skill of [...here].sort((a, b) => rank[a.ground] - rank[b.ground])) cards.append(skillCard(skill));
    setChildren(body, cards, supporting("Skill totals and route checks", stats, el("p", "muted table-note",
      "A saved route is checked on each run. Needs re-check means Cyclone no longer knows where the skill works.")));
  }

  function skillCard(skill: SkillView): HTMLElement {
    const node = card("skill-card");
    node.dataset.skillId = skill.skillId;
    const head = el("div", "skill-head");
    head.append(icon("star", "skill-glyph"), el("h3", "skill-name", skill.name), chip(GROUND_LABEL[skill.ground], GROUND_TONE[skill.ground]));
    node.append(head, el("p", "muted skill-detail", skill.detail));
    if (skill.route.length) {
      const way = el("ol", "skill-way");
      way.setAttribute("role", "list");
      skill.route.forEach((point, i) => {
        if (i > 0) {
          const arrow = el("li", "skill-arrow", "→");
          arrow.setAttribute("aria-hidden", "true");
          way.append(arrow);
        }
        const item = el("li", `skill-stop${i === skill.route.length - 1 ? " destination" : ""}${point.screenId ? "" : " unknown"}`);
        item.append(el("span", "skill-stop-index", String(i + 1)), el("span", undefined, point.title));
        way.append(item);
      });
      node.append(way);
    }
    const facts = el("div", "skill-facts muted");
    if (skill.finishSteps) facts.append(el("span", undefined, `About ${skill.finishSteps} step${skill.finishSteps === 1 ? "" : "s"} of work at the destination`));
    if (skill.savedAt) facts.append(el("span", undefined, `Saved ${relativeTime(skill.savedAt)}`));
    if (skill.finishSteps || skill.savedAt) node.append(facts);
    const actions = el("div", "skill-actions");
    const screens = skillScreens(skill);
    if (screens.length) {
      const show = actionButton("Show on the map", { icon: "map" });
      show.addEventListener("click", () => ctx.navigate({ name: "app", placeId, tab: "map", route: screens, skill: skill.skillId }));
      actions.append(show);
    }
    const run = actionButton("Run on the phone", { icon: "play", variant: "primary" });
    const note = el("span", "muted skill-note");
    run.addEventListener("click", async () => {
      run.disabled = true;
      try {
        await runListing(ctx.client, deviceId, skill.skillId, {});
        note.textContent = "Started on the phone. Follow it on the Phone page.";
      } catch (error) {
        run.disabled = false;
        note.textContent = error instanceof Error ? error.message : String(error);
      }
    });
    actions.append(run, note);
    node.append(actions);
    return node;
  }

  /** Coverage (plan 22 §4.2): confidence, freshness, unconfirmed and blocked, per zone. Never "% of the app". */
  async function loadCoverage(): Promise<void> {
    const signal = controller.signal;
    const [document, versions, scenarios] = await Promise.all([
      phoneClient(ctx, deviceId, deps.fetch).get(placeId as never, "mapping"),
      placeId.startsWith("package:") ? getVersions(ctx.client, deviceId, placeId, signal).catch(() => null) : Promise.resolve(null),
      placeId.startsWith("package:") ? getScenarios(ctx.client, deviceId, placeId, "mapping", signal).catch(() => null) : Promise.resolve(null),
    ]);
    if (signal.aborted) return;
    const model = toViewModel(toMapsDocument(document));
    if (!model.screens.length) {
      setChildren(body, emptyState({ icon: "map", title: "Nothing mapped yet", body: "Start a mapping pass from the Map tab, or press Learn on a run. Coverage appears as soon as Cyclone knows a place." }));
      return;
    }
    const zones = deriveZones(model, scenarios?.entryScreenId ?? null);
    const report = coverageReport(model, zones, versions);
    const pct = (value: number | null): string => (value == null ? "—" : `${Math.round(value * 100)}%`);
    const tiles = el("div", "stats stats-4 coverage-stats");
    tiles.append(
      statTile("Screen groups", `${report.scenariosKnown} / 3`, report.scenariosKnown === 3 ? "success" : "neutral"),
      statTile("Zones", String(report.zones)),
      statTile("Places", String(report.places)),
      statTile("Doors", String(report.doors)),
      statTile("Confidence", pct(report.confidence), (report.confidence ?? 0) >= 0.85 ? "success" : (report.confidence ?? 0) >= 0.6 ? "warning" : "danger"),
      statTile("On the installed version", pct(report.currentShare), report.currentShare == null ? "neutral" : report.currentShare >= 0.9 ? "success" : "warning"),
      statTile("Unconfirmed", String(report.unconfirmed), report.unconfirmed ? "warning" : "success"),
      statTile("Blocked for mapping", String(report.blocked), report.blocked ? "danger" : "neutral"),
    );
    const lanes = card("coverage-lanes");
    lanes.append(el("h2", "card-title", "Screen groups"));
    for (const lane of zones.lanes) {
      const row = el("div", "coverage-row");
      const known = lane.screenIds.length > 0;
      row.append(el("span", "coverage-name", lane.label),
        el("span", "coverage-num", known ? `${lane.screenIds.length} place${lane.screenIds.length === 1 ? "" : "s"}` : "Not mapped yet"));
      lanes.append(row);
    }
    const table = card("coverage-zones");
    table.append(el("h2", "card-title", "Zones"));
    const head = el("div", "coverage-row coverage-head");
    head.append(el("span", "coverage-name", "Zone"), el("span", undefined, "Confidence"), el("span", "coverage-num", "Places"), el("span", "coverage-num", "Doors"),
      el("span", "coverage-num", "Unconfirmed"), el("span", "coverage-num", "Blocked"));
    table.append(head);
    function zoneFact(label: string, value: number, tone = ""): HTMLElement {
      const field = el("span", `coverage-num v4-coverage-fact${tone ? ` ${tone}` : ""}`);
      field.append(el("span", "v4-coverage-fact-label", label), el("span", undefined, String(value)));
      return field;
    }

    for (const zone of zones.zones) {
      const row = el("div", "coverage-row coverage-zone");
      const tone = zone.confidence == null ? "none" : zone.confidence >= 0.85 ? "high" : zone.confidence >= 0.6 ? "mid" : "low";
      const bar = el("span", "coverage-conf");
      bar.append(el("span", "v4-coverage-fact-label", "Confidence"), coverageBar(zone.confidence ?? 0, tone), el("span", "coverage-pct", pct(zone.confidence)));
      row.append(el("span", "coverage-name", zone.name), bar, zoneFact("Places", zone.screenIds.length), zoneFact("Doors", zone.doors),
        zoneFact("Unconfirmed", zone.unconfirmed, zone.unconfirmed ? "warn" : ""), zoneFact("Blocked", zone.blocked, zone.blocked ? "danger" : ""));
      table.append(row);
    }
    const note = el("p", "muted coverage-note",
      "Confidence, not a percentage of the app: Cyclone cannot know how big an app really is. Unconfirmed = known but not yet confirmed by a walk. " +
      "Blocked = doors the mapper refused because they could pay, send, delete, change a setting or touch security.");
    const paths = el("section", "app-evidence-paths");
    paths.append(el("h3", "card-title", "Recorded paths"));
    if (!placeId.startsWith("package:")) {
      paths.append(el("p", "muted", "Path checks aren't available for websites yet."));
    } else if (!scenarios) {
      paths.append(el("p", "muted", "Couldn't load path checks."), link("Open Scenarios to retry", routeHref({ name: "app", placeId, tab: "scenarios" })));
    } else if (!scenarios.scenarios.length) {
      paths.append(el("p", "muted", "No recorded paths. The map can still contain known screens."));
    } else {
      const list = el("ul", "app-evidence-path-list");
      const outdated = new Set(versions?.staleDoors.map((door) => door.edgeId));
      const edges = new Map<string, { guarded: boolean; outdated: boolean }>();
      for (const edge of model.edges) {
        const key = pathKey(edge.fromScreenId, edge.toScreenId);
        const previous = edges.get(key);
        edges.set(key, { guarded: edge.risk.danger || !!previous?.guarded, outdated: outdated.has(edge.edgeId) || !!previous?.outdated });
      }
      for (const scenario of scenarios.scenarios) {
        const evidence = pathEvidence(scenario, versions, edges);
        const row = el("li", "app-evidence-path");
        row.dataset.pathStatus = evidence.label.toLowerCase();
        const words = el("div", "app-evidence-words");
        words.append(el("strong", undefined, scenario.title), el("p", "muted", evidence.detail));
        const trail = link("", routeHref({ name: "app", placeId, tab: "map", route: scenario.route }), "btn btn-ghost app-evidence-action");
        trail.append(icon("map"), el("span", undefined, "Show path"));
        trail.setAttribute("aria-label", `Show path: ${scenario.title}`);
        row.append(words, chip(evidence.label, evidence.tone), trail);
        list.append(row);
      }
      paths.append(list);
    }
    setChildren(body, paths, supporting("Map totals and confidence", lanes, table, tiles, note));
  }

  function coverageBar(value: number, tone: string): HTMLElement {
    const bar = el("span", "conf-bar coverage-bar");
    const fill = el("span", `conf-fill ${tone === "none" ? "" : tone}`);
    fill.style.width = `${Math.round(Math.max(0, Math.min(1, value)) * 100)}%`;
    bar.append(fill);
    return bar;
  }

  let screensGeneration = 0;
  let screensQuery = screenView.query;
  let applyScreenFilter: ((value: string) => void) | null = null;
  const screensResults = el("div", "v4-screens-results");
  const screensToggle = segmented<Persona>(
    [{ id: "mapping", label: "Mapping pass" }, { id: "live", label: "Your teaching" }],
    screensPersona,
    (id) => {
      screensPersona = id;
      screenView.persona = id;
      screensToggle.set(id);
      void loadScreens();
    },
  );
  const screensSearch = searchInput("Find a screen", (value) => {
    screensQuery = value;
    screenView.query = value;
    applyScreenFilter?.(value);
  });
  const screensField = screensSearch.querySelector("input")!;
  screensField.value = screensQuery;
  const screensTools = el("div", "app-evidence-screen-tools");
  screensTools.append(screensSearch, screensToggle.element);

  async function loadScreens(): Promise<void> {
    const generation = ++screensGeneration;
    if (screensResults.parentElement !== body) setChildren(body, screensTools, screensResults);
    applyScreenFilter = null;
    screensField.disabled = true;
    setChildren(screensResults, loadingState("Loading screens from the phone…"));
    try {
      const document = await phoneClient(ctx, deviceId, deps.fetch).get(placeId as never, screensPersona);
      if (controller.signal.aborted || generation !== screensGeneration) return;
      renderScreens(toViewModel(toMapsDocument(document)));
    } catch (error) {
      if (controller.signal.aborted || generation !== screensGeneration) return;
      setChildren(screensResults, knowledgeError(error, () => void loadScreens()));
    }
  }

  function renderScreens(model: AtlasViewModel): void {
    if (!model.screens.length) {
      setChildren(screensResults, emptyState({ icon: "map", title: "No screens known yet", body: "Map the app, or show Cyclone around it with Follow Me on the phone." }));
      return;
    }
    screensField.disabled = false;
    const doorsOut = new Map<string, number>();
    const doorsIn = new Map<string, number>();
    for (const edge of model.edges) {
      doorsOut.set(edge.fromScreenId, (doorsOut.get(edge.fromScreenId) ?? 0) + 1);
      doorsIn.set(edge.toScreenId, (doorsIn.get(edge.toScreenId) ?? 0) + 1);
    }
    const rows = [...model.screens].sort((a, b) => a.label.localeCompare(b.label) || a.purpose.localeCompare(b.purpose) || a.screenId.localeCompare(b.screenId));
    const picked = new Map<string, HTMLButtonElement>();
    const layout = el("div", "app-evidence-screen-layout");
    const list = el("ul", "app-evidence-screen-list");
    const pane = el("section", "app-evidence-screen-pane");
    pane.id = "app-evidence-selected-screen";
    pane.setAttribute("aria-label", "Selected screen");
    const paneTitle = el("h3", "card-title");
    paneTitle.tabIndex = -1;
    const summary = el("p", "muted app-evidence-count");
    summary.setAttribute("role", "status");
    let lastPreview: string | null = null;
    const showPreview = (screen: AtlasScreen): void => {
      for (const [id, button] of picked) button.setAttribute("aria-pressed", String(id === screen.screenId));
      if (lastPreview === screen.screenId) return;
      lastPreview = screen.screenId;
      paneTitle.textContent = screen.label;
      const titleBar = el("div", "app-evidence-screen-title");
      titleBar.append(paneTitle);
      if (screen.risk.danger) titleBar.append(chip("Guarded", "warning"));
      const fingerprint = el("p", "muted app-evidence-screen-fingerprint", roomLabel(screen.screenId));
      const purpose = el("p", "app-evidence-screen-purpose", screen.purpose || "Purpose not recorded");
      const observation = screenSeen(screen.lastObservedAt);
      const refreshed = el("p", "muted app-evidence-screen-seen", observation ? `Seen ${observation}` : "Last seen not recorded");
      const preview = el("div", "app-evidence-screen-preview");
      const glyph = el("span", "app-evidence-preview-glyph");
      glyph.append(icon("map"));
      preview.append(glyph, el("strong", undefined, "No recorded image"), el("p", "muted", "Only map details are available for this screen."));
      const actions = el("div", "app-evidence-screen-actions");
      const locate = actionButton("Locate on map", { icon: "map", variant: "primary" });
      locate.addEventListener("click", () => {
        screenView.selected[screensPersona] = screen.screenId;
        screenView.returnFocus = screen.screenId;
        showMap([screen.screenId]);
      });
      actions.append(locate);
      const facts = el("dl", "app-evidence-screen-facts");
      const confidence = Number.isFinite(screen.confidence) && screen.confidence > 0 ? `${Math.round(screen.confidence * 100)}%` : "Not reported";
      for (const [label, value] of [
        ["Incoming doors", String(doorsIn.get(screen.screenId) ?? 0)],
        ["Outgoing doors", String(doorsOut.get(screen.screenId) ?? 0)],
        ["Map confidence", confidence],
      ]) {
        const fact = el("div");
        fact.append(el("dt", "muted", label), el("dd", undefined, value));
        facts.append(fact);
      }
      setChildren(pane, titleBar, fingerprint, purpose, refreshed, preview, actions, supporting("Map details", facts));
    };
    for (const screen of rows) {
      const item = el("li");
      const row = el("button", "app-evidence-screen-select");
      row.type = "button";
      row.dataset.screenId = screen.screenId;
      row.setAttribute("aria-controls", pane.id);
      row.setAttribute("aria-pressed", "false");
      const words = el("span", "app-evidence-words");
      words.append(el("strong", undefined, screen.label), el("span", "muted", screen.purpose || roomLabel(screen.screenId)));
      row.append(icon("map"), words, icon("chevron"));
      row.addEventListener("click", () => {
        screenView.selected[screensPersona] = screen.screenId;
        showPreview(screen);
        const layoutWidth = layout.getBoundingClientRect?.().width;
        if ((layoutWidth && layoutWidth <= 560) || (typeof matchMedia === "function" && matchMedia("(max-width: 700px)").matches)) {
          paneTitle.focus?.();
        }
      });
      picked.set(screen.screenId, row);
      item.append(row);
      list.append(item);
    }
    const noMatches = emptyState({ icon: "search", title: "No screens match" });
    layout.append(list, pane);
    applyScreenFilter = (value) => {
      const q = value.trim().toLowerCase();
      const matches = rows.filter((screen) => !q || `${screen.label} ${screen.purpose ?? ""} ${roomLabel(screen.screenId)}`.toLowerCase().includes(q));
      const visible = new Set(matches.map((screen) => screen.screenId));
      for (const [id, row] of picked) row.parentElement!.hidden = !visible.has(id);
      summary.textContent = q ? `${matches.length} of ${rows.length} screens` : `${rows.length} ${rows.length === 1 ? "screen" : "screens"}`;
      layout.hidden = !matches.length;
      noMatches.hidden = !!matches.length;
      const current = matches.find((screen) => screen.screenId === screenView.selected[screensPersona]) ?? matches[0];
      if (current) showPreview(current);
    };
    setChildren(screensResults, summary, layout, noMatches);
    applyScreenFilter(screensQuery);
    if (screenView.returnFocus) {
      const row = picked.get(screenView.returnFocus);
      if (row && !row.parentElement?.hidden) row.focus?.();
      screenView.returnFocus = undefined;
    }
  }

  async function loadRuns(): Promise<void> {
    const runs = await listRuns(ctx.client, deviceId, "all", 200, controller.signal);
    renderRuns(runs.filter((run) => run.places.some((place) => place.placeId === placeId)), runs.some((run) => run.mapSteps != null));
  }

  function renderRuns(runs: RunSummary[], phoneRecordsApps: boolean): void {
    if (!runs.length) {
      setChildren(
        body,
        emptyState({
          icon: "runs",
          title: "No runs in this app yet",
          body: phoneRecordsApps
            ? "Runs that enter this app show up here. Ask Cyclone something that uses it."
            : "This phone does not record which app each run used yet (Cyclone Mobile 5.0.0-alpha.11 or newer does).",
        }),
      );
      return;
    }
    const failed = runs.filter((run) => run.status === "failed").length;
    const stats = el("div", "stats stats-4");
    const mapSteps = runs.reduce((sum, run) => sum + (run.mapSteps ?? 0), 0);
    const modelSteps = runs.reduce((sum, run) => sum + (run.modelSteps ?? 0), 0);
    stats.append(
      statTile("Runs", String(runs.length)),
      statTile("Finished", String(runs.filter((run) => run.status === "completed").length), "success"),
      statTile("Failed", String(failed), failed ? "danger" : "neutral"),
      statTile("From the map", mapSteps + modelSteps ? `${Math.round((100 * mapSteps) / (mapSteps + modelSteps))}%` : "—"),
    );
    const table = el("div", "run-table");
    table.setAttribute("role", "list");
    for (const run of runs) {
      const item = el("div", "v4-app-run-item");
      item.setAttribute("role", "listitem");
      const itemLink = runRow(run, deviceId);
      itemLink.removeAttribute("role");
      item.append(itemLink);
      table.append(item);
    }
    setChildren(body, table, supporting("Run totals", stats));
  }

  let scenariosRead = 0;
  let displayedScenarios: ScenarioList | null = null;
  const scenarioResults = el("div", "v4-scenario-results");
  const scenarioPersonaControl = segmented<Persona>(
    [{ id: "mapping", label: "Mapping pass" }, { id: "live", label: "Your teaching" }],
    scenariosPersona,
    (id) => {
      scenariosPersona = id;
      scenarioPersonaControl.set(id);
      void loadScenarios();
    },
  );
  scenarioPersonaControl.element.classList.add("persona-toggle");
  const scenarioModeControl = segmented<"cards" | "board">(
    [{ id: "cards", label: "Cards" }, { id: "board", label: "Board" }],
    scenarioView,
    (id) => {
      scenarioView = id;
      scenarioModeControl.set(id);
      if (displayedScenarios) renderScenarios(displayedScenarios);
    },
  );
  const scenarioControls = el("div", "scenario-toggles");
  scenarioControls.append(scenarioPersonaControl.element, scenarioModeControl.element);

  async function loadScenarios(): Promise<void> {
    const read = ++scenariosRead;
    if (scenarioResults.parentElement !== body) setChildren(body, scenarioControls, scenarioResults);
    displayedScenarios = null;
    scenarioModeControl.element.hidden = true;
    setChildren(scenarioResults, loadingState("Loading scenarios from the phone…"));
    try {
      const list = await getScenarios(ctx.client, deviceId, placeId, scenariosPersona, controller.signal);
      if (controller.signal.aborted || read !== scenariosRead) return;
      renderScenarios(list);
    } catch (error) {
      if (controller.signal.aborted || read !== scenariosRead) return;
      setChildren(scenarioResults, knowledgeError(error, () => void loadScenarios()));
    }
  }

  function renderScenarios(list: ScenarioList): void {
    displayedScenarios = list;
    scenarioModeControl.element.hidden = !list.scenarios.length;
    if (!list.scenarios.length) {
      const map = actionButton("Open the map", { icon: "map", variant: "primary" });
      map.addEventListener("click", () => ctx.navigate({ name: "app", placeId, tab: "map" }));
      setChildren(
        scenarioResults,
        emptyState({
          icon: "map",
          title: "No scenarios yet",
          body: "Scenarios are the routes Cyclone knows from this app's first screen to each other screen. Map the app (or teach it) and they appear here.",
          action: map,
        }),
      );
      return;
    }
    const counts = { passing: 0, warning: 0, critical: 0, untested: 0 };
    list.scenarios.forEach((scenario) => counts[scenario.health]++);
    const stats = el("div", "stats stats-4");
    stats.append(
      statTile("Passing", String(counts.passing), counts.passing ? "success" : "neutral"),
      statTile("Warning", String(counts.warning), counts.warning ? "warning" : "neutral"),
      statTile("Critical", String(counts.critical), counts.critical ? "danger" : "neutral"),
      statTile("Not run yet", String(counts.untested)),
    );
    const note = el(
      "p",
      "muted knowledge-note",
      `Health measures whether Cyclone can get there, from the runs that reached each screen${list.entryScreenId ? `. Every route starts at ${roomLabel(list.entryScreenId)}` : ""}.`,
    );
    if (scenarioView === "board") {
      setChildren(scenarioResults, scenarioBoard(list), supporting("Scenario totals and health", stats, note));
      return;
    }
    const grid = el("div", "scenario-grid");
    grid.append(...list.scenarios.map(scenarioCard));
    setChildren(scenarioResults, grid, supporting("Scenario totals and health", stats, note));
  }

  /** Minitap-style: the entry room on the left, then one column per number of doors away. */
  function scenarioBoard(list: ScenarioList): HTMLElement {
    const board = el("div", "scenario-board");
    const entry = el("section", "scenario-column entry");
    entry.append(el("h3", "scenario-column-title", "Start"));
    const start = el("div", "scenario-mini entry");
    start.append(el("strong", undefined, list.entryScreenId ? roomLabel(list.entryScreenId) : "Entry"), el("span", "muted", "where every route begins"));
    entry.append(start);
    board.append(entry);
    const depths = [...new Set(list.scenarios.map((scenario) => scenario.steps))].sort((a, b) => a - b);
    for (const depth of depths) {
      const column = el("section", "scenario-column");
      column.append(el("h3", "scenario-column-title", `${depth} ${depth === 1 ? "door" : "doors"} away`));
      for (const scenario of list.scenarios.filter((s) => s.steps === depth)) {
        const mini = el("button", `scenario-mini health-${scenario.health}`);
        mini.type = "button";
        mini.dataset.scenarioId = scenario.scenarioId;
        mini.append(el("strong", undefined, scenario.title), chip(healthLabel(scenario.health), healthTone(scenario.health)));
        const kind = kindLabel(scenario.kind);
        if (kind) mini.append(chip(kind, "accent"));
        if (scenario.danger) mini.append(chip("Guarded", "warning"));
        mini.addEventListener("click", () => showMap(scenario.route));
        column.append(mini);
      }
      board.append(column);
    }
    return board;
  }

  /** Whether this app's Vault slots are set (never their values), for the Sign in card. */
  async function vaultState(into: HTMLElement): Promise<void> {
    let slots: VaultSlot[];
    try {
      slots = (await getKnowledge(ctx.client, deviceId, controller.signal)).vault.slots.filter((slot) => slot.placeId === placeId);
    } catch {
      return;
    }
    if (!slots.length) {
      setChildren(into, chip("No password slot yet", "warning"), el("span", "muted", "The phone asks for one the first time this login runs."));
      return;
    }
    setChildren(into, ...slots.map((slot) => chip(`${slot.slot}${slot.persona === "mapping" ? " (test account)" : ""} · ${slot.set ? "set" : "not set"}`, slot.set ? "success" : "warning")));
  }

  function scenarioCard(scenario: Scenario): HTMLElement {
    const node = card(`scenario-card health-${scenario.health}`);
    node.dataset.scenarioId = scenario.scenarioId;
    const top = el("div", "scenario-top");
    top.append(el("h2", "scenario-title", scenario.title), chip(healthLabel(scenario.health), healthTone(scenario.health)));
    const meta = el("div", "scenario-meta");
    meta.append(el("span", "muted", `${scenario.steps} ${scenario.steps === 1 ? "door" : "doors"}`));
    if (scenario.appVersion) meta.append(el("span", "muted", `version ${scenario.appVersion}`));
    if (scenario.lastVerifiedAt) meta.append(el("span", "muted", `last worked ${relativeTime(scenario.lastVerifiedAt)}`));
    const stale = staleDays(scenario.lastVerifiedAt, Date.now());
    if (stale !== null) meta.append(chip(`Not checked for ${stale} days`, "warning"));
    const kind = kindLabel(scenario.kind);
    if (kind) meta.append(chip(kind, "accent"));
    if (scenario.danger) meta.append(chip("Passes a guarded door", "warning"));
    const rooms = el("ol", "route-rooms");
    scenario.route.forEach((room, index) => {
      const item = el("li", "route-room");
      item.append(el("span", "route-badge", String(index + 1)), el("span", undefined, roomLabel(room)));
      rooms.append(item);
    });
    const actions = el("div", "scenario-actions");
    const show = actionButton("Show on the map", { icon: "map" });
    show.addEventListener("click", () => showMap(scenario.route));
    actions.append(show);
    node.append(top, meta);
    if (scenario.kind === "sign-in") {
      node.append(el("p", "muted knowledge-note", "The phone fills the login from its Vault. Glass never sees the password."));
      const vault = el("div", "scenario-vault");
      node.append(vault);
      void vaultState(vault);
    }
    node.append(actions);
    const evidence = supporting("Route and run evidence", rooms);
    if (scenario.runs.length) {
      const runs = el("ul", "scenario-runs");
      for (const run of scenario.runs) {
        const item = el("li");
        const open = link("", routeHref({ name: "run", runId: run.runId, deviceId }), "scenario-run");
        open.append(chip(runStatusLabel(run.status), runStatusTone(run.status)), el("span", "muted", relativeTime(run.startedAt)));
        item.append(open);
        runs.append(item);
      }
      evidence.append(el("h3", "inspector-section", "Runs that went here"), runs);
    }
    node.append(evidence);
    return node;
  }

  function renderVersions(info: AppVersions): void {
    const parts: HTMLElement[] = [];
    const summary = card("versions-summary");
    summary.append(el("h2", "card-title", "Installed now"), el("p", "versions-installed", versionText(info.installedVersion)));
    if (info.needsRemap) {
      summary.classList.add("needs-remap");
      summary.append(chip("Needs remap", "warning"), el("p", "muted", "No doors confirmed on this version."));
      const remap = actionButton("Open map", { icon: "map", variant: "primary" });
      remap.addEventListener("click", () => ctx.navigate({ name: "app", placeId, tab: "map" }));
      summary.append(remap);
    } else if (info.versions.length) {
      summary.append(chip("Map matches this version", "success"));
    }
    parts.push(summary);

    if (!info.versions.length) {
      parts.push(
        emptyState({
          icon: "map",
          title: "No versions recorded yet",
          body: "Doors learned from alpha.11 on carry the app version they were seen on. Map the app to record this version.",
        }),
      );
      setChildren(body, ...parts);
      return;
    }

    const table = el("div", "run-table versions-table");
    table.setAttribute("role", "table");
    table.setAttribute("aria-label", "Recorded app versions");
    const head = el("div", "run-row run-row-head version-row");
    head.setAttribute("role", "row");
    const versionColumns = ["Version", "Doors", "Rooms", "Failing doors", "Last seen"];
    for (const label of versionColumns) {
      const col = el("span", undefined, label);
      col.setAttribute("role", "columnheader");
      head.append(col);
    }
    table.append(head);
    function versionCell(label: string, value: string, style?: string): HTMLElement {
      const cell = el("span", "version-cell");
      cell.setAttribute("role", "cell");
      cell.append(el("span", "version-inline-label", label), el("span", style, value));
      return cell;
    }
    for (const row of info.versions) {
      const line = el("div", "run-row version-row");
      line.setAttribute("role", "row");
      const name = el("span", "version-name");
      name.setAttribute("role", "rowheader");
      name.append(el("span", "version-build-name", versionText(row)));
      if (row.installed) name.append(chip("Installed", "success"));
      line.append(
        name,
        versionCell("Doors", String(row.doors)),
        versionCell("Rooms", String(row.rooms)),
        versionCell("Failing doors", String(row.failingDoors), row.failingDoors ? "text-danger" : undefined),
        versionCell("Last seen", row.lastSeenAt ? relativeTime(row.lastSeenAt) : "—", "muted"),
      );
      table.append(line);
    }
    parts.push(table);

    if (info.staleDoorCount) {
      const stale = card("stale-card");
      stale.append(
        el("h2", "card-title", `${info.staleDoorCount} ${info.staleDoorCount === 1 ? "door" : "doors"} last confirmed on an older version`),
        el("p", "muted", "They may have moved in the update. The next mapping pass or run that uses them confirms or replaces them."),
      );
      const list = el("ul", "stale-list");
      for (const door of info.staleDoors) {
        const item = el("li", "stale-door");
        item.append(
          el("span", undefined, `${roomLabel(door.fromScreenId)} → ${roomLabel(door.toScreenId)}`),
          el("span", "muted", `seen on ${versionText(door)}`),
        );
        const show = link("Show", "#", "stale-show");
        show.addEventListener("click", (event) => {
          event.preventDefault?.();
          showMap([door.fromScreenId, door.toScreenId]);
        });
        item.append(show);
        list.append(item);
      }
      stale.append(list);
      parts.push(stale);
    }
    setChildren(body, ...parts);
  }

  void load();
  return { element, destroy: () => controller.abort() };
}

/** Saves text as a file in the browser (the exported manual). Nothing leaves the PC. */
function downloadText(name: string, text: string): void {
  if (typeof document === "undefined" || typeof URL === "undefined" || typeof Blob === "undefined") return;
  const url = URL.createObjectURL(new Blob([text], { type: "text/markdown;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1_000);
}

export function knowledgeError(error: unknown, retry: () => void): HTMLElement {
  if (error instanceof GatewayError && ["PROTOCOL_MISMATCH", "CAPABILITY_UNAVAILABLE", "UNKNOWN_OPERATION"].includes(error.code)) {
    return emptyState({
      icon: "alert",
      tone: "warning",
      title: "Update Cyclone on the phone",
      body: "Scenarios and Versions need Cyclone Mobile 5.0.0-alpha.11 or newer on the phone.",
    });
  }
  if (error instanceof GatewayError && error.code === "INVALID_REQUEST") {
    return emptyState({ icon: "map", title: "Not available for websites yet", body: "Scenarios and Versions work for apps for now." });
  }
  return errorState("Couldn't load from the phone", { message: error instanceof Error ? error.message : String(error) }, retry);
}
