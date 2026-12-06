/**
 * New account → With a PC agent: a conversation with an agent on this PC that opens a real account through the site's
 * own sign-up, in Cyclone's browser window, while the owner stays in control.
 *
 * - **Start:** the sign-up page, whose account it is, the account's email (and whether Cyclone may confirm it from a
 *   connected inbox), any details the owner already wants to give, instructions in their own words, and attachments.
 *   The vault is unlocked once to make and save the new account's password here, encrypted in this tab.
 * - **The conversation:** the agent's words and the owner's messages, Cyclone's notes on what happened, and the cards:
 *   a details card when it needs something, a secrets card (sent to the run only, never saved, never shown to the AI),
 *   and "Your turn" for steps only the owner does (codes, CAPTCHA, selfie or ID, terms, payment) in the browser window.
 * - **Agent and model:** the owner picks who runs it (Claude Code, Codex or Hermes, as the gateway finds them) and on which
 *   of that agent's models, or types another model id. Glass names no model of its own: the list is the gateway's.
 * - **Saved sign-ups:** after a first successful run Cyclone keeps the site's route (pages, what each asks, the stops) and
 *   makes its sign-up table. A new account is a row: Make account prepares its Cyclone account, saves a fresh password in
 *   the vault here, and starts one run along the route. One at a time per table; never in bulk.
 * - **Never here:** the agent's prompts. Glass talks to the gateway; the gateway runs the agent.
 */
import type { GlassContext } from "../app.js";
import { command, type OwnerBasis } from "../services/command.js";
import {
  CHECK_LABEL, OPEN_STATES, STATE_LABEL, STATE_TONE, agentLine, attachmentOf, ballLabel, choiceValue, isAuthFailure, keyOf, modelChoices,
  parseChoice, pcAgentsApi, routeSteps, siteOf,
  type AgentRun, type Attachment, type Detail, type Handoff, type PcAgentsOverview, type Recipe, type RunEvent,
} from "../services/pcAgents.js";
import { cellText, tablesApi, titleProp, type TableRow } from "../services/tables.js";
import { createTableBlock, type TableBlockView } from "../workspace/tableView.js";
import { BASIS_CHOICES } from "../services/signup.js";
import { emptyFields, encryptItem, generatePassword, newItemId, unlock, vaultApi } from "../services/vault.js";
import { actionButton, chip } from "../ui/components.js";
import { el, setChildren } from "../ui/dom.js";
import { relativeTime } from "../ui/format.js";

const POLL_MS = 2_500;
const SUGGESTED = ["First name", "Last name", "Business name", "Phone", "Country", "Website"];

interface Picker { element: HTMLElement; choice(): { agent: string; model: string }; render(): void }

export interface PcAccountFlow { element: HTMLElement; refresh(recheck?: boolean): Promise<void>; select(id: string): void; destroy(): void }

