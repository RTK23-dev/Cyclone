/**
 * Glass shell: sidebar, phone picker, one mounted page. Owns the device list and the route; pages own their data.
 * Glass has no intelligence: everything below reads from or commands the phone through the local gateway.
 */
import { isCommandTab, modeOf, parseRoute, routeHref, sectionOf, type AppTab, type Mode, type Route } from "./core/router.js";
import { deviceReadiness, listDevices, phoneDisplayLabel, pickDevice, type GlassDevice, type NotReadyReason } from "./services/devices.js";
import { GatewayError, type GatewayClient } from "./services/gateway.js";
import { el, setChildren } from "./ui/dom.js";
import { icon, type IconName } from "./ui/icons.js";
import type { GlassPage, PhonePreviewHandoff } from "./pages/page.js";
import { createAppsPage } from "./pages/appsPage.js";
import { createPhonePage } from "./pages/phonePage.js";
import { createRunsPage } from "./pages/runsPage.js";
import { createRunWorkbench } from "./pages/runWorkbench.js";
import { createSettingsPage } from "./pages/settingsPage.js";
import { createHomePage } from "./pages/homePage.js";
import { createDeviceFleetPage } from "./pages/deviceFleetPage.js";
import { createDevicesPage } from "./pages/devicesPage.js";
import { createAppKnowledgePage } from "./pages/appKnowledgePage.js";
import { createKnowledgePage } from "./pages/knowledgePage.js";
import { createCyberGallery } from "./pages/cyberGallery.js";
import { createLabPage } from "./pages/labPage.js";
import { createMarketPage } from "./pages/marketPage.js";
import { createRemotePage } from "./pages/remotePage.js";
import { createAttachPage } from "./pages/attachPage.js";
import { createMappedAppPage } from "./pages/mappedApps.js";
import { createCommandPage } from "./pages/commandPage.js";
import { createPortsPage } from "./pages/portsPage.js";
import { welcome } from "./services/pc.js";
import { createWelcomeCard } from "./ui/welcomeCard.js";
import { commandLogo, cycloneLogo } from "./ui/logos.js";
import { createWorkspaceSidebar, type WorkspaceSidebar } from "./workspace/sidebar.js";
import { createWorkspaceHome } from "./workspace/home.js";
import { createPageView } from "./workspace/pageView.js";
import { createTrashPage } from "./workspace/trash.js";
import type { SocketLike } from "./services/aiStream.js";
import { createLive, type LiveChannel } from "./services/live.js";
import { isMacLike, shortcutLabel, shortcutOf } from "./core/keys.js";
import { createDock, type Dock } from "./manager/dock.js";
import { createPalette, type Palette } from "./manager/palette.js";
import { createUiActions, screenSummary, type UiActions } from "./manager/uiActions.js";
import { pagesApi } from "./services/pages.js";
import { aiApi, suggestions } from "./services/ai.js";
import { createAiPanel, type AiPanel } from "./workspace/aiPanel.js";
import { createWorkbench } from "./ui/workbench.js";
import { createAiSettings } from "./workspace/aiSettings.js";
import { workspaceBus } from "./workspace/directory.js";

export const DEVICE_STORAGE_KEY = "cyclone.glass.device.v1";
const DEVICE_REFRESH_MS = 5_000;

export interface GlassContext {
  client: GatewayClient;
  version: string;
  devices: GlassDevice[];
  device: GlassDevice | null;
  /** Last device-list failure, for honest empty states. */
  devicesError: GatewayError | null;
  navigate(route: Route): void;
  appsBackHref?: string;
  replaceAppsCatalog?(route: Extract<Route, { name: "apps" }>): void;
  selectDevice(id: string): void;
  refreshDevices(): Promise<void>;
  /** Plan 76 run 1b: the live channel. Views subscribe to what they show instead of polling. Absent in tests. */
  live?: LiveChannel | null;
}

export interface GlassAppOptions {
  root: HTMLElement;
  client: GatewayClient;
  version: string;
  location: { hash: string };
  storage: Pick<Storage, "getItem" | "setItem"> | null;
  setHash(hash: string): void;
  replaceHash?(hash: string): void;
  onHashChange(listener: () => void): () => void;
  setInterval(fn: () => void, ms: number): unknown;
  clearInterval(handle: unknown): void;
  /** Plan 55 R2/R4: opens Cyber's live event socket (the browser's WebSocket); without it Cyber polls. */
  cyberSocket?: (url: string, protocols: string[]) => SocketLike;
  /** Plan 76 run 1b: opens the live channel's socket (the browser's WebSocket); without it the workspace is not live. */
  liveSocket?: (url: string, protocols: string[]) => SocketLike;
}

type PageFactory = (ctx: GlassContext, route: Route, preview?: PhonePreviewHandoff) => GlassPage;

