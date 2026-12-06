import { icon, iconSlot, identitySlot, paintPageIcon, pageIconLabel } from "../ui/icons.js";
/**
 * One page of the workspace (plan 33, C5): its path, icon and title, the block editor, the pages inside it and the
 * pages that mention it. Edits save by themselves a moment after typing stops; a save names the version it edited.
 * When the page changed elsewhere (another window, the AI), a quiet page reloads in place, and a refused save is
 * merged block by block (mergeBlocks) instead of losing either side's edits.
 *
 * Plan 76 run 2a: a save sends operations, never the whole page. `base` is the page as the gateway last had it (a tree
 * of versioned blocks); the editor holds a flat copy where each block carries its depth; a save sends the operations
 * between the two (services/pageops.ts), and each names the version of the block it changes.
 */
import type { GlassContext } from "../app.js";
import { looksSecret } from "../services/command.js";
import { GatewayError } from "../services/gateway.js";
import { mergeBlocks, pagesApi, type Block, type Page } from "../services/pages.js";
import { diffOps, flattenBlocks, nestBlocks, type PageOp } from "../services/pageops.js";
import { el, setChildren } from "../ui/dom.js";
import { emptyState, loadingState } from "../ui/components.js";
import { relativeTime } from "../ui/format.js";
import type { GlassPage } from "../pages/page.js";
import { workspaceBus } from "./directory.js";
import { createEditor, type Editor } from "./editor.js";
import { follow } from "../services/live.js";

const SAVE_AFTER_MS = 600;
const ICONS = ["📄", "🗓️", "✅", "🎬", "📱", "🛍️", "💡", "📌", "🚀", "📈", "🔁", "✨", "🧭", "📝", "💬", "🔥", "⭐", "🏠", "🎯", "🧪"];

