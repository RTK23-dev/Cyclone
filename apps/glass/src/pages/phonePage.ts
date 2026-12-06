/**
 * Phone: watch the phone live, take control from the PC, give it back, and give Cyclone a goal.
 * Every tap goes to the phone's PhoneToolExecutor through the gateway; GATE and PHONE_LOCKED still apply.
 */
import { routeHref } from "../core/router.js";
import type { GlassContext } from "../app.js";
import { sendControl, type ControlBody } from "../services/control.js";
import { FOREGROUND_SESSION_ID, phoneClient } from "../services/phone.js";
import { getHere } from "../services/knowledge.js";
import { appName, roomLabel } from "../services/runs.js";
import { el, setChildren } from "../ui/dom.js";
import { actionButton, chip, pageHeader } from "../ui/components.js";
import { createLiveView, type LiveViewOptions, type LiveViewPresentation } from "../ui/liveView.js";
import { createAskPanel, type AskPanelDeps } from "./askPanel.js";
import { listRuns, normalizeGoal } from "../services/runs.js";
import { deviceGate } from "./deviceGate.js";
import { liveViewProblem } from "../services/devices.js";
import { keepBackgroundOn } from "../services/background.js";
import type { GlassPage, PhonePreviewHandoff } from "./page.js";

export interface PhonePageDeps {
  origin?: string;
  fetch?: typeof fetch;
  rendererFactory?: LiveViewOptions["rendererFactory"];
  askTimer?: Pick<AskPanelDeps, "setTimer" | "clearTimer">;
  /** "You are here" refresh; defaults to every 3 s. */
  hereTimer?: { setInterval(fn: () => void, ms: number): unknown; clearInterval(handle: unknown): void };
}

type Owner = "AI" | "HUMAN";