const PAGES: Record<Route["name"], PageFactory> = {
  home: (ctx) => createHomePage(ctx),
  command: (ctx, route) => {
    const r = route as Extract<Route, { name: "command" }>;
    if (r.tab === "page" && r.pageId) return createPageView(ctx, r.pageId);
    if (r.tab === "trash") return createTrashPage(ctx);
    if (r.tab === "ai") return createAiSettings(ctx);
    if (r.tab === "ports") return createPortsPage(ctx, r.view ?? "plugins");
    if (r.tab === "accounts" && r.accountApp) return createMappedAppPage(ctx,r.accountApp);
    if (isCommandTab(r.tab)) return createCommandPage(ctx, r.tab, { workspace: true });
    return createWorkspaceHome(ctx);
  },
  apps: (ctx, route) => createAppsPage(ctx, route),
  app: (ctx, route) =>
    route.name === "app" && route.tab !== "map"
      ? createAppKnowledgePage(ctx, route as Extract<Route, { name: "app" }> & { tab: Exclude<AppTab, "map"> })
      : createAppsPage(ctx, route),
  runs: (ctx) => createRunsPage(ctx),
  run: (ctx, route) => createRunWorkbench(ctx, route as Extract<Route, { name: "run" }>),
  phone: (ctx, route, preview) => createPhonePage(ctx, {}, route.name === "phone" ? route.deviceId : undefined, preview),
  devices: (ctx, route, preview) => route.name === "devices" && route.manage ? createDevicesPage(ctx, undefined, route.deviceId) : createDeviceFleetPage(ctx, false, preview),
  cloudPhones: (ctx, _route, preview) => createDeviceFleetPage(ctx, true, preview),
  knowledge: (ctx) => createKnowledgePage(ctx),
  lab: (ctx, route) => createLabPage(ctx, route as Extract<Route, { name: "lab" }>),
  market: (ctx) => createMarketPage(ctx),
  remote: (ctx) => createRemotePage(ctx),
  attach: (ctx) => createAttachPage(ctx),
  settings: (ctx) => createSettingsPage(ctx),
  dev: (ctx) => createCyberGallery(ctx),
};

const NAV: Array<{ section: "home" | "apps" | "runs" | "phone" | "devices" | "knowledge" | "lab" | "market"; label: string; icon: IconName; route: Route }> = [
  { section: "home", label: "Home", icon: "home", route: { name: "home" } },
  { section: "devices", label: "Devices", icon: "plug", route: { name: "devices" } },
  { section: "apps", label: "Apps", icon: "apps", route: { name: "apps" } },
  { section: "runs", label: "Runs", icon: "runs", route: { name: "runs" } },
  { section: "lab", label: "Lab", icon: "flask", route: { name: "lab" } },
  { section: "market", label: "Marketplace", icon: "store", route: { name: "market" } },
  { section: "knowledge", label: "Knowledge", icon: "book", route: { name: "knowledge" } },
  { section: "devices", label: "Cloud phones", icon: "phone", route: { name: "cloudPhones" } },
];

export class GlassApp {
  private readonly options: GlassAppOptions;
  private readonly main = el("main", "glass-main");
  private readonly skip = el("a", "v6-skip", "Skip to content");
  private readonly nav = el("nav", "sidebar-nav");
  private readonly footerNav = el("nav", "sidebar-nav sidebar-nav-bottom");
  private readonly picker = el("div", "device-picker");
  private pickerSignature = "";
  private readonly compactViewport = globalThis.matchMedia?.("(max-width: 860px)") ?? null;
  private sidebarVisible = !this.compactViewport?.matches;
  private readonly workbench = createWorkbench(this.picker, {
    mode: (mode) => this.goToMode(mode),
    toggleSidebar: () => this.setSidebarVisible(!this.sidebarVisible),
    search: () => this.palette?.open(),
    ask: () => this.toggleAi(),
  });
  private readonly utilityNav = el("nav", "sidebar-nav sidebar-nav-utilities");
  /** The top-left switcher: the current face's logo in front, the other one behind it. */
  private readonly brand = el("button", "brand brand-switch");
  private glassSidebar: HTMLElement | null = null;
  private workspace: WorkspaceSidebar | null = null;
  private aiPanel: AiPanel | null = null;
  /** Plan 55 R4: Cyber on every page — the dock at the foot of the sidebar and the palette. */
  private dock: Dock | null = null;
  private palette: Palette | null = null;
  private uiActions: UiActions | null = null;
  private readonly mac = isMacLike();
  private mode: Mode = "glass";
  private readonly last: Record<Mode, Route> = { glass: { name: "home" }, command: { name: "command", tab: "home" } };
  private unlistenViewport: (() => void) | null = null;
  private unlistenKeys: (() => void) | null = null;
  private route: Route;
  private page: GlassPage | null = null;
  private pageKey = "";
  private lastFleetTile: string | null = null;
  private fleetOrigin: { route: "cloudPhones" | "devices"; top: number; deviceId: string } | null = null;
  private appCatalogOrigin: { route: Extract<Route, { name: "apps" }>; deviceId: string | null } | null = null;
  private devices: GlassDevice[] = [];
  private devicesError: GatewayError | null = null;
  private deviceId: string | null;
  private timer: unknown = null;
  private unlistenHash: (() => void) | null = null;
  private refreshing: Promise<void> | null = null;
  private firstLoad = true;
  private readonly hadRoute: boolean;

