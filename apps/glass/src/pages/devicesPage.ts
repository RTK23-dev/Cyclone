/**
 * Devices: the place to connect and disconnect phones, like linking WhatsApp Web.
 *
 * Connect: Glass asks the phone through the gateway, the phone shows "Connect this PC?" with the same six-digit
 * code, the user taps Allow on the phone. Disconnect: the PC forgets the phone and tells the phone to forget it.
 * The phone and the gateway own the trust; this page only starts requests, waits and shows state.
 */
import type { GlassContext } from "../app.js";
import { deviceReadiness, fixConnection, type ConnectionActionKind, type GlassDevice } from "../services/devices.js";
import { GatewayError } from "../services/gateway.js";
import {
  beginConnect,
  disconnect,
  formatMatchCode,
  scanForPhones,
  waitForPhone,
  type ConnectOutcome,
} from "../services/pairing.js";
import { actionButton, chip, emptyState, pageHeader, type Tone } from "../ui/components.js";
import { el, setChildren } from "../ui/dom.js";
import { icon } from "../ui/icons.js";
import { deviceGate } from "./deviceGate.js";
import { connectionLine } from "./connectionLine.js";
import { createCloudPhonesView, type CloudViewDeps } from "./cloudPhonesView.js";
import { createPhoneCareView, type PhoneCareDeps, type PhoneCareView } from "./phoneCareView.js";
import type { GlassPage } from "./page.js";

type Flow =
  | { step: "starting" }
  | { step: "waiting"; code: string | null; startedAt: number }
  | { step: "connected" }
  | { step: "declined" | "expired" }
  | { step: "failed"; message: string }
  | { step: "confirm-disconnect" }
  | { step: "disconnecting" };

export interface DevicesPageDeps {
  now(): number;
  sleep(ms: number): Promise<void>;
  /** Phone care timing (tests pass a controlled clock). */
  care?: PhoneCareDeps;
  /** Cloud phones timing (tests pass a controlled clock). */
  cloud?: CloudViewDeps;
}

const defaultDeps: DevicesPageDeps = {
  now: () => Date.now(),
  sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
};

