import type { GlassContext } from "../app.js";
import { deviceReadiness, phoneDisplayLabel, type GlassDevice } from "../services/devices.js";
import { el, setChildren } from "../ui/dom.js";
import { icon } from "../ui/icons.js";
import { createLiveView, type LiveView, type LiveViewOptions } from "../ui/liveView.js";

interface QueuePreviewOptions {
  restricted?: boolean;
  devices?: readonly GlassDevice[];
  devicesError?: boolean;
  pc?: boolean;
}

export function previewTarget(ctx: GlassContext, id?: string | null, options: QueuePreviewOptions = {}) {
  const devices = options.devices ?? ctx.devices;
  if (options.restricted) return { text: "Preview hidden for this private step." };
  if (options.pc) return { text: "This PC agent doesn’t share a live screen." };
  if (!id) return { text: "No screen is linked to this item." };
  if (options.devicesError ?? Boolean(ctx.devicesError)) return { text: "Can’t verify the phone connection." };
  const exact = devices.find(item => item.id === id);
  if (!exact) return { text: "This phone is unavailable." };
  if (!exact.paired || !exact.sessionReady || !deviceReadiness(exact).ready || exact.usb === "USB_UNAUTHORIZED" || exact.aiTrust === "REVOKED") {
    return { text: "Live view isn’t available on this phone." };
  }
  return { device: exact, text: phoneDisplayLabel(exact, [...devices]) };
}

/** A read-only thumbnail for explicitly selected work, never a focus/control session. */
export function createQueueScreenPreview(ctx: GlassContext, open: (options: LiveViewOptions) => LiveView = createLiveView) {
  const element = el("figure", "queue-screen-preview");
  const caption = el("figcaption", "queue-screen-caption");
  const label = el("span", "queue-screen-label", "Screen");
  const status = el("span", "queue-screen-status");
  status.setAttribute("role", "status");
  const stage = el("div", "queue-screen-stage");
  const fallback = el("div", "queue-screen-empty");
  const hint = el("span");
  fallback.append(icon("phone"), hint);
  caption.append(label, status);
  element.append(caption, stage);
  stage.append(fallback);

  let targetId: string | null = null;
  let options: QueuePreviewOptions = {};
  let live: LiveView | undefined;
  let liveId: string | undefined;
  let closed = false;
  function stop() {
    const old = live;
    liveId = undefined;
    live = undefined;
    old?.destroy();
  }
  function showMessage(text: string) {
    status.textContent = "";
    status.removeAttribute("data-live");
    hint.textContent = text;
    if (fallback.parentNode !== stage) setChildren(stage, fallback);
  }
  function sync() {
    if (closed) return;
    const target = previewTarget(ctx, targetId, options);
    element.dataset.previewKind = options.pc ? "pc" : "phone";
    const name = target.device ? target.text : "Screen";
    if (label.textContent !== name) label.textContent = name;
    if (!target.device || document.hidden) {
      stop();
      showMessage(target.device ? "Preview paused while Glass is hidden." : target.text);
      return;
    }
    const device = target.device;
    if (live && liveId === device.id) return;
    stop();
    liveId = device.id;
    status.textContent = "Connecting…";
    try {
      live = open({
        client: ctx.client,
        deviceId: device.id,
        origin: globalThis.location?.origin ?? "http://127.0.0.1:8765",
        initialProfile: "thumbnail",
        onGesture: () => undefined,
        compact: true,
        onState: (state) => {
          if (closed || liveId !== device.id) return;
          const stateLabel = state === "LIVE" ? "Live · view only"
            : state === "CONNECTING" ? "Connecting…"
            : state === "SLEEPING" ? "Screen asleep"
            : state === "RECONNECTING" ? "Reconnecting…" : "Preview unavailable";
          if (status.textContent !== stateLabel) status.textContent = stateLabel;
          if (state === "LIVE") status.setAttribute("data-live", "");
          else status.removeAttribute("data-live");
        },
      });
      setChildren(stage, live.element);
    } catch {
      stop();
      showMessage("Live view couldn’t open.");
    }
  }

  document.addEventListener("visibilitychange", sync);
  return {
    element,
    update(id?: string | null, next: QueuePreviewOptions = {}) {
      targetId = id ?? null;
      options = next;
      sync();
    },
    destroy() {
      closed = true;
      stop();
      document.removeEventListener("visibilitychange", sync);
      setChildren(stage);
    },
  };
}
