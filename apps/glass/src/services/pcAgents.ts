/**
 * PC account runs: an agent on this PC opens a real account through a site's own sign-up, in Cyclone's browser window,
 * with the owner in a chat beside it. Glass shows the agents and connected inboxes, starts a run, shows the conversation
 * and the cards (details, secrets, the owner's own steps), and sends messages, answers, "I'm done" and Stop. Glass never
 * talks to an agent or a model; the gateway does.
 */
import type { GatewayClient } from "./gateway.js";

/** What the owner can do about a blocker: run a command on this PC, then Check again. */
export interface AgentAction { kind: string; command: string; text: string }
/** A model an agent can run on, as the gateway lists it (Glass names no model or provider of its own). */
export interface AgentModel { id: string; label: string; note: string }
export interface PcAgent {
  id: string; label: string; interface: string; available: boolean; reason: string; version: string;
  action: AgentAction | null;
  models: AgentModel[];
  /** The agent's own default (its config), or "" when it picks one itself. */
  defaultModel: string;
}
export type RunState = "starting" | "running" | "needs_you" | "succeeded" | "failed" | "cancelled";
export interface CardField { key: string; label: string; kind: string; hint?: string; choices?: string[] }
export interface Handoff {
  /** owner_step: do something in the browser window. values: a details card. secret: a secrets card. chat: a reply. */
  kind: "owner_step" | "values" | "secret" | "chat";
  text: string;
  check?: string;
  where?: string;
  pageTitle?: string;
  keys?: string[];
  fields?: CardField[];
}
export interface RunResult { outcome: string; summary: string; remainingOwnerSteps: string[]; recipe: string }
export interface RunEvent { seq: number; at: number; actor: string; kind: string; text: string }
export interface AgentRun {
  id: string;
  agentLabel: string;
  /** The model the owner chose, or "" for the agent's own default. */
  model: string;
  /** The sign-up table row this run makes, if it came from one. */
  row: { tableId: string; rowId: string } | null;
  service: string;
  signupUrl: string;
  title: string;
  state: RunState;
  phase: string;
  ball: "agent" | "owner" | "none";
  handoff: Handoff | null;
  result: RunResult | null;
  cause: string;
  approvedDetails: string[];
  secrets: string[];
  inbox: boolean;
  browserTab: boolean;
  createdAt: number;
  events: RunEvent[];
}
/** A field of a recorded sign-up page: which detail goes there (by key and kind), never a value. */
export interface RouteField { key: string; label: string; kind: string; required: boolean }
export interface RoutePage { index: number; title: string; continueLabel: string; fields: RouteField[] }
/** Where a sign-up stops: the owner's own step (code, CAPTCHA, selfie…) or Cyclone's email step. */
export interface RouteStop { page: string; check: string; who: "owner" | "cyclone" }
/** A site's sign-up as Cyclone recorded it on successful runs, and its sign-up table. */
export interface Recipe {
  service: string; runs: number; updatedAt: number; signupUrl: string; tableId: string;
  pages: RoutePage[]; stops: RouteStop[]; tips: string[];
}
/** Step 1 of Make account: the row's Cyclone account, made (paused) before its password goes in the vault. */
export interface PreparedRow { tableId: string; rowId: string; service: string; accountId: string; handle: string; username: string; email: string }
/** The label the gateway puts on a page the run left without pressing anything. */
export const NO_CONTROL = "No button: the site moves on by itself";
export interface Inbox { address: string; host: string; addedAt: number }
export interface PcAgentsOverview {
  agents: PcAgent[]; runs: AgentRun[]; recipes: Recipe[]; inboxes: Inbox[];
  browser: { available: boolean; reason: string };
}
/** A detail as the owner typed it. The value goes to the gateway for this run only. */
export interface Detail { key: string; label: string; kind: string; value: string }
export interface Attachment { name: string; type: string; data: string }

