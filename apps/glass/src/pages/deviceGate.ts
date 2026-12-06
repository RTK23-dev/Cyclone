/** Honest states shared by every phone-backed page: no gateway, no phone, not paired, old Cyclone. */
import type { GlassContext } from "../app.js";
import { deviceReadiness } from "../services/devices.js";
import { actionButton, emptyState } from "../ui/components.js";

export function deviceGate(ctx: GlassContext): HTMLElement | null {
  if (ctx.devicesError) {
    if (ctx.devicesError.sessionExpired) {
      return emptyState({
        icon: "plug",
        tone: "warning",
        title: "This Glass session has ended",
        body: "Cyclone One restarted or the session expired. Open Glass again from Cyclone One → Settings → Open Cyclone Glass.",
      });
    }
    const retry = actionButton("Try again", { icon: "refresh" });
    retry.addEventListener("click", () => void ctx.refreshDevices());
    return emptyState({
      icon: "plug",
      tone: "danger",
      title: "Cyclone's gateway is not answering",
      body: "Open Cyclone One on this PC, then try again.",
      action: retry,
    });
  }
  const device = ctx.device;
  if (!device) {
    const retry = actionButton("Find phones", { icon: "plug", variant: "primary" });
    retry.addEventListener("click", () => ctx.navigate({ name: "devices", manage: true }));
    return emptyState({
      icon: "phone",
      title: "No phone connected",
      body: "Look for your phone and open the connection steps.",
      action: retry,
    });
  }
  const readiness = deviceReadiness(device);
  if (readiness.ready) return null;
  const toDevices = actionButton(readiness.reason === "unpaired" ? "Connect this phone" : "Manage this phone", { icon: "plug", variant: "primary" });
  toDevices.addEventListener("click", () => ctx.navigate({ name: "devices", manage: true, deviceId: device.id }));
  return emptyState({
    icon: "alert",
    tone: readiness.reason === "disconnected" ? "danger" : "warning",
    title:
      readiness.reason === "needs-update"
        ? "Update Cyclone on the phone"
        : readiness.reason === "unpaired"
          ? `${device.name} is not connected to Glass yet`
          : device.state === "UNAUTHORIZED" ? `Confirm the connection on ${device.name}`
            : device.state === "DISCONNECTED" ? `${device.name} is offline` : `${device.name} is not ready`,
    body: readiness.message,
    action: readiness.reason === "needs-update" ? undefined : toDevices,
  });
}