  constructor(options: GlassAppOptions) {
    this.options = options;
    this.route = parseRoute(options.location.hash);
    this.hadRoute = /^#\/[a-z]/.test(options.location.hash);
    this.deviceId = readStorage(options.storage, DEVICE_STORAGE_KEY);
  }

  async start(): Promise<void> {
    this.renderShell();
    const fitSidebar = (event: MediaQueryListEvent) => this.setSidebarVisible(!event.matches);
    this.compactViewport?.addEventListener("change", fitSidebar);
    this.unlistenViewport = () => this.compactViewport?.removeEventListener("change", fitSidebar);
    this.unlistenHash = this.options.onHashChange(() => this.onHashChange());
    // Plan 55 R4: Ctrl on Windows, ⌘ on a Mac, on every page. Ctrl/⌘K opens Cyber's palette; Ctrl/⌘. (or J where
    // the browser allows it) opens or closes Cyber's panel.
    const onKey = (event: KeyboardEvent) => {
      if (this.welcomeCard) return;
      const shortcut = shortcutOf(event, this.mac);
      if (shortcut === "palette") {
        event.preventDefault();
        if (this.palette?.isOpen()) this.palette.close();
        else this.palette?.open();
      } else if (shortcut === "panel") {
        event.preventDefault();
        this.toggleAi();
      }
    };
    workspaceBus.handleAskAi((pageId) => this.showAi(pageId));
    workspaceBus.handleAskQuestion((question) => this.ensureAi().ask(question));
    globalThis.document?.addEventListener?.("keydown", onKey as EventListener);
    this.unlistenKeys = () => globalThis.document?.removeEventListener?.("keydown", onKey as EventListener);
    await this.refreshDevices();
    this.timer = this.options.setInterval(() => void this.refreshDevices(), DEVICE_REFRESH_MS);
    // Plan 31: the run/stop card, once, the first time Glass opens on this PC.
    const seen = await welcome.seen(this.options.client).catch(() => true);
    if (!seen) this.showWelcome(true);
  }

  private welcomeCard: HTMLDialogElement | null = null;

  showWelcome(first: boolean, opener?: HTMLButtonElement): void {
    if (this.welcomeCard) return;
    const card = createWelcomeCard(() => {
      if (this.welcomeCard !== card) return;
      this.welcomeCard = null;
      if (card.open) card.close();
      card.remove();
      if (opener) {
        const available = opener.isConnected && !opener.disabled && opener.getClientRects().length > 0;
        const returnTarget = available ? opener : this.workbench.toolbar.querySelector<HTMLButtonElement>('[aria-controls="cyclone-navigation"]');
        returnTarget?.focus?.({ preventScroll: true });
      }
      if (first) void welcome.markSeen(this.options.client).catch(() => undefined);
    });
    this.welcomeCard = card;
    // Keep Help modal even if a background route refresh remounts the shell.
    (globalThis.document.body ?? this.options.root).append(card);
    if (typeof card.showModal === "function") card.showModal();
    else card.setAttribute("open", "");
    card.querySelector<HTMLElement>(".welcome-close")?.focus?.({ preventScroll: true });
  }

  stop(): void {
    const card = this.welcomeCard;
    this.welcomeCard = null;
    if (card?.open) card.close();
    card?.remove();
    if (this.timer !== null) this.options.clearInterval(this.timer);
    this.timer = null;
    this.unlistenHash?.();
    this.unlistenKeys?.();
    this.unlistenViewport?.();
    this.workspace?.destroy();
    this.workspace = null;
    workspaceBus.handleAskAi(null);
    workspaceBus.handleAskQuestion(null);
    this.aiPanel?.destroy();
    this.aiPanel = null;
    this.dock?.destroy();
    this.dock = null;
    this.palette?.destroy();
    this.palette = null;
    this.uiActions?.destroy();
    this.uiActions = null;
    this.page?.destroy();
    this.page = null;
  }

  refreshDevices(): Promise<void> {
    this.refreshing ??= this.loadDevices().finally(() => {
      this.refreshing = null;
    });
    return this.refreshing;
  }

