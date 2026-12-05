import { iconSlot, identitySlot, REFERENCE_ICON, type IconName } from "../ui/icons.js";
/**
 * Quick find (Ctrl/⌘ K): pages by title and text, and every phone, skill, routine, task, account and connection the
 * workspace knows. Enter opens the highlighted one.
 */
import type { GlassContext } from "../app.js";
import { KIND_LABEL, pagesApi, searchDirectory, type DirectoryEntry } from "../services/pages.js";
import { el, setChildren } from "../ui/dom.js";
import { loadDirectory, routeOfRef } from "./directory.js";

interface Hit {
  icon: IconName; identityIcon?: string | null;
  title: string;
  detail: string;
  open(): void;
}

export function openQuickFind(ctx: GlassContext, host: HTMLElement): { element: HTMLElement; close(): void } {
  const returnedTo = globalThis.document.activeElement as HTMLElement | null;
  const overlay = el("div", "ws-overlay");
  const box = el("div", "ws-find");
  box.setAttribute("role", "dialog");
  box.setAttribute("aria-label", "Search the workspace");
  const input = el("input", "ws-find-input");
  input.placeholder = "Search pages, phones, skills, routines…";
  input.setAttribute("aria-label", "Search the workspace");
  const results = el("div", "ws-find-results");
  const hint = el("p", "v3-find-hint", "Enter opens the highlighted item. Esc closes search.");
  const found = el("p", "v3-find-count");
  found.setAttribute("aria-live", "polite");
  box.append(el("h2", "v3-section-title", "Find in workspace"), input, hint, found, results);
  overlay.append(box);
  host.append(overlay);
  let hits: Hit[] = [];
  let active = 0;
  let directory: DirectoryEntry[] = [];
  let seq = 0;

  const close = (restore = true) => {
    seq += 1;
    overlay.remove();
    if (restore && returnedTo?.isConnected) returnedTo.focus?.({ preventScroll: true });
  };
  const draw = () => {
    found.textContent = hits.length ? `${hits.length} ${hits.length === 1 ? "match" : "matches"}` : "";
    if (!hits.length) {
      setChildren(results, el("p", "ws-find-empty", String(input.value ?? "").trim() ? "Nothing found." : "Type to search."));
      return;
    }
    setChildren(results, ...hits.map((hit, i) => {
      const row = el("button", `ws-find-row${i === active ? " active" : ""}`);
      row.type = "button";
      row.append(hit.identityIcon ? identitySlot("span", "ws-find-icon", hit.identityIcon) : iconSlot("span", "ws-find-icon", hit.icon), el("span", "ws-find-title", hit.title), el("span", "ws-find-detail", hit.detail));
      row.addEventListener("click", () => {
        close(false);
        hit.open();
      });
      return row;
    }));
  };
  const search = async () => {
    const q = String(input.value ?? "").trim();
    const mine = (seq += 1);
    const local = searchDirectory(directory.filter((e) => e.ref.kind !== "page"), q, 8).map((e): Hit => ({
      icon: REFERENCE_ICON[e.ref.kind], title: e.ref.label, detail: e.detail ? `${KIND_LABEL[e.ref.kind]} · ${e.detail}` : KIND_LABEL[e.ref.kind], open: () => ctx.navigate(routeOfRef(e.ref)),
    }));
    let pages: Hit[] = [];
    if (q) {
      const found = await pagesApi.search(ctx.client, q).catch(() => []);
      pages = found.map((p) => ({ icon: "document", identityIcon: p.icon, title: p.title, detail: p.snippet ? `…${p.snippet}…` : "Page",
        open: () => ctx.navigate({ name: "command", tab: "page", pageId: p.id }) }));
    } else {
      pages = directory.filter((e) => e.ref.kind === "page").slice(0, 8).map((e) => ({ icon: REFERENCE_ICON.page, title: e.ref.label, detail: "Page",
        open: () => ctx.navigate(routeOfRef(e.ref)) }));
    }
    if (mine !== seq) return;
    hits = [...pages, ...local].slice(0, 14);
    active = 0;
    draw();
  };
  input.addEventListener("input", () => void search());
  box.addEventListener("keydown", (event: KeyboardEvent) => {
    if (event.key !== "Escape") return;
    event.preventDefault();
    event.stopPropagation();
    close();
  });
  input.addEventListener("keydown", (event: KeyboardEvent) => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (hits.length) active = (active + (event.key === "ArrowDown" ? 1 : hits.length - 1)) % hits.length;
      draw();
      const target = results.querySelector(".ws-find-row.active");
      const outer = results.getBoundingClientRect?.();
      const inner = target?.getBoundingClientRect?.();
      if (outer && inner) {
        if (inner.top < outer.top) results.scrollTop += inner.top - outer.top;
        else if (inner.bottom > outer.bottom) results.scrollTop += inner.bottom - outer.bottom;
      }
    } else if (event.key === "Enter" && hits[active]) {
      event.preventDefault();
      const hit = hits[active];
      close(false);
      hit.open();
    }
  });
  overlay.addEventListener("click", (event: Event) => {
    if (event.target === overlay) close();
  });
  void loadDirectory(ctx).then((entries) => {
    if (!overlay.parentNode) return;
    directory = entries;
    void search();
  });
  draw();
  input.focus?.();
  return { element: overlay, close };
}
