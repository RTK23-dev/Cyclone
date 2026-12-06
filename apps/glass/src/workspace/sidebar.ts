/**
 * The Command Center's sidebar (plan 33, C5), Notion-like: search, Home and Tasks, the workspace's databases, the
 * page tree (open/close, add a sub-page, rename, drag a page onto another to nest it, trash), and the trash.
 */
import type { GlassContext } from "../app.js";
import type { Route } from "../core/router.js";
import { command } from "../services/command.js";
import { buildTree, pagesApi, type PageMeta, type TreeNode } from "../services/pages.js";
import { el, setChildren } from "../ui/dom.js";
import { icon, iconSlot, identitySlot, type IconName } from "../ui/icons.js";
import { workspaceBus } from "./directory.js";
import { openQuickFind } from "./quickFind.js";
import { follow } from "../services/live.js";

const DATABASES: Array<{ tab: "tasks" | "routines" | "results" | "accounts" | "connections" | "ports" | "vault" | "health"; label: string; icon: IconName }> = [
  { tab: "tasks", label: "Tasks", icon: "runs" },
  { tab: "routines", label: "Routines", icon: "clock" },
  { tab: "results", label: "Results", icon: "star" },
  { tab: "accounts", label: "Accounts", icon: "user" },
  { tab: "connections", label: "Connections", icon: "plug" },
  { tab: "ports", label: "Ports", icon: "port" },
  { tab: "vault", label: "Vault", icon: "lock" },
  { tab: "health", label: "Health", icon: "pulse" },
];

export interface WorkspaceSidebar {
  element: HTMLElement;
  setRoute(route: Route): void;
  /** Ctrl/⌘ K. */
  find(): void;
  destroy(): void;
}