  private async loadDevices(): Promise<void> {
    const before = this.deviceSignature();
    try {
      this.devices = await listDevices(this.options.client);
      this.devicesError = null;
    } catch (error) {
      this.devices = [];
      this.devicesError = error instanceof GatewayError ? error : new GatewayError("GATEWAY_UNREACHABLE", String(error), 0, true);
    }
    const requested = this.route.name === "phone" ? this.route.deviceId : undefined;
    const chosen = pickDevice(this.devices, requested ?? this.deviceId);
    this.deviceId = chosen?.id ?? this.deviceId;
    if (this.firstLoad) {
      this.firstLoad = false;
      // Like WhatsApp Web: with nothing connected yet, open on Devices instead of an empty dashboard.
      if (!this.hadRoute && !this.devices.some((device) => deviceReadiness(device).ready)) {
        this.options.setHash(routeHref({ name: "devices" }));
        this.route = { name: "devices" };
      }
    }
    this.renderPicker();
    if (this.page?.update && this.pageKey === this.routeKey()) {
      this.page.update(this.context());
      return;
    }
    // Re-mount only when something a page depends on changed; polling must not reset a board mid-pan.
    if (this.deviceSignature() !== before || !this.page) this.renderPage(true);
  }

  private routeKey(): string {
    if (this.route.name === "apps" || this.route.name === "phone" || this.route.name === "devices") return routeHref(this.route);
    return `${this.route.name}:${this.route.name === "app" ? `${this.route.placeId}/${this.route.tab}/${this.route.route?.join(",") ?? ""}/${this.route.runId ?? ""}/${this.route.runDeviceId ?? ""}/${this.route.skill ?? ""}` : this.route.name === "run" ? `${this.route.runId}/${this.route.deviceId ?? ""}` : this.route.name === "lab" ? this.route.experimentId ?? "" : this.route.name === "command" ? `${this.route.tab}/${this.route.pageId ?? ""}/${this.route.accountApp ?? ""}/${this.route.view ?? ""}` : ""}`;
  }

  private deviceSignature(): string {
    const device = this.currentDevice();
    const ready = device ? JSON.stringify(deviceReadiness(device)) : "none";
    // Phone Focus only consumes its selected phone. A different phone arriving or
    // leaving the fleet must not destroy its live view, Ask draft, or current controls.
    const fleetCount = this.route.name === "phone" ? "" : this.devices.length;
    return `${device?.id ?? ""}|${ready}|${device?.mobileVersion ?? ""}|${fleetCount}|${this.devicesError?.code ?? ""}`;
  }

  private currentDevice(): GlassDevice | null {
    const id = this.route.name === "phone" && this.route.deviceId ? this.route.deviceId : this.deviceId;
    return this.devices.find((device) => device.id === id) ?? null;
  }

  private context(): GlassContext {
    return {
      client: this.options.client,
      version: this.options.version,
      devices: this.devices,
      device: this.currentDevice(),
      devicesError: this.devicesError,
      navigate: (route) => this.options.setHash(routeHref(route)),
      appsBackHref: this.appCatalogOrigin && this.appCatalogOrigin.deviceId === this.deviceId ? routeHref(this.appCatalogOrigin.route) : undefined,
      replaceAppsCatalog: (route) => {
        if (!this.options.replaceHash || this.route.name !== "apps" || parseRoute(this.options.location.hash).name !== "apps") return;
        const hash = routeHref(route);
        try {
          if (hash !== this.options.location.hash) this.options.replaceHash(hash);
        } catch {
          // History can be throttled or unavailable; the catalog still filters locally.
          return;
        }
        // Some browsers can ignore a history write. Keep shell state tied to the actual URL.
        if (this.options.location.hash !== hash) return;
        this.route = parseRoute(this.options.location.hash);
        this.pageKey = this.routeKey();
        this.last.glass = this.route;
      },
      selectDevice: (id) => this.selectDevice(id),
      refreshDevices: () => this.refreshDevices(),
      live: this.liveChannel(),
    };
  }

  private live: LiveChannel | null | undefined;

  /** One live channel per tab, opened on first use. */
  private liveChannel(): LiveChannel | null {
    if (this.live === undefined) {
      const socket = this.options.liveSocket;
      this.live = socket ? createLive(this.options.client, { socket }) : null;
    }
    return this.live;
  }

  private selectDevice(id: string): void {
    if (this.route.name === "phone" && this.route.deviceId) {
      if (id !== this.route.deviceId) this.options.setHash(routeHref({ name: "phone", deviceId: id }));
      return;
    }
    if (id === this.deviceId) return;
    this.deviceId = id;
    writeStorage(this.options.storage, DEVICE_STORAGE_KEY, id);
    this.renderPicker();
    // Devices owns the pairing receipt and local disclosures; a selection only changes its context.
    if (this.route.name === "devices" && this.page?.update) this.page.update(this.context());
    else this.renderPage(true);
  }

