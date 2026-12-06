/**
 * Ports → Port map (plan 48, run 2): a switchboard. Ports on the left, plugins on the right, a line for every route.
 *
 * - Pick where a choice applies: Everywhere, one routine, or one app being set up. A routine or app inherits
 *   Everywhere until it makes its own choice.
 * - Each port shows its state (goes to N plugins, answered, choose one, off, unavailable, vault only) and opens a
 *   chooser: automatic, the plugins that serve it (several for an out port, one for an in port), or off.
 * - Solid lines are the routes runs use. Dashed lines are plugins that could serve the port but don't here.
 */
import type { GlassContext } from "../app.js";
import { el, button, setChildren } from "../ui/dom.js";
import { icon } from "../ui/icons.js";
import { command } from "../services/command.js";
import {
  bindingInfo,
  portAbout,
  portLabel,
  ports,
  scopeLabel,
  statusInfo,
  type BindingRow,
  type BindingsView,
} from "../services/ports.js";
import { primary, secondary, tile, wayGlyph } from "./portsUi.js";

const SVG_NS = "http://www.w3.org/2000/svg";
const APP = /^[a-z][a-z0-9_]*(?:\.[a-z0-9_]+)+$/;

export interface PortMap {
  element: HTMLElement;
  refresh(): Promise<void>;
  destroy(): void;
}