export function createPcAccountFlow(ctx: GlassContext, say: (text: string, tone?: "ok" | "error") => void): PcAccountFlow {
  const element = el("div", "pac");
  const side = el("aside", "pac-side");
  const main = el("section", "pac-main");
  element.append(side, main);
  let data: PcAgentsOverview = { agents: [], runs: [], recipes: [], inboxes: [], browser: { available: false, reason: "" } };
  /** "new", a run's id, or "route:<service>" for a saved sign-up. */
  let selected: string = "new";
  let destroyed = false;
  let loaded = false;
  let timer: ReturnType<typeof setInterval> | null = null;
  const ownerTurn = new Set<string>();

  // ------------------------------------------------------------------ the new-account composer (built once, kept while typing)
  const pickers: Picker[] = [];
  const newView = el("div", "pac-new");
  const newPicker = agentPicker("Agent and model");
  const blockers = el("div", "pac-blockers");
  const site = input("Sign-up page (https://…)", "url");
  const whose = el("select", "cc-input");
  whose.setAttribute("aria-label", "Whose account");
  for (const b of BASIS_CHOICES) whose.append(option(b.id, b.label));
  whose.value = "mine";
  const email = input("The new account's email", "email");
  const inboxList = el("datalist");
  inboxList.id = `pac-inboxes-${Math.random().toString(36).slice(2, 8)}`;
  email.setAttribute("list", inboxList.id);
  const useInbox = el("input");
  useInbox.type = "checkbox";
  useInbox.checked = true;
  useInbox.setAttribute("aria-label", "Let Cyclone confirm the email from this inbox");
  const inboxNote = el("p", "cc-hint");
  const knownNote = el("p", "cc-hint");
  site.addEventListener("input", () => {
    const where = siteOf(site.value);
    const known = where ? data.recipes.find((r) => r.service === where.service) : undefined;
    knownNote.textContent = known ? `Cyclone knows the ${known.service} sign-up from earlier runs: the agent gets its route. For several accounts, use its table under Saved sign-ups.` : "";
  });
  const detailRows = el("div", "pac-details");
  const addDetail = actionButton("Add a detail", { variant: "ghost", icon: "plus" });
  const instructions = el("textarea", "cc-input pac-text");
  instructions.setAttribute("aria-label", "Instructions for the agent");
  instructions.placeholder = "Tell the agent what you want, in your own words. For example: open a Stripe account for my bakery; standard plan, skip optional add-ons.";
  instructions.rows = 4;
  const files = fileInput("Attach files for the agent");
  const fileNames = el("p", "cc-hint");
  const makePassword = el("input");
  makePassword.type = "checkbox";
  makePassword.checked = true;
  makePassword.setAttribute("aria-label", "Make a new password and save it in my vault");
  const passphrase = input("Vault passphrase", "password");
  passphrase.autocomplete = "current-password";
  const start = actionButton("Start", { variant: "primary", icon: "send" });
  start.disabled = true;
  start.addEventListener("click", () => void begin());
  addDetail.addEventListener("click", () => detailRows.append(detailRow("", "")));
  for (const label of SUGGESTED) detailRows.append(detailRow(label, ""));
  email.addEventListener("input", () => renderInboxNote());
  useInbox.addEventListener("change", () => renderInboxNote());
  makePassword.addEventListener("change", () => { passphrase.disabled = !makePassword.checked; });
  files.addEventListener("change", () => { fileNames.textContent = names(files); });
  newView.append(
    el("h2", "card-title", "New account with a PC agent"),
    el("p", "cc-hint", "The agent works in Cyclone's own browser window on the site's official sign-up, for accounts you own or manage. It fills " +
      "forms by naming your details and never sees their values. It asks when it needs something, and stops for steps only you can " +
      "do: codes from an authenticator or SMS, CAPTCHAs, selfie or ID checks, terms and payment."),
    blockers,
    grid(field("Agent and model", newPicker.element), field("Sign-up page", site), field("Whose account", whose), field("Account email", email)),
    knownNote,
    inboxList,
    check(useInbox, "Let Cyclone confirm the email itself (link or code) from this inbox"), inboxNote,
    el("h3", "pac-sub", "Details you already want to give (optional)"),
    el("p", "cc-hint", "Leave a row empty to skip it. The agent asks with a card for anything else the site needs."),
    detailRows, row(addDetail),
    field("Instructions for the agent", instructions),
    field("Attachments (logo, documents, notes)", files), fileNames,
    check(makePassword, "Make a new password and save it in my vault"),
    field("Vault passphrase", passphrase),
    row(start),
  );

  function detailRow(label: string, value: string): HTMLElement {
    const wrap = el("div", "pac-detail");
    const name = input("Detail name", "text");
    name.value = label;
    const val = input(label || "Value", "text");
    val.value = value;
    name.addEventListener("input", () => { val.placeholder = name.value || "Value"; val.setAttribute("aria-label", name.value || "Value"); });
    const remove = actionButton("Remove", { variant: "ghost" });
    remove.addEventListener("click", () => wrap.remove());
    wrap.append(name, val, remove);
    return wrap;
  }

  function details(): Detail[] {
    const out: Detail[] = [];
    for (const r of detailRows.querySelectorAll(".pac-detail")) {
      const [name, val] = (r as HTMLElement).querySelectorAll("input") as unknown as HTMLInputElement[];
      const label = String(name?.value ?? "").trim();
      const value = String(val?.value ?? "").trim();
      if (label && value && keyOf(label)) out.push({ key: keyOf(label), label, kind: /country/i.test(label) ? "choice" : "text", value });
    }
    return out;
  }

  function connectedInbox(): string | null {
    const address = email.value.trim().toLowerCase();
    return data.inboxes.some((i) => i.address === address) ? address : null;
  }

  function renderInboxNote(): void {
    const address = email.value.trim();
    const connected = connectedInbox();
    useInbox.disabled = !connected;
    inboxNote.textContent = !address ? "Cyclone can confirm the email itself when the account uses an inbox you connected (below)."
      : connected ? (useInbox.checked ? "Cyclone opens the confirmation link or fills the code itself. The agent never sees them." : "You'll confirm the email yourself.")
        : "This inbox is not connected, so you'll confirm the email yourself. Connect it below to let Cyclone do it.";
  }

  async function begin(): Promise<void> {
    const where = siteOf(site.value);
    const login = email.value.trim();
    let choice: { agent: string; model: string };
    try {
      choice = newPicker.choice();
    } catch (err) {
      return say((err as Error).message, "error");
    }
    if (!choice.agent) return say("Pick an agent that is ready.", "error");
    if (!where) return say("Give the sign-up page's full address, starting with https://.", "error");
    if (makePassword.checked && !passphrase.value) return say("Type the vault passphrase: the new password is made and saved in your vault.", "error");
    start.disabled = true;
    let secret = "";
    try {
      const attachments: Attachment[] = [];
      for (const f of fileList(files)) attachments.push(await attachmentOf(f));
      const given = details();
      if (login) given.unshift({ key: "email", label: "Email", kind: "email", value: login });
      const account = await command.saveAccount(ctx.client, { service: where.service, handle: login || `New ${where.service} account`,
        ownerBasis: whose.value as OwnerBasis, status: "paused", notes: "Being opened by a PC agent." });
      const body: Record<string, unknown> = { agent: choice.agent, ...(choice.model ? { model: choice.model } : {}), signupUrl: where.url, ownerBasis: whose.value, accountId: account.id,
        context: Object.fromEntries(given.map((d) => [d.key, { label: d.label, kind: d.kind, value: d.value }])),
        title: `Open a ${where.service} account` };
      if (makePassword.checked) {
        const vault = await vaultApi.get(ctx.client);
        if (!vault.exists || !vault.meta) throw new Error("Set up the vault first (Command Center → Vault), or untick “Make a new password”.");
        const vk = await unlock(vault.meta, { passphrase: passphrase.value });
        secret = generatePassword(20);
        const saved = await vaultApi.put(ctx.client, await encryptItem(vk, { id: newItemId(), kind: "login", version: 1 },
          { ...emptyFields(), label: `${where.service}${login ? ` · ${login}` : ""}`, username: login, secret, url: new URL(where.url).origin, accountId: account.id }));
        body.vaultItemId = saved.id;
        body.password = secret;
      }
      const inbox = connectedInbox();
      if (inbox && useInbox.checked) body.mailbox = inbox;
      if (instructions.value.trim()) body.instructions = instructions.value.trim();
      if (attachments.length) body.attachments = attachments;
      const run = await pcAgentsApi.start(ctx.client, body);
      say(`${agentLine(run)} is opening the ${where.service} account. Its browser window opens on this PC.`);
      instructions.value = "";
      files.value = "";
      fileNames.textContent = "";
      for (const r of detailRows.querySelectorAll(".pac-detail")) ((r as HTMLElement).querySelectorAll("input")[1] as HTMLInputElement).value = "";
      selected = run.id;
      await refresh();
    } catch (err) {
      say((err as Error).message || "The run could not start.", "error");
    } finally {
      secret = "";
      passphrase.value = "";
      start.disabled = !ready();
    }
  }

  const ready = () => data.browser.available && data.agents.some((a) => a.available);

  // ------------------------------------------------------------------ the side: runs, agents, inboxes

  function renderSide(): void {
    const create = actionButton("New account", { variant: selected === "new" ? "primary" : "secondary", icon: "userPlus" });
    create.addEventListener("click", () => select("new"));
    const runs = el("ol", "pac-runs");
    for (const r of data.runs.slice(0, 30)) {
      const li = el("li", r.id === selected ? "pac-run active" : "pac-run");
      li.dataset.run = r.id;
      const b = el("button", "pac-run-button");
      b.type = "button";
      b.append(el("strong", undefined, r.service || r.title), chip(STATE_LABEL[r.state], STATE_TONE[r.state]),
        el("span", "muted", r.state === "needs_you" ? r.phase : relativeTime(r.createdAt)));
      b.addEventListener("click", () => select(r.id));
      li.append(b);
      runs.append(li);
    }
    setChildren(side, row(create), savedBox(), data.runs.length ? runs : el("p", "cc-hint", "No PC account runs yet."), inboxesBox());
  }

  /** Saved sign-ups: each site Cyclone has a route for, with its pages and stops. */
  function savedBox(): HTMLElement {
    const box = el("div", "pac-saved");
    box.append(el("h3", "pac-sub", "Saved sign-ups"));
    if (!data.recipes.length) {
      box.append(el("p", "cc-hint", "After a first account is created here, Cyclone keeps that site's sign-up route and makes a table for the next ones."));
      return box;
    }
    const ol = el("ol", "pac-runs");
    for (const r of data.recipes) {
      const li = el("li", selected === `route:${r.service}` ? "pac-run active" : "pac-run");
      const b = el("button", "pac-run-button");
      b.type = "button";
      const owner = r.stops.filter((s) => s.who === "owner").length;
      b.append(el("strong", undefined, r.service), chip(`${r.pages.length} page${r.pages.length === 1 ? "" : "s"}`, "neutral"),
        el("span", "muted", owner ? `${owner} step${owner === 1 ? "" : "s"} for you` : "No steps for you so far"));
      b.addEventListener("click", () => select(`route:${r.service}`));
      li.append(b);
      ol.append(li);
    }
    box.append(ol);
    return box;
  }

  function renderAgents(): void {
    blockers.replaceChildren();
    for (const p of pickers) p.render();
    for (const a of data.agents) {
      if (!a.available && a.action) blockers.append(blocker(a.label, a.reason, a.action));
      else if (!a.available && a.models.length) blockers.append(el("p", "cc-hint", `${a.label}: ${a.reason}`));
    }
    if (!data.browser.available && loaded) blockers.append(el("p", "ac-note", `Cyclone's browser can't start: ${data.browser.reason}`));
    const avail = data.agents.filter((a) => a.available);
    if (!avail.length && loaded) blockers.append(el("p", "ac-note", "No agent on this PC can take work right now. Fix the blocker above, then press Check again."));
    start.disabled = !ready();
    inboxList.replaceChildren(...data.inboxes.map((i) => option(i.address, i.address)));
    renderInboxNote();
  }

  /** A blocker the owner can fix on this PC: the command to run, what to do, and Check again. */
  function blocker(label: string, reason: string, action: { command: string; text: string }): HTMLElement {
    const box = el("div", "pac-blocker");
    const again = actionButton("Check again", { variant: "secondary", icon: "refresh" });
    again.addEventListener("click", async () => {
      again.disabled = true;
      await refresh(true);
      const fixed = data.agents.some((a) => a.available);
      say(fixed ? `Signed in. ${label} can take work now.` : "Still not ready for this PC's user. Run the command, then check again.", fixed ? "ok" : "error");
    });
    box.append(el("strong", undefined, label), el("p", "muted", reason), el("p", "cc-hint", action.text), el("code", "pac-command", action.command), row(again));
    return box;
  }

  function inboxesBox(): HTMLElement {
    const box = el("details", "pac-inboxes");
    box.append(el("summary", "v3-disclosure-label", `Inboxes Cyclone may read for sign-up emails (${data.inboxes.length})`));
    for (const i of data.inboxes) {
      const remove = actionButton("Remove", { variant: "ghost" });
      remove.addEventListener("click", async () => {
        await pcAgentsApi.removeInbox(ctx.client, i.address).catch((err: Error) => say(err.message, "error"));
        await refresh();
      });
      const line = el("div", "pac-inbox");
      line.append(el("span", undefined, i.address), remove);
      box.append(line);
    }
    const address = input("Inbox address", "email");
    const password = input("App password", "password");
    password.autocomplete = "off";
    const host = input("IMAP server (only if Cyclone asks)", "text");
    const help = el("p", "cc-hint", "Use an app password from your mail provider, not your normal password. Cyclone keeps it protected for this " +
      "Windows user on this PC, reads only recent emails from the site you sign up to, and never shows it again.");
    address.addEventListener("change", async () => {
      if (address.value.includes("@")) help.textContent = await pcAgentsApi.inboxHelp(ctx.client, address.value.trim()).catch(() => help.textContent ?? "");
    });
    const connect = actionButton("Connect inbox", { variant: "secondary", icon: "inbox" });
    connect.addEventListener("click", async () => {
      connect.disabled = true;
      try {
        await pcAgentsApi.addInbox(ctx.client, { address: address.value.trim(), password: password.value, ...(host.value.trim() ? { host: host.value.trim() } : {}) });
        say(`Connected ${address.value.trim()}. Cyclone can confirm sign-up emails sent there.`);
        address.value = "";
        await refresh();
      } catch (err) {
        say((err as Error).message, "error");
      } finally {
        password.value = "";
        connect.disabled = false;
      }
    });
    box.append(help, address, password, host, row(connect));
    return box;
  }

  // ------------------------------------------------------------------ the conversation

  const threadHost = el("div", "pac-thread");
  threadHost.setAttribute("aria-live", "polite");
  const cardHost = el("div", "pac-card-host");
  const composer = el("textarea", "cc-input pac-text");
  composer.setAttribute("aria-label", "Message to the agent");
  composer.placeholder = "Write to the agent…";
  composer.rows = 2;
  const composerFiles = fileInput("Attach files");
  const composerNames = el("p", "cc-hint");
  composerFiles.addEventListener("change", () => { composerNames.textContent = names(composerFiles); });
  const send = actionButton("Send", { variant: "primary", icon: "send" });
  send.addEventListener("click", () => void sendMessage());
  composer.addEventListener("keydown", (e: KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      void sendMessage();
    }
  });
  const composerBox = el("div", "pac-composer");
  composerBox.append(composer, row(composerFiles, send), composerNames);
  let shownRun = "";
  let cardKey = "";

  function renderRun(r: AgentRun): void {
    const head = el("div", "pac-head");
    const title = el("div", "pac-title");
    title.append(el("h2", "card-title", r.title), chip(STATE_LABEL[r.state], STATE_TONE[r.state]));
    const meta = el("p", "muted", [agentLine(r), r.phase, ballLabel(r), r.inbox ? "Cyclone confirms the email" : ""].filter(Boolean).join(" · "));
    const tools = el("div", "cc-actions");
    if (r.browserTab && OPEN_STATES.includes(r.state)) tools.append(showButton(r));
    if (OPEN_STATES.includes(r.state)) {
      const stop = actionButton("Stop", { variant: "ghost", icon: "stop" });
      stop.addEventListener("click", async () => {
        stop.disabled = true;
        try {
          await pcAgentsApi.cancel(ctx.client, r.id);
          say("Stopped. Nothing more is filled or pressed.");
        } catch (err) {
          say((err as Error).message, "error");
        }
        await refresh();
      });
      tools.append(stop);
    }
    const fromTable = r.row ? data.recipes.find((x) => x.tableId === r.row?.tableId) : undefined;
    if (fromTable) {
      const back = actionButton(`${fromTable.service} sign-up table`, { variant: "ghost", icon: "layers" });
      back.addEventListener("click", () => select(`route:${fromTable.service}`));
      tools.append(back);
    }
    head.append(title, meta, tools);
    threadHost.replaceChildren(...r.events.map((e) => eventNode(r, e)));
    // The card is rebuilt only when it changes, so what the owner is typing in it survives polling.
    const key = `${r.id}:${r.state}:${JSON.stringify(r.handoff)}:${r.result ? "r" : ""}`;
    if (key !== cardKey) {
      cardKey = key;
      cardHost.replaceChildren(...[r.handoff && r.state === "needs_you" ? handoffCard(r, r.handoff) : null, resultCard(r)].filter((n): n is HTMLElement => !!n));
    }
    const open = OPEN_STATES.includes(r.state);
    composer.disabled = !open;
    send.disabled = !open;
    composerFiles.disabled = !open;
    composer.placeholder = open ? `Write to ${r.agentLabel}…` : "This run has ended. Start a new account to go again.";
    if (shownRun !== r.id) {
      shownRun = r.id;
      composer.value = "";
      composerFiles.value = "";
      composerNames.textContent = "";
    }
    setChildren(main, head, threadHost, cardHost, composerBox);
    if (typeof threadHost.scrollTo === "function") threadHost.scrollTo({ top: threadHost.scrollHeight });
  }

  function eventNode(r: AgentRun, e: RunEvent): HTMLElement {
    if (e.kind === "message" && (e.actor === "owner" || e.actor === "agent")) {
      const bubble = el("div", `pac-msg pac-msg-${e.actor}`);
      bubble.append(el("span", "pac-who", e.actor === "owner" ? "You" : r.agentLabel), el("p", undefined, e.text));
      return bubble;
    }
    const who = e.actor === "owner" ? "You" : e.actor === "agent" ? r.agentLabel : "Cyclone";
    const line = el("div", `pac-note pac-note-${e.kind}`);
    line.append(el("span", "pac-who", who), el("span", undefined, e.text));
    return line;
  }

  function showButton(r: AgentRun): HTMLButtonElement {
    const show = actionButton("Show the browser", { variant: "secondary", icon: "external" });
    show.addEventListener("click", () => void pcAgentsApi.show(ctx.client, r.id).catch((err: Error) => say(err.message, "error")));
    return show;
  }

  function handoffCard(r: AgentRun, h: Handoff): HTMLElement {
    const box = el("div", `pac-card pac-card-${h.kind}`);
    box.setAttribute("role", "group");
    if (h.kind === "owner_step") {
      box.append(el("h3", "pac-card-title", `Your turn: ${CHECK_LABEL[h.check ?? ""] ?? "a step only you can do"}`), el("p", undefined, h.text));
      if (h.pageTitle) box.append(el("p", "cc-hint", `In Cyclone's browser window, on “${h.pageTitle}”.`));
      const done = actionButton("I'm done", { variant: "primary", icon: "check" });
      done.addEventListener("click", () => void answer(done, () => pcAgentsApi.resume(ctx.client, r.id), "Thanks. The agent checks the page before it goes on."));
      box.append(row(...(r.browserTab ? [showButton(r)] : []), done));
      return box;
    }
    if (h.kind === "chat") {
      const go = actionButton("Continue", { variant: "secondary", icon: "play" });
      go.addEventListener("click", () => void answer(go, () => pcAgentsApi.message(ctx.client, r.id, "Continue."), ""));
      box.append(el("p", "cc-hint", h.text), row(go));
      return box;
    }
    const secret = h.kind === "secret";
    box.append(el("h3", "pac-card-title", secret ? "Secrets card" : "Details card"), el("p", undefined, h.text));
    const inputs = (h.fields ?? []).map((f) => {
      let control: HTMLInputElement | HTMLSelectElement;
      if (!secret && f.choices?.length) {
        control = el("select", "cc-input");
        control.append(option("", "Choose…"), ...f.choices.map((c) => option(c, c)));
      } else {
        control = input(f.label, secret ? "password" : f.kind === "email" ? "email" : f.kind === "phone" ? "tel" : "text");
        if (secret) control.autocomplete = "off";
      }
      control.setAttribute("aria-label", f.label);
      box.append(field(f.label + (f.hint ? ` (${f.hint})` : ""), control));
      return { f, control };
    });
    if (secret) box.append(el("p", "cc-hint", "Goes to this run only: never saved, never shown to the AI. The agent fills it in without seeing it."));
    const sendCard = actionButton(secret ? "Send securely" : "Send details", { variant: "primary", icon: secret ? "lock" : "send" });
    sendCard.addEventListener("click", () => void answer(sendCard, async () => {
      const missing = inputs.filter((i) => !String(i.control.value ?? "").trim());
      if (missing.length) throw new Error(`Fill ${missing.map((i) => i.f.label).join(", ")}, or write to the agent instead.`);
      if (secret) {
        const values = Object.fromEntries(inputs.map((i) => [i.f.key, String(i.control.value)]));
        try {
          return await pcAgentsApi.resume(ctx.client, r.id, { secrets: values });
        } finally {
          for (const i of inputs) i.control.value = "";
        }
      }
      return pcAgentsApi.resume(ctx.client, r.id, { details: inputs.map((i) => ({ key: i.f.key, label: i.f.label, kind: i.f.kind, value: String(i.control.value) })) });
    }, secret ? "Sent securely." : "Sent."));
    box.append(row(sendCard));
    return box;
  }

  function resultCard(r: AgentRun): HTMLElement | null {
    if (OPEN_STATES.includes(r.state)) return null;
    const box = el("div", `pac-card pac-result pac-result-${r.state}`);
    if (r.result) {
      box.append(el("h3", "pac-card-title", r.state === "succeeded" ? "Account created" : "Not created"), el("p", undefined, r.result.summary));
      if (r.result.remainingOwnerSteps.length) {
        const ul = el("ul", "pac-steps");
        for (const s of r.result.remainingOwnerSteps) ul.append(el("li", undefined, s));
        box.append(el("p", "cc-hint", "Still yours to do:"), ul);
      }
      if (r.result.recipe) box.append(el("p", "cc-hint", r.result.recipe));
    } else if (r.cause) {
      box.append(el("h3", "pac-card-title", "Stopped"), el("p", undefined, r.cause));
    }
    if (r.state !== "succeeded") {
      const again = actionButton("Start a new account", { variant: "secondary", icon: "userPlus" });
      again.addEventListener("click", () => select("new"));
      box.append(row(again));
    }
    return box;
  }

  async function answer(buttonNode: HTMLButtonElement, act: () => Promise<unknown>, ok: string): Promise<void> {
    buttonNode.disabled = true;
    try {
      await act();
      if (ok) say(ok);
      cardKey = "";
    } catch (err) {
      say((err as Error).message, "error");
      buttonNode.disabled = false;
    }
    await refresh();
  }

  async function sendMessage(): Promise<void> {
    const r = data.runs.find((x) => x.id === selected);
    const text = composer.value.trim();
    const chosen = fileList(composerFiles);
    if (!r || (!text && !chosen.length)) return;
    send.disabled = true;
    try {
      const attachments: Attachment[] = [];
      for (const f of chosen) attachments.push(await attachmentOf(f));
      await pcAgentsApi.message(ctx.client, r.id, text, attachments);
      composer.value = "";
      composerFiles.value = "";
      composerNames.textContent = "";
      cardKey = "";
    } catch (err) {
      say((err as Error).message, "error");
    } finally {
      send.disabled = false;
    }
    await refresh();
  }

  // ------------------------------------------------------------------ a saved sign-up: its route, its table, Make account

  const routeHead = el("div", "pac-head");
  const routeBody = el("div", "pac-route");
  const tableHost = el("div", "pac-table");
  let routeTable: TableBlockView | null = null;
  let routeTableId = "";
  let rows: TableRow[] = [];
  let rowLabels = new Map<string, string>();
  const rowPick = el("select", "cc-input");
  rowPick.setAttribute("aria-label", "Account to make");
  const rowPicker = agentPicker("Agent and model for this account");
  const rowInbox = el("input");
  rowInbox.type = "checkbox";
  rowInbox.checked = true;
  rowInbox.setAttribute("aria-label", "Let Cyclone confirm this account's email from its inbox");
  const rowInboxNote = el("p", "cc-hint");
  const rowPass = input("Vault passphrase for this account", "password");
  rowPass.autocomplete = "current-password";
  const rowNote = el("textarea", "cc-input pac-text");
  rowNote.setAttribute("aria-label", "Anything else for the agent");
  rowNote.placeholder = "Anything else for the agent (optional).";
  rowNote.rows = 2;
  const makeAccount = actionButton("Make account", { variant: "primary", icon: "userPlus" });
  const reloadRows = actionButton("Reload rows", { variant: "ghost", icon: "refresh" });
  makeAccount.addEventListener("click", () => void make());
  reloadRows.addEventListener("click", () => void loadRows());
  rowPick.addEventListener("change", () => renderRowInbox());
  const makeBox = el("div", "pac-card pac-make");
  makeBox.append(el("h3", "pac-card-title", "Make an account from a row"),
    el("p", "cc-hint", "Add a row in the table above with the account's details, then pick it here. Cyclone saves a new password for it " +
      "in your vault and the agent follows the recorded route, stopping where only you can act. One account at a time."),
    grid(field("Account (table row)", rowPick), field("Agent and model", rowPicker.element)),
    check(rowInbox, "Let Cyclone confirm the email itself from this inbox"), rowInboxNote,
    field("Anything else for the agent", rowNote),
    field("Vault passphrase", rowPass),
    row(makeAccount, reloadRows));

  function closeRouteTable(): void {
    routeTable?.destroy();
    routeTable = null;
    routeTableId = "";
    tableHost.replaceChildren();
  }

  function renderRoute(r: Recipe): void {
    const title = el("div", "pac-title");
    title.append(el("h2", "card-title", `${r.service} sign-up`), chip(`${r.runs} successful run${r.runs === 1 ? "" : "s"}`, "success"));
    routeHead.replaceChildren(title, el("p", "muted", `Recorded ${relativeTime(r.updatedAt)} from ${r.signupUrl || "the site's sign-up page"}. ` +
      "Each run checks every page again: sites change."));
    const steps = el("ol", "pac-route-steps");
    for (const s of routeSteps(r)) {
      const li = el("li", "pac-route-step");
      li.append(el("strong", undefined, s.title));
      if (s.fields.length) {
        const tags = el("div", "pac-tags");
        for (const f of s.fields) tags.append(chip(f.kind === "password" && f.key === "password" ? `${f.label} (vault)` : f.label, f.required ? "accent" : "neutral"));
        li.append(tags);
      }
      for (const stop of s.stops) {
        li.append(el("p", stop.who === "owner" ? "pac-stop pac-stop-owner" : "pac-stop",
          stop.who === "owner" ? `Stops for you: ${CHECK_LABEL[stop.check] ?? "a step only you can do"}`
            : `Cyclone confirms ${CHECK_LABEL[stop.check] ?? "the email"} from a connected inbox (else it's your step)`));
      }
      if (s.continueLabel) li.append(el("p", "cc-hint", `Goes on with “${s.continueLabel}”`));
      steps.append(li);
    }
    const parts: HTMLElement[] = [el("h3", "pac-sub", "The route"), steps];
    if (r.tips.length) {
      const ul = el("ul", "pac-steps");
      for (const t of r.tips) ul.append(el("li", undefined, t));
      parts.push(el("h3", "pac-sub", "Tips from earlier runs"), ul);
    }
    if (r.tableId) {
      if (routeTableId !== r.tableId) {
        closeRouteTable();
        routeTableId = r.tableId;
        routeTable = createTableBlock(ctx, { id: `b_pac_${r.tableId}`, type: "table", tableId: r.tableId, viewId: null }, () => undefined);
        tableHost.append(routeTable.element);
      }
      parts.push(el("h3", "pac-sub", "Sign-up table"), tableHost, makeBox);
    } else {
      closeRouteTable();
      const mk = actionButton("Make the sign-up table", { variant: "primary", icon: "layers" });
      mk.addEventListener("click", async () => {
        mk.disabled = true;
        try {
          const t = await pcAgentsApi.makeTable(ctx.client, r.service);
          say(`Made “${t.title}”: one column per detail the site asks. Add a row per account.`);
          await refresh();
          await loadRows();
        } catch (err) {
          say((err as Error).message, "error");
          mk.disabled = false;
        }
      });
      parts.push(el("p", "cc-hint", "This site's table was deleted."), row(mk));
    }
    routeBody.replaceChildren(...parts);
    renderRowInbox();
    makeAccount.disabled = !ready() || !rowPick.value;
    setChildren(main, routeHead, routeBody);
  }

  async function loadRows(): Promise<void> {
    const recipe = data.recipes.find((x) => `route:${x.service}` === selected);
    if (!recipe?.tableId) return;
    try {
      const result = await tablesApi.rows(ctx.client, recipe.tableId, null);
      if (destroyed) return;
      const titled = titleProp(result.table);
      const status = result.table.properties.find((p) => p.type === "status");
      rows = result.rows;
      rowLabels = new Map(rows.map((x, i) => [x.id, (titled ? cellText(titled, x.cells[titled.id]) : "") || `Row ${i + 1}`]));
      const previous = rowPick.value;
      rowPick.replaceChildren(option("", rows.length ? "Choose a row…" : "Add a row to the table first"));
      const open: TableRow[] = [];
      for (const x of rows) {
        const state = status ? cellText(status, x.cells[status.id]) : "";
        const busy = state === "Created" || state === "Creating" || state === "Needs verification";
        rowPick.append(option(x.id, `${rowLabels.get(x.id)}${state ? ` · ${state}` : ""}`, busy));
        if (!busy) open.push(x);
      }
      rowPick.value = open.some((x) => x.id === previous) ? previous : open.length === 1 ? open[0].id : "";
    } catch (err) {
      say((err as Error).message || "The table's rows could not be read.", "error");
    }
    renderRowInbox();
    makeAccount.disabled = !ready() || !rowPick.value;
  }

  /** The row's email, when it is an inbox Cyclone may read. */
  function rowMailbox(): string | null {
    const recipe = data.recipes.find((x) => `route:${x.service}` === selected);
    const x = rows.find((r) => r.id === rowPick.value);
    if (!recipe || !x) return null;
    const values = Object.values(x.cells).filter((v): v is string => typeof v === "string").map((v) => v.trim().toLowerCase());
    return data.inboxes.find((i) => values.includes(i.address))?.address ?? null;
  }

  function renderRowInbox(): void {
    const inbox = rowMailbox();
    rowInbox.disabled = !inbox;
    rowInboxNote.textContent = inbox ? (rowInbox.checked ? `Cyclone confirms the email from ${inbox} itself. The agent never sees it.` : "You'll confirm the email yourself.")
      : "This row's email is not a connected inbox, so a confirmation email is your step.";
    makeAccount.disabled = !ready() || !rowPick.value;
  }

  async function make(): Promise<void> {
    const recipe = data.recipes.find((x) => `route:${x.service}` === selected);
    if (!recipe?.tableId) return;
    if (!rowPick.value) return say("Pick the table row to make an account for.", "error");
    let choice: { agent: string; model: string };
    try {
      choice = rowPicker.choice();
    } catch (err) {
      return say((err as Error).message, "error");
    }
    if (!choice.agent) return say("Pick an agent that is ready.", "error");
    if (!rowPass.value) return say("Type the vault passphrase: the new account's password is made and saved in your vault.", "error");
    makeAccount.disabled = true;
    let secret = "";
    try {
      const vault = await vaultApi.get(ctx.client);
      if (!vault.exists || !vault.meta) throw new Error("Set up the vault first (Command Center → Vault): Make account saves the new password there.");
      const vk = await unlock(vault.meta, { passphrase: rowPass.value });
      const prepared = await pcAgentsApi.prepareRow(ctx.client, recipe.tableId, rowPick.value);
      secret = generatePassword(20);
      const origin = recipe.signupUrl ? new URL(recipe.signupUrl).origin : "";
      const saved = await vaultApi.put(ctx.client, await encryptItem(vk, { id: newItemId(), kind: "login", version: 1 },
        { ...emptyFields(), label: `${prepared.service} · ${prepared.handle}`, username: prepared.username, secret, url: origin, accountId: prepared.accountId }));
      const body: Record<string, unknown> = { tableId: prepared.tableId, rowId: prepared.rowId, accountId: prepared.accountId,
        vaultItemId: saved.id, password: secret, agent: choice.agent, ...(choice.model ? { model: choice.model } : {}) };
      const inbox = rowMailbox();
      if (inbox && rowInbox.checked) body.mailbox = inbox;
      if (rowNote.value.trim()) body.instructions = rowNote.value.trim();
      const run = await pcAgentsApi.startRow(ctx.client, body);
      say(`${agentLine(run)} is making ${prepared.handle} on ${prepared.service}, along the recorded route.`);
      rowNote.value = "";
      selected = run.id;
      await refresh();
    } catch (err) {
      say((err as Error).message || "The account could not start.", "error");
    } finally {
      secret = "";
      rowPass.value = "";
      makeAccount.disabled = !ready() || !rowPick.value;
    }
  }

  // ------------------------------------------------------------------ agent and model

  /** One select per form: a group per agent, its models from the gateway, and "Another model…" with a box to type it. */
  function agentPicker(label: string): Picker {
    const select = el("select", "cc-input");
    select.setAttribute("aria-label", label);
    const other = input(`${label}: model id`, "text");
    other.hidden = true;
    const hint = el("p", "cc-hint");
    const wrap = el("div", "pac-picker");
    wrap.append(select, other, hint);
    let wanted = "";
    const sync = () => {
      other.hidden = !select.value.endsWith("|*");
      const a = data.agents.find((x) => select.value.startsWith(`${x.id}|`));
      hint.textContent = !a ? "" : other.hidden ? a.reason : "Type the model id as this agent knows it.";
    };
    select.addEventListener("change", () => {
      wanted = select.value;
      sync();
    });
    const picker: Picker = {
      element: wrap,
      choice: () => parseChoice(select.value, other.value),
      render() {
        const previous = select.value || wanted;
        select.replaceChildren();
        const values: string[] = [];
        for (const a of data.agents) {
          const group = el("optgroup");
          if (a.available) {
            group.label = a.label;
            for (const c of modelChoices(a)) {
              group.append(option(c.value, c.label));
              values.push(c.value);
            }
          } else {
            group.label = `${a.label} (${a.action?.kind === "sign_in" ? "signed out" : "not available"})`;
            group.append(option(choiceValue(a.id, ""), `${a.label} can't take work now`, true));
          }
          select.append(group);
        }
        select.value = values.includes(previous) ? previous : values[0] ?? "";
        sync();
      },
    };
    pickers.push(picker);
    return picker;
  }

  // ------------------------------------------------------------------ data

  function select(id: string): void {
    selected = id;
    cardKey = "";
    render();
    if (id.startsWith("route:")) void loadRows();
    else if (id !== "new") void refresh();
  }

  function render(): void {
    renderSide();
    if (selected.startsWith("route:")) {
      const recipe = data.recipes.find((x) => `route:${x.service}` === selected);
      if (recipe) {
        renderRoute(recipe);
        shownRun = "";
        return;
      }
    }
    if (!selected.startsWith("route:")) closeRouteTable();
    const r = selected === "new" ? null : data.runs.find((x) => x.id === selected);
    if (!r) {
      setChildren(main, newView);
      shownRun = "";
    } else {
      renderRun(r);
    }
  }

  async function refresh(recheck = false): Promise<void> {
    const wasOpen = new Set(data.runs.filter((r) => OPEN_STATES.includes(r.state)).map((r) => r.id));
    try {
      const next = await pcAgentsApi.overview(ctx.client, recheck);
      const runs = await Promise.all(next.runs.map((r) => (OPEN_STATES.includes(r.state) || r.id === selected || wasOpen.has(r.id)
        ? pcAgentsApi.run(ctx.client, r.id) : Promise.resolve(r))));
      if (destroyed) return;
      data = { ...next, runs };
      loaded = true;
      const signedOut = !recheck && runs.find((r) => wasOpen.has(r.id) && isAuthFailure(r));
      if (signedOut) {
        const fresh = await pcAgentsApi.overview(ctx.client, true);
        if (destroyed) return;
        data = { ...data, agents: fresh.agents };
        say(`${signedOut.agentLabel} signed out during this run. Sign in again, then start a new run.`, "error");
      }
      for (const r of runs) {
        const mine = r.state === "needs_you";
        if (mine && !ownerTurn.has(r.id) && wasOpen.has(r.id)) say(`${r.service}: ${r.phase}.`);
        if (mine) ownerTurn.add(r.id);
        else ownerTurn.delete(r.id);
      }
    } catch (err) {
      if (destroyed) return;
      setChildren(blockers, el("p", "ac-note", (err as Error).message || "PC account runs are not available on this gateway."));
      start.disabled = true;
      if (selected === "new") setChildren(main, newView);
      return;
    }
    renderAgents();
    render();
    const open = data.runs.some((r) => OPEN_STATES.includes(r.state));
    if (open && !timer) timer = setInterval(() => void refresh(), POLL_MS);
    if (!open && timer) {
      clearInterval(timer);
      timer = null;
    }
  }

  render();
  void refresh();
  return {
    element,
    refresh,
    select,
    destroy() {
      destroyed = true;
      if (timer) clearInterval(timer);
      passphrase.value = "";
      rowPass.value = "";
      closeRouteTable();
    },
  };
}