export function createDevicesPage(initial: GlassContext, deps: DevicesPageDeps = defaultDeps): GlassPage & { update(ctx: GlassContext): void } {
  let ctx = initial;
  let destroyed = false;
  let scanning = false;
  const contextSignature = (c: GlassContext) => JSON.stringify([c.device?.id, c.devicesError?.code, c.devicesError?.message, c.devices]);
  let lastContext = contextSignature(ctx);
  const observedPaired = new Set<string>();
  const flows = new Map<string, Flow>();
  // One phone care view per reachable phone, kept across renders so its state and polling survive.
  const cares = new Map<string, PhoneCareView>();
  const careFor = (device: GlassDevice): HTMLElement => {
    let view = cares.get(device.id);
    if (!view) {
      view = createPhoneCareView(ctx.client, device.id, deps.care);
      cares.set(device.id, view);
    }
    return view.element;
  };
  // Plan 44: the cloud accounts and the phones this PC keeps connected; a phone that connects shows up in the list.
  const cloud = createCloudPhonesView(initial.client, { ...(deps.cloud ?? {}), later: deps.cloud?.later ?? laterUnref,
                                                         onChange: () => void ctx.refreshDevices() });
  const element = el("div", "page page-devices");
  const header = el("div");
  const body = el("div", "devices-body");
  const local = el("section", "device-workbench-local");
  local.setAttribute("aria-label", "Local phones");
  const manage = el("aside", "device-workbench-inspector");
  manage.setAttribute("aria-label", "Ways to connect");
  manage.append(howItWorks(), cloud.element);
  element.append(header, body);

  const setFlow = (id: string, flow: Flow | null): void => {
    if (destroyed) return;
    if (flow) flows.set(id, flow);
    else flows.delete(id);
    render();
  };

  const connect = async (device: GlassDevice): Promise<void> => {
    const starting: Flow = { step: "starting" };
    setFlow(device.id, starting);
    let startedAt = deps.now();
    try {
      const begun = await beginConnect(ctx.client, device.id);
      if (destroyed || flows.get(device.id) !== starting) return;
      if (begun.sessionReady) {
        // Already trusted: begin only reopened the session.
        await finish(device.id, { kind: "connected", status: begun });
        return;
      }
      startedAt = deps.now();
      setFlow(device.id, { step: "waiting", code: begun.matchCode, startedAt });
    } catch (error) {
      if (!destroyed && flows.get(device.id) === starting) setFlow(device.id, { step: "failed", message: failureText(error) });
      return;
    }
    const waiting = flows.get(device.id);
    const outcome = await waitForPhone(ctx.client, device.id, startedAt, {
      now: deps.now,
      sleep: deps.sleep,
      isCancelled: () => destroyed || flows.get(device.id) !== waiting,
    });
    if (flows.get(device.id) === waiting) await finish(device.id, outcome);
  };

  const finish = async (id: string, outcome: ConnectOutcome): Promise<void> => {
    if (destroyed || outcome.kind === "cancelled") return;
    if (outcome.kind === "connected") {
      if (ctx.devices.some((device) => device.id === id && device.paired)) observedPaired.add(id);
      setFlow(id, { step: "connected" });
      await ctx.refreshDevices();
      if (!destroyed && flows.get(id)?.step === "connected") ctx.selectDevice(id);
      return;
    }
    if (outcome.kind === "failed") setFlow(id, { step: "failed", message: failureText(outcome.error) });
    else setFlow(id, { step: outcome.kind });
  };

  const forget = async (device: GlassDevice): Promise<void> => {
    setFlow(device.id, { step: "disconnecting" });
    try {
      await disconnect(ctx.client, device.id);
      setFlow(device.id, null);
      await ctx.refreshDevices();
    } catch (error) {
      setFlow(device.id, { step: "failed", message: failureText(error) });
    }
  };

  /** The connection line's one action: connect, install (phone care), or one of the gateway's fixed repairs. */
  const act = async (device: GlassDevice, kind: ConnectionActionKind): Promise<void> => {
    if (kind === "connect") return connect(device);
    if (kind === "install") {
      careFor(device);
      await cares.get(device.id)?.update();
      return;
    }
    try {
      await fixConnection(ctx.client, device.id, kind);
    } catch (error) {
      setFlow(device.id, { step: "failed", message: failureText(error) });
      return;
    }
    await ctx.refreshDevices();
  };

  const scan = async (): Promise<void> => {
    scanning = true;
    render();
    try {
      await scanForPhones(ctx.client);
    } catch {
      /* the device list below shows the gateway state */
    }
    scanning = false;
    await ctx.refreshDevices();
    render();
  };

  function render(): void {
    const active = document.activeElement as HTMLElement | null;
    const wasCard = active?.closest?.<HTMLElement>("[data-device-id]");
    const focusedId = wasCard?.dataset.deviceId;
    const focusedName = active?.getAttribute("aria-label") ?? active?.textContent;
    const focusedTag = active?.tagName;
    const look = actionButton(scanning ? "Looking…" : "Look for phones", { icon: "refresh" });
    look.disabled = scanning;
    look.addEventListener("click", () => void scan());
    setChildren(header, pageHeader("Devices", "Choose a phone to view in Glass, or pair one with approval on the phone.", [look]));

    if (ctx.devicesError) {
      setChildren(body, deviceGate(ctx));
      return;
    }
    const pairing = ctx.devices.filter((device) => {
      const flow = flows.get(device.id);
      return flow && flow.step !== "confirm-disconnect" && flow.step !== "disconnecting";
    });
    const idle = ctx.devices.filter((device) => !pairing.includes(device));
    const connected = idle.filter((device) => device.paired);
    const ready = connected.filter((device) => deviceReadiness(device).ready && device.sessionReady);
    const attention = connected.filter((device) => !ready.includes(device));
    const available = idle.filter((device) => !device.paired && reachable(device));
    const unreachable = idle.filter((device) => !device.paired && !reachable(device));

    const listed = new Set([...connected, ...available, ...pairing].map((device) => device.id));
    for (const [id, view] of cares) {
      if (!listed.has(id)) {
        view.destroy();
        cares.delete(id);
      }
    }
    const sections: HTMLElement[] = [];
    if (pairing.length) sections.push(section("Pairing activity", pairing.map((device) => device.paired ? connectedCard(device) : availableCard(device))));
    if (attention.length) sections.push(section("Needs attention", attention.map(connectedCard)));
    if (ready.length) sections.push(section("Ready to use", [...ready].sort((a, b) => Number(b.id === ctx.device?.id) - Number(a.id === ctx.device?.id)).map(connectedCard)));
    if (available.length) sections.push(section("Available to pair", available.map(availableCard)));
    if (unreachable.length) sections.push(section("Not reachable", unreachable.map(unreachableCard)));
    if (!sections.length) {
      sections.push(
        emptyState({
          icon: "phone",
          title: "No phone found",
          body: "Plug the phone into this PC by USB and allow USB debugging on the phone. Cyclone on the phone must be open once. Then press Look for phones.",
        }),
      );
    }
    setChildren(local, ...sections);
    if (local.parentNode !== body) setChildren(body, local, manage);
    if (focusedId) {
      const next = [...local.querySelectorAll<HTMLElement>("[data-device-id]")].find((item) => item.dataset.deviceId === focusedId);
      if (next) {
        const same = [...next.querySelectorAll<HTMLElement>("button, summary, a[href]")].find((item) =>
          item.tagName === focusedTag && !item.hasAttribute("disabled") &&
          (item.getAttribute("aria-label") ?? item.textContent) === focusedName);
        const target = same ?? next.querySelector<HTMLElement>(".connect-panel") ?? next.querySelector<HTMLElement>(".btn-primary");
        target?.focus({ preventScroll: true });
        target?.scrollIntoView?.({ block: "nearest" });
      }
    }
  }

  function connectedCard(device: GlassDevice): HTMLElement {
    const readiness = deviceReadiness(device);
    const flow = flows.get(device.id);
    const justConnected = flow?.step === "connected" && readiness.ready && device.sessionReady;
    const usbUnauthorized = device.state === "UNAUTHORIZED" && device.transport === "USB";
    const tone: Tone = readiness.ready ? (device.sessionReady ? "success" : "neutral") : readiness.reason === "disconnected" && !usbUnauthorized ? "danger" : "warning";
    const status = readiness.ready
      ? (device.sessionReady ? (justConnected ? "Connected" : device.id === ctx.device?.id ? "Selected · Ready" : "Ready") : "Paired · session unconfirmed")
      : usbUnauthorized ? "USB not authorized" : readiness.reason === "disconnected" ? "Phone offline" : readiness.reason === "needs-update" ? "Update Cyclone" : "Reconnecting";
    const card = deviceCard(device, chip(status, tone));
    const line = connectionLine(device.connection, (kind) => act(device, kind));
    if (line) card.append(line);
    else if (!readiness.ready && !usbUnauthorized) card.append(el("p", "device-problem", readiness.message));
    else if (readiness.ready && !device.sessionReady) card.append(el("p", "device-problem", "Pairing is recorded, but a usable session has not been confirmed."));

    const actions = el("div", "device-actions");
    if (flow?.step === "confirm-disconnect") {
      actions.append(el("span", "device-confirm", `Disconnect ${device.name}? Glass and Cyclone One lose access until you connect again.`));
      const yes = actionButton("Disconnect", { variant: "danger" });
      yes.addEventListener("click", () => void forget(device));
      const no = actionButton("Keep", { variant: "ghost" });
      no.addEventListener("click", () => setFlow(device.id, null));
      actions.append(yes, no);
    } else if (flow?.step === "disconnecting") {
      actions.append(el("span", "device-confirm", "Disconnecting…"));
    } else {
      if (readiness.ready) {
        const use = actionButton(device.id === ctx.device?.id ? "In use" : "Use in Glass", { variant: !device.sessionReady && device.id !== ctx.device?.id ? "primary" : "ghost" });
        use.disabled = device.id === ctx.device?.id;
        use.addEventListener("click", () => {
          ctx.selectDevice(device.id);
          ctx.navigate({ name: "apps" });
        });
        const open = actionButton("Open Phone", { icon: "phone", variant: "primary" });
        open.addEventListener("click", () => {
          if (device.id !== ctx.device?.id) ctx.selectDevice(device.id);
          ctx.navigate({ name: "phone" });
        });
        if (device.paired && device.sessionReady) actions.append(open);
        if (device.id !== ctx.device?.id) actions.append(use);
      } else if (readiness.reason === "connecting") {
        const again = actionButton("Reconnect", { icon: "refresh", variant: "primary" });
        again.addEventListener("click", () => void connect(device));
        actions.append(again);
      }
      const off = actionButton("Disconnect", { variant: "ghost" });
      off.addEventListener("click", () => setFlow(device.id, { step: "confirm-disconnect" }));
      actions.append(disclosure(device.id, "management", "Manage connection", off));
    }
    card.append(actions);
    if (flow && flow.step !== "confirm-disconnect" && flow.step !== "disconnecting") card.append(flowPanel(device, flow));
    const health = disclosure(device.id, "health-optional", "Phone health and maintenance", careFor(device));
    if (device.mobileVersion) health.append(el("p", "muted", `Cyclone ${device.mobileVersion}`));
    card.append(health);
    return card;
  }

  function availableCard(device: GlassDevice): HTMLElement {
    const flow = flows.get(device.id);
    const pending = flow?.step === "starting" || flow?.step === "waiting";
    const card = deviceCard(device, chip(flow?.step === "connected" ? "Approval received" : pending ? "Pairing" : "Not connected", pending ? "warning" : "neutral"));
    // "Connect this phone" is the card's own button; any other broken link (Cyclone stopped, the PC already asked
    // on the phone) shows as the connection line.
    const verdict = device.connection && device.connection.code !== "TRUST_NEEDED" ? device.connection : null;
    const line = flow ? null : connectionLine(verdict, (kind) => act(device, kind));
    if (line) card.append(line);
    if (verdict?.action?.kind === "install") card.append(careFor(device));
    const askedOnPhone = verdict?.code === "TRUST_CONFIRM";
    if (!askedOnPhone && (!flow || flow.step === "declined" || flow.step === "expired" || flow.step === "failed")) {
      const actions = el("div", "device-actions");
      const go = actionButton(flow ? "Try again" : "Connect", { icon: "plug", variant: "primary" });
      go.addEventListener("click", () => void connect(device));
      actions.append(go);
      card.append(actions);
    }
    if (flow) card.append(flowPanel(device, flow));
    if (verdict?.action?.kind !== "install") card.append(disclosure(device.id, "health-optional", "Phone health and maintenance", careFor(device)));
    return card;
  }

  function unreachableCard(device: GlassDevice): HTMLElement {
    const card = deviceCard(device, chip(device.state === "UNAUTHORIZED" ? "Allow USB debugging" : "Offline", "warning"));
    const line = connectionLine(device.connection, (kind) => act(device, kind));
    if (line) {
      card.append(line);
      return card;
    }
    card.append(
      el(
        "p",
        "device-problem",
        device.state === "UNAUTHORIZED"
          ? "The phone asks \"Allow USB debugging?\". Tap Allow (tick \"Always allow from this computer\"), then it shows up here."
          : "The phone is not reachable over USB right now. Check the cable, unlock the phone, then press Look for phones.",
      ),
    );
    return card;
  }

  const openDisclosures = new Set<string>();
  function disclosure(id: string, type: string, label: string, content: HTMLElement): HTMLDetailsElement {
    const key = id + ":" + type;
    const details = el("details", "device-" + type);
    details.open = openDisclosures.has(key);
    details.addEventListener("toggle", () => {
      if (!details.isConnected) return;
      if (details.open) openDisclosures.add(key);
      else openDisclosures.delete(key);
    });
    details.append(el("summary", "v3-disclosure-label", label), content);
    return details;
  }
  function flowPanel(device: GlassDevice, flow: Flow): HTMLElement {
    const panel = el("div", `connect-panel connect-${flow.step}`);
    panel.setAttribute("role", "status");
    panel.tabIndex = -1;
    const stopWaiting = () => {
      const button = actionButton("Stop waiting", { variant: "ghost" });
      button.title = "Stops checking in Glass. If the prompt is still open, dismiss it on the phone.";
      button.addEventListener("click", () => setFlow(device.id, null));
      return button;
    };
    switch (flow.step) {
      case "starting":
        panel.append(el("span", "spinner"), el("strong", "v3-flow-title", `Asking ${device.name}…`), stopWaiting());
        break;
      case "waiting": {
        const code = el("div", "connect-code", flow.code ? formatMatchCode(flow.code) : "No code yet");
        const steps = el("ol", "connect-steps");
        steps.append(
          el("li", undefined, `On ${device.name}, open the "Connect ${device.pcLabel ?? "this PC"}?" notification (or Cyclone → Settings → PC Gateway).`),
          el("li", undefined, "Check the phone shows the same code."),
          el("li", undefined, "Tap Allow. Unlock the phone first if it is locked."),
        );
        const cancel = stopWaiting();
        const waiting = el("div", "connect-waiting");
        waiting.append(el("span", "spinner"), el("span", undefined, "Waiting for the phone…"));
        const top = el("div", "v4-pair-code");
        top.append(el("strong", "v3-flow-title", "Approve on the phone"), code);
        const footer = el("div", "v4-pair-footer");
        footer.append(waiting, cancel);
        panel.append(top, steps, footer);
        break;
      }
      case "connected": {
        const ready = device.sessionReady && deviceReadiness(device).ready;
        panel.classList.add(ready ? "v4-connected-receipt" : "connect-paired-not-ready");
        panel.append(icon("plug"), el("strong", "v3-flow-title", ready ? `${device.name} is connected.`
          : `Pairing with ${device.name} was approved. A ready connection has not been confirmed.`));
        break;
      }
      case "declined":
        panel.append(el("strong", "v3-flow-title", "Pairing declined"), el("span", undefined, "The phone answered Not now. Nothing was connected."));
        break;
      case "expired":
        panel.append(el("strong", "v3-flow-title", "Pairing expired"), el("span", undefined, "No answer from the phone in time. Try again and tap Allow on the phone."));
        break;
      case "failed":
        panel.append(el("strong", "v3-flow-title", "Connection needs attention"), el("span", undefined, flow.message));
        break;
      default:
        break;
    }
    return panel;
  }

  render();
  return {
    element,
    update(next) {
      ctx = next;
      const signature = contextSignature(next);
      if (signature === lastContext) return;
      lastContext = signature;
      // An unpaired snapshot just after approval can be stale. After a confirmed pairing, losing it ends the receipt.
      for (const [id, flow] of flows) {
        const device = ctx.devices.find((item) => item.id === id);
        if (!device || (flow.step === "connected" && !device.paired && observedPaired.has(id))) {
          flows.delete(id);
          observedPaired.delete(id);
        } else if (flow.step === "connected" && device.paired) observedPaired.add(id);
      }
      render();
    },
    destroy() {
      destroyed = true;
      flows.clear();
      observedPaired.clear();
      for (const view of cares.values()) view.destroy();
      cares.clear();
      cloud.destroy();
    },
  };
}