export const STATE_LABEL: Record<RunState, string> = {
  starting: "Starting", running: "Working", needs_you: "Your turn", succeeded: "Created", failed: "Stopped", cancelled: "Stopped by you",
};
export const STATE_TONE: Record<RunState, "neutral" | "accent" | "warning" | "success" | "danger"> = {
  starting: "accent", running: "accent", needs_you: "warning", succeeded: "success", failed: "danger", cancelled: "neutral",
};
export const OPEN_STATES: RunState[] = ["starting", "running", "needs_you"];
export const CHECK_LABEL: Record<string, string> = {
  email_code: "a code sent by email", email_link: "a link sent by email", sms_code: "a code sent by SMS",
  authenticator: "a code from your authenticator app", captcha: "a CAPTCHA", selfie: "a selfie or face check",
  id_document: "an ID document check", phone_call: "a phone call", legal_terms: "accepting terms", payment: "a payment or bank detail",
  sign_in: "signing in", other: "a step only you can do",
};

const run = (id: string, tail = "") => `/v1/pc/agents/runs/${encodeURIComponent(id)}${tail}`;

export const pcAgentsApi = {
  overview: async (client: GatewayClient, refresh = false) => parseOverview(await client.get(`/v1/pc/agents${refresh ? "?refresh=true" : ""}`)),
  run: async (client: GatewayClient, id: string) => parseRun(await client.get(run(id))),
  start: async (client: GatewayClient, body: Record<string, unknown>) => parseRun(await client.post("/v1/pc/agents/runs", body)),
  message: async (client: GatewayClient, id: string, text: string, attachments?: Attachment[]) =>
    parseRun(await client.post(run(id, "/message"), attachments?.length ? { text, attachments } : { text })),
  resume: async (client: GatewayClient, id: string, answer: { details?: Detail[]; secrets?: Record<string, string> } = {}) =>
    parseRun(await client.post(run(id, "/resume"), {
      ...(answer.details ? { context: contextOf(answer.details) } : {}),
      ...(answer.secrets ? { secrets: answer.secrets } : {}),
    })),
  show: (client: GatewayClient, id: string) => client.post(run(id, "/show")),
  cancel: async (client: GatewayClient, id: string) => parseRun(await client.post(run(id, "/cancel"))),
  addInbox: (client: GatewayClient, body: { address: string; password: string; host?: string }) => client.post("/v1/pc/agents/inboxes", body),
  removeInbox: (client: GatewayClient, address: string) => client.post("/v1/pc/agents/inboxes/remove", { address }),
  makeTable: async (client: GatewayClient, service: string) => {
    const t = obj(await client.post("/v1/pc/agents/tables", { service }));
    return { id: str(t.id), title: str(t.title) };
  },
  prepareRow: async (client: GatewayClient, tableId: string, rowId: string): Promise<PreparedRow> => {
    const r = obj(await client.post("/v1/pc/agents/tables/prepare", { tableId, rowId }));
    return { tableId: str(r.tableId), rowId: str(r.rowId), service: str(r.service), accountId: str(r.accountId), handle: str(r.handle),
      username: str(r.username), email: str(r.email) };
  },
  startRow: async (client: GatewayClient, body: Record<string, unknown>) => parseRun(await client.post("/v1/pc/agents/tables/start", body)),
  inboxHelp: async (client: GatewayClient, address: string) =>
    str(obj(await client.get(`/v1/pc/agents/inboxes/help?address=${encodeURIComponent(address)}`)).help),
};

export function contextOf(details: Detail[]): Record<string, { label: string; kind: string; value: string }> {
  const out: Record<string, { label: string; kind: string; value: string }> = {};
  for (const d of details) if (d.key && d.value.trim()) out[d.key] = { label: d.label || d.key, kind: d.kind || "text", value: d.value.trim() };
  return out;
}

/** "Business name" -> "business_name": a detail's key from its label. */
export function keyOf(label: string): string {
  const k = label.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 40);
  return /^[a-z]/.test(k) ? k : k ? `d_${k}`.slice(0, 40) : "";
}

