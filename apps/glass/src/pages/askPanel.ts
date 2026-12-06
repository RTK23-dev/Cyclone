/**
 * Ask from Glass: the developer types the sentence, the phone's own engine runs it (`ask.start`), and Glass mirrors
 * the phone's presentation snapshot (`ask.status`). Glass never plans, rewrites or retries the goal.
 */
import { composerGlyphLabel, createGlassComposer } from "../ui/glassComposer.js";
import type { AskStatusView, AtlasClient, OneMindView } from "../services/atlasClient.js";
import { ASK_MAX_GOAL } from "../services/atlasClient.js";
import { el, link, setChildren } from "../ui/dom.js";
import { actionButton, chip, type Tone } from "../ui/components.js";

export interface AskPanelDeps {
  phone: Pick<AtlasClient, "askStart" | "askStatus">;
  setTimer?: (fn: () => void, ms: number) => unknown;
  clearTimer?: (handle: unknown) => void;
  intervalMs?: number;
  /** Recent distinct sentences, newest first; clicking one fills the box (it never sends by itself). */
  recentGoals?: () => Promise<string[]>;
}

export interface AskPanel {
  element: HTMLElement;
  destroy(): void;
}

const TERMINAL = new Set<AskStatusView["state"]>(["idle", "done", "failed"]);

/** Plan 69: the run's wakes and cost under its milestones, with each wake's reason (no screen text). */
function oneMindLine(view: OneMindView): HTMLElement {
  const box = el("div", "ask-onemind");
  const who = view.difficulty === "mind" ? "OneMind" : view.difficulty === "flash" ? "Flash" : "Instant";
  const cost = view.costUsd < 0.01 ? "<$0.01" : `$${view.costUsd.toFixed(2)}`;
  const parts = [who, `${view.wakes} ${view.wakes === 1 ? "wake" : "wakes"}`, cost];
  if (view.step) parts.push(view.step);
  box.append(el("p", "ask-onemind-line muted", parts.join(" · ")));
  if (view.wakeLines.length) {
    const list = el("ul", "ask-onemind-wakes");
    for (const line of view.wakeLines) list.append(el("li", "muted", line));
    box.append(list);
  }
  return box;
}

const STATE_CHIP: Record<AskStatusView["state"], [string, Tone]> = {
  idle: ["Idle", "neutral"],
  working: ["Working", "accent"],
  "action-needed": ["Needs you", "warning"],
  "needs-secret": ["Waiting for a password on the phone", "warning"],
  done: ["Done", "success"],
  failed: ["Failed", "danger"],
};

export function askErrorCopy(code: string, message: string): string {
  switch (code) {
    case "ASK_BUSY":
      return "The phone is already running a task. Wait for it or stop it on the phone.";
    case "HUMAN_HAS_CONTROL":
      return "You have control of the phone. Give it back to Cyclone, then ask.";
    case "OVERLAY_UNAVAILABLE":
      return "Turn on Cyclone's accessibility service on the phone.";
    case "SECRET_PAYLOAD_REJECTED":
    case "INVALID_REQUEST":
      return "Keep passwords out of the goal. Cyclone asks for them on the phone.";
    default:
      return message || `Ask couldn't start (${code}).`;
  }
}