function laterUnref(fn: () => void, ms: number): () => void {
  const id = setTimeout(fn, ms);
  (id as unknown as { unref?: () => void }).unref?.();
  return () => clearTimeout(id);
}

function section(title: string, cards: HTMLElement[]): HTMLElement {
  const node = el("section", "devices-section");
  const list = el("div", "devices-grid");
  list.append(...cards);
  node.append(el("h2", "section-title", title), list);
  return node;
}

function deviceCard(device: GlassDevice, status: HTMLElement): HTMLElement {
  const card = el("article", "card device-card");
  card.dataset.deviceId = device.id;
  card.setAttribute("data-mgr-target", `phone:${device.id}`);
  const top = el("div", "device-card-top");
  const badge = el("div", "device-badge");
  badge.append(icon("phone"));
  const names = el("div", "device-names");
  const meta = [device.model && device.model !== device.name ? device.model : "", transportLabel(device.transport)]
    .filter(Boolean)
    .join(" · ");
  names.append(el("span", "device-name", device.name), el("span", "muted", meta));
  if (device.paired && device.pcLabel) names.append(el("span", "muted device-linked-as", `The phone lists this PC as “${device.pcLabel}”`));
  top.append(badge, names, status);
  card.append(top);
  return card;
}

function howItWorks(): HTMLElement {
  const node = el("details", "devices-help");
  node.append(el("summary", "v3-disclosure-label", "How connecting works"));
  const list = el("ul", "devices-help-list");
  list.append(
    el("li", undefined, "The phone does the thinking. Glass only shows what the phone knows and sends what you do."),
    el("li", undefined, "A connected phone stays connected when you unplug it; plug it back in and it picks up again."),
    el("li", undefined, "Disconnect here, or on the phone in Cyclone → Settings → PC Gateway. Pay, send, delete and sign-in steps still ask on the phone."),
  );
  node.append(list);
  return node;
}

function reachable(device: GlassDevice): boolean {
  return device.state !== "DISCONNECTED" && device.state !== "UNAUTHORIZED";
}

function transportLabel(transport: string): string {
  if (transport === "LAN") return "Wi-Fi";
  if (transport === "VIRTUAL") return "Virtual phone";
  if (transport === "CLOUD") return "Cloud phone";
  return "USB";
}

function failureText(error: unknown): string {
  if (error instanceof GatewayError) {
    if (error.code === "PHONE_LOCKED") return "Unlock the phone, then try again.";
    if (error.code === "TRUST_REJECTED") return "The phone answered Not now. Nothing was connected.";
    return error.message || "The phone did not answer.";
  }
  return error instanceof Error ? error.message : String(error);
}
