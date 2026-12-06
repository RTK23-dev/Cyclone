import { el, setChildren } from "./dom.js";
import { icon } from "./icons.js";

let nextComposerId = 0;

/** Presentation only: callers own the existing input and its send/stop action. */
export function createGlassComposer(input: HTMLTextAreaElement, action: HTMLButtonElement, toolsLabel: string) {
  const element = el("div", "cyclone-compose");
  const capsule = el("div", "cyclone-compose-capsule");
  const toggle = el("button", "cyclone-compose-toggle");
  toggle.type = "button";
  toggle.setAttribute("aria-label", toolsLabel);
  toggle.title = toolsLabel;
  toggle.append(icon("plus"));
  const tray = el("div", "cyclone-compose-tray");
  tray.id = `cyclone-compose-tools-${++nextComposerId}`;
  tray.setAttribute("role", "group");
  tray.setAttribute("aria-label", toolsLabel);
  tray.tabIndex = -1;
  toggle.setAttribute("aria-controls", tray.id);
  let open = false;

  function setOpen(value: boolean, moveFocus = false): void {
    open = value;
    if (!value && moveFocus) toggle.focus?.({ preventScroll: true });
    element.classList.toggle("cyclone-compose-open", value);
    toggle.setAttribute("aria-expanded", String(value));
    tray.setAttribute("aria-hidden", String(!value));
    tray.inert = !value;
    if (value && moveFocus) {
      const first = tray.querySelector<HTMLElement>("button:not([disabled]), select:not([disabled]), a[href]");
      (first ?? tray).focus?.({ preventScroll: true });
    }
  }

  tray.addEventListener("focusin", (event: FocusEvent) => {
    const target = event.target as HTMLElement | null;
    if (!open || !target || target === tray) return;
    const item = target.getBoundingClientRect();
    const pane = tray.getBoundingClientRect();
    const top = pane.top + tray.clientTop;
    const bottom = top + tray.clientHeight;
    // Keep focus inside the scrollable tray without moving the composer or the page.
    if (item.top < top) tray.scrollTop += item.top - top;
    else if (item.bottom > bottom) tray.scrollTop += item.bottom - bottom;
  });
  toggle.addEventListener("click", () => setOpen(!open, true));
  element.addEventListener("keydown", (event: KeyboardEvent) => {
    if (event.key !== "Escape" || !open) return;
    event.preventDefault?.();
    event.stopPropagation?.();
    setOpen(false, true);
  });
  action.classList.add("cyclone-compose-action");
  capsule.append(toggle, input, action);
  element.append(capsule, tray);
  setOpen(false);
  return {
    element,
    setOpen,
    setTools: (...nodes: HTMLElement[]) => setChildren(tray, ...nodes),

  };
}

export function composerGlyphLabel(button: HTMLButtonElement, label: string, glyph: "send" | "stop"): void {
  button.setAttribute("aria-label", label);
  button.title = label;
  setChildren(button, icon(glyph), el("span", "cyclone-compose-action-label", label));
}
