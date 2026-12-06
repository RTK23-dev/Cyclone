import "./styles/tokens.css";
import "./styles/base.css";
import "./styles/components.css";
import "./styles/shell.css";
import "./styles/apps.css";
import "./styles/board.css";
import "./styles/phone.css";
import "./styles/runs.css";
import "./styles/devices.css";
import "./styles/knowledge.css";
import "./styles/cyber.css";
import "./styles/lab.css";
import "./styles/market.css";
import "./styles/home.css";
import "./styles/pc.css";
import "./styles/command.css";
import "./styles/pc-accounts.css";
import "./styles/workspace.css";
import "./styles/tables.css";
import "./styles/ai.css";
import "./styles/ports.css";
import "./styles/fleet.css";
import "./styles/companion.css";
import "./styles/workbench.css";
import "./styles/calm.css";
import "./styles/phone-workbench.css";
import "./styles/run-outcomes.css";
import "./styles/v3-web.css";
import "./styles/v4-web.css";
import "./styles/device-fleet.css";
import "./styles/v6-accounts.css";
import "./styles/v6-runs.css";
import "./styles/v6-home.css";
import "./styles/v6-cloud.css";
import "./styles/v6-shell.css";
import "./styles/v6-controls.css";
import "./styles/queuePreview.css";
import "./styles/taskQueue.css";
import "./styles/workspaceResults.css";
import "./styles/v6-integrations.css";
import "./styles/glass-world.css";
import { GlassApp } from "./app.js";
import { establishSession, forgetSession } from "./core/session.js";
import type { SocketLike } from "./services/aiStream.js";
import { GatewayClient } from "./services/gateway.js";
import { routeHref } from "./core/router.js";
import { shortcutFor, type ShortcutState } from "./core/shortcuts.js";
import { el, setChildren } from "./ui/dom.js";
import { emptyState } from "./ui/components.js";

const root = document.getElementById("app") as HTMLElement;
const tabStorage = safe(() => window.sessionStorage);

async function boot(): Promise<void> {
  const session = await establishSession({
    hash: location.hash,
    storage: tabStorage,
    fetch: (input, init) => fetch(input, init),
    replaceHash: (hash) => history.replaceState(null, "", `${location.pathname}${location.search}${hash}`),
  });
  if (session.state !== "ready") {
    root.className = "glass-launch";
    const code = el("code", "launch-command", "cyclone");
    const body =
      session.reason === "code-rejected"
        ? "Open Glass again from the Cyclone launcher."
        : session.reason === "gateway-unreachable"
          ? "Check Cyclone is running, then open Glass again."
          : "Use the Cyclone launcher on this PC.";
    const title = session.reason === "code-rejected" ? "This launch link no longer works"
      : session.reason === "gateway-unreachable" ? "Couldn’t reach Cyclone on this PC" : "Open Glass from Cyclone";
    const box = emptyState({ icon: "plug", tone: "accent", title, body, action: code });
    setChildren(root, box);
    return;
  }
  const client = new GatewayClient({
    token: session.token,
    onSessionExpired: () => forgetSession(tabStorage),
  });
  const app = new GlassApp({
    root,
    client,
    version: __CYCLONE_GLASS_VERSION__,
    location,
    storage: tabStorage,
    setHash: (hash) => {
      location.hash = hash;
    },
    replaceHash: (hash) => window.history.replaceState(window.history.state, "", hash),
    onHashChange: (listener) => {
      window.addEventListener("hashchange", listener);
      return () => window.removeEventListener("hashchange", listener);
    },
    setInterval: (fn, ms) => window.setInterval(fn, ms),
    clearInterval: (handle) => window.clearInterval(handle as number),
    cyberSocket: typeof WebSocket === "undefined" ? undefined : (url, protocols) => new WebSocket(url, protocols) as unknown as SocketLike,
    liveSocket: typeof WebSocket === "undefined" ? undefined : (url, protocols) => new WebSocket(url, protocols) as unknown as SocketLike,
  });
  await app.start();
  const keys: ShortcutState = { pendingG: null };
  window.addEventListener("keydown", (event) => {
    const action = shortcutFor(event, keys, Date.now());
    if (!action) return;
    event.preventDefault();
    if (action.kind === "go") location.hash = routeHref(action.route);
    else (document.querySelector(".glass-main .search-input") as HTMLInputElement | null)?.focus();
  });
}

function safe<T>(fn: () => T): T | null {
  try {
    return fn();
  } catch {
    return null;
  }
}

void boot();