  private onHashChange(): void {
    const previous = this.route;
    this.route = parseRoute(this.options.location.hash);
    if (this.route.name === "app" && previous.name === "apps") {
      this.appCatalogOrigin = {route:previous,deviceId:this.deviceId};
    } else if (this.route.name !== "app") this.appCatalogOrigin = null;
    if (this.route.name === "phone" && this.route.deviceId) {
      if (previous.name === "cloudPhones" || (previous.name === "devices" && !previous.manage)) {
        this.fleetOrigin = {route:previous.name,top:globalThis.window?.scrollY ?? 0,deviceId:this.route.deviceId};
      } else if (previous.name !== "phone" || previous.deviceId !== this.route.deviceId) this.fleetOrigin = null;
      this.lastFleetTile = routeHref(this.route);
      if (this.devices.some((device) => this.route.name === "phone" && device.id === this.route.deviceId)) {
        this.deviceId = this.route.deviceId;
        writeStorage(this.options.storage, DEVICE_STORAGE_KEY, this.deviceId);
      }
    }
    const changed = this.routeKey() !== this.pageKey;
    const closeSidebar = this.compactViewport?.matches && this.sidebarVisible;
    if (closeSidebar) this.setSidebarVisible(false);
    const returning = previous.name === "phone" && this.fleetOrigin?.deviceId === previous.deviceId &&
      this.fleetOrigin?.route === this.route.name && (this.route.name !== "devices" || !this.route.manage) ? this.fleetOrigin : null;
    const returnedView = changed && returning && previous.name === "phone" && previous.deviceId ?
      this.page?.takePhonePreview?.(previous.deviceId) ?? undefined : undefined;
    this.renderPage(false, returnedView);
    if (changed) globalThis.window?.scrollTo?.(0, returning?.top ?? 0);
    if (this.route.name !== "phone") this.fleetOrigin = null;
    if (changed && this.route.name === "phone" && this.route.deviceId) this.main.focus?.({ preventScroll: true });
    else if (changed && (this.route.name === "cloudPhones" || (this.route.name === "devices" && !this.route.manage)) && previous.name === "phone" && this.lastFleetTile) {
      const tile = [...this.main.querySelectorAll<HTMLAnchorElement>(".fleet-phone-tile")].find((item) => item.getAttribute("href") === this.lastFleetTile);
      if (tile) tile.focus({preventScroll:true});
      else this.main.focus?.({ preventScroll: true });
    } else if (closeSidebar) this.main.focus?.({ preventScroll: true });
    this.renderPicker();
  }

  /** The switcher shows the face you are on in front. Pressing it goes to the other face, where you left it. */
  private renderBrand(): void {
    const command = this.mode === "command";
    const stack = el("span", "brand-stack");
    const back = el("span", "brand-back");
    back.append(command ? cycloneLogo() : commandLogo());
    const front = el("span", "brand-front");
    front.append(command ? commandLogo() : cycloneLogo());
    stack.append(back, front);
    const names = el("span", "brand-names");
    const sub = el("span", "brand-version", command ? "Workspace" : `v${this.options.version.split(" ")[0]}`);
    sub.title = `Cyclone Glass ${this.options.version}`;
    names.append(el("span", "brand-name", command ? "Command Center" : "Cyclone Glass"), sub);
    this.brand.type = "button";
    this.brand.dataset.mode = this.mode;
    const other = command ? "Cyclone Glass (phones, apps, runs and settings)" : "the Command Center (pages, tasks, routines and plans)";
    this.brand.setAttribute("aria-label", `${command ? "Command Center" : "Cyclone Glass"}. Switch to ${other}`);
    this.brand.title = `Switch to ${command ? "Cyclone Glass" : "the Command Center"}`;
    setChildren(this.brand, stack, names, icon("switch", "icon brand-swap"));
  }

  private switchMode(): void {
    this.goToMode(this.mode === "command" ? "glass" : "command");
  }

  private goToMode(mode: Mode): void {
    if (mode !== this.mode) this.options.setHash(routeHref(this.last[mode]));
  }

  private setSidebarVisible(visible: boolean): void {
    this.sidebarVisible = visible;
    this.options.root.classList.toggle("workbench-sidebar-hidden", !visible);
    this.workbench.setSidebarVisible(visible);
  }

  private socketFactory() {
    // Plan 55 R2: Cyber's live events over the same local socket auth as the fleet view; without one it polls.
    return this.options.cyberSocket;
  }

  /** Cyber's panel, on every page (plan 55 R4): about one workspace page, or about Cyclone as a whole. */
  private ensureAi(): AiPanel {
    this.aiPanel ??= createAiPanel(() => this.context(), {
      socket: this.socketFactory(),
      where: () => this.where(),
      view: () => screenSummary(this.main),
      onListening: (on) => this.dock?.setListening(on),
      onChange: () => void this.dock?.refresh(),
      onOpenChange: (open, wasFocused) => this.workbench.setAskOpen(open, wasFocused),
      panelKey: shortcutLabel("panel", this.mac),
    });
    this.aiPanel.element.id = "cyclone-cyber-panel";
    if (!this.aiPanel.element.parentNode) this.options.root.append(this.aiPanel.element);
    return this.aiPanel;
  }

