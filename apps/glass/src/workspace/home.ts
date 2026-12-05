import { iconSlot, identitySlot, type IconName } from "../ui/icons.js";
/**
 * The Command Center's home (plan 33, C5): what needs you, what runs now and next, your phones, and your pages.
 * Quiet by design: a greeting, a few sections, and one-click ways to start a page from a template.
 */
import type { GlassContext } from "../app.js";
import { command, taskStatusLabel, taskStatusTone, type CcApproval, type CcRoutine, type CcTask } from "../services/command.js";
import { deviceReadiness } from "../services/devices.js";
import { pagesApi, type PageMeta, type Template } from "../services/pages.js";
import { chip } from "../ui/components.js";
import { el, setChildren } from "../ui/dom.js";
import { relativeTime, whenLabel } from "../ui/format.js";
import type { GlassPage } from "../pages/page.js";
import { workspaceBus } from "./directory.js";
import { follow } from "../services/live.js";

const TEMPLATES: Array<{ id: Template; icon: IconName; title: string; body: string }> = [
  { id: "blank", icon: "document", title: "Empty page", body: "Write, plan, and mention anything with @" },
  { id: "weekly", icon: "calendar", title: "Weekly plan", body: "A board for the week and what runs now" },
  { id: "daily", icon: "squareCheck", title: "Daily app check", body: "A checklist, approvals, phones and routines" },
  { id: "content", icon: "video", title: "Content calendar", body: "Posts on a calendar, results below" },
];

