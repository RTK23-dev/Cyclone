import { routeHref, sectionOf, type Mode, type Route } from "../core/router.js";
import { el, setChildren } from "./dom.js";
import { icon, type IconName } from "./icons.js";

const NAMES: Record<Exclude<ReturnType<typeof sectionOf>, "command">, string> = {
  home: "Overview", devices: "Devices", phone: "Phone", apps: "Apps", runs: "Runs",
  knowledge: "Knowledge", lab: "Lab", market: "Marketplace", remote: "Remote MCP",
  attach: "ChatGPT Attach", settings: "Settings",
};

function titleCase(value: string): string {
  return value.split("-").map((word) => word.charAt(0).toUpperCase() + word.slice(1)).join(" ");
}

export function desktopPath(route: Route): { parent: { label: string; route: Route } | null; label: string } {
  if (route.name === "cloudPhones") return { parent: { label: "Devices", route: { name: "devices" } }, label: "Cloud phones" };
  if (route.name === "phone") return { parent: route.deviceId ? {label: "Devices", route: {name: "devices"}} : null, label: "Phone" };
  if (route.name === "app") return { parent: { label: "Apps", route: { name: "apps" } }, label: titleCase(route.tab) };
  if (route.name === "run") return { parent: { label: "Runs", route: { name: "runs" } }, label: "Run details" };
  if (route.name === "command") {
    return route.tab === "home"
      ? { parent: null, label: "Overview" }
      : { parent: { label: "Workspace", route: { name: "command", tab: "home" } }, label: route.tab === "page" ? "Page" : route.tab === "ai" ? "AI settings" : titleCase(route.tab) };
  }
  const section = sectionOf(route);
  return { parent: null, label: section === "command" ? "Workspace" : NAMES[section] };
}

interface Actions {
  mode: (mode: Mode) => void;
  toggleSidebar: () => void;
  search: () => void;
  ask: () => void;
}

export function createWorkbench(picker: HTMLElement, actions: Actions) {
  const toolbar = el("header", "workbench-toolbar");
  picker.classList.add("workbench-picker");
  const leading = el("div", "workbench-leading");
  const trailing = el("div", "workbench-trailing");
  const path = el("nav", "workbench-path");
  path.setAttribute("aria-label", "Current location");
  const toggle = tool("sidebar", "Toggle sidebar", actions.toggleSidebar);
  toggle.setAttribute("aria-controls", "cyclone-navigation");
  const area = el("div", "workbench-areas");
  area.setAttribute("role", "group");
  area.setAttribute("aria-label", "Cyclone work areas");
  const glass = tool("layers", "Monitor", () => actions.mode("glass"));
  const command = tool("folders", "Workspace", () => actions.mode("command"));
  area.append(glass, command);
  const search = tool("search", "Find", actions.search);
  const ask = tool("chat", "Cyber", actions.ask);
  ask.classList.add("workbench-tool-ask");
  ask.setAttribute("aria-expanded", "false");
  ask.setAttribute("aria-controls", "cyclone-cyber-panel");
  ask.classList.add("workbench-ask");
  picker.classList.add("workbench-device");
  leading.append(toggle, area);
  trailing.append(picker, search, ask);
  toolbar.append(leading, path, trailing);
  return {
    toolbar,
    setAskOpen(open: boolean, returnFocus: boolean) {
      ask.setAttribute("aria-expanded", String(open));
      if (returnFocus) ask.focus?.();
    },
    setSidebarVisible(visible: boolean) {
      toggle.setAttribute("aria-expanded", String(visible));
    },
    setRoute(route: Route, mode: Mode, parentOverride?: Route) {
      glass.setAttribute("aria-pressed", String(mode === "glass"));
      command.setAttribute("aria-pressed", String(mode === "command"));
      const crumb = desktopPath(route);
      const current = el("span", "workbench-current", crumb.label);
      current.setAttribute("aria-current", "page");
      if (crumb.parent) {
        const link = el("a", "workbench-parent", parentOverride?.name === "cloudPhones" ? "Cloud phones" : crumb.parent.label);
        link.href = routeHref(parentOverride ?? crumb.parent.route);
        setChildren(path, link, icon("chevron"), current);
      } else {
        setChildren(path, current);
      }
    },
  };
}

function tool(glyph: IconName, label: string, action: () => void): HTMLButtonElement {
  const button = el("button", "workbench-tool");
  button.type = "button";
  button.title = label;
  button.setAttribute("aria-label", label);
  button.append(icon(glyph), el("span", "workbench-tool-label", label));
  button.addEventListener("click", action);
  return button;
}