export function createAskPanel(deps: AskPanelDeps): AskPanel {
  const setTimer = deps.setTimer ?? ((fn: () => void, ms: number) => setTimeout(fn, ms));
  const clearTimer = deps.clearTimer ?? ((handle: unknown) => clearTimeout(handle as ReturnType<typeof setTimeout>));
  const intervalMs = deps.intervalMs ?? 1_500;

  const element = el("section", "card ask-panel");
  const heading = el("h2", "card-title", "Ask Cyclone");
  element.append(heading);
  const form = el("form", "ask-form");
  const input = el("textarea", "ask-input");
  input.placeholder = "What should the phone do?";
  input.setAttribute("aria-label", "Goal for Cyclone");
  input.maxLength = ASK_MAX_GOAL;
  input.rows = 1;
  const send = actionButton("Send to phone", { icon: "send", variant: "primary" });
  send.type = "submit";
  composerGlyphLabel(send, "Send to phone", "send");
  const compose = createGlassComposer(input, send, "Recent requests");
  const note = el("p", "ask-note");
  note.setAttribute("role", "status");
  form.append(compose.element, note);
  const recent = el("div", "ask-recent");
  const recentTitle = el("p", "cyclone-compose-heading", "Recent requests");
  const nothing = el("p", "cyclone-compose-copy", "No recent requests. Type a request in the bar to get started.");
  compose.setTools(recentTitle, nothing, recent);
  const hud = el("div", "ask-hud");
  const statusContent = el("div", "ask-status-content");
  statusContent.style.display = "contents";
  const runLink = link("Browse runs on this phone", "#/runs", "ask-runs-link");
  element.append(form, hud);
  void deps.recentGoals?.()
    .then((goals) => {
      if (destroyed || !goals.length) return;
      nothing.hidden = true;
      const chips = goals.slice(0, 5).map((goal) => {
        const button = el("button", "ask-recent-goal", goal.length > 60 ? `${goal.slice(0, 57)}…` : goal);
        button.type = "button";
        button.title = goal;
        button.addEventListener("click", () => {
          input.value = goal;
          compose.setOpen(false);
          input.focus?.();
        });
        return button;
      });
      nothing.hidden = true;
      setChildren(recent, ...chips);
    })
    .catch(() => undefined);

  let timer: unknown = null;
  let destroyed = false;
  let busy = false;
  const renderStatus = (status: AskStatusView): void => {
    if (status.state === "idle") {
      setChildren(hud);
      delete hud.dataset.state;
      return;
    }
    if (statusContent.parentNode !== hud) hud.append(statusContent, runLink);
    const [label, tone] = STATE_CHIP[status.state];
    const head = el("div", "ask-hud-head");
    head.append(el("span", "ask-hud-title", status.title || "Cyclone task"), chip(label, tone));
    const steps = el("ol", "ask-steps");
    for (const milestone of status.milestones) {
      const step = el("li", `ask-step step-${milestone.state}`, milestone.label);
      steps.append(step);
    }
    setChildren(
      statusContent,
      head,
      status.app ? el("p", "muted", status.app) : null,
      status.milestones.length ? steps : null,
      status.supportingCopy ? el("p", "ask-copy", status.supportingCopy) : null,
      status.onemind ? oneMindLine(status.onemind) : null,
      status.outcomeCopy ? el("p", "ask-outcome", status.outcomeCopy) : null,
    );
    hud.dataset.state = status.state;
  };

  const schedule = (): void => {
    if (destroyed) return;
    timer = setTimer(() => void poll(), intervalMs);
  };

  const poll = async (): Promise<void> => {
    timer = null;
    try {
      const status = await deps.phone.askStatus();
      if (destroyed) return;
      renderStatus(status);
      if (!TERMINAL.has(status.state)) schedule();
    } catch {
      if (!destroyed) schedule();
    }
  };

  form.addEventListener("submit", (event: Event) => {
    event.preventDefault?.();
    const goal = input.value.trim();
    if (!goal || busy) return;
    busy = true;
    compose.setOpen(false);
    send.disabled = true;
    note.textContent = "";
    void deps.phone
      .askStart(goal)
      .then(() => {
        input.value = "";
        if (timer !== null) clearTimer(timer);
        return poll();
      })
      .catch((error: { code?: string; message?: string }) => {
        note.textContent = askErrorCopy(error?.code ?? "", error?.message ?? "");
      })
      .finally(() => {
        busy = false;
        send.disabled = false;
      });
  });

  void poll(); // follow a run that was started on the phone

  return {
    element,
    destroy() {
      destroyed = true;
      if (timer !== null) clearTimer(timer);
    },
  };
}