export function createPageView(ctx: GlassContext, pageId: string): GlassPage {
  const element = el("div", "page ws-page-screen");
  const bar = el("div", "ws-topbar");
  const doc = el("div", "ws-doc");
  element.append(bar, doc);
  setChildren(doc, loadingState("Opening the page…"));
  let page: Page | null = null;
  let editor: Editor | null = null;
  let version = 0;
  /** The blocks as the server had them at `version` (a tree, with versions): what operations are made against, and the
   * base for a three-way merge. `page.blocks` is the editor's flat list. */
  let base: Block[] = [];
  /** A page from the gateway, as this view keeps it: the tree becomes `base`, the editor gets the flat list. */
  const adopt = (from: Page): Page => {
    base = from.blocks;
    version = from.version;
    return { ...from, blocks: flattenBlocks(from.blocks) };
  };
  let watching = false;
  /** Merges in a row without a successful save: a page that keeps changing under us is reloaded instead. */
  let merges = 0;
  let pending: { title?: string; icon?: string; blocks?: Block[] } = {};
  let timer: ReturnType<typeof setTimeout> | null = null;
  let saving = false;
  let destroyed = false;
  const status = el("span", "ws-save", "");
  status.setAttribute("role", "status");

  const say = (text: string, tone: "ok" | "warn" = "ok") => {
    status.textContent = text;
    status.className = `ws-save ws-save-${tone}`;
  };

  function schedule(patch: typeof pending): void {
    pending = { ...pending, ...patch };
    say("Editing…");
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => void flush(), SAVE_AFTER_MS);
  }

  async function flush(): Promise<void> {
    if (timer) clearTimeout(timer);
    timer = null;
    if (saving || !page || !Object.keys(pending).length) return;
    const body = pending;
    pending = {};
    saving = true;
    say("Saving…");
    let retry = false;
    let refused = false;
    try {
      const saved = await saveEdits(page.id, body);
      version = saved.version;
      base = saved.blocks;
      merges = 0;
      page = { ...page, ...saved, blocks: page.blocks };
      say(Object.keys(pending).length ? "Editing…" : "Saved");
      if (body.title !== undefined || body.icon !== undefined) workspaceBus.pagesChanged();
    } catch (err) {
      if (err instanceof GatewayError && err.status === 409) {
        saving = false;
        await merge({ ...body, ...pending });
        return;
      }
      pending = { ...body, ...pending };
      say(`Not saved: ${(err as Error).message}`, "warn");
      // A refused edit (a secret, a limit) waits for the next change; only a lost connection is retried.
      refused = err instanceof GatewayError && err.status >= 400 && err.status < 500;
      retry = !refused;
    } finally {
      saving = false;
    }
    if (destroyed || timer) return;
    if (retry) timer = setTimeout(() => void flush(), 5_000);
    else if (!refused && Object.keys(pending).length) timer = setTimeout(() => void flush(), SAVE_AFTER_MS);
  }

  /** The operations between the gateway's page and this tab's, sent as one batch. Nothing to send, nothing sent. */
  async function saveEdits(id: string, body: typeof pending): Promise<Page> {
    const ops: PageOp[] = body.blocks ? diffOps(base, nestBlocks(body.blocks)) : [];
    if (body.title !== undefined || body.icon !== undefined) ops.push({ op: "page", title: body.title, icon: body.icon });
    if (!ops.length) return { ...page!, blocks: base, version };
    return pagesApi.ops(ctx.client, id, ops);
  }

  /** A save was refused because the page changed elsewhere: take theirs, put my edits on top, and save that. */
  async function merge(mine: typeof pending): Promise<void> {
    pending = {};
    merges += 1;
    if (merges > 3) {
      merges = 0;
      say("Changed elsewhere; reloaded.", "warn");
      await open(false);
      return;
    }
    try {
      const fresh = await pagesApi.get(ctx.client, pageId);
      if (destroyed) return;
      const where = editor?.caretAt() ?? null;
      const blocks = mine.blocks ? mergeBlocks(flattenBlocks(base), editor?.blocks() ?? mine.blocks, flattenBlocks(fresh.blocks)) : flattenBlocks(fresh.blocks);
      page = { ...adopt(fresh), blocks };
      drawBar(page);
      drawDoc(page);
      if (where) editor?.focusBlock(where.blockId, where.offset);
      const again: typeof pending = {};
      if (mine.blocks) again.blocks = blocks;
      if (mine.title !== undefined) again.title = mine.title;
      if (mine.icon !== undefined) again.icon = mine.icon;
      if (Object.keys(again).length) schedule(again);
      say("Merged with changes made elsewhere.", "warn");
    } catch (err) {
      say(`Not saved: ${(err as Error).message}`, "warn");
    }
  }

  /** Pick up a version made elsewhere while nothing here is waiting to save. */
  async function check(known?: { version: number; archivedAt: number | null }): Promise<void> {
    if (watching || destroyed || !page || saving || timer || Object.keys(pending).length) return;
    watching = true;
    try {
      // The live channel's event carries the page's new version: no extra request to learn it.
      const now = known ?? await pagesApi.version(ctx.client, pageId);
      if (destroyed || now.version <= version || saving || timer || Object.keys(pending).length) return;
      if (now.archivedAt) return void open(false);
      const fresh = await pagesApi.get(ctx.client, pageId);
      if (destroyed || saving || timer || Object.keys(pending).length) return;
      const titleFocused = globalThis.document?.activeElement?.classList?.contains("ws-title");
      if (titleFocused) return;
      const where = editor?.caretAt() ?? null;
      page = adopt(fresh);
      drawBar(page);
      drawDoc(page);
      if (where) editor?.focusBlock(where.blockId, where.offset);
      say("Updated", "ok");
    } catch {
      // A missed check is fine; the next one tries again.
    } finally {
      watching = false;
    }
  }

  function drawBar(p: Page): void {
    const crumbs = el("nav", "ws-crumbs");
    crumbs.setAttribute("aria-label", "Where this page is");
    const link = (label: string, href: string) => {
      const a = el("a", "ws-crumb", label);
      a.href = href;
      return a;
    };
    crumbs.append(link("Home", "#/command/home"));
    for (const up of p.path) {
      const parent = link(up.title, `#/command/page/${encodeURIComponent(up.id)}`);
      if (up.icon) setChildren(parent, identitySlot("span", "pack-leading", up.icon), el("span", undefined, up.title));
      crumbs.append(el("span", "ws-crumb-sep", "/"), parent);
    }
    crumbs.append(el("span", "ws-crumb-sep", "/"), pageCrumb(p.icon, p.title));
    const actions = el("div", "ws-top-actions");
    const ask = el("button", "ws-top-btn ws-ask", "Ask AI");
    setChildren(ask, iconSlot("span", "pack-leading", "chat"), el("span", undefined, "Ask AI"));
    ask.type = "button";
    ask.title = "Ask the AI about this page (Ctrl J)";
    ask.addEventListener("click", () => void flush().then(() => workspaceBus.askAi(p.id)));
    const sub = el("button", "ws-top-btn", "Page inside");
    setChildren(sub, iconSlot("span", "pack-leading", "plus"), el("span", undefined, "Page inside"));
    sub.type = "button";
    sub.addEventListener("click", () => void pagesApi.create(ctx.client, { parentId: p.id }).then((child) => {
      workspaceBus.pagesChanged();
      ctx.navigate({ name: "command", tab: "page", pageId: child.id });
    }).catch((err: Error) => say(err.message, "warn")));
    const trash = el("button", "ws-top-btn", "Move to trash");
    trash.type = "button";
    trash.addEventListener("click", () => void flush().then(() => pagesApi.archive(ctx.client, p.id)).then(() => {
      workspaceBus.pagesChanged();
      ctx.navigate(p.parentId ? { name: "command", tab: "page", pageId: p.parentId } : { name: "command", tab: "home" });
    }).catch((err: Error) => say(err.message, "warn")));
    const manage = el("details", "v4-page-tools");
    const tools = el("div", "v4-page-tools-actions");
    tools.append(sub, trash);
    manage.append(el("summary", "ws-top-btn", "Page options"), tools);
    actions.append(status, ask, manage);
    setChildren(bar, crumbs, actions);
  }

  function drawDoc(p: Page): void {
    editor?.destroy();
    const head = el("div", "ws-head");
    let selectedIcon = p.icon;
    const iconButton = el("button", "ws-icon");
    const symbol = identitySlot("span", "", selectedIcon);
    iconButton.append(symbol);
    iconButton.type = "button";
    iconButton.setAttribute("aria-label", "Change the page's icon");
    const iconChoices = el("div", "ws-icon-choices");
    iconChoices.hidden = true;
    for (const choice of ["", ...ICONS]) {
      const b = el("button", "ws-icon-choice");
      b.append(choice ? identitySlot("span", "", choice) : icon("blank", "icon pack-slot-icon"));
      b.type = "button";
      b.setAttribute("aria-label", choice ? `Icon: ${pageIconLabel(choice)}` : "No icon");
      b.addEventListener("click", () => {
        iconChoices.hidden = true;
        selectedIcon = choice;
        paintPageIcon(symbol, selectedIcon);
        const here = bar.querySelector(".ws-crumb-here");
        if (here) setChildren(here as HTMLElement, ...pageCrumb(selectedIcon, title.value.trim() || "Untitled").children);
        schedule({ icon: choice });
      });
      iconChoices.append(b);
    }
    iconButton.addEventListener("click", () => { iconChoices.hidden = !iconChoices.hidden; });
    const title = el("input", "ws-title");
    title.value = p.title === "Untitled" ? "" : p.title;
    title.placeholder = "Untitled";
    title.setAttribute("aria-label", "Page title");
    title.addEventListener("input", () => {
      const text = String(title.value ?? "");
      if (looksSecret(text)) return say("Leave passwords and codes out of pages; the vault keeps them.", "warn");
      schedule({ title: text.trim() || "Untitled" });
      const here = bar.querySelector?.(".ws-crumb-here");
      if (here) setChildren(here as HTMLElement, ...pageCrumb(selectedIcon, text.trim() || "Untitled").children);
    });
    title.addEventListener("keydown", (e: KeyboardEvent) => {
      if (e.key === "Enter") {
        e.preventDefault();
        editor?.focusStart();
      }
    });
    head.append(iconButton, iconChoices, title, el("p", "ws-meta", `Edited ${relativeTime(p.updatedAt)}`));
    editor = createEditor(ctx, p.id, p.blocks, (blocks) => {
      if (page) page = { ...page, blocks };
      // A table still being made (no id yet) is saved once the gateway has made it.
      schedule({ blocks: blocks.filter((b) => b.type !== "table" || b.tableId !== "") });
    }, { askAi: () => void flush().then(() => workspaceBus.askAi(p.id)) });
    const extras = el("div", "ws-extras");
    if (p.children.length) {
      const box = el("section", "ws-related");
      box.append(el("h2", "ws-related-title", "Pages inside"));
      for (const child of p.children) {
        const a = el("a", "ws-related-row");
        a.href = `#/command/page/${encodeURIComponent(child.id)}`;
        a.append(identitySlot("span", "", child.icon), el("span", "ws-related-name", child.title), el("span", "ws-related-meta", relativeTime(child.updatedAt)));
        box.append(a);
      }
      extras.append(box);
    }
    if (p.backlinks.length) {
      const box = el("section", "ws-related");
      box.append(el("h2", "ws-related-title", `Mentioned in ${p.backlinks.length} page${p.backlinks.length === 1 ? "" : "s"}`));
      for (const back of p.backlinks) {
        const a = el("a", "ws-related-row");
        a.href = `#/command/page/${encodeURIComponent(back.id)}`;
        a.append(identitySlot("span", "", back.icon), el("span", "ws-related-name", back.title), el("span", "ws-related-meta", relativeTime(back.updatedAt)));
        box.append(a);
      }
      extras.append(box);
    }
    const editorStage = el("section", "v3-doc-editing");
    editorStage.setAttribute("aria-label", "Page editor");
    editorStage.append(editor.element);
    setChildren(doc, head, editorStage, extras);
    if (!p.blocks.length) queueMicrotask(() => (title.value ? editor?.focusStart() : title.focus?.()));
  }

  async function open(first: boolean): Promise<void> {
    try {
      const loaded = await pagesApi.get(ctx.client, pageId);
      if (destroyed) return;
      page = adopt(loaded);
      if (loaded.archivedAt) {
        setChildren(doc, emptyState({ icon: "book", title: "This page is in the trash", body: "Restore it from the trash to edit it." }));
        setChildren(bar);
        return;
      }
      drawBar(page);
      drawDoc(page);
      if (first) say("");
    } catch (err) {
      if (destroyed) return;
      setChildren(doc, emptyState({ icon: "alert", tone: "danger", title: "This page could not open", body: (err as Error).message }));
    }
  }

  void open(true);
  // Plan 76 run 1b: a version made elsewhere arrives over the live channel; nothing polls.
  const unfollow = follow(ctx.live, [`page:${pageId}`], (event) => {
    const v = event?.payload.version;
    void check(typeof v === "number" ? { version: v, archivedAt: event?.payload.archived === true ? 1 : null } : undefined);
  });
  const unlisten = workspaceBus.onPageChanged((id) => { if (id === pageId) void check(); });
  return {
    element,
    destroy() {
      destroyed = true;
      unfollow();
      unlisten();
      if (Object.keys(pending).length) void flush();
      editor?.destroy();
    },
  };
}

function pageCrumb(legacy: string | null | undefined, title: string): HTMLElement {
  const crumb = el("span", "ws-crumb ws-crumb-here");
  if (legacy) crumb.append(identitySlot("span", "pack-leading", legacy));
  crumb.append(el("span", undefined, title));
  return crumb;
}