export function createPhonePage(ctx: GlassContext, deps: PhonePageDeps = {}, focusId?: string, handoff?: PhonePreviewHandoff): GlassPage {
  const element = el("div", "page page-phone");
  const header = pageHeader("Phone", focusId ? ctx.device?.name ?? "" : "");
  const fleetActions = el("div", "fleet-focus-actions");
  if (focusId) {
    const back = el("a", "btn btn-ghost", ctx.device?.transport === "CLOUD" ? "Back to Cloud phones" : "Back to Devices");
    back.href = routeHref(ctx.device?.transport === "CLOUD" ? { name: "cloudPhones" } : { name: "devices" });
    fleetActions.append(back);
    if (ctx.device) {
      const manage = el("a", "btn btn-ghost", "Manage connection");
      manage.href = routeHref({ name: "devices", manage: true, deviceId: focusId });
      fleetActions.append(manage);
    }
    element.append(fleetActions);
  }
  element.append(header);
  const gate = deviceGate(ctx);
  if (gate || !ctx.device) {
    handoff?.view.destroy();
    const connection = el("section", "phone-connection-state");
    connection.setAttribute("aria-label", "Phone connection");
    connection.append(gate ?? el("div"));
    element.append(connection);
    return { element, destroy() {} };
  }
  const device = ctx.device;
  let owner: Owner = "AI";
  let ownerConfirmed = false;
  let takeover: Promise<boolean> | null = null;
  let gestureQueue = Promise.resolve();

  const note = el("p", "control-note");
  note.setAttribute("role", "status");
  const run = async (body: ControlBody): Promise<boolean> => {
    try {
      const result = await sendControl(ctx.client, device.id, body);
      if (result.inputOwner) { owner = result.inputOwner; ownerConfirmed = true; }
      if (!result.ok) note.textContent = controlCopy(result.verification);
      else note.textContent = "";
      return result.ok;
    } catch (error) {
      note.textContent = error instanceof Error ? error.message : String(error);
      return false;
    }
  };

  const preview = handoff?.deviceId === device.id ? handoff : undefined;
  if (handoff && !preview) handoff.view.destroy();
  const presentation: LiveViewPresentation = {
    unavailableMessage: (state) => {
      const current = ctx.devices.find((d) => d.id === device.id) ?? device;
      // While reconnecting with USB fine, "Reconnecting…" alone is the truth; otherwise say what is wrong.
      return state === "RECONNECTING" && current.usb === "USB_AUTHORIZED" ? null : liveViewProblem(current);
    },
    onGesture: (gesture) => {
      // A click on the live phone is a request for human control. Keep that first
      // gesture and send it after the handoff, in pointer order.
      gestureQueue = gestureQueue.then(async () => {
        if (owner !== "HUMAN" && !(await takeControl())) return;
        if (gesture.type === "tap") await run({ kind: "tap", x: gesture.x, y: gesture.y });
        else await run({ kind: "swipe", x1: gesture.x, y1: gesture.y, x2: gesture.x2 ?? gesture.x, y2: gesture.y2 ?? gesture.y, duration_ms: gesture.durationMs ?? 300 });
      });
    },
  };
  const live = preview?.view ?? createLiveView({
    ...presentation, client: ctx.client, deviceId: device.id,
    origin: deps.origin ?? globalThis.location?.origin ?? "http://127.0.0.1:8765",
    rendererFactory: deps.rendererFactory,
  });
  if (preview) live.setPresentation(presentation);

  const ownerChip = el("span", "owner-chip");
  const controls = el("div", "phone-controls");
  const keys = el("div", "phone-keys");
  keys.setAttribute("role", "group");
  const back = actionButton("Back", { icon: "back", variant: "ghost" });
  const home = actionButton("Home", { icon: "home", variant: "ghost" });
  const wake = actionButton("Wake", { icon: "power", variant: "ghost" });
  back.addEventListener("click", () => void run({ kind: "back" }));
  home.addEventListener("click", () => void run({ kind: "home" }));
  wake.addEventListener("click", () => void run({ kind: "wake" }));
  const scrollUp = actionButton("Scroll up", { icon: "up", variant: "ghost" });
  const scrollDown = actionButton("Scroll down", { icon: "down", variant: "ghost" });
  scrollUp.addEventListener("click", () => void run({ kind: "scroll_up" }));
  scrollDown.addEventListener("click", () => void run({ kind: "scroll_down" }));
  for (const [button, label] of [[back, "Back"], [home, "Home"], [scrollUp, "Scroll up"], [scrollDown, "Scroll down"], [wake, "Wake"]] as const) {
    button.setAttribute("aria-label", label);
    button.title = label;
  }
  const navigation = el("div", "phone-keys-group");
  navigation.append(back, home);
  const scrolling = el("div", "phone-keys-group");
  scrolling.append(scrollUp, scrollDown);
  keys.append(navigation, scrolling, wake);

  // Typing from the PC while you have control. Sent once to the focused field on the phone, then cleared; never stored.
  const typing = el("form", "phone-type");
  const typeInput = el("input", "phone-type-input");
  typeInput.type = "text";
  typeInput.placeholder = "Type into the focused field on the phone";
  typeInput.setAttribute("aria-label", "Type on the phone");
  typeInput.setAttribute("autocomplete", "off");
  typeInput.maxLength = 4096;
  const typeSend = actionButton("Type", { icon: "send" });
  typeSend.type = "submit";
  typing.append(typeInput, typeSend);
  const typeNote = el("p", "muted phone-type-note", "Passwords belong in the phone's Secrets Card, not here.");
  typing.addEventListener("submit", (event) => {
    event.preventDefault?.();
    const text = typeInput.value;
    if (!text || owner !== "HUMAN") return;
    typeInput.value = "";
    void run({ kind: "text", text });
  });

  const render = (): void => {
    const human = owner === "HUMAN";
    const ownership = human ? "You have control" : ownerConfirmed ? "Cyclone has control" : "PC control not active";
    setChildren(ownerChip, chip(ownership, human ? "warning" : ownerConfirmed ? "success" : "neutral"));
    const toggle = actionButton(human ? "Give back to Cyclone" : "Take control", { icon: "hand", variant: human ? "secondary" : "primary" });
    toggle.addEventListener("click", () => void (human ? giveBack() : takeControl()));
    const previous = controls.querySelector("button");
    const restoreHandoffFocus = previous !== null && document.activeElement === previous;
    setChildren(controls, toggle);
    if (restoreHandoffFocus) toggle.focus({ preventScroll: true });
    live.setInteractive(true);
    for (const key of [back, home, scrollUp, scrollDown, typeSend]) key.disabled = !human;
    typeInput.disabled = !human;
    typing.hidden = !human;
    typeNote.hidden = !human;
  };

  const takeControl = async (): Promise<boolean> => {
    if (owner === "HUMAN") return true;
    if (takeover) return takeover;
    takeover = run({ kind: "take_human", sessionId: FOREGROUND_SESSION_ID }).then((ok) => {
      if (ok) { owner = "HUMAN"; ownerConfirmed = true; live.setProfile("focus"); }
      render();
      return ok;
    }).finally(() => { takeover = null; });
    return takeover;
  };

  const giveBack = async (): Promise<void> => {
    if (await run({ kind: "yield_ai", sessionId: FOREGROUND_SESSION_ID })) {
      owner = "AI";
      ownerConfirmed = true;
    }
    render();
  };

  const ask = createAskPanel({
    phone: phoneClient(ctx, device.id, deps.fetch),
    recentGoals: async () => {
      const runs = await listRuns(ctx.client, device.id, "all", 40);
      const seen = new Set<string>();
      const goals: string[] = [];
      for (const run of [...runs].sort((a, b) => b.startedAt - a.startedAt)) {
        const key = normalizeGoal(run.goal);
        if (!key || run.model === "cyclone-mapper" || seen.has(key)) continue;
        seen.add(key);
        goals.push(run.goal);
      }
      return goals;
    },
    ...deps.askTimer,
  });

  const narrowAction = el("div", "page-actions v3-phone-jump");
  const jump = actionButton("Jump to Ask", { icon: "chat", variant: "secondary" });
  jump.addEventListener("click", () => {
    ask.element.scrollIntoView?.({ block: "start" });
    ask.element.querySelector("textarea")?.focus({ preventScroll: true });
  });
  narrowAction.append(jump);
  header.append(narrowAction);
  const stage = el("section", "phone-stage");
  stage.setAttribute("aria-label", "View and control the phone");
  const bar = el("div", "phone-bar");
  // Wi-Fi screen share (AnyDesk-style): the phone streams its own screen; Glass only asks, the owner taps on the phone.
  const shareBox = el("div", "share-box");
  let sharing = false;
  let shareAsked = false;
  const renderShare = (): void => {
    if (sharing) {
      setChildren(shareBox, chip("Wi‑Fi share on", "success"));
      return;
    }
    const shareButton = actionButton(shareAsked ? "Asked, tap the notification on the phone" : "Share over Wi‑Fi", { icon: "phone", variant: "ghost" });
    shareButton.title = "Asks the phone to share its screen with this PC over Wi‑Fi. Nothing starts until you tap the notification on the phone.";
    shareButton.disabled = shareAsked;
    shareButton.addEventListener("click", async () => {
      shareButton.disabled = true;
      try {
        const reply = await ctx.client.post<{ prompted?: boolean; sharing?: boolean }>(`/v1/devices/${encodeURIComponent(device.id)}/share/request`);
        sharing = reply?.sharing === true;
        shareAsked = !sharing;
      } catch {
        shareAsked = false;
        shareButton.title = "This phone cannot share over Wi‑Fi yet. Update Cyclone on the phone.";
      }
      renderShare();
    });
    setChildren(shareBox, shareButton);
  };
  const refreshShare = async (): Promise<void> => {
    try {
      const status = await ctx.client.get<{ sharing?: boolean }>(`/v1/devices/${encodeURIComponent(device.id)}/share/status`);
      const now = status?.sharing === true;
      if (now !== sharing) {
        sharing = now;
        if (now) shareAsked = false;
        renderShare();
      }
    } catch {
      /* older phones: keep the button; it explains itself when pressed */
    }
  };
  renderShare();
  const stageLabel = el("div", "v3-phone-label");
  stageLabel.append(el("h2", "v3-section-title", device.name), ownerChip);
  bar.append(stageLabel, controls);
  bar.setAttribute("aria-label", "Phone handoff");
  keys.setAttribute("aria-label", "Phone controls");
  const viewport = el("section", "phone-viewport-stage");
  viewport.setAttribute("aria-label", "Phone screen");
  viewport.append(live.element);
  const dock = el("div", "phone-controls-dock");
  dock.append(keys, typing, typeNote, note);
  const here = el("div", "here-card phone-location");
  here.setAttribute("role", "status");
  here.hidden = true;
  let hereKey = "";
  const refreshHere = async (): Promise<void> => {
    try {
      const now = await getHere(ctx.client, device.id);
      const key = `${now.placeId}|${now.roomId}`;
      // A failed read may have hidden this same rendered location.
      here.hidden = false;
      if (key === hereKey) return;
      hereKey = key;
      if (!now.placeId) {
        setChildren(here, el("span", "cause-kicker", "You are here"), el("p", "muted", "Home or system screen"));
        return;
      }
      const facts = el("p", "here-facts");
      facts.append(el("strong", undefined, appName(now.placeId)));
      const parts: HTMLElement[] = [el("span", "cause-kicker", "You are here"), facts];
      if (now.roomId) {
        parts.push(el("p", "muted", roomLabel(now.roomId)));
        const show = actionButton("Show on the map", { icon: "map" });
        show.addEventListener("click", () => ctx.navigate({ name: "app", placeId: now.placeId!, tab: "map", route: [now.roomId!] }));
        parts.push(show);
      }
      setChildren(here, ...parts);
    } catch {
      here.hidden = true; // phones before alpha.12 have no atlas.here
    }
  };
  const hereTimer = deps.hereTimer ?? { setInterval: (fn: () => void, ms: number) => setInterval(fn, ms), clearInterval: (h: unknown) => clearInterval(h as number) };
  const hereHandle = hereTimer.setInterval(() => {
    void refreshHere();
    void refreshShare();
  }, 3_000);
  void refreshHere();
  void refreshShare();

  // Plan 26 (A42-1): background work that comes back by itself after a phone restart.
  const background = el("section", "background-card");
  const backgroundNote = el("p", "muted", "Cyclone's background work needs a helper that stops when the phone restarts. Keep it on once from here.");
  backgroundNote.setAttribute("role", "status");
  const keepOn = actionButton("Keep background work on");
  keepOn.addEventListener("click", () => {
    keepOn.disabled = true;
    backgroundNote.textContent = "Asking the phone…";
    keepBackgroundOn(ctx.client, device.id)
      .then((result) => { backgroundNote.textContent = result.message; })
      .catch((error) => { backgroundNote.textContent = error instanceof Error ? error.message : String(error); })
      .finally(() => { keepOn.disabled = false; });
  });
  background.append(el("span", "cause-kicker", "Background work"), backgroundNote, keepOn);

  const utilities = el("details", "phone-utilities");
  const utilityOpen = el("summary", "phone-utilities-summary", "Connection and background work");
  const utilityBody = el("div", "phone-utilities-body");
  utilityBody.append(shareBox, background);
  utilities.append(utilityOpen, utilityBody);
  stage.append(bar, viewport, dock, here);
  const side = el("section", "phone-side");
  side.setAttribute("aria-label", "Send a task to the phone");
  side.append(ask.element, utilities);
  const layout = el("div", "phone-layout");
  layout.append(stage, side);
  element.append(layout);
  render();
  const cancelMovement = preview ? liftPhonePreview(live.element, preview.from) : undefined;
  let transferred = false;

  return {
    element,
    takePhonePreview(id) {
      if (!preview || transferred || id !== device.id || live.state() !== "LIVE" || document.hidden) return null;
      const from = live.element.getBoundingClientRect();
      if (from.width <= 0 || from.height <= 0) return null;
      cancelMovement?.();
      live.setInteractive(false);
      transferred = true;
      return {deviceId:device.id,view:live,from};
    },
    destroy() {
      cancelMovement?.();
      if (!transferred) live.destroy();
      ask.destroy();
      hereTimer.clearInterval(hereHandle);
    },
  };
}