/** "https://dashboard.example.com/register" -> the site and a service name. */
export function siteOf(address: string): { url: string; service: string } | null {
  let url: URL;
  try {
    url = new URL(address.trim());
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  return { url: url.href, service: url.hostname.toLowerCase() };
}

/** The agent-and-model choice as one select value: "agent|model" ("" = the agent's default, "*" = typed by the owner). */
export function choiceValue(agent: string, model: string): string {
  return `${agent}|${model}`;
}

/** "codex|router/model-a" -> who runs and on which model; a "*" choice takes the owner's typed model. Throws a sentence. */
export function parseChoice(value: string, typed = ""): { agent: string; model: string } {
  const at = value.indexOf("|");
  const agent = at < 0 ? value : value.slice(0, at);
  let model = at < 0 ? "" : value.slice(at + 1);
  if (model === "*") {
    model = typed.trim();
    if (!model) throw new Error("Type the model's name, or pick one from the list.");
  }
  if (model && !MODEL_ID.test(model)) throw new Error("That model name has characters Cyclone doesn't pass to an agent. Use its id, like the ones listed.");
  return { agent, model };
}
/** The gateway accepts the same ids. */
export const MODEL_ID = /^[A-Za-z0-9][A-Za-z0-9._:/@+-]{0,119}$/;

/** The choices to show for one agent: its default first (named, when the agent has one), then its listed models. */
export function modelChoices(a: PcAgent): Array<{ value: string; label: string }> {
  const named = a.models.find((m) => m.id === a.defaultModel);
  const first = { value: choiceValue(a.id, ""), label: a.defaultModel ? `Default: ${named?.label ?? a.defaultModel}` : "Default model" };
  const rest = a.models.filter((m) => m.id !== a.defaultModel)
    .map((m) => ({ value: choiceValue(a.id, m.id), label: m.note ? `${m.label} · ${m.note}` : m.label }));
  return [first, ...rest, { value: choiceValue(a.id, "*"), label: "Another model…" }];
}

/** A run's agent and model in the owner's words. */
export function agentLine(r: AgentRun): string {
  return r.model ? `${r.agentLabel} · ${r.model}` : r.agentLabel;
}

/** A route's pages as steps the owner reads: what is filled, where it stops and who does that step. */
export function routeSteps(r: Recipe): Array<{ title: string; fields: RouteField[]; stops: RouteStop[]; continueLabel: string }> {
  return r.pages.map((p) => ({ title: p.title, fields: p.fields, stops: r.stops.filter((s) => s.page === p.title),
    continueLabel: p.continueLabel === NO_CONTROL ? "" : p.continueLabel }));
}

/** Who has the ball, in the owner's words. */
export function ballLabel(r: AgentRun): string {
  if (r.ball === "owner") return "Waiting for you";
  if (r.ball === "agent") return `${r.agentLabel} is on it`;
  return "";
}

/** A run that ended because the agent itself was signed out, not because of the site. The agent list may still say
 * "Ready" from before the failure, so callers should force a recheck rather than trust the cached answer. */
export function isAuthFailure(r: AgentRun): boolean {
  return r.state === "failed" && /sign(ed)? in|auth login|authenticat/i.test(r.cause);
}

/** A file the owner attaches, as the gateway takes it (base64). */
export async function attachmentOf(file: File): Promise<Attachment> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return { name: file.name, type: file.type || "application/octet-stream", data: btoa(binary) };
}

export function parseOverview(raw: unknown): PcAgentsOverview {
  const r = obj(raw);
  const b = obj(r.browser);
  return {
    agents: list(r.agents).map((x) => {
      const a = obj(x);
      const act = a.action ? obj(a.action) : null;
      return { id: str(a.id), label: str(a.label) || str(a.id), interface: str(a.interface), available: a.available === true,
        reason: str(a.reason), version: str(a.version),
        action: act && str(act.command) ? { kind: str(act.kind), command: str(act.command), text: str(act.text) } : null,
        models: list(a.models).map((m) => ({ id: str(obj(m).id), label: str(obj(m).label) || str(obj(m).id), note: str(obj(m).note) }))
          .filter((m) => MODEL_ID.test(m.id)),
        defaultModel: MODEL_ID.test(str(a.defaultModel)) ? str(a.defaultModel) : "" };
    }).filter((a) => a.id),
    runs: list(r.runs).map(parseRun).filter((x) => x.id),
    recipes: list(r.recipes).map(parseRecipe).filter((x) => x.service),
    inboxes: list(r.inboxes).map((x) => ({ address: str(obj(x).address), host: str(obj(x).host), addedAt: num(obj(x).addedAt) })).filter((x) => x.address),
    browser: { available: b.available === true, reason: str(b.reason) },
  };
}

