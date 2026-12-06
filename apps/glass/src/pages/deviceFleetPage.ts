import type { GlassContext } from "../app.js";
import { routeHref } from "../core/router.js";
import { deviceReadiness, phoneDisplayLabel, type GlassDevice } from "../services/devices.js";
import { createLiveView, type LiveView } from "../ui/liveView.js";
import { el, setChildren } from "../ui/dom.js";
import { icon } from "../ui/icons.js";
import { createCloudPhonesView } from "./cloudPhonesView.js";
import type { GlassPage, PhonePreviewHandoff } from "./page.js";

export function fleetOrder(device: GlassDevice): number {
  if (deviceReadiness(device).ready && device.sessionReady && device.usb !== "USB_UNAUTHORIZED") return 0;
  if (device.state !== "DISCONNECTED") return 1;
  return 2;
}

type Tile = { link: HTMLAnchorElement; screen: HTMLElement; title: HTMLElement; qualifier: HTMLElement; hint: HTMLElement; device: GlassDevice; view?: LiveView; visible: boolean };

export function createDeviceFleetPage(initial: GlassContext, cloud = false, returned?: PhonePreviewHandoff): GlassPage {
  let ctx = initial;
  let returning = returned;
  const element = el("div", "page fleet-gallery-page");
  const heading = el("h1", "page-title fleet-gallery-title", cloud ? "Cloud phones" : "Devices");
  const grid = el("div", "fleet-gallery");
  grid.setAttribute("aria-label", cloud ? "Connected cloud phone screens" : "Phone screens");
  const empty = el("div", "fleet-gallery-empty");
  const emptyText = el("p", "muted");
  const manage = el("a", "btn btn-secondary", "Find phones");
  manage.href = routeHref({ name: "devices", manage: true });
  empty.append(emptyText, manage);
  const previewsHeading = cloud ? el("h2", "section-title v6-cloud-preview-title", "Live previews") : null;
  if (previewsHeading) previewsHeading.hidden = true;
  element.append(heading);
  const cloudView = cloud ? createCloudPhonesView(ctx.client, { onChange: () => void ctx.refreshDevices(), later: (fn, ms) => { const id = setTimeout(fn, ms); (id as unknown as {unref?: () => void}).unref?.(); return () => clearTimeout(id); } }) : null;
  if (cloudView) {
    const section = el("div", "fleet-cloud-management v6-cloud-management");
    section.append(cloudView.element);
    element.append(section);
  }
  if (previewsHeading) element.append(previewsHeading);
  element.append(grid, empty);

  const tiles = new Map<string, Tile>();
  const byElement = new Map<Element, Tile>();
  function sync(tile: Tile): void {
    const { device } = tile;
    const visible = tile.visible && !document.hidden;
    const allowed = device.paired && device.sessionReady && deviceReadiness(device).ready && device.usb !== "USB_UNAUTHORIZED";
    const live = visible && allowed;
    if (!live && tile.view) {
      tile.view.destroy();
      tile.view = undefined;
    }
    if (!tile.view && live) {
      tile.view = createLiveView({
        client: ctx.client,
        deviceId: device.id,
        origin: globalThis.location?.origin ?? "http://127.0.0.1:8765",
        initialProfile: "thumbnail",
        compact: true,
        onGesture: () => undefined,
        onState: (state) => { tile.link.title = phoneDisplayLabel(tile.device,ctx.devices) + (state === "LIVE" ? " · Live preview" : " · Preview " + state.toLowerCase().replaceAll("_", " ")); },
      });
      setChildren(tile.screen, tile.view.element);
    } else if (!tile.view) {
      const status = !device.paired ? "Not paired"
        : device.state === "DISCONNECTED" ? "Offline"
        : !device.sessionReady ? "Reconnecting…"
        : !allowed ? "Preview unavailable"
        : "";
      tile.hint.textContent = status;
      const label = phoneDisplayLabel(device,ctx.devices);
      tile.link.title = status ? label + " · " + status : label;
      if (tile.hint.parentNode !== tile.screen) setChildren(tile.screen, tile.hint);
    }
  }

  const observer = typeof IntersectionObserver === "undefined" ? null : new IntersectionObserver((entries) => {
    for (const entry of entries) {
      const tile = byElement.get(entry.target);
      if (tile) { tile.visible = entry.isIntersecting; sync(tile); }
    }
  }, { rootMargin: "140px" });
  const visibility = () => { for (const tile of tiles.values()) sync(tile); };
  document.addEventListener("visibilitychange", visibility);
  function render(): void {
    const devices = ctx.devicesError ? [] : ctx.devices.filter((d) => (d.transport.toUpperCase() === "CLOUD") === cloud).sort((a,b) => fleetOrder(a) - fleetOrder(b));
    const ids = new Set(devices.map((d) => d.id));
    for (const [id, tile] of tiles) {
      if (!ids.has(id)) {
        observer?.unobserve(tile.link);
        tile.view?.destroy();
        tile.link.remove();
        tiles.delete(id);
        byElement.delete(tile.link);
      }
    }
    for (const [index, device] of devices.entries()) {
      let tile = tiles.get(device.id);
      if (!tile) {
        const link = el("a", "fleet-phone-tile");
        link.href = routeHref({ name: "phone", deviceId: device.id });
        const screen = el("div", "fleet-phone-screen");
        screen.setAttribute("aria-hidden", "true");
        const title = el("span", "fleet-phone-name");
        const qualifier = el("span", "fleet-phone-qualifier");
        const label = el("div", "fleet-phone-text");
        label.append(title, qualifier);
        const hint = el("div", "fleet-phone-hint");
        const caption = el("div", "fleet-phone-caption");
        caption.append(label, icon("chevron"));
        link.append(screen, caption);
        tile = { link, screen, title, qualifier, hint, device, visible: !observer };
        tiles.set(device.id, tile);
        byElement.set(link, tile);
        grid.append(link);
        observer?.observe(link);
      }
      const at = grid.children[index];
      if (at && at !== tile.link) {
        const movable = grid as HTMLElement & { moveBefore?: (node: Element, before: Element | null) => void };
        if (typeof movable.moveBefore === "function") movable.moveBefore(tile.link, at);
        else grid.insertBefore(tile.link, at);
      }
      tile.device = device;
      if (tile.title.textContent !== device.name) tile.title.textContent = device.name;
      const available = deviceReadiness(device).ready && device.sessionReady && device.usb !== "USB_UNAUTHORIZED";
      const exact = phoneDisplayLabel(device,ctx.devices);
      const qualifier = exact === device.name ? "" : exact.slice(device.name.length + 3);
      if (tile.qualifier.textContent !== qualifier) tile.qualifier.textContent = qualifier;
      tile.qualifier.hidden = !qualifier;
      tile.qualifier.title = qualifier;
      tile.link.setAttribute("aria-label", `Open ${exact}, ${available ? "Preview available" : "Preview unavailable"}`);
      if (returning?.deviceId === device.id && available && !document.hidden) {
        const view = returning.view; returning = undefined;
        tile.visible = true;
        tile.view = view;
        view.setInteractive(false);
        view.setPresentation({compact:true,onGesture:()=>undefined,onState:state=>{tile!.link.title = `${phoneDisplayLabel(device,ctx.devices)} · ${state === "LIVE" ? "Live preview" : "Preview reconnecting"}`;}});
        setChildren(tile.screen,view.element);
      }
      sync(tile);
    }
    grid.hidden = devices.length === 0;
    if (previewsHeading) previewsHeading.hidden = devices.length === 0;
    empty.hidden = devices.length !== 0 || (cloud && !ctx.devicesError);
    emptyText.textContent = ctx.devicesError ? "Couldn't load phones." : "No phones found.";
    manage.hidden = cloud;
  }
  render();
  returning?.view.destroy(); returning = undefined;
  return {
    element,
    update(next) { ctx = next; render(); },
    takePhonePreview(deviceId) {
      const tile = tiles.get(deviceId);
      if (!tile?.view || tile.view.state() !== "LIVE" || !tile.visible || document.hidden) return null;
      const view = tile.view;
      const from = view.element.getBoundingClientRect();
      if (from.width <= 0 || from.height <= 0) return null;
      observer?.unobserve(tile.link);
      byElement.delete(tile.link);
      tile.view = undefined; // transferred; normal gallery teardown still closes every other stream.
      return { deviceId, view, from };
    },
    destroy() {
    observer?.disconnect();
    document.removeEventListener("visibilitychange", visibility);
    for (const tile of tiles.values()) tile.view?.destroy();
    cloudView?.destroy();
    tiles.clear(); byElement.clear();
  } };
}