/** Animate the same canvas in its new layout. No screenshots, overlays containing pixels, or second feed. */
function liftPhonePreview(node: HTMLElement, from: PhonePreviewHandoff["from"]): (() => void) | undefined {
  if (typeof node.animate !== "function" || typeof globalThis.requestAnimationFrame !== "function" ||
      globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
  let animation: Animation | undefined;
  node.classList.add("fleet-preview-moving");
  const clear = () => node.classList.remove("fleet-preview-moving");
  const frame = globalThis.requestAnimationFrame(() => {
    const target = node.getBoundingClientRect();
    if (!node.isConnected || !target.width || !target.height || from.top + from.height < 0 ||
        from.top >= globalThis.innerHeight) { clear(); return; }
    const translate = `translate(${from.left - target.left}px, ${from.top - target.top}px)`;
    const scale = `scale(${from.width / target.width}, ${from.height / target.height})`;
    animation = node.animate([
      { transformOrigin: "0 0", transform: `${translate} ${scale}` },
      { transformOrigin: "0 0", transform: "none" },
    ], { duration: 230, easing: "cubic-bezier(.2,.72,.28,1)" });
    void animation.finished.then(clear, clear);
  });
  return () => { globalThis.cancelAnimationFrame(frame); animation?.cancel(); clear(); };
}

export function controlCopy(code: string): string {
  switch (code) {
    case "PHONE_LOCKED":
      return "The phone is locked. Unlock it on the phone; Glass never unlocks it for you.";
    case "HUMAN_HAS_CONTROL":
      return "Someone else has control of this phone right now.";
    default:
      return `The phone did not accept that (${code}).`;
  }
}