export function createWorkspaceSidebar(context: () => GlassContext, brand: HTMLElement, host: HTMLElement): WorkspaceSidebar {
  const ctx = new Proxy({} as GlassContext, { get: (_t, key) => context()[key as keyof GlassContext] });
  const element = el("aside", "glass-sidebar ws-sidebar");
  const nav = el("nav", "ws-nav");
  nav.setAttribute("aria-label", "Workspace");
  // These are normal links and disclosure buttons with Tab order, not an ARIA tree widget.
  const tree = el("nav", "ws-tree");
  tree.setAttribute("aria-label", "Pages");
  const bottom = el("nav", "ws-nav ws-nav-bottom");
  bottom.setAttribute("aria-label", "Workspace maintenance");
  let route: Route = { name: "command", tab: "home" };
  let pages: PageMeta[] = [];
  let pageState: "loading" | "ready" | "unavailable" | "stale" = "loading";
  let generation = 0;
  let drawnPages = "";
  const visiblePages = (items: PageMeta[]) => JSON.stringify(items.map((page) =>
    [page.id, page.parentId, page.title, page.icon, page.position, page.createdAt]));
  let approvals = 0;
  const open = new Set<string>();
  let renaming: string | null = null;
  let saving = false;
  let menuFor: string | null = null;
  let dragging: string | null = null;
  let destroyed = false;

  const find = () => openQuickFind(ctx, host);
  const search = el("button", "ws-search");
  search.type = "button";
  search.append(icon("search"), el("span", "ws-search-label", "Search"), el("kbd", "ws-kbd", "Ctrl K"));
  search.addEventListener("click", find);
  const askAi = el("button", "ws-search ws-ask-ai");
  askAi.type = "button";
  askAi.append(iconSlot("span", "ws-spark", "chat"), el("span", "ws-search-label", "Ask AI"), el("kbd", "ws-kbd", "Ctrl J"));
  askAi.addEventListener("click", () => workspaceBus.askAi(route.name === "command" && route.tab === "page" ? route.pageId ?? null : null));

  const item = (label: string, name: IconName, target: Route, key: string, badge?: number): HTMLAnchorElement => {
    const a = el("a", "ws-item");
    a.href = routeHrefOf(target);
    a.dataset.key = key;
    a.append(icon(name), el("span", "ws-item-label", label));
    if (badge) {
      const count = el("span", "ws-badge", String(badge));
      count.setAttribute("aria-label", `${badge} owner requests`);
      a.append(count);
    }
    return a;
  };

  function drawNav(): void {
    const before = Array.from(nav.querySelectorAll<HTMLAnchorElement>("a")).find((a) => a === globalThis.document?.activeElement)?.dataset.key;
    setChildren(nav,
      item("Home", "home", { name: "command", tab: "home" }, "home"),
      el("div", "ws-heading", "Workspace"),
      ...DATABASES.map((d) => item(d.label, d.icon, { name: "command", tab: d.tab }, d.tab, d.tab === "tasks" ? approvals : undefined)),
      item("AI", "chat", { name: "command", tab: "ai" }, "ai"));
    markActive();
    if (before) Array.from(nav.querySelectorAll<HTMLAnchorElement>("a")).find((a) => a.dataset.key === before)?.focus?.({preventScroll:true});
  }

  async function newPage(parentId: string | null): Promise<void> {
    try {
      const page = await pagesApi.create(ctx.client, { parentId });
      if (parentId) open.add(parentId);
      workspaceBus.pagesChanged();
      ctx.navigate({ name: "command", tab: "page", pageId: page.id });
    } catch (err) {
      host.append(toast((err as Error).message));
    }
  }

  const pagesHead = el("div", "ws-heading ws-heading-row");
  const addTop = el("button", "ws-mini");
  addTop.type = "button";
  addTop.setAttribute("aria-label", "New page");
  addTop.title = "New page";
  addTop.append(icon("plus", "icon pack-slot-icon"));
  addTop.addEventListener("click", () => void newPage(null));
  pagesHead.append(el("span", undefined, "Pages"), addTop);
  // Dropping a page on the "Pages" heading moves it to the top level.
  pagesHead.addEventListener("dragover", (e: DragEvent) => { if (dragging) e.preventDefault(); });
  pagesHead.addEventListener("drop", (e: DragEvent) => {
    e.preventDefault();
    if (dragging) void movePage(dragging, null);
  });

  async function movePage(id: string, parentId: string | null): Promise<void> {
    dragging = null;
    try {
      await pagesApi.move(ctx.client, id, parentId);
      if (parentId) open.add(parentId);
      workspaceBus.pagesChanged();
    } catch (err) {
      host.append(toast((err as Error).message));
    }
  }

  function focusRow(id: string, selector: string): void {
    const row = Array.from(tree.querySelectorAll<HTMLElement>(".ws-page")).find((item) => item.dataset.pageId === id);
    (row?.querySelector<HTMLElement>(selector) ?? row?.querySelector<HTMLElement>(".ws-page-link"))?.focus?.({ preventScroll: true });
  }

  function closeActions(id: string): void {
    menuFor = null;
    drawTree();
    focusRow(id, ".ws-page-more");
  }

  function row(node: TreeNode, depth: number): HTMLElement[] {
    const page = node.page;
    const wrap = el("div", "ws-page");
    wrap.dataset.pageId = page.id;
    wrap.setAttribute("data-mgr-target", `page:${page.id}`);
    wrap.style.setProperty("--depth", String(depth));
    wrap.draggable = true;
    const expanded = open.has(page.id);
    if (node.children.length) {
      const caret = el("button", "ws-caret");
      caret.type = "button";
      caret.append(icon(expanded ? "down" : "chevron", "icon pack-slot-icon"));
      caret.setAttribute("aria-label", expanded ? `Close ${page.title}` : `Open ${page.title}`);
      caret.setAttribute("aria-expanded", String(expanded));
      caret.addEventListener("click", () => {
        const hadFocus = globalThis.document?.activeElement === caret;
        if (open.has(page.id)) open.delete(page.id);
        else open.add(page.id);
        drawTree();
        if (hadFocus) focusRow(page.id, ".ws-caret");
      });
      wrap.append(caret);
    } else {
      const dot = el("span", "ws-caret ws-caret-placeholder", "•");
      dot.setAttribute("aria-hidden", "true");
      wrap.append(dot);
    }
    if (renaming === page.id) {
      const input = el("input", "ws-rename");
      input.value = page.title;
      input.setAttribute("aria-label", "Page name");
      const finish = (save: boolean, returnFocus: boolean) => {
        if (renaming !== page.id || saving) return;
        const done = () => {
          const stillHere = globalThis.document?.activeElement === input;
          renaming = null;
          saving = false;
          drawTree();
          if (returnFocus && stillHere) focusRow(page.id, ".ws-page-more");
        };
        const title = String(input.value ?? "").trim();
        if (save && title && title !== page.title) {
          saving = true;
          input.readOnly = true;
          void pagesApi.get(ctx.client, page.id).then((full) => pagesApi.save(ctx.client, page.id, { version: full.version, title }))
            .then((updated) => {
              if (destroyed) return;
              pages = pages.map((p) => p.id === page.id ? updated : p);
              done();
              workspaceBus.pagesChanged();
            }).catch((err: Error) => {
              if (destroyed) return;
              saving = false;
              input.readOnly = false;
              host.append(toast(err.message));
            });
        } else done();
      };
      input.addEventListener("keydown", (e: KeyboardEvent) => {
        if (e.key === "Enter") { e.preventDefault(); finish(true, true); }
        if (e.key === "Escape") { e.preventDefault(); finish(false, true); }
      });
      input.addEventListener("blur", () => finish(true, false));
      wrap.append(input);
      queueMicrotask(() => input.focus?.());
    } else {
      const link = el("a", "ws-page-link");
      link.href = routeHrefOf({ name: "command", tab: "page", pageId: page.id });
      link.append(identitySlot("span", "ws-page-icon", page.icon), el("span", "ws-page-title", page.title || "Untitled"));
      link.addEventListener("dblclick", () => {
        renaming = page.id;
        drawTree();
      });
      wrap.append(link);
    }
    const more = el("button", "ws-mini ws-page-more");
    more.type = "button";
    more.textContent = "⋯";
    more.setAttribute("aria-label", `More for ${page.title}`);
    more.setAttribute("aria-expanded", String(menuFor === page.id));
    if (menuFor === page.id) more.setAttribute("aria-controls", `ws-actions-${page.id}`);
    more.addEventListener("click", () => {
      const wasFocused = globalThis.document?.activeElement === more;
      menuFor = menuFor === page.id ? null : page.id;
      drawTree();
      if (wasFocused) focusRow(page.id, ".ws-page-more");
      if (menuFor === page.id) tree.querySelector<HTMLElement>(".ws-menu")?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
    });
    more.addEventListener("keydown", (e: KeyboardEvent) => {
      if (e.key === "Escape" && menuFor === page.id) {
        e.preventDefault();
        closeActions(page.id);
      }
    });
    wrap.append(more);
    wrap.addEventListener("dragstart", (e: DragEvent) => {
      dragging = page.id;
      e.dataTransfer?.setData("text/plain", page.id);
    });
    wrap.addEventListener("dragover", (e: DragEvent) => {
      if (dragging && dragging !== page.id) {
        e.preventDefault();
        wrap.classList.add("ws-drop");
      }
    });
    wrap.addEventListener("dragleave", () => wrap.classList.remove("ws-drop"));
    wrap.addEventListener("drop", (e: DragEvent) => {
      e.preventDefault();
      wrap.classList.remove("ws-drop");
      if (dragging && dragging !== page.id) void movePage(dragging, page.id);
    });
    const out: HTMLElement[] = [wrap];
    if (menuFor === page.id) out.push(pageMenu(page, depth));
    if (expanded) for (const child of node.children) out.push(...row(child, depth + 1));
    return out;
  }

  function pageMenu(page: PageMeta, depth: number): HTMLElement {
    const menu = el("div", "ws-menu");
    menu.id = `ws-actions-${page.id}`;
    menu.dataset.actionsFor = page.id;
    menu.addEventListener("keydown", (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      closeActions(page.id);
    });
    menu.style.setProperty("--depth", String(depth));
    const entry = (label: string, fn: () => void) => {
      const b = el("button", "ws-menu-item", label);
      b.type = "button";
      b.addEventListener("click", () => {
        closeActions(page.id);
        fn();
      });
      menu.append(b);
    };
    entry("Rename", () => {
      renaming = page.id;
      drawTree();
    });
    entry("Add a page inside", () => void newPage(page.id));
    if (page.parentId) entry("Move to the top level", () => void movePage(page.id, null));
    entry("Move to trash", () => void pagesApi.archive(ctx.client, page.id).then(() => {
      workspaceBus.pagesChanged();
      if (route.name === "command" && route.tab === "page" && route.pageId === page.id) ctx.navigate({ name: "command", tab: "home" });
    }).catch((err: Error) => host.append(toast(err.message))));
    return menu;
  }

  function drawTree(): void {
    const active = globalThis.document?.activeElement as HTMLElement | null;
    const previouslyFocused = Array.from(tree.querySelectorAll<HTMLElement>(".ws-page")).find((r) =>
      [".ws-caret", ".ws-page-link", ".ws-page-more"].some((selector) => r.querySelector(selector) === active));
    const previousSelector = [".ws-caret", ".ws-page-link", ".ws-page-more"].find((s) => previouslyFocused?.querySelector(s) === active);
    const retryWasFocused = tree.querySelector(".ws-pages-retry") === active && !!active;
    const nodes = buildTree(pages);
    const rendered = nodes.flatMap((n) => row(n, 0));
    addTop.hidden = !nodes.length;
    if (pageState === "loading") {
      rendered.push(el("p", "ws-pages-state", "Loading pages…"));
    } else if (pageState === "unavailable" || pageState === "stale") {
      const status = el("div", "ws-pages-state");
      const message = el("span", undefined, pageState === "stale" ? "Pages may be out of date" : "Pages unavailable");
      message.setAttribute("role", "status");
      const retry = el("button", "ws-item ws-pages-retry", "Retry pages");
      retry.type = "button";
      retry.addEventListener("click", () => void load());
      status.append(message, retry);
      rendered.unshift(status);
    } else if (!nodes.length) {
      const empty = el("button", "ws-item ws-empty-pages");
      empty.type = "button";
      empty.append(el("span", "ws-item-label", "Add your first page"));
      empty.addEventListener("click", () => void newPage(null));
      rendered.push(empty);
    }
    setChildren(tree, ...rendered);
    markActive();
    if (previouslyFocused?.dataset.pageId && previousSelector && !renaming) {
      focusRow(previouslyFocused.dataset.pageId, previousSelector);
    } else if (retryWasFocused) {
      tree.querySelector<HTMLElement>(".ws-pages-retry")?.focus?.({preventScroll:true});
      if (pageState === "ready") {
        (tree.querySelector<HTMLElement>(".ws-page-link") ?? tree.querySelector<HTMLElement>(".ws-empty-pages"))?.focus?.({preventScroll:true});
      }
    }
  }

  function markActive(): void {
    const key = route.name === "command" ? (route.tab === "page" ? `page:${route.pageId}` : route.tab === "approvals" ? "tasks" : route.tab) : "";
    for (const node of [...Array.from(nav.querySelectorAll?.("a") ?? []), ...Array.from(bottom.querySelectorAll?.("a") ?? [])] as HTMLElement[]) {
      const on = node.dataset.key === key;
      node.classList.toggle("active", on);
      if (on) node.setAttribute("aria-current", "page");
      else node.removeAttribute("aria-current");
    }
    for (const node of Array.from(tree.querySelectorAll?.(".ws-page") ?? []) as HTMLElement[]) {
      const active = `page:${node.dataset.pageId}` === key;
      node.classList.toggle("active", active);
      const link = node.querySelector(".ws-page-link");
      if (active) link?.setAttribute("aria-current", "page");
      else link?.removeAttribute("aria-current");
    }
  }

  function revealCurrentPage(): void {
    const here = route.name === "command" && route.tab === "page" ? route.pageId : undefined;
    if (!here) return;
    const visited = new Set([here]);
    let parent = pages.find((p) => p.id === here)?.parentId ?? null;
    while (parent && !visited.has(parent)) {
      visited.add(parent);
      open.add(parent);
      parent = pages.find((p) => p.id === parent)?.parentId ?? null;
    }
  }

  async function load(): Promise<void> {
    const requested = ++generation;
    const [listed, waiting] = await Promise.all([
      pagesApi.tree(ctx.client).catch(() => null),
      command.approvals(ctx.client).then((a) => a.length).catch(() => approvals)
    ]);
    if (destroyed || requested !== generation) return;
    if (listed) {
      const before = visiblePages(pages);
      pages = listed;
      if (visiblePages(pages) !== before) revealCurrentPage();
      pageState = "ready";
    } else {
      pageState = pages.length ? "stale" : "unavailable";
    }
    const badge = waiting !== approvals;
    approvals = waiting;
    if (badge) drawNav();
    const snapshot = pageState + visiblePages(pages);
    if (!renaming && snapshot !== drawnPages) {
      drawnPages = snapshot;
      drawTree();
    }
  }

  setChildren(bottom, item("Trash", "close", { name: "command", tab: "trash" }, "trash"));
  const scroll = el("div", "ws-scroll");
  scroll.append(nav, pagesHead, tree);
  // Plan 76 run 1b: the live channel's state, once and quietly: only after 3 seconds without the gateway.
  const reconnecting = el("p", "ws-live-status", "Reconnecting…");
  reconnecting.setAttribute("role", "status");
  reconnecting.hidden = ctx.live?.status !== "offline";
  const offStatus = ctx.live?.onStatus((s) => { reconnecting.hidden = s !== "offline"; }) ?? (() => undefined);
  element.append(brand, search, askAi, scroll, el("div", "sidebar-spacer"), reconnecting, bottom);
  drawNav();
  drawTree();
  void load();
  const unfollow = follow(ctx.live, ["pages", "approvals"], () => void load());
  const unlisten = workspaceBus.onPagesChanged(() => void load());

  return {
    element,
    setRoute(next) {
      const targetChanged = next.name === "command" && next.tab === "page"
        && (route.name !== "command" || route.tab !== "page" || next.pageId !== route.pageId);
      route = next;
      if (targetChanged) {
        const before = open.size;
        revealCurrentPage();
        if (open.size !== before && !renaming) drawTree();
        void load();
      }
      markActive();
    },
    find,
    destroy() {
      destroyed = true;
      unfollow();
      offStatus();
      unlisten();
    },
  };
}

function routeHrefOf(route: Route): string {
  if (route.name === "command" && route.tab === "page" && route.pageId) return `#/command/page/${encodeURIComponent(route.pageId)}`;
  return route.name === "command" ? `#/command/${route.tab}` : "#/home";
}

export function toast(text: string): HTMLElement {
  const node = el("div", "ws-toast", text);
  node.setAttribute("role", "status");
  setTimeout(() => node.remove(), 5_000);
  return node;
}
