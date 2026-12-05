import { iconSlot, type IconName } from "../ui/icons.js";
/**
 * Marketplace: everything Cyclone can use, like a store. Recipes live on the phone (added, run and removed there, via
 * the gateway); connections are the phone's AI and this PC's MCP agents. Adding saves inputs; nothing runs until Run.
 */
import type { GlassContext } from "../app.js";
import { GatewayError } from "../services/gateway.js";
import {
  addListing,
  connectPc,
  getMarket,
  getPcConnections,
  pcStateLabel,
  removeListing,
  runListing,
  searchListings,
  type MarketCatalog,
  type MarketListing,
  type PcConnections,
} from "../services/market.js";
import { el, setChildren } from "../ui/dom.js";
import { actionButton, chip, emptyState, errorState, loadingState, pageHeader, searchInput } from "../ui/components.js";
import { deviceGate } from "./deviceGate.js";
import type { GlassPage } from "./page.js";

export function createMarketPage(ctx: GlassContext): GlassPage {
  let current = ctx;
  const element = el("div", "page page-market");
  const installedChip = el("button", "market-installed");
  installedChip.type = "button";
  const refresh = actionButton("Refresh", { icon: "refresh" });
  element.append(pageHeader("Marketplace", "Phone recipes and connection options.", [installedChip, refresh]));
  const search = searchInput("Search recipes", (value) => {
    query = value;
    render();
  });
  const body = el("div", "market-body");
  const overlay = el("div", "market-overlay");
  element.append(search, body, overlay);

  let query = "";
  let showInstalled = false;
  let catalog: MarketCatalog | null = null;
  let catalogError: GatewayError | Error | null = null;
  let pc: PcConnections | null = null;
  let note = "";
  let loadGeneration = 0;
  let loadPending = false;
  type Restore = "same" | "search" | "none";
  let closeDialog: ((restore?: Restore) => void) | null = null;

  installedChip.addEventListener("click", () => {
    showInstalled = !showInstalled;
    render();
  });

  const load = async (): Promise<void> => {
    const generation = ++loadGeneration;
    loadPending = true;
    setChildren(body, loadingState("Loading the marketplace…"));
    const device = current.device;
    const gate = deviceGate(current);
    const [market, connections] = await Promise.allSettled([
      !gate && device ? getMarket(current.client, device.id) : Promise.resolve(null),
      getPcConnections(current.client),
    ]);
    if (generation !== loadGeneration) return;
    loadPending = false;
    catalog = market.status === "fulfilled" ? market.value : null;
    catalogError = market.status === "rejected" ? (market.reason as Error) : null;
    pc = connections.status === "fulfilled" ? connections.value : null;
    render();
  };
  refresh.addEventListener("click", () => void load());

  function render(): void {
    if (loadPending) return;
    const count = catalog?.installedCount ?? 0;
    installedChip.textContent = showInstalled ? "← Back to the store" : `${count} installed ›`;
    const sections: HTMLElement[] = [];
    if (note) sections.push(el("p", "market-note", note));
    const gate = deviceGate(current);
    if (catalog) {
      const listings = catalog.listings;
      if (showInstalled) {
        const mine = listings.filter((l) => l.added);
        sections.push(section("Installed", mine.length ? grid(mine) : emptyState({ icon: "apps", title: "Nothing added yet", body: "Add a recipe and it appears here." })));
      } else if (query.trim()) {
        const found = searchListings(listings, query);
        sections.push(section("Results", found.length ? grid(found) : el("p", "market-muted", "No matches.")));
      } else if (!listings.length) {
        sections.push(section("Browse", emptyState({ icon: "store", title: "No recipes available", body: "Recipes from the selected phone will appear here." })));
      } else {
        const seen = new Set<string>();
        const reasons = new Map(catalog.suggestions.map((suggestion) => [suggestion.id, suggestion.reason]));
        const picks = listings.filter((l) => l.featured).slice(0, 4);
        for (const listing of picks) seen.add(listing.id);
        if (picks.length) sections.push(section("Featured", featured(picks, reasons)));
        const byId = new Map(listings.map((l) => [l.id, l]));
        const forYou: Array<{ listing: MarketListing; reason: string }> = [];
        for (const suggestion of catalog.suggestions) {
          const listing = byId.get(suggestion.id);
          if (!listing || seen.has(listing.id)) continue;
          seen.add(listing.id);
          forYou.push({ listing, reason: suggestion.reason });
          if (forYou.length === 6) break;
        }
        if (forYou.length) sections.push(section("For you", grid(forYou.map((f) => f.listing), reasons)));
        const more = listings.filter((l) => !seen.has(l.id));
        if (more.length) sections.push(section("More recipes", grid(more)));
      }
    } else if (gate) {
      sections.push(section("Recipes", gate));
    } else if (catalogError) {
      sections.push(section("Recipes", errorState("Could not load the phone's marketplace", toError(catalogError), () => void load())));
    }
    const browse = el("section", "market-workbench-catalog");
    browse.setAttribute("aria-label", "Recipes");
    browse.append(...sections);
    if (showInstalled || query.trim()) {
      setChildren(body, browse);
      return;
    }
    const layout = el("div", "market-workbench-layout");
    const connections = el("aside", "market-workbench-inspector");
    connections.setAttribute("aria-label", "Connections");
    connections.append(connectionsSection());
    layout.append(browse, connections);
    setChildren(body, layout);
  }

  function section(title: string, content: HTMLElement): HTMLElement {
    const node = el("section", "market-section");
    node.append(el("h2", "market-section-title", title), content);
    return node;
  }

  function glyph(symbol: IconName, size: "lg" | "md"): HTMLElement {
    return iconSlot("span", `market-glyph market-glyph-${size}`, symbol);
  }

  function featured(listings: MarketListing[], reasons: Map<string, string>): HTMLElement {
    const row = el("div", "market-featured");
    for (const listing of listings) {
      const tile = el("button", "market-feature");
      tile.type = "button";
      tile.dataset.id = listing.id;
      tile.dataset.marketListing = listing.id;
      tile.dataset.marketOpener = "featured";
      tile.append(glyph(recipeIcon(listing.id), "lg"), el("span", "market-feature-name", listing.name), el("span", "market-feature-by", listing.publisher.name));
      const reason = reasons.get(listing.id);
      if (reason) tile.append(el("span", "market-feature-reason", reason));
      tile.addEventListener("click", () => open(listing, tile));
      row.append(tile);
    }
    return row;
  }

  function grid(listings: MarketListing[], reasons = new Map<string, string>()): HTMLElement {
    const list = el("div", "market-grid");
    for (const listing of listings) {
      const row = el("div", "market-row");
      row.dataset.id = listing.id;
      const text = el("div", "market-row-text");
      text.append(el("span", "market-row-name", listing.name), el("span", "market-row-sub", reasons.get(listing.id) ?? listing.summary));
      const action = actionButton(listing.added ? "Open" : "Add", { variant: listing.added ? "ghost" : "secondary" });
      action.classList.add("market-add");
      action.dataset.marketListing = listing.id;
      action.dataset.marketOpener = listing.added ? "open" : "preview";
      action.addEventListener("click", () => open(listing, action));
      row.append(glyph(recipeIcon(listing.id), "md"), text, action);
      list.append(row);
    }
    return list;
  }

  function connectionsSection(): HTMLElement {
    const box = el("div", "market-connections");
    for (const connection of catalog?.connections ?? []) {
      const tone = connection.state === "connected" ? "success" : connection.state === "off" ? "neutral" : "warning";
      box.append(connectionRow(connection.id === "openrouter" ? "sparkles" : connection.id === "pc-gateway" ? "desk" : "plug", connection.name, connection.detail,
        chip(connection.state === "connected" ? "Connected" : connection.state === "off" ? "Off" : "Set up on the phone", tone), null));
    }
    if (pc) {
      if (!pc.available && pc.reason) box.append(el("p", "market-muted", pc.reason));
      for (const connection of pc.connections) {
        const state = pcStateLabel(connection.state);
        let action: HTMLButtonElement | null = null;
        // Connecting needs the agent installed on this PC; "not found" has nothing to connect yet.
        if (pc.available && !["connected", "not_found", "unknown"].includes(connection.state)) {
          action = actionButton(connection.id === "generic" ? "Get config" : connection.state === "attention" ? "Repair" : "Connect", { variant: "secondary" });
          const button = action;
          action.addEventListener("click", async () => {
            button.disabled = true;
            try {
              const result = await connectPc(current.client, connection.id);
              note = result.config ? `${result.message}\n${result.config}` : result.message;
            } catch (error) {
              note = toError(error).message;
            }
            await load();
          });
        }
        box.append(connectionRow("desk", connection.name, `${connection.description} · MCP on this PC`, chip(state.label, state.tone), action));
      }
    }
    return section("Connections", box);
  }

  function connectionRow(symbol: IconName, name: string, detail: string, status: HTMLElement, action: HTMLElement | null): HTMLElement {
    const row = el("div", "market-connection");
    const text = el("div", "market-row-text");
    text.append(el("span", "market-row-name", name), el("span", "market-row-sub", detail));
    row.append(glyph(symbol, "md"), text, status);
    if (action) row.append(action);
    return row;
  }

  function isVisibleControl(control: HTMLElement): boolean {
    const style = globalThis.getComputedStyle?.(control);
    return !control.hidden && !(control as HTMLButtonElement).disabled &&
      (control.getClientRects?.().length ?? 1) > 0 && style?.visibility !== "hidden" && style?.visibility !== "collapse";
  }

  function open(listing: MarketListing, opener: HTMLButtonElement): void {
    closeDialog?.("none");
    const device = current.device;
    const kind = opener.dataset.marketOpener;
    const panel = el("dialog", "card market-sheet market-dialog");
    panel.setAttribute("role", "dialog");
    panel.setAttribute("aria-label", listing.name);
    const close = actionButton("Close", { variant: "ghost" });
    close.setAttribute("autofocus", "");
    const dismiss = (restore: Restore = "same"): void => {
      if (closeDialog !== dismiss) return;
      closeDialog = null;
      if (panel.open) panel.close?.();
      setChildren(overlay);
      delete overlay.dataset.nativeModal;
      if (restore === "none") return;
      const sameContext = restore === "same" && current.device?.id === device?.id && !!device?.id;
      let target: HTMLElement | null = null;
      if (sameContext && opener.isConnected && isVisibleControl(opener)) target = opener;
      else if (sameContext && kind) {
        const matches = [...body.querySelectorAll<HTMLButtonElement>("button[data-market-listing]")].filter((button) =>
          button.dataset.marketListing === listing.id && button.dataset.marketOpener === kind && isVisibleControl(button));
        if (matches.length === 1) target = matches[0];
      }
      (target ?? search.querySelector("input"))?.focus?.({ preventScroll: true });
      target?.scrollIntoView?.({ block: "nearest" });
    };
    closeDialog = dismiss;
    close.addEventListener("click", () => dismiss());
    panel.addEventListener("cancel", (event) => { event.preventDefault(); dismiss(); });
    panel.addEventListener("keydown", (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault(); event.stopPropagation(); dismiss(); return;
      }
      if (event.key !== "Tab") return;
      const focusable = [...panel.querySelectorAll<HTMLElement>("button,input,select,textarea,a[href],[tabindex]")]
        .filter((node) => node.tabIndex >= 0 && isVisibleControl(node));
      const first = focusable[0];
      const last = focusable.at(-1);
      const active = globalThis.document.activeElement;
      if (!first || !last) { event.preventDefault(); close.focus(); return; }
      if (event.shiftKey && active === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && active === last) { event.preventDefault(); first.focus(); }
    });
    const head = el("div", "market-sheet-head");
    const title = el("div", "market-row-text");
    title.append(el("span", "market-sheet-name", listing.name),
      el("span", "market-row-sub", `by ${listing.publisher.name}${listing.publisher.verified ? " ✓" : ""} · ${listing.category}`));
    head.append(glyph(recipeIcon(listing.id), "lg"), title, close);
    panel.append(head, el("p", "market-sheet-summary", listing.summary));
    const list = (heading: string, lines: string[]) => {
      const node = el("div", "market-disclosure");
      node.append(el("div", "market-disclosure-title", heading));
      const ul = el("ul");
      for (const line of lines) ul.append(el("li", undefined, line));
      node.append(ul);
      return node;
    };
    panel.append(list("What it does", listing.does));
    if (listing.apps.length) panel.append(list("Apps it uses", listing.apps));
    panel.append(list("Asks you first", listing.asksFirst.length ? listing.asksFirst : ["Nothing: it does not send, delete or pay."]));
    panel.append(el("p", "market-goal", `“${listing.goal}”`));
    const values: Record<string, string> = {};
    for (const input of listing.inputs) {
      const field = el("label", "market-field");
      field.append(el("span", "market-field-label", input.label));
      const initial = listing.savedInputs?.[input.name] ?? input.default;
      values[input.name] = initial;
      if (input.kind === "choice") {
        const select = el("select", "market-input");
        for (const choice of input.choices) {
          const option = el("option", undefined, choice);
          option.value = choice;
          select.append(option);
        }
        select.value = initial;
        select.addEventListener("change", () => (values[input.name] = select.value));
        field.append(select);
      } else {
        const text = el("input", "market-input");
        text.value = initial;
        text.dataset.input = input.name;
        text.maxLength = 200;
        text.addEventListener("input", () => (values[input.name] = text.value));
        field.append(text);
      }
      panel.append(field);
    }
    const message = el("p", "market-message");
    const actions = el("div", "market-sheet-actions");
    const act = (label: string, variant: "primary" | "secondary" | "ghost", fn: () => Promise<unknown>, done: string) => {
      const button = actionButton(label, { variant });
      button.addEventListener("click", async () => {
        if (!device) return;
        button.disabled = true;
        try {
          await fn();
          note = done;
          dismiss("search");
          await load();
        } catch (error) {
          message.textContent = toError(error).message;
          button.disabled = false;
        }
      });
      return button;
    };
    if (!device) message.textContent = "Connect a phone in Devices to add or run recipes.";
    else if (!listing.added) {
      actions.append(act("Add to phone", "primary", () => addListing(current.client, device.id, listing.id, values), `${listing.name} was added to the phone.`));
    } else {
      actions.append(
        act("Remove", "ghost", () => removeListing(current.client, device.id, listing.id), `${listing.name} was removed.`),
        act("Save", "secondary", () => addListing(current.client, device.id, listing.id, values), `${listing.name} saved.`),
        act("Run on phone", "primary", async () => {
          await addListing(current.client, device.id, listing.id, values);
          await runListing(current.client, device.id, listing.id, values);
        }, `${listing.name} is running on the phone. Follow it on Phone or in Runs.`),
      );
    }
    panel.append(message, actions);
    setChildren(overlay, panel);
    if (typeof panel.showModal === "function" && panel.isConnected) {
      overlay.dataset.nativeModal = "true";
      panel.showModal();
    } else panel.setAttribute("open", "");
    close.focus?.({ preventScroll: true });
  }

  void load();
  return {
    element,
    update(next) {
      const deviceChanged = next.device?.id !== current.device?.id;
      current = next;
      if (deviceChanged) {
        closeDialog?.("search");
        catalog = null;
        catalogError = null;
        note = "";
        installedChip.textContent = showInstalled ? "← Back to the store" : "Installed";
        void load();
      }
    },
    destroy() { ++loadGeneration; closeDialog?.("none"); },
  };
}