export function createPortMap(ctx: GlassContext, say: (text: string, tone?: "ok" | "error") => void, onAdd: () => void): PortMap {
  const element = el("div", "pm");
  const scopesBar = el("div", "pm-scopes");
  scopesBar.setAttribute("role", "toolbar");
  scopesBar.setAttribute("aria-label", "Where these choices apply");
  const lead = el("p", "pm-lead");
  const workbench = el("div", "pm-workbench");
  const board = el("div", "pm-board");
  const legend = el("div", "pm-legend");
  const graph = el("details", "pm-graph");
  const graphSummary = el("summary", "v3-disclosure-label");
  graphSummary.append(icon("map"), el("span", undefined, "Connection graph"));
  graph.append(graphSummary, board, legend);
  graph.hidden = true;
  graph.addEventListener("toggle", () => { if (graph.open) scheduleLines(); });
  const initial = el("p", "pm-lead", "Loading port map…");
  initial.setAttribute("role", "status");
  workbench.append(initial);
  element.append(scopesBar, lead, workbench, graph);
  legend.append(legendItem("pm-line-sample", "Route a run uses"), legendItem("pm-line-sample pm-dashed", "Could serve it, not used here"),
    legendItem("pm-line-sample pm-warn", "Needs your choice"));

  let scope = "default";
  let view: BindingsView | null = null;
  let routines = new Map<string, string>();
  let open: string | null = null;
  let adding = false;
  let destroyed = false;
  let frame = 0;
  let readGeneration = 0;
  let saving = false;
  let displayed = "";
  const onResize = () => scheduleLines();
  globalThis.addEventListener?.("resize", onResize);

  async function refresh(): Promise<void> {
    if (open || adding || saving) return;
    await loadScope(scope);
  }

  async function loadScope(target: string, fromUser = false): Promise<void> {
    if (saving) return;
    const generation = ++readGeneration;
    try {
      const [next, list] = await Promise.all([
        ports.bindings(ctx.client, target),
        command.routines(ctx.client).catch(() => []),
      ]);
      if (destroyed || generation !== readGeneration || saving) return;
      if (!fromUser && (open || adding)) return;
      if (fromUser) {
        open = null;
        adding = false;
      }
      const nextIdentity = JSON.stringify([next, list.map((r) => [r.id, r.title])]);
      if (!fromUser && nextIdentity === displayed) return;
      const active = globalThis.document?.activeElement as HTMLElement | null;
      const focusedScope = active?.classList?.contains("pm-scope") ? active.dataset.scope : undefined;
      const focusedPort = active?.closest?.(".pm-port") as HTMLElement | null;
      routines = new Map(list.map((r) => [r.id, r.title]));
      scope = target;
      view = next;
      displayed = nextIdentity;
      draw();
      if (!fromUser && focusedScope) Array.from(scopesBar.querySelectorAll<HTMLElement>(".pm-scope"))
        .find((button) => button.dataset.scope === focusedScope)?.focus?.();
      else if (!fromUser && focusedPort?.dataset.port) focusRow(focusedPort.dataset.port);
      if (fromUser) (scopesBar.querySelector(".pm-scope.active") as HTMLElement | null)?.focus?.();
    } catch (err) {
      if (destroyed || generation !== readGeneration) return;
      if (!view) {
        initial.textContent = "The port map could not load.";
        const retry = secondary("Retry", "refresh");
        retry.addEventListener("click", () => void refresh());
        setChildren(workbench, initial, retry);
      }
      say((err as Error).message, "error");
    }
  }

  // ------------------------------------------------------------------------------------------------ scopes
  function drawScopes(): void {
    if (!view) return;
    const pills: HTMLElement[] = [];
    const pill = (value: string, label: string, count?: number) => {
      const node = button("", `pm-scope${value === scope ? " active" : ""}`);
      node.setAttribute("aria-pressed", String(value === scope));
      node.dataset.scope = value;
      node.append(icon(value === "default" ? "port" : value.startsWith("routine:") ? "clock" : "apps"), el("span", undefined, label));
      if (count) node.append(el("span", "pm-scope-count", String(count)));
      node.addEventListener("click", () => { if (value !== scope) void loadScope(value, true); });
      pills.push(node);
    };
    pill("default", "Everywhere");
    const known = new Set(view.scopes.map((s) => s.scope));
    for (const s of view.scopes) pill(s.scope, scopeLabel(s.scope, routines), s.choices);
    if (!known.has(scope) && scope !== "default") pill(scope, scopeLabel(scope, routines));
    const add = button("", "pm-scope pm-scope-add");
    add.append(icon("plus"), el("span", undefined, "For a routine or app"));
    add.setAttribute("aria-expanded", String(adding));
    add.addEventListener("click", () => {
      if (saving) return;
      adding = !adding;
      drawScopes();
      (scopesBar.querySelector(adding ? ".pm-adder select" : ".pm-scope-add") as HTMLElement | null)?.focus?.();
    });
    pills.push(add);
    setChildren(scopesBar, ...pills, adding ? scopeAdder() : null);
  }

  function scopeAdder(): HTMLElement {
    const box = el("div", "pm-adder");
    const select = el("select", "cc-input");
    select.setAttribute("aria-label", "Routine");
    const first = el("option", undefined, routines.size ? "Choose a routine…" : "No routines yet");
    first.value = "";
    select.append(first);
    for (const [id, title] of routines) {
      const option = el("option", undefined, title);
      option.value = id;
      select.append(option);
    }
    const app = el("input", "cc-input");
    app.placeholder = "or an app, like com.instagram.android";
    app.setAttribute("aria-label", "App package");
    const go = primary("Show its map");
    go.addEventListener("click", () => {
      const pkg = app.value.trim().toLowerCase();
      let target: string;
      if (select.value) target = `routine:${select.value}`;
      else if (APP.test(pkg)) target = `app:${pkg}`;
      else {
        say("Choose a routine, or type an app's package name.", "error");
        return;
      }
      void loadScope(target, true);
    });
    box.append(select, app, go);
    return box;
  }

  // ------------------------------------------------------------------------------------------------ board
  function draw(): void {
    if (!view) return;
    drawScopes();
    lead.textContent = scope === "default"
      ? "Choices here apply to every run, unless a routine or app makes its own."
      : `Choices for ${scopeName(scope)} only. Ports without a choice of their own follow Everywhere.`;
    graph.hidden = view.plugins.length === 0;
    if (!view.plugins.length) {
      const cta = primary("Add a plugin", "plus");
      cta.addEventListener("click", onAdd);
      const empty = el("div", "pm-empty");
      empty.append(el("h3", undefined, "Nothing to connect yet"), el("p", "pt-fine", "Add a plugin, and its ports appear here with a line to it."), cta);
      setChildren(workbench, empty);
      return;
    }
    const left = el("div", "pm-ports");
    const groups: Array<[string, BindingRow[]]> = [
      ["From the phone", view.ports.filter((r) => r.way === "out" && r.pluginServed)],
      ["To the phone", view.ports.filter((r) => r.way === "in" && r.pluginServed)],
    ];
    for (const [title, rows] of groups) {
      const group = el("section", "pm-group");
      const head = el("div", "pm-group-head");
      head.append(wayGlyph(rows[0]?.way ?? "out"), el("h3", undefined, title));
      group.append(head);
      for (const row of rows) group.append(portRow(row));
      left.append(group);
    }
    const selected = view.ports.find((r) => r.port === open && r.pluginServed);
    const inspector = el("section", "pm-inspector");
    const heading = el("h3", "card-title", selected ? portLabel(selected.port) : "Select a port");
    heading.tabIndex = -1;
    inspector.id = "pm-port-details";
    inspector.setAttribute("aria-label", "Port details");
    if (selected) {
      inspector.append(heading, el("p", "pm-lead", `Editing: ${scopeLabel(scope, routines)}`), chooser(selected));
    } else {
      inspector.classList.add("pm-inspector-idle");
      inspector.append(icon("port"), heading, el("p", "pm-lead", "Review its saved route before making a change."));
    }
    setChildren(workbench, left, inspector);
    const vault = view.ports.filter((r) => !r.pluginServed);
    if (vault.length) {
      const note = el("p", "pm-vault-note");
      note.append(icon("lock"), el("span", undefined, "Passwords and keys never reach a plugin. They stay with the hub and your vault."));
      left.append(note);
    }
    const lines = document.createElementNS(SVG_NS, "svg") as SVGSVGElement;
    lines.setAttribute("class", "pm-lines");
    lines.setAttribute("aria-hidden", "true");
    const right = el("div", "pm-plugins");
    right.append(el("div", "pm-col-title", "Plugins"));
    for (const p of view.plugins) {
      const node = el("div", `pm-plugin pm-plugin-${p.status}`);
      node.dataset.plugin = p.name;
      const info = statusInfo({ status: p.status, healthDetail: "", checks: null });
      const words = el("div", "pm-plugin-words");
      words.append(el("span", "pm-plugin-title", p.title), el("span", `pm-plugin-status pt-tone-${info.tone}`, info.label));
      node.append(tile(p.name, "sm"), words);
      right.append(node);
    }
    const origin = el("div", "pm-graph-origins");
    origin.append(el("div", "pm-col-title", "Ports"));
    for (const row of view.ports) {
      if (!row.pluginServed) continue;
      const item = el("div", "pm-graph-origin");
      item.dataset.port = row.port;
      item.append(el("span", undefined, portLabel(row.port)), el("span", "pm-anchor"));
      origin.append(item);
    }
    setChildren(board, origin, lines, right);
    scheduleLines();
  }

  function portRow(row: BindingRow): HTMLElement {
    const info = bindingInfo(row);
    const wrap = el("div", `pm-port pm-state-${row.state}${open === row.port ? " open" : ""}`);
    wrap.dataset.port = row.port;
    const head = button("", "pm-port-head");
    head.setAttribute("aria-expanded", String(open === row.port));
    head.setAttribute("aria-controls", "pm-port-details");
    head.setAttribute("aria-label", `${portLabel(row.port)}: ${info.label}. Change.`);
    const words = el("div", "pm-port-words");
    const name = el("div", "pm-port-name");
    name.append(el("span", undefined, portLabel(row.port)), el("code", "pt-code", row.port));
    words.append(name, el("span", "pm-port-about", portAbout(row.port, "")));
    const badge = el("span", `pm-badge pt-pill pt-pill-${info.tone}`);
    badge.append(el("span", "pt-dot"), el("span", undefined, info.label));
    words.append(badge);
    head.append(words, icon("chevron", "icon pm-row-chevron"));
    head.addEventListener("click", () => {
      if (saving) return;
      open = open === row.port ? null : row.port;
      draw();
      if (open) (workbench.querySelector(".pm-inspector .card-title") as HTMLElement | null)?.focus?.();
      else focusRow(row.port);
    });
    wrap.append(head);
    return wrap;
  }

  function focusRow(port: string): void {
    const row = Array.from(workbench.querySelectorAll<HTMLElement>(".pm-port")).find((item) => item.dataset.port === port);
    (row?.querySelector(".pm-port-head") as HTMLElement | null)?.focus?.();
  }

  function chooser(row: BindingRow): HTMLElement {
    const box = el("div", "pm-chooser");
    const current = el("div", "pm-comparison-card");
    const pending = el("div", "pm-comparison-card pm-comparison-pending");
    pending.setAttribute("aria-live", "polite");
    pending.setAttribute("aria-atomic", "true");
    const comparison = el("div", "pm-comparison");
    comparison.append(current, pending);
    writeRoute(current, "Effective now", routeSummary(row, scope, row));
    box.append(comparison, el("p", "pm-lead", "Preview uses the last known plugin state."));
    const single = row.way === "in";
    // What is selected in the chooser: "auto" (automatic or inherit), "off", or a set of plugins.
    let mode: "auto" | "off" | "pick" = row.override || scope === "default" ? (row.chosen === null ? "auto" : row.chosen.length ? "pick" : "off") : "auto";
    const picked = new Set(mode === "pick" ? row.chosen ?? [] : []);
    const options = el("div", "pm-options");
    options.setAttribute("role", single ? "radiogroup" : "group");
    options.setAttribute("aria-label", `Who serves ${portLabel(row.port)}`);
    const drawOptions = () => {
      const items: HTMLElement[] = [];
      const option = (key: string, title: string, sub: string, on: boolean, select: () => void, lead?: HTMLElement, disabled = false) => {
        const node = button("", `pm-option${on ? " on" : ""}`);
        node.setAttribute("role", single || key === "auto" || key === "off" ? "radio" : "checkbox");
        node.setAttribute("aria-checked", String(on));
        node.dataset.option = key;
        node.disabled = disabled || saving;
        const mark = el("span", `pm-mark ${single || key === "auto" || key === "off" ? "round" : "square"}`);
        if (on) mark.append(icon("check"));
        const words = el("span", "pm-option-words");
        words.append(el("span", "pm-option-title", title), el("span", "pm-option-sub", sub));
        node.append(mark);
        if (lead) node.append(lead);
        node.append(words);
        node.addEventListener("click", () => {
          if (saving) return;
          select();
          drawOptions();
          Array.from(options.querySelectorAll<HTMLElement>(".pm-option")).find((item) => item.dataset.option === key)?.focus?.();
        });
        items.push(node);
      };
      const autoTitle = scope === "default" ? "Automatic" : "Same as Everywhere";
      const autoSub = scope === "default"
        ? (single ? "The one live plugin answers. With two, you choose." : "Every live plugin that serves it.")
        : describe(row.inherits?.effective ?? [], row.inherits?.state ?? "empty");
      option("auto", autoTitle, autoSub, mode === "auto", () => { mode = "auto"; picked.clear(); });
      for (const c of row.candidates) {
        const status = statusInfo({ status: c.status, healthDetail: "", checks: null });
        option(c.name, c.title, c.live ? "Live" : `${status.label}: gets nothing until it's live`, mode === "pick" && picked.has(c.name), () => {
          if (single) picked.clear();
          if (picked.has(c.name) && !single) picked.delete(c.name);
          else picked.add(c.name);
          mode = picked.size ? "pick" : "auto";
        }, tile(c.name, "sm"));
      }
      option("off", "Off", single ? "Runs never wait on this port here." : "Runs send nothing on this port here.", mode === "off", () => { mode = "off"; picked.clear(); });
      setChildren(options, ...items);
      const proposal = predictBinding(row, scope, mode === "auto" ? null : mode === "off" ? [] : [...picked]);
      writeRoute(pending, "After saving", routeSummary(row, scope, proposal));
    };
    drawOptions();
    if (!row.candidates.length) box.append(el("p", "pt-fine", "No plugin serves this port yet, or its plugins aren't allowed it. Allow it in a plugin's drawer, or add one that serves it."));
    const save = primary(scope === "default" ? "Save for Everywhere" : scope.startsWith("routine:") ? "Save for this routine" : "Save for this app");
    const cancel = secondary("Cancel", undefined, "ghost");
    save.addEventListener("click", async () => {
      if (saving) return;
      const plugins = mode === "auto" ? null : mode === "off" ? [] : [...picked];
      const target = scope;
      saving = true;
      ++readGeneration;
      save.disabled = true;
      cancel.disabled = true;
      const optionButtons = Array.from(options.querySelectorAll<HTMLButtonElement>(".pm-option"));
      optionButtons.forEach((item) => { item.disabled = true; });
      try {
        const saved = await ports.setBinding(ctx.client, target, row.port, plugins);
        if (destroyed) return;
        view = saved;
        displayed = JSON.stringify([saved, [...routines]]);
        say(`${portLabel(row.port)}: saved for ${target === "default" ? "every run" : scopeName(target)}.`);
        open = null;
        draw();
        focusRow(row.port);
      } catch (err) {
        if (!destroyed) say((err as Error).message, "error");
      } finally {
        saving = false;
        save.disabled = false;
        cancel.disabled = false;
        optionButtons.forEach((item) => { item.disabled = false; });
      }
    });
    cancel.addEventListener("click", () => {
      if (saving) return;
      open = null;
      draw();
      focusRow(row.port);
    });
    const foot = el("div", "pm-chooser-foot");
    foot.append(cancel, save);
    box.append(options, foot);
    return box;
  }

  /** "the routine Daily post", "com.instagram.android". */
  function scopeName(value: string): string {
    if (value.startsWith("routine:")) return `the routine ${routines.get(value.slice(8)) ?? value.slice(8)}`;
    if (value.startsWith("app:")) return value.slice(4);
    return "every run";
  }

  function describe(effective: string[], state: string): string {
    if (state === "conflict") return "Everywhere hasn't chosen yet.";
    if (state === "off") return "Off everywhere.";
    if (!effective.length) return "Nothing serves it everywhere.";
    const titles = effective.map((n) => view?.plugins.find((p) => p.name === n)?.title ?? n);
    return titles.join(", ");
  }

  // ------------------------------------------------------------------------------------------------ lines
  function scheduleLines(): void {
    const raf = globalThis.requestAnimationFrame;
    if (!graph.open || typeof raf !== "function") return;
    if (frame) globalThis.cancelAnimationFrame?.(frame);
    frame = raf(() => {
      frame = 0;
      drawLines();
    });
  }

  function drawLines(): void {
    const svg = board.querySelector(".pm-lines") as unknown as SVGSVGElement | null;
    if (!svg || !view) return;
    const box = board.getBoundingClientRect();
    svg.setAttribute("width", String(box.width));
    svg.setAttribute("height", String(box.height));
    svg.setAttribute("viewBox", `0 0 ${box.width} ${box.height}`);
    svg.replaceChildren();
    const plugins = new Map<string, DOMRect>();
    for (const node of [...board.querySelectorAll(".pm-plugin")] as HTMLElement[]) plugins.set(node.dataset.plugin ?? "", node.getBoundingClientRect());
    for (const row of view.ports) {
      if (!row.pluginServed) continue;
      const origin = Array.from(board.querySelectorAll<HTMLElement>(".pm-graph-origin")).find((item) => item.dataset.port === row.port);
      const anchor = (origin?.querySelector(".pm-anchor") ?? null) as HTMLElement | null;
      if (!anchor) continue;
      const a = anchor.getBoundingClientRect();
      const x1 = a.left - box.left + a.width / 2;
      const y1 = a.top - box.top + a.height / 2;
      for (const c of row.candidates) {
        const target = plugins.get(c.name);
        if (!target) continue;
        const x2 = target.left - box.left;
        const y2 = target.top - box.top + target.height / 2;
        const used = row.effective.includes(c.name);
        const kind = row.state === "conflict" && c.live ? "warn" : used ? "used" : "idle";
        const path = document.createElementNS(SVG_NS, "path");
        const bend = Math.max(40, (x2 - x1) * 0.5);
        path.setAttribute("d", `M ${x1} ${y1} C ${x1 + bend} ${y1}, ${x2 - bend} ${y2}, ${x2} ${y2}`);
        path.setAttribute("class", `pm-line pm-line-${kind}${open === row.port ? " focus" : ""}`);
        svg.append(path);
      }
    }
  }

  void refresh();
  // Keep plugin states current, but never redraw under an open chooser or the scope form.
  const timer = setInterval(() => {
    void refresh();
  }, 10_000);
  return {
    element,
    refresh,
    destroy() {
      destroyed = true;
      clearInterval(timer);
      globalThis.removeEventListener?.("resize", onResize);
      if (frame) globalThis.cancelAnimationFrame?.(frame);
    },
  };
}