export function createWorkspaceHome(ctx: GlassContext, now = () => new Date()): GlassPage {
  const element = el("div", "page ws-page-screen");
  const doc = el("div", "ws-doc ws-home");
  element.append(doc);
  const hello = el("h1", "ws-title-static");
  const lead = el("p", "ws-lead");
  const templates = el("div", "ws-templates");
  const inbox = el("section", "ws-section");
  const running = el("section", "ws-section");
  const phones = el("section", "ws-section");
  const recent = el("section", "ws-section");
  const next = el("section", "ws-section");
  const note = el("p", "ws-note");
  const heading = el("header", "ws-workbench-heading");
  heading.append(hello, lead);
  const layout = el("div", "ws-workbench-layout");
  const main = el("section", "ws-workbench-column");
  main.setAttribute("aria-label", "Your work");
  const context = el("aside", "ws-workbench-column");
  context.setAttribute("aria-label", "Workspace status");
  const start = el("section", "ws-section ws-workbench-start");
  start.append(el("h2", "ws-section-title", "Start a page"), templates, note);
  main.append(inbox, running, recent, start);
  context.append(next, phones);
  layout.append(main, context);
  doc.append(heading, layout);
  let destroyed = false;

  hello.textContent = "Workspace";
  lead.textContent = now().toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" });

  for (const t of TEMPLATES) {
    const b = el("button", "ws-template");
    b.type = "button";
    b.append(iconSlot("span", "ws-template-icon", t.icon), el("span", "ws-template-title", t.title), el("span", "ws-template-body", t.body));
    b.addEventListener("click", () => void pagesApi.create(ctx.client, { template: t.id }).then((page) => {
      workspaceBus.pagesChanged();
      ctx.navigate({ name: "command", tab: "page", pageId: page.id });
    }).catch((err: Error) => { note.textContent = err.message; }));
    templates.append(b);
  }

  const section = (node: HTMLElement, title: string, href: string | null, rows: HTMLElement[], empty: string) => {
    const head = el("div", "ws-section-head");
    head.append(el("h2", "ws-section-title", title));
    if (href) {
      const a = el("a", "ws-section-link", "Open");
      a.href = href;
      head.append(a);
    }
    setChildren(node, head, ...(rows.length ? rows : [el("p", "ws-view-empty", empty)]));
  };
  const row = (icon: IconName, title: string, meta: string, href: string, tag?: HTMLElement) => {
    const a = el("a", "ws-row");
    a.href = href;
    a.append(iconSlot("span", "ws-row-icon", icon), el("span", "ws-row-title", title));
    if (tag) a.append(tag);
    a.append(el("span", "ws-row-meta", meta));
    return a;
  };

  function draw(approvals: CcApproval[] | null, tasks: CcTask[] | null, routines: CcRoutine[] | null, pages: PageMeta[] | null): void {
    section(inbox, approvals?.length ? `Waiting for you · ${approvals.length}` : "Waiting for you", "#/command/approvals",
      (approvals ?? []).slice(0, 5).map((a) => row(a.kind === "spend" ? "plug" : "hand", a.text || a.title, relativeTime(a.createdAt), "#/command/approvals")),
      approvals ? "Nothing is waiting for you." : "Could not check the inbox.");
    const live = (tasks ?? []).filter((t) => ["running", "needs_you", "making", "waiting_device", "scheduled"].includes(t.status));
    section(running, "Running and queued", "#/command/tasks",
      live.slice(0, 6).map((t) => row("play", t.title, t.cause || relativeTime(t.createdAt), "#/command/tasks", chip(taskStatusLabel(t.status), taskStatusTone(t.status)))),
      tasks ? "No task is running." : "Could not check tasks.");
    const upcoming = (routines ?? []).filter((r) => !r.paused && r.nextRunAt).sort((a, b) => (a.nextRunAt ?? 0) - (b.nextRunAt ?? 0));
    section(next, "Coming up", "#/command/routines",
      upcoming.slice(0, 5).map((r) => row("repeat", r.title, `${whenLabel(r.nextRunAt)} · ${r.scheduleLabel}`, "#/command/routines")),
      routines ? "No routine is scheduled." : "Could not check routines.");
    const sorted = (pages ?? []).slice().sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 8);
    const gallery = el("div", "ws-gallery");
    for (const p of sorted) {
      const tile = el("a", "ws-tile");
      tile.href = `#/command/page/${encodeURIComponent(p.id)}`;
      tile.append(identitySlot("div", "ws-tile-icon", p.icon), el("div", "ws-tile-title", p.title), el("div", "ws-tile-meta", `Edited ${relativeTime(p.updatedAt)}`));
      gallery.append(tile);
    }
    section(recent, "Recent pages", null, sorted.length ? [gallery] : [], pages ? "No pages yet." : "Could not load recent pages.");
    const tiles = el("div", "ws-gallery");
    for (const d of ctx.devices) {
      const ready = deviceReadiness(d).ready;
      const tile = el("a", "ws-tile");
      tile.href = "#/devices";
      const doing = (tasks ?? []).find((t) => (t.run?.deviceId ?? t.deviceId) === d.id && (t.status === "running" || t.status === "needs_you"));
      tile.append(iconSlot("div", "ws-tile-icon", "phone"), el("div", "ws-tile-title", d.name), chip(ready ? "Ready" : "Not ready", ready ? "success" : "warning"),
        el("div", "ws-tile-meta", doing ? `Doing: ${doing.title}` : d.mobileVersion ? `Cyclone ${d.mobileVersion}` : ""));
      tiles.append(tile);
    }
    section(phones, "Phones", null, ctx.devices.length ? [tiles] : [], "No phone is connected. Open Monitor in the toolbar, then choose Devices.");
  }

  async function load(): Promise<void> {
    const settle = <T>(p: Promise<T>): Promise<T | null> => p.catch(() => null);
    const [approvals, tasks, routines, pages] = await Promise.all([
      settle(command.approvals(ctx.client)), settle(command.tasks(ctx.client, "open")),
      settle(command.routines(ctx.client)), settle(pagesApi.tree(ctx.client)),
    ]);
    if (!destroyed) draw(approvals, tasks, routines, pages);
  }
  void load();
  const unfollow = follow(ctx.live, ["approvals", "tasks", "routines", "pages"], () => void load());
  const unlisten = workspaceBus.onPagesChanged(() => void load());
  return { element, destroy() { destroyed = true; unfollow(); unlisten(); }, update(next) { ctx = next; void load(); } };
}
