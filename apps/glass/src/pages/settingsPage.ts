/** Settings: connection facts. Connecting and disconnecting phones lives in Devices. */
import type { GlassContext } from "../app.js";
import { deviceReadiness } from "../services/devices.js";
import { el, setChildren } from "../ui/dom.js";
import { actionButton, card, chip, keyValue, pageHeader } from "../ui/components.js";
import type { GlassPage } from "./page.js";

export function createSettingsPage(ctx: GlassContext): GlassPage {
  const element = el("div", "page page-settings");
  let current = ctx;
  let refreshing = false;
  const refresh = actionButton("Refresh", { icon: "refresh" });
  refresh.addEventListener("click", async () => {
    if (refreshing) return;
    refreshing = true;
    const label = refresh.querySelector(".btn-label");
    if (label) label.textContent = "Refreshing…";
    refresh.setAttribute("aria-busy", "true");
    try {
      await current.refreshDevices();
    } finally {
      refreshing = false;
      if (label) label.textContent = "Refresh";
      refresh.removeAttribute("aria-busy");
    }
  });
  element.append(pageHeader("Settings", undefined, [refresh]));

  const connection = card("settings-connection");
  const connectionValues = el("div", "settings-connection-values");
  connectionValues.setAttribute("role", "status");
  connectionValues.setAttribute("aria-label", "PC gateway");
  connection.append(el("h2", "card-title", "This PC"), connectionValues);

  const tech = el("details", "v3-settings-technical");
  const techValues = el("div", "settings-diagnostics-values");
  tech.append(el("summary", "v3-disclosure-label", "Build and diagnostics"), techValues);

  const phones = card();
  const phoneFacts = el("div", "settings-phone-facts");
  const open = actionButton("Open Devices", { icon: "plug" });
  open.addEventListener("click", () => current.navigate({ name: "devices" }));
  phones.append(el("h2", "card-title", "Phones"), phoneFacts, open);

  let lastRead = "";
  function renderConnection(): void {
    const assessed = current.devices.map((device) => ({ device, readiness: deviceReadiness(device) }));
    const signature = JSON.stringify([current.devicesError?.code, current.version, current.client.baseUrl,
      assessed.map(({ device, readiness }) => [device.id, device.name, device.model, device.connectionLabel, device.mobileVersion, device.state, device.sessionReady, readiness.ready, readiness.ready ? "" : readiness.reason])]);
    if (signature === lastRead) return;
    lastRead = signature;
    setChildren(connectionValues, current.devicesError
      ? chip(current.devicesError.code === "SESSION_EXPIRED" ? "Session ended" : "Gateway not answering", "danger")
      : chip("Gateway connected", "success"));
    setChildren(techValues, keyValue([
      ["Glass", current.version],
      ["Served from", current.client.baseUrl || "this PC (127.0.0.1)"],
      ...current.devices.map((device): [string, string] => [device.name, device.mobileVersion ? `Cyclone ${device.mobileVersion}` : "Version unknown"]),
    ]));
    if (!assessed.length) {
      setChildren(phoneFacts, el("p", "muted", current.devicesError ? "Unavailable while the gateway is not answering." : "No phone connected."));
      return;
    }
    const list = el("ul", "device-list");
    for (const { device, readiness } of assessed) {
      const row = el("li", "device-row");
      const names = el("div", "device-names");
      names.append(el("span", "device-name", device.name), el("span", "muted", device.connectionLabel || device.model));
      row.append(
        names,
        chip(readiness.ready ? (device.sessionReady ? "Ready" : "Paired · session unconfirmed")
          : device.state === "UNAUTHORIZED" ? "Confirm on the phone"
          : ({ disconnected: "Phone offline", "needs-update": "Update required", connecting: "Reconnecting",
               unpaired: "Not connected", "version-unknown": "Waiting for Cyclone" } as const)[readiness.reason],
          readiness.ready && device.sessionReady ? "success" : "warning"),
      );
      list.append(row);
    }
    setChildren(phoneFacts, list);
  }
  renderConnection();

  const safety = card("safety-card");
  safety.append(el("h2", "card-title", "Safety"));
  safety.append(
    keyValue([
      ["Pay, buy, subscribe", "Never pressed while mapping. In an Ask the phone asks you first."],
      ["Send, post, delete", "Never pressed while mapping. In an Ask the phone asks you first."],
      ["Passwords and codes", "Stay in the phone's Vault. Glass sees only whether a slot is set."],
    ]),
  );
  const guarded = actionButton("See what Cyclone never presses", { icon: "shield" });
  guarded.addEventListener("click", () => current.navigate({ name: "knowledge" }));
  safety.append(guarded);

  const keys = el("details", "keys-card v4-settings-disclosure");
  keys.append(el("summary", "v3-disclosure-label", "Keyboard shortcuts"));
  keys.append(
    keyValue([
      ["g then h / d / a / r", "Home, Devices, Apps, Runs"],
      ["g then k / p / s", "Knowledge, Phone, Settings"],
      ["/", "Search on this page"],
    ]),
  );

  const groups = el("div", "preferences-groups");
  const group = (title: string, ...cards: HTMLElement[]) => {
    const section = el("section", "preferences-group");
    section.setAttribute("aria-label", title);
    section.append(el("h2", "workbench-section-title", title), ...cards);
    return section;
  };
  groups.append(group("Connections", connection, phones, tech), group("Safety and controls", safety, keys));
  element.append(groups);
  return { element, update(next) { current = next; renderConnection(); }, destroy() {} };
}