  private currentPageId(): string | null {
    return this.route.name === "command" && this.route.tab === "page" ? this.route.pageId ?? null : null;
  }

  private showAi(pageId: string | null): void {
    this.ensureAi().open(pageId);
  }

  private toggleAi(): void {
    if (this.aiPanel?.isOpen()) this.aiPanel.close();
    else this.showAi(this.currentPageId());
  }

  /** The page the owner is on, in Glass's own words, sent with each message to Cyber. */
  where(): string {
    const r = this.route;
    const nav = NAV.find((n) => n.section === sectionOf(r));
    switch (r.name) {
      case "run":
        return `Runs · run ${r.runId}`;
      case "app":
        return `Apps · ${r.placeId} · ${r.tab}`;
      case "lab":
        return r.experimentId ? `Lab · ${r.experimentId}` : "Lab";
      case "command":
        return r.tab === "page" ? `Command Center · workspace page ${r.pageId ?? ""}`.trim() : `Command Center · ${r.tab}`;
      case "remote":
        return "Remote MCP";
      case "attach":
        return "ChatGPT Attach";
      case "settings":
        return "Settings";
      case "dev":
        return "Cyber components preview";
      default:
        return nav?.label ?? r.name;
    }
  }

  private createCyber(): void {
    // Plan 55 R5: Cyber's ui actions move this Glass — pages, filters, a ring around a row — only inside the page area.
    this.uiActions = createUiActions({
      scope: () => this.main,
      navigate: (route) => this.options.setHash(routeHref(route)),
      report: (result) => void aiApi.uiResult(this.options.client, result).catch(() => undefined),
    });
    this.dock = createDock({
      client: this.options.client, socket: this.socketFactory(), panelKey: shortcutLabel("panel", this.mac),
      onOpen: () => this.toggleAi(),
      onAnyEvent: (event) => this.uiActions?.handle(event),
      every: (fn, ms) => this.options.setInterval(fn, ms), cancelEvery: (h) => this.options.clearInterval(h),
    });
    const goTo = [
      ...NAV.map((n) => ({ label: n.label, route: n.route, keywords: n.section === "devices" ? "phones pair connect" : n.section === "lab" ? "tests experiments testbench" : "" })),
      { label: "Command Center", hint: "Workspace", route: { name: "command", tab: "home" } as Route, keywords: "workspace pages" },
      { label: "Approvals", hint: "Command Center", route: { name: "command", tab: "approvals" } as Route, keywords: "waiting ok" },
      { label: "Tasks", hint: "Command Center", route: { name: "command", tab: "tasks" } as Route },
      { label: "Routines", hint: "Command Center", route: { name: "command", tab: "routines" } as Route, keywords: "schedule" },
      { label: "Results", hint: "Command Center", route: { name: "command", tab: "results" } as Route },
      { label: "Accounts", hint: "Command Center", route: { name: "command", tab: "accounts" } as Route },
      { label: "Fleet", hint: "Command Center", route: { name: "command", tab: "fleet" } as Route, keywords: "phones overview" },
      { label: "Health", hint: "Command Center", route: { name: "command", tab: "health" } as Route, keywords: "alerts quarantine battery offline" },
      { label: "Settings", route: { name: "settings" } as Route },
      { label: "Remote MCP", route: { name: "remote" } as Route },
      { label: "ChatGPT Attach", route: { name: "attach" } as Route },
    ];
    this.palette = createPalette({
      goTo,
      paletteKey: shortcutLabel("palette", this.mac),
      navigate: (route) => this.options.setHash(routeHref(route)),
      ask: (question) => this.ensureAi().ask(question),
      searchPages: async (q) => (await pagesApi.search(this.options.client, q)).map((p) => ({ id: p.id, title: p.title })),
      onListening: (on) => this.dock?.setListening(on),
      suggestions: suggestions(false).slice(0, 3),
      actions: [
        { label: "Open Cyber", hint: shortcutLabel("panel", this.mac), keywords: "chat panel ai", run: () => this.showAi(this.currentPageId()) },
        { label: "New conversation with Cyber", keywords: "chat ai fresh", run: () => this.showAi(null) },
        { label: "Cyber settings", hint: "Key, model, limits", keywords: "ai model limits spending", run: () => this.options.setHash(routeHref({ name: "command", tab: "ai" })) },
        { label: "Search the workspace", keywords: "find pages", run: () => {
          if (this.mode !== "command") this.options.setHash(routeHref({ name: "command", tab: "home" }));
          queueMicrotask(() => this.workspace?.find());
        } },
      ],
    });
    this.options.root.append(this.palette.element);
  }