export function parseRecipe(raw: unknown): Recipe {
  const q = obj(raw);
  return {
    service: str(q.service), runs: num(q.runs), updatedAt: num(q.updatedAt), signupUrl: str(q.signupUrl), tableId: str(q.tableId),
    pages: list(obj(q.map).pages).map((x, i) => {
      const p = obj(x);
      return { index: num(p.index) || i + 1, title: str(p.title) || `Page ${i + 1}`, continueLabel: str(p.continue),
        fields: list(p.fields).map((f) => ({ key: str(obj(f).key), label: str(obj(f).label) || str(obj(f).key), kind: str(obj(f).kind) || "text",
          required: obj(f).required === true })).filter((f) => f.key) };
    }),
    stops: list(q.stops).map((x) => ({ page: str(obj(x).page), check: str(obj(x).check) || "other",
      who: (obj(x).who === "cyclone" ? "cyclone" : "owner") as RouteStop["who"] })),
    tips: strings(q.tips),
  };
}

export function parseRun(raw: unknown): AgentRun {
  const r = obj(raw);
  const state = (["starting", "running", "needs_you", "succeeded", "failed", "cancelled"] as RunState[]).includes(r.state as RunState)
    ? (r.state as RunState) : "failed";
  const h = r.handoff ? obj(r.handoff) : null;
  const res = r.result ? obj(r.result) : null;
  const kinds = ["owner_step", "values", "secret", "chat"];
  return {
    id: str(r.id), agentLabel: str(r.agentLabel) || str(r.agent), model: str(r.model),
    row: r.row && str(obj(r.row).tableId) && str(obj(r.row).rowId) ? { tableId: str(obj(r.row).tableId), rowId: str(obj(r.row).rowId) } : null,
    service: str(r.service), signupUrl: str(r.signupUrl),
    title: str(r.title) || "Account", state, phase: str(r.phase), ball: r.ball === "agent" || r.ball === "owner" ? r.ball : "none",
    handoff: h ? {
      kind: (kinds.includes(str(h.kind)) ? str(h.kind) : "owner_step") as Handoff["kind"], text: str(h.text),
      check: str(h.check) || undefined, where: str(h.where) || undefined, pageTitle: str(h.pageTitle) || undefined,
      keys: strings(h.keys),
      fields: list(h.fields).map((f) => {
        const o = obj(f);
        const choices = strings(o.choices);
        return { key: str(o.key), label: str(o.label) || str(o.key), kind: str(o.kind) || "text", hint: str(o.hint) || undefined,
          choices: choices.length ? choices : undefined };
      }).filter((f) => f.key),
    } : null,
    result: res ? { outcome: str(res.outcome), summary: str(res.summary), recipe: str(res.recipe), remainingOwnerSteps: strings(res.remainingOwnerSteps) } : null,
    cause: str(r.cause), approvedDetails: strings(r.approvedDetails), secrets: strings(r.secrets), inbox: r.inbox === true,
    browserTab: r.browserTab === true, createdAt: num(r.createdAt),
    events: list(r.events).map((e) => ({ seq: num(obj(e).seq), at: num(obj(e).at), actor: str(obj(e).actor), kind: str(obj(e).kind), text: str(obj(e).text) })),
  };
}

function obj(raw: unknown): Record<string, unknown> {
  return raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
}
function list(raw: unknown): unknown[] {
  return Array.isArray(raw) ? raw : [];
}
function strings(raw: unknown): string[] {
  return list(raw).filter((s): s is string => typeof s === "string");
}
function str(raw: unknown): string {
  return typeof raw === "string" ? raw.trim() : "";
}
function num(raw: unknown): number {
  return typeof raw === "number" && Number.isFinite(raw) ? raw : 0;
}