function toError(error: unknown): { code?: string; message: string } {
  if (error instanceof GatewayError) return { code: error.code, message: error.message };
  return { message: error instanceof Error ? error.message : "Something went wrong." };
}

const RECIPE_ICONS: Readonly<Record<string, IconName>> = {
  "cyclone.notification-digest": "bell",
  "cyclone.focus-timer": "clock",
  "cyclone.inbox-brief": "email",
  "cyclone.whatsapp-catch-up": "chat",
  "cyclone.send-whatsapp": "out",
  "cyclone.today": "calendar",
  "cyclone.directions": "compass",
  "cyclone.play-music": "music",
  "cyclone.youtube-find": "play",
  "cyclone.quick-answer": "help",
  "cyclone.wind-down": "moon",
  "cyclone.battery-check": "battery",
  "cyclone.free-space": "folders",
  "cyclone.quiet-until": "bellOff",
  "cyclone.instagram-prepare-post": "photoEdit",
  "cyclone.instagram-account-setup": "userPlus",
  "cyclone.instagram-profile": "user",
  "cyclone.instagram-profile-editor": "userEdit",
  "cyclone.instagram-search-accounts": "search",
  "cyclone.instagram-comments": "chat",
  "cyclone.instagram-saved": "bookmark",
  "cyclone.instagram-share-profile": "qrcode",
  "cyclone.instagram-settings": "settings",
  "cyclone.instagram-requests": "inbox",
};

function recipeIcon(id: string): IconName {
  if (Object.prototype.hasOwnProperty.call(RECIPE_ICONS, id)) return RECIPE_ICONS[id];
  return id.startsWith("you.") ? "star" : "store";
}