  /** Swap the sidebar when the face changes: the Glass nav, or the Command Center's workspace sidebar. */
  private applyMode(): void {
    const mode = modeOf(this.route);
    this.last[mode] = this.route;
    this.options.root.dataset.workbenchRoute = this.route.name;
    // Glass World V3: every page sits on the phone's calm cobalt world (styles/glass-world.css).
    this.options.root.dataset.glassWorld = "on";
    const parentOverride = this.route.name === "app" && this.appCatalogOrigin?.deviceId === this.deviceId
      ? this.appCatalogOrigin?.route
      : this.route.name === "phone" && (this.fleetOrigin?.route === "cloudPhones" || this.currentDevice()?.transport.toUpperCase() === "CLOUD")
        ? {name:"cloudPhones" as const} : undefined;
    this.workbench.setRoute(this.route, mode, parentOverride);
    if (mode === this.mode && (mode === "glass" ? this.glassSidebar?.parentNode : this.workspace)) {
      this.workspace?.setRoute(this.route);
      return;
    }
    this.mode = mode;
    this.renderBrand();
    let sidebar: HTMLElement;
    if (mode === "command") {
      this.workspace ??= createWorkspaceSidebar(() => this.context(), this.brand, this.options.root);
      this.workspace.element.insertBefore(this.brand, this.workspace.element.firstChild ?? null);
      this.workspace.setRoute(this.route);
      sidebar = this.workspace.element;
    } else {
      this.glassSidebar?.insertBefore(this.brand, this.glassSidebar.firstChild ?? null);
      sidebar = this.glassSidebar!;
    }
    sidebar.id = "cyclone-navigation";
    this.options.root.className = `glass-app workbench-app mode-${mode}`;
    this.setSidebarVisible(this.sidebarVisible);
    if (this.aiPanel?.isOpen()) this.options.root.classList.add("ai-docked");
    // Cyber's dock sits at the foot of whichever sidebar is showing.
    if (this.dock) sidebar.append(this.dock.element);
    const panel = this.aiPanel ? [this.aiPanel.element] : [];
    setChildren(this.options.root, this.skip, this.workbench.toolbar, sidebar, this.main, ...panel, ...(this.palette ? [this.palette.element] : []));
  }

  private renderShell(): void {
    const sidebar = el("aside", "glass-sidebar");
    this.glassSidebar = sidebar;
    this.brand.addEventListener("click", () => this.switchMode());
    this.mode = modeOf(this.route) === "glass" ? "command" : "glass"; // forces the first applyMode to draw
    const brand = this.brand;

    this.main.tabIndex = -1;
    this.main.id = "cyclone-main";
    this.skip.href = "#cyclone-main";
    this.skip.addEventListener("click", (event) => {
      event.preventDefault();
      this.main.focus?.({preventScroll:true});
      this.main.scrollIntoView?.({block:"start"});
    });
    this.nav.setAttribute("aria-label", "Monitor");
    this.utilityNav.setAttribute("aria-label", "Library and tools");
    this.footerNav.setAttribute("aria-label", "Preferences and connections");
    const monitor = ["home", "devices", "runs"];
    for (const section of [...monitor, "apps", "knowledge", "lab", "market"]) {
      const item = NAV.find((entry) => entry.section === section)!;
      const group = monitor.includes(section) ? this.nav : this.utilityNav;
      if (section !== "devices") group.append(this.navItem(item.section, item.label, item.icon, item.route));
      else {
        const cluster = el("div", "fleet-nav-cluster");
        const row = el("div", "fleet-nav-row");
        const open = this.navItem("devices", "Devices", "phone", { name: "devices" });
        const toggle = el("button", "fleet-nav-toggle");
        toggle.type = "button";
        toggle.setAttribute("aria-label", "Devices menu");
        toggle.setAttribute("aria-controls", "fleet-nav-children");
        toggle.setAttribute("aria-expanded", "false");
        toggle.append(icon("down"));
        const sub = el("div", "fleet-nav-children");
        sub.id = "fleet-nav-children";
        sub.hidden = true;
        sub.append(this.navItem("cloudPhones", "Cloud phones", "phone", { name: "cloudPhones" }));
        const expand = (value: boolean) => { sub.hidden = !value; toggle.setAttribute("aria-expanded", String(value)); };
        toggle.addEventListener("click", () => expand(sub.hidden));
        open.addEventListener("click", () => expand(true));
        cluster.addEventListener("keydown", (ev) => { if (ev.key === "Escape" && !sub.hidden) { expand(false); toggle.focus(); ev.stopPropagation(); } });
        row.append(open, toggle);
        cluster.append(row, sub);
        group.append(cluster);
      }
    }
    this.footerNav.append(
      this.navItem("remote", "Remote MCP", "send", { name: "remote" }),
      this.navItem("attach", "ChatGPT Attach", "chat", { name: "attach" }),
      this.navItem("settings", "Settings", "settings", { name: "settings" }),
    );
    const help = el("button", "nav-item nav-help");
    help.type = "button";
    help.append(icon("help"), el("span", "nav-label", "Start and stop"));
    help.addEventListener("click", () => this.showWelcome(false, help));
    this.footerNav.append(help);

    sidebar.append(brand,
      el("p", "workbench-nav-heading", "Monitor"), this.nav,
      el("p", "workbench-nav-heading", "Library and tools"), this.utilityNav,
      el("div", "sidebar-spacer"), el("p", "workbench-nav-heading", "Preferences"), this.footerNav);
    this.createCyber();
    this.renderPicker();
    this.applyMode();
  }

