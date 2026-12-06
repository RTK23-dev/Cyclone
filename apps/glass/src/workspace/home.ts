/**
 * The Command Center's home (plan 33, C5; PC homes redesign): the work you can act on first. A greeting and an Ask
 * bar, round ways to start a page, then what needs you, what runs now, what comes next, your pages and your phones.
 * Approvals are only shown here: Review opens the Approvals tab, which owns every answer.
 */
import type { GlassContext } from "../app.js";
import { command, taskStatusLabel, type CcApproval, type CcRoutine, type CcTask } from "../services/command.js";
import { pagesApi, type PageMeta, type Template } from "../services/pages.js";
import { el, setChildren } from "../ui/dom.js";
import { relativeTime, whenLabel } from "../ui/format.js";
import { glassPanel, greeting, phoneState, roundAction, statusPip, transportLabel, type PipTone } from "../ui/glassWorld.js";
import { icon, pageIconName, type IconName } from "../ui/icons.js";
import type { GlassPage } from "../pages/page.js";
import { workspaceBus } from "./directory.js";
import { follow } from "../services/live.js";

const TEMPLATES: Array<{ id: Template; icon: IconName; title: string }> = [
  { id: "blank", icon: "pencil", title: "Empty page" },
  { id: "weekly", icon: "calendar", title: "Weekly plan" },
  { id: "daily", icon: "squareCheck", title: "Daily app check" },
  { id: "content", icon: "video", title: "Content calendar" },
];

const APPROVAL_ICON: Record<string, IconName> = {
  question: "help", values: "pencilBox", approval: "hand", secret: "key", handover: "handMove", spend: "currency", login: "lock",
};

const LIVE_STATUSES = ["needs_you", "running", "making", "waiting_device", "scheduled"];

function taskPip(status: string): PipTone {
  if (status === "needs_you") return "waiting";
  if (status === "running" || status === "making") return "live";
  if (status === "failed") return "problem";
  if (status === "succeeded") return "done";
  return "idle";
}

