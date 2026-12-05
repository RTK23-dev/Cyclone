import type { GlassContext } from "../app.js";
import { routeHref, type Route } from "../core/router.js";
import { deviceReadiness } from "../services/devices.js";
import { listRuns, statusLabel, statusTone } from "../services/runs.js";
import { chip } from "../ui/components.js";
import { el, setChildren } from "../ui/dom.js";
import { relativeTime } from "../ui/format.js";
import type { GlassPage } from "./page.js";
import { createRunPage } from "./runPage.js";

/** A read-only sibling list for the existing run inspector. Never reruns a task. */
export function createRunWorkbench(ctx: GlassContext, route: Extract<Route, { name: "run" }>): GlassPage {
  const page = createRunPage(ctx, route);
  const device = ctx.device;
  if (!device || ctx.devicesError || (route.deviceId && route.deviceId !== device.id) || !deviceReadiness(device).ready) return page;
  const element = el("div", "run-workbench");
  const index = el("details", "run-workbench-index");
  const summary = el("summary", "run-workbench-toggle", "Recent runs");
  const nav = el("nav", "run-workbench-list");
  nav.setAttribute("aria-label", "Recent runs");
  const waiting = el("p", "muted", "Loading recent runs…");
  waiting.setAttribute("role", "status");
  nav.append(waiting);
  index.open = false;
  index.append(summary, nav);
  element.append(page.element, index);
  const controller = new AbortController();
  void listRuns(ctx.client, device.id, "all", 24, controller.signal).then((runs) => {
    if (controller.signal.aborted) return;
    if (!runs.length) {
      setChildren(nav, el("p", "muted", "No recent runs."));
      return;
    }
    const items = runs.map((run) => {
      const row = el("a", "run-workbench-row");
      row.href = routeHref({ name: "run", runId: run.runId, deviceId: device.id });
      if (run.runId === route.runId) row.setAttribute("aria-current", "page");
      const meta = el("span", "run-workbench-meta");
      meta.append(chip(statusLabel(run.status), statusTone(run.status)), el("time", undefined, relativeTime(run.startedAt)));
      row.append(el("strong", undefined, run.goal || "Untitled run"), meta);
      return row;
    });
    setChildren(nav, ...items);
  }).catch(() => {
    if (!controller.signal.aborted) setChildren(nav, el("p", "muted", "Recent runs are unavailable. The open run is separate."));
  });
  return { element, destroy() { controller.abort(); page.destroy(); } };
}