  private navItem(section: string, label: string, name: IconName, route: Route): HTMLAnchorElement {
    const item = el("a", "nav-item");
    item.href = routeHref(route);
    item.dataset.section = section;
    item.append(icon(name), el("span", "nav-label", label));
    return item;
  }

  private renderPicker(): void {
    const signature = JSON.stringify([this.currentDevice()?.id, this.deviceId, Boolean(this.devicesError), this.devices.map((d) => [d.id, d.name, d.model, d.connectionLabel, d.transport, deviceReadiness(d)])]);
    if (signature === this.pickerSignature) return;
    this.pickerSignature = signature;
    const label = el("span", "picker-label", "Phone");
    label.setAttribute("aria-hidden", "true");
    if (!this.devices.length) {
      const empty = el("div", "picker-empty", this.devicesError ? "Gateway unreachable" : "No phone connected");
      setChildren(this.picker, label, empty);
      return;
    }
    const select = el("select", "picker-select");
    select.setAttribute("aria-label", "Phone");
    for (const device of this.devices) {
      const option = el("option", undefined, phoneDisplayLabel(device, this.devices));
      option.value = device.id;
      option.selected = device.id === this.currentDevice()?.id;
      select.append(option);
    }
    select.addEventListener("change", () => this.selectDevice(select.value));
    const device = this.currentDevice();
    if (device) select.title = phoneDisplayLabel(device, this.devices);
    const status = el("div", "picker-status");
    status.setAttribute("role", "status");
    if (device) {
      const readiness = deviceReadiness(device);
      status.append(el("span", `status-dot ${readiness.ready ? "dot-ok" : "dot-warn"}`));
      status.setAttribute("aria-label", readiness.ready ? "Phone connected" : shortReason(readiness.reason));
      status.append(el("span", undefined, readiness.ready ? "Connected" : shortReason(readiness.reason)));
    }
    setChildren(this.picker, label, select, status);
  }

  private renderPage(force: boolean, returnedPreview?: PhonePreviewHandoff): void {
    this.applyMode();
    const key = this.routeKey();
    if (!force && key === this.pageKey && this.page) return;
    const preview = returnedPreview ?? (!force && this.route.name === "phone" && this.route.deviceId
      ? this.page?.takePhonePreview?.(this.route.deviceId) ?? undefined : undefined);
    this.page?.destroy();
    this.pageKey = key;
    this.page = PAGES[this.route.name](this.context(), this.route, preview);
    setChildren(this.main, this.page.element);
    const section = sectionOf(this.route);
    const navSection = this.route.name === "cloudPhones" ? "cloudPhones" : section;
    for (const item of [...this.nav.querySelectorAll<HTMLElement>("[data-section]"), ...this.utilityNav.children, ...this.footerNav.children] as HTMLElement[]) {
      item.classList.toggle("active", item.dataset.section === navSection);
      if (item.dataset.section === navSection) item.setAttribute("aria-current", "page");
      else item.removeAttribute("aria-current");
    }
    if (navSection === "cloudPhones") {
      const group = this.nav.querySelector<HTMLElement>(".fleet-nav-children");
      if (group) group.hidden = false;
      this.nav.querySelector(".fleet-nav-toggle")?.setAttribute("aria-expanded", "true");
    }
  }
}

function shortReason(reason: NotReadyReason): string {
  switch (reason) {
    case "disconnected":
      return "Not connected";
    case "unpaired":
      return "Not connected to Glass";
    case "connecting":
      return "Reconnecting";
    case "needs-update":
      return "Update Cyclone";
    case "version-unknown":
      return "Waiting for Cyclone";
  }
}

function readStorage(storage: GlassAppOptions["storage"], key: string): string | null {
  try {
    return storage?.getItem(key) ?? null;
  } catch {
    return null;
  }
}

function writeStorage(storage: GlassAppOptions["storage"], key: string, value: string): void {
  try {
    storage?.setItem(key, value);
  } catch {
    /* per-tab convenience only */
  }
}