export function createWorkspaceHome(ctx: GlassContext, now = () => new Date()): GlassPage {
  const element = el("div", "page ws-page-screen gw-command");
  const doc = el("div", "ws-doc ws-home gw-cc");
  element.append(doc);

  // Hero: the date and a greeting, one factual line, and the Ask bar.
  const hero = el("header", "gw-hero gw-hero-cc");
  const heroText = el("div", "gw-hero-text");
  const today = now();
  const hello = el("h1", "gw-hero-title ws-title-static", greeting(today));
  const lead = el("p", "gw-hero-line");
  const date = today.toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" });
  heroText.append(hello, lead);
  const askForm = el("form", "gw-askbar");
  askForm.setAttribute("role", "search");
  const askIcon = el("span", "gw-askbar-icon");
  askIcon.append(icon("chat"));
  const askInput = el("input", "gw-askbar-input");
  askInput.type = "text";
  askInput.placeholder = "Ask Cyclone…";
  askInput.setAttribute("aria-label", "Ask Cyclone");
  askInput.autocomplete = "off";
  const askSend = el("button", "gw-askbar-send");
  askSend.type = "submit";
  askSend.setAttribute("aria-label", "Ask");
  askSend.append(icon("up"));
  askForm.append(askIcon, askInput, askSend);
  askForm.addEventListener("submit", (event) => {
    event.preventDefault();
    const question = askInput.value.trim();
    if (question && workspaceBus.askQuestion(question)) askInput.value = "";
    else if (!question) workspaceBus.askAi(null);
  });
  hero.append(heroText, askForm);

  // Start: round actions, the phone's four round buttons.
  const start = el("nav", "gw-start");
  start.setAttribute("aria-label", "Start a page");
  const note = el("p", "gw-note");
  note.setAttribute("role", "status");
  for (const t of TEMPLATES) {
    const b = roundAction("button", t.title, t.icon, "ws-template");
    b.addEventListener("click", () => void pagesApi.create(ctx.client, { template: t.id }).then((page) => {
      workspaceBus.pagesChanged();
      ctx.navigate({ name: "command", tab: "page", pageId: page.id });
    }).catch((err: Error) => { note.textContent = `Could not start the page: ${err.message}`; }));
    start.append(b);
  }

  const inbox = glassPanel("gw-needs", "Needs you", { link: { label: "Approvals", href: "#/command/approvals" } });
  const running = glassPanel("gw-running", "In progress", { link: { label: "Tasks", href: "#/command/tasks" } });
  const next = glassPanel("gw-next", "Next up", { link: { label: "Routines", href: "#/command/routines" } });
  const pagesPanel = glassPanel("gw-pages", "Recent pages");
  const phones = glassPanel("gw-phones", "Phones", { link: { label: "Fleet", href: "#/command/fleet" } });
  const inboxCount = el("span", "gw-count");
  inboxCount.hidden = true;
  inbox.head.insertBefore(inboxCount, inbox.heading.nextSibling);
  for (const p of [inbox, running, next, pagesPanel, phones]) setChildren(p.body, el("p", "gw-quiet", "Loading…"));

  const grid = el("div", "gw-grid");
  const main = el("div", "gw-col gw-col-main");
  main.setAttribute("aria-label", "Your work");
  main.append(inbox.panel, running.panel, pagesPanel.panel);
  const side = el("aside", "gw-col gw-col-side");
  side.setAttribute("aria-label", "Workspace status");
  side.append(next.panel, phones.panel);
  grid.append(main, side);
  doc.append(hero, start, note, grid);
  let destroyed = false;

  const row = (glyph: IconName | HTMLElement, title: string, meta: string, href: string, trailing?: HTMLElement): HTMLElement => {
    const item = el("li", "gw-item");
    const a = el("a", "gw-row");
    a.href = href;
    const lead = el("span", "gw-row-icon");
    if (typeof glyph === "string") lead.append(icon(glyph));
    else lead.append(glyph);
    const text = el("span", "gw-row-text");
    text.append(el("span", "gw-row-title", title));
    if (meta) text.append(el("span", "gw-row-meta", meta));
    a.append(lead, text);
    if (trailing) a.append(trailing);
    item.append(a);
    return item;
  };
  const list = (items: HTMLElement[]): HTMLElement => {
    const ul = el("ul", "gw-list");
    ul.append(...items);
    return ul;
  };
  const deviceName = (id: string | null | undefined): string => (id ? ctx.devices.find((d) => d.id === id)?.name ?? "" : "");

  function draw(approvals: CcApproval[] | null, tasks: CcTask[] | null, routines: CcRoutine[] | null, pages: PageMeta[] | null): void {
    const open = (approvals ?? []).filter((a) => a.state === "open");
    const live = (tasks ?? []).filter((t) => LIVE_STATUSES.includes(t.status) && t.status !== "scheduled")
      .sort((a, b) => LIVE_STATUSES.indexOf(a.status) - LIVE_STATUSES.indexOf(b.status) || b.createdAt - a.createdAt);
    const scheduled = (tasks ?? []).filter((t) => t.status === "scheduled" && t.dueAt);
    const upcoming = [
      ...(routines ?? []).filter((r) => !r.paused && r.nextRunAt).map((r) => ({ at: r.nextRunAt ?? 0, glyph: "repeat" as IconName, title: r.title, meta: `${whenLabel(r.nextRunAt)} · ${r.scheduleLabel}`, href: "#/command/routines" })),
      ...scheduled.map((t) => ({ at: t.dueAt ?? 0, glyph: "clock" as IconName, title: t.title, meta: `${whenLabel(t.dueAt)} · Scheduled task`, href: "#/command/tasks" })),
    ].sort((a, b) => a.at - b.at);

    // The hero's one line, only from what loaded.
    const facts: string[] = [];
    if (approvals) facts.push(open.length ? `${open.length} waiting for you` : "Nothing is waiting for you");
    if (tasks) facts.push(live.length ? `${live.length} in progress` : "nothing running");
    if (upcoming.length) facts.push(`next ${upcoming[0].meta.split(" · ")[0]}`);
    const said = facts.join(", ");
    lead.textContent = said ? `${date}. ${said.charAt(0).toUpperCase()}${said.slice(1)}.` : `${date}. The workspace did not answer; try again in a moment.`;

    inboxCount.textContent = String(open.length);
    inboxCount.hidden = !open.length;
    inbox.panel.dataset.state = !approvals ? "unavailable" : open.length ? "actionable" : "clear";
    setChildren(inbox.body, ...(open.length
      ? [list(open.slice(0, 5).map((a) => {
          const review = el("span", "gw-row-action", "Review");
          const when = [deviceName(a.deviceId), relativeTime(a.createdAt), a.expiresAt ? `stops ${whenLabel(a.expiresAt)}` : ""].filter(Boolean).join(" · ");
          return row(APPROVAL_ICON[a.kind] ?? "hand", a.text || a.title, [a.text && a.title !== a.text ? a.title : "", when].filter(Boolean).join(" · "), "#/command/approvals", review);
        }))]
      : [el("p", "gw-quiet", approvals ? "Nothing is waiting for you." : "Could not check the inbox.")]));

    setChildren(running.body, ...(live.length
      ? [list(live.slice(0, 6).map((t) => row("play", t.title,
          [deviceName(t.run?.deviceId ?? t.deviceId), t.cause || relativeTime(t.createdAt)].filter(Boolean).join(" · "),
          "#/command/tasks", statusPip(taskStatusLabel(t.status), taskPip(t.status), "gw-row-status"))))]
      : [el("p", "gw-quiet", tasks ? "No task is running." : "Could not check tasks.")]));

    setChildren(next.body, ...(upcoming.length
      ? [list(upcoming.slice(0, 5).map((u) => row(u.glyph, u.title, u.meta, u.href)))]
      : [el("p", "gw-quiet", routines ? "No routine is scheduled." : "Could not check routines.")]));

    const sorted = (pages ?? []).slice().sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 6);
    setChildren(pagesPanel.body, ...(sorted.length
      ? [list(sorted.map((p) => row(pageIconName(p.icon), p.title || "Untitled", `Edited ${relativeTime(p.updatedAt)}`, `#/command/page/${encodeURIComponent(p.id)}`)))]
      : [el("p", "gw-quiet", pages ? "No pages yet. Start one above." : "Could not load recent pages.")]));

    setChildren(phones.body, ...(ctx.devices.length
      ? [list(ctx.devices.map((d) => {
          const state = phoneState(d);
          const doing = (tasks ?? []).find((t) => (t.run?.deviceId ?? t.deviceId) === d.id && (t.status === "running" || t.status === "needs_you"));
          return row("phone", d.name, doing ? `Doing: ${doing.title}` : transportLabel(d), "#/devices", statusPip(state.label, state.tone, "gw-row-status"));
        }))]
      : [el("p", "gw-quiet", ctx.devicesError ? "Cyclone's gateway is not answering." : "No phone is connected. Open Monitor in the toolbar, then choose Devices.")]));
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
  return { element, destroy() { destroyed = true; unfollow(); unlisten(); }, update(nextCtx) { ctx = nextCtx; void load(); } };
}