function input(label: string, type: string): HTMLInputElement {
  const node = el("input", "cc-input");
  node.type = type;
  node.setAttribute("aria-label", label);
  node.placeholder = label;
  return node;
}

function fileInput(label: string): HTMLInputElement {
  const node = el("input", "cc-input pac-files");
  node.type = "file";
  node.multiple = true;
  node.setAttribute("aria-label", label);
  return node;
}

function fileList(node: HTMLInputElement): File[] {
  return node.files ? Array.from(node.files) : [];
}

function names(node: HTMLInputElement): string {
  const f = fileList(node);
  return f.length ? `Attached: ${f.map((x) => x.name).join(", ")}` : "";
}

function option(value: string, label: string, disabled = false): HTMLOptionElement {
  const o = el("option", undefined, label);
  o.value = value;
  o.disabled = disabled;
  return o;
}

function field(label: string, control: HTMLElement): HTMLElement {
  const wrap = el("label", "cc-field");
  wrap.append(el("span", "cc-field-label", label), control);
  return wrap;
}

function check(box: HTMLInputElement, label: string): HTMLElement {
  const wrap = el("label", "cc-check");
  wrap.append(box, el("span", undefined, label));
  return wrap;
}

function grid(...nodes: HTMLElement[]): HTMLElement {
  const wrap = el("div", "cc-grid");
  wrap.append(...nodes);
  return wrap;
}

function row(...nodes: HTMLElement[]): HTMLElement {
  const wrap = el("div", "cc-actions");
  wrap.append(...nodes);
  return wrap;
}