type PortResolution = Pick<BindingRow, "state" | "effective" | "source">;
type RouteSummary = { main: string; detail: string; tone: string };

/** A preview of the gateway's routing policy with the currently known candidates, never a save result. */
export function predictBinding(row: BindingRow, scope: string, plugins: string[] | null): PortResolution | null {
  if (!row.pluginServed) return { state: "vault", effective: [], source: "hub" };
  if (plugins === null && scope !== "default") return row.inherits;
  const live = row.candidates.filter((candidate) => candidate.live).map((candidate) => candidate.name);
  if (plugins !== null) {
    if (!plugins.length) return { state: "off", effective: [], source: scope };
    const effective = plugins.filter((name) => live.includes(name));
    return { state: effective.length === plugins.length ? "ok" : "unavailable", effective, source: scope };
  }
  if (row.way === "in" && live.length > 1) return { state: "conflict", effective: [], source: "automatic" };
  return { state: live.length ? "ok" : "empty", effective: live, source: "automatic" };
}

function routeSummary(row: BindingRow, scope: string, resolved: PortResolution | null): RouteSummary {
  if (!resolved) return { main: "Route unknown", detail: "No Everywhere route was returned.", tone: "neutral" };
  const names = resolved.effective.map((name) => row.candidates.find((c) => c.name === name)?.title ?? name).join(", ");
  const origin = resolved.source === "hub" ? "Cyclone vault"
    : scope !== "default" && resolved.source !== scope ? "Inherited from Everywhere"
      : resolved.source === "automatic" ? "Automatic" : "Explicit choice";
  const detail = (copy: string) => `${origin} · ${copy}`;
  switch (resolved.state) {
    case "ok": return { main: names || "No plugin reported", detail: origin, tone: "neutral" };
    case "off": return { main: "Off", detail: detail(row.way === "in" ? "The run won’t wait." : "Nothing is sent."), tone: "neutral" };
    case "conflict": return { main: "Choose one plugin", detail: detail("No plugin is selected to answer."), tone: "warning" };
    case "unavailable": return { main: names || "No live route", detail: detail("A selected plugin isn’t live."), tone: "danger" };
    case "empty": return { main: "No live plugin", detail: origin, tone: "neutral" };
    case "vault": return { main: "Vault only", detail: origin, tone: "neutral" };
  }
}

function writeRoute(target: HTMLElement, label: string, view: RouteSummary): void {
  target.dataset.tone = view.tone;
  setChildren(target, el("p", "pm-comparison-label", label), el("strong", "pm-comparison-value", view.main), el("p", "pm-comparison-source", view.detail));
}

function legendItem(sample: string, label: string): HTMLElement {
  const node = el("span", "pm-legend-item");
  node.append(el("span", sample), el("span", undefined, label));
  return node;
}
