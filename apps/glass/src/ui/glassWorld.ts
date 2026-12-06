/**
 * Glass World: the phone's glass language on the PC homes (cobalt canvas, smoked content glass, quiet rims).
 * Small building blocks shared by Glass Home and the Command Center home; the look lives in styles/glass-world.css.
 */
import type { GlassDevice } from "../services/devices.js";
import { deviceReadiness } from "../services/devices.js";
import { el } from "./dom.js";
import { icon, type IconName } from "./icons.js";

export type PipTone = "done" | "waiting" | "problem" | "idle" | "live";

/** A small status dot with its words next to it: the phone's status language, never colour alone. */
export function statusPip(label: string, tone: PipTone, className = ""): HTMLSpanElement {
  const node = el("span", `gw-status gw-status-${tone}${className ? ` ${className}` : ""}`);
  node.append(el("span", "gw-pip"), el("span", "gw-status-label", label));
  return node;
}

/** A smoked glass panel with a heading row (title, optional count and one link) and a body. */
export function glassPanel(className: string, title: string, options: { count?: number | null; link?: { label: string; href: string } } = {}) {
  const panel = el("section", `gw-panel ${className}`);
  const head = el("header", "gw-panel-head");
  const heading = el("h2", "gw-panel-title", title);
  head.append(heading);
  if (options.count != null) head.append(el("span", "gw-count", String(options.count)));
  if (options.link) {
    const a = el("a", "gw-panel-link", options.link.label);
    a.href = options.link.href;
    head.append(a);
  }
  const body = el("div", "gw-panel-body");
  panel.append(head, body);
  panel.setAttribute("aria-label", title);
  return { panel, head, heading, body };
}

/** A round glass icon with a label under it (the phone's four round actions). */
export function roundAction(tag: "a" | "button", label: string, glyph: IconName, className = ""): HTMLAnchorElement | HTMLButtonElement {
  const node = el(tag, `gw-round${className ? ` ${className}` : ""}`);
  if (tag === "button") (node as HTMLButtonElement).type = "button";
  const bubble = el("span", "gw-round-icon");
  bubble.append(icon(glyph));
  node.append(bubble, el("span", "gw-round-label", label));
  return node;
}

/** "Good morning" … "Good night", from the owner's own clock. */
export function greeting(now: Date): string {
  const h = now.getHours();
  if (h < 5) return "Good night";
  if (h < 12) return "Good morning";
  if (h < 18) return "Good afternoon";
  return "Good evening";
}

/** One phone's connection in two or three words, with the tone of its dot. Never claims more than the gateway said. */
export function phoneState(device: GlassDevice): { label: string; tone: PipTone; ready: boolean } {
  const r = deviceReadiness(device);
  if (r.ready) return { label: "Ready", tone: "done", ready: true };
  switch (r.reason) {
    case "disconnected":
      return { label: device.state === "UNAUTHORIZED" ? "Confirm on phone" : "Offline", tone: "problem", ready: false };
    case "unpaired":
      return { label: "Not connected to Glass", tone: "waiting", ready: false };
    case "needs-update":
      return { label: "Update Cyclone", tone: "waiting", ready: false };
    default:
      return { label: "Reconnecting", tone: "waiting", ready: false };
  }
}

/** USB, Wi-Fi or Virtual, from the gateway's transport field. */
export function transportLabel(device: GlassDevice): string {
  const t = (device.transport || "").toUpperCase();
  if (t === "USB") return "USB";
  if (t === "LAN" || t === "WIFI" || t === "WI-FI") return "Wi-Fi";
  if (t === "VIRTUAL") return "Virtual";
  return device.connectionLabel || "";
}

/** "5.0.0-alpha.157.dev1" reads as "Cyclone 5.0.0-alpha.157"; nothing when the phone did not say. */
export function versionLabel(device: GlassDevice): string {
  return device.mobileVersion ? `Cyclone ${device.mobileVersion.replace(/\.dev\d+$/, "")}` : "";
}
