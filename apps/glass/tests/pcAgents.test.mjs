import test from "node:test";
import assert from "node:assert/strict";
import { installMiniDom } from "./helpers/mini-dom.mjs";
import { fakeGateway, flush } from "./helpers/fakeGateway.mjs";
import { GatewayClient } from "../.test-dist/services/gateway.js";
import { createVault } from "../.test-dist/services/vault.js";
import { NO_CONTROL, agentLine, keyOf, modelChoices, parseChoice, parseOverview, parseRun, routeSteps, siteOf } from "../.test-dist/services/pcAgents.js";
import { createPcAccountFlow } from "../.test-dist/pages/pcAccountFlow.js";

const PASS = "orbit maple lantern quiet river";
const ctx = (fetch) => ({ client: new GatewayClient({ token: "t", fetch }), version: "1", devices: [], device: null, devicesError: null,
  navigate() {}, selectDevice() {}, refreshDevices: async () => {} });
async function until(done, ms = 5000) {
  const end = Date.now() + ms;
  while (!done() && Date.now() < end) await new Promise((resolve) => setTimeout(resolve, 5));
  await flush();
  assert.ok(done(), "condition reached");
}
const buttons = (root, label) => root.querySelectorAll("button").filter((b) => b.textContent === label);
const byLabel = (root, label) => root.querySelectorAll("*").find((i) => i.getAttribute("aria-label") === label);
const AGENTS = [
  { id: "claude_code", label: "Claude Code", interface: "CLI", available: true, reason: "Ready.", version: "2",
    models: [{ id: "big", label: "Big (newest)", note: "Most capable" }, { id: "small", label: "Small (newest)", note: "" }], defaultModel: "" },
  { id: "hermes", label: "Hermes Agent", interface: "CLI / ACP", available: false, reason: "Not wired yet." },
];
const BROWSER = { available: true, reason: "" };
const INBOX = { address: "owner@example.test", host: "imap.example.test", addedAt: 1 };
const BASE = { id: "par_1", agentLabel: "Claude Code", service: "payfix.example", signupUrl: "https://payfix.example/signup",
  title: "Open a payfix.example account", createdAt: Date.now(), inbox: true, browserTab: true, approvedDetails: ["business_name", "email"] };
const ev = (seq, actor, kind, text) => ({ seq, at: seq, actor, kind, text });

test("parsers are defensive; a site's address gives its service; labels give keys", () => {
  const o = parseOverview({ agents: [{ id: "x", available: "yes" }, {}], runs: [{ id: "r", state: "weird" }], recipes: [{ service: "s", map: { pages: [1, 2] } }],
    inboxes: [{ address: "a@b.c" }, {}], browser: { available: true } });
  assert.equal(o.agents.length, 1);
  assert.equal(o.agents[0].available, false);
  assert.equal(o.runs[0].state, "failed");
  assert.equal(o.recipes[0].pages.length, 2);
  assert.deepEqual(o.recipes[0].stops, []);
  assert.deepEqual(o.inboxes.map((i) => i.address), ["a@b.c"]);
  assert.equal(o.browser.available, true);
  const r = parseRun({ id: "r", state: "needs_you", ball: "owner", handoff: { kind: "secret", fields: [{ key: "tax_id", label: "Tax ID" }, {}] } });
  assert.equal(r.ball, "owner");
  assert.equal(r.handoff.kind, "secret");
  assert.deepEqual(r.handoff.fields.map((f) => f.key), ["tax_id"]);
  assert.equal(parseRun({ id: "r", state: "needs_you", handoff: { kind: "nonsense" } }).handoff.kind, "owner_step");
  assert.deepEqual(siteOf("https://Dashboard.Example.com/register"), { url: "https://dashboard.example.com/register", service: "dashboard.example.com" });
  assert.equal(siteOf("javascript:alert(1)"), null);
  assert.equal(keyOf("Business name"), "business_name");
  assert.equal(keyOf("2nd line"), "d_2nd_line");
});

test("agents carry their models; a choice is an agent and a model; a route reads as steps", () => {
  const o = parseOverview({ agents: [{ id: "codex", label: "Codex", available: true, defaultModel: "router/m-1",
    models: [{ id: "router/m-1", label: "M1", note: "Through your own model router" }, { id: "x2", label: "X2" }, { id: "--bad id", label: "no" }] }] });
  const [a] = o.agents;
  assert.deepEqual(a.models.map((m) => m.id), ["router/m-1", "x2"], "an id the gateway would refuse is not offered");
  assert.deepEqual(modelChoices(a), [
    { value: "codex|", label: "Default: M1" }, { value: "codex|x2", label: "X2" }, { value: "codex|*", label: "Another model…" }]);
  assert.deepEqual(parseChoice("codex|"), { agent: "codex", model: "" });
  assert.deepEqual(parseChoice("codex|x2"), { agent: "codex", model: "x2" });
  assert.deepEqual(parseChoice("codex|*", " provider:typed-model "), { agent: "codex", model: "provider:typed-model" });
  assert.throws(() => parseChoice("codex|*", ""), /Type the model/);
  assert.throws(() => parseChoice("codex|*", "a b; c"), /characters/);
  assert.equal(agentLine(parseRun({ id: "r", agentLabel: "Codex", model: "x2", row: { tableId: "tb_1", rowId: "rw_1" } })), "Codex · x2");
  assert.deepEqual(parseRun({ id: "r", row: { tableId: "tb_1" } }).row, null);
  const recipe = parseOverview({ recipes: [{ service: "payfix.example", tableId: "tb_1", signupUrl: "https://payfix.example/signup", runs: 1,
    map: { pages: [
      { index: 1, title: "Create account", continue: "Continue", fields: [{ key: "email", label: "Email", kind: "email", required: true }] },
      { index: 2, title: "Confirm your email", continue: NO_CONTROL, fields: [] }] },
    stops: [{ page: "Confirm your email", check: "email_code", who: "cyclone" }, { page: "Create account", check: "captcha", who: "owner" }],
    tips: ["The country list is searchable."] }] }).recipes[0];
  const steps = routeSteps(recipe);
  assert.deepEqual(steps.map((s) => [s.title, s.continueLabel, s.stops.map((x) => x.who)]),
    [["Create account", "Continue", ["owner"]], ["Confirm your email", "", ["cyclone"]]]);
  assert.deepEqual(recipe.tips, ["The country list is searchable."]);
});

test("a whole run: start with a connected inbox, a details card, a secrets card, a chat message and an owner-only step", async () => {
  installMiniDom();
  const created = await createVault(PASS, 600_000);
  const vault = { exists: true, format: 1, minIterations: 600_000, meta: { ...created.init, keyVersion: 1, createdAt: 1, updatedAt: 1 }, items: [] };
  let run = null;
  const set = (patch) => (run = { ...BASE, ...run, ...patch });
  const gw = fakeGateway({
    "GET /v1/pc/agents": () => ({ agents: AGENTS, runs: run ? [run] : [], recipes: [], inboxes: [INBOX], browser: BROWSER }),
    "GET /v1/pc/agents/runs/par_1": () => run,
    "GET /v1/cc/vault": () => vault,
    "POST /v1/cc/accounts": ({ body }) => ({ id: "acc_abcdefgh", ...body, allowedDevices: [], vaultItems: 0 }),
    "POST /v1/cc/vault/items": ({ body }) => body,
    "POST /v1/pc/agents/runs": () => set({ state: "needs_you", ball: "owner", phase: "Needs details",
      handoff: { kind: "values", text: "Which country is the business in, and its website?",
        fields: [{ key: "country", label: "Country", kind: "choice", choices: ["Netherlands", "Belgium"] }, { key: "website", label: "Website", kind: "text" }] },
      events: [ev(1, "cyclone", "started", "Opened the sign-up page."), ev(2, "agent", "message", "I need two details.")] }),
    "POST /v1/pc/agents/runs/par_1/resume": ({ body }) => {
      if (body.context) return set({ handoff: { kind: "secret", text: "The site asks for the tax ID.", fields: [{ key: "tax_id", label: "Tax ID", kind: "text" }] } });
      if (body.secrets) return set({ state: "running", ball: "agent", handoff: null, phase: "Filling the form" });
      return set({ state: "running", ball: "agent", handoff: null, phase: "Checking the page" });
    },
    "POST /v1/pc/agents/runs/par_1/message": ({ body }) => set({ state: "needs_you", ball: "owner", phase: "Your turn: a code sent by SMS",
      handoff: { kind: "owner_step", check: "sms_code", text: "Type the code Payfix texted you.", pageTitle: "Verify your phone" },
      events: [...run.events, ev(3, "owner", "message", body.text)] }),
  });
  const said = [];
  const flow = createPcAccountFlow(ctx(gw.fetch), (text, tone) => said.push([text, tone]));
  try {
    const root = flow.element;
    await until(() => byLabel(root, "Agent and model").querySelectorAll("option").length === 5);
    const picker = byLabel(root, "Agent and model");
    assert.deepEqual(picker.querySelectorAll("option").map((o) => [o.value, o.disabled]),
      [["claude_code|", false], ["claude_code|big", false], ["claude_code|small", false], ["claude_code|*", false], ["hermes|", true]]);
    assert.deepEqual(picker.querySelectorAll("optgroup").map((g) => g.label), ["Claude Code", "Hermes Agent (not available)"]);
    assert.equal(picker.value, "claude_code|");
    picker.value = "claude_code|*";
    picker.dispatchEvent({ type: "change" });
    assert.equal(byLabel(root, "Agent and model: model id").hidden, false, "another model is typed");
    byLabel(root, "Agent and model: model id").value = "big-preview";
    assert.equal(root.querySelectorAll("*").some((n) => /practice/i.test(n.textContent ?? "")), false, "no practice runs anywhere");

    byLabel(root, "Sign-up page (https://…)").value = "https://payfix.example/signup";
    const email = byLabel(root, "The new account's email");
    email.value = "Owner@Example.test";
    email.dispatchEvent({ type: "input" });
    assert.equal(byLabel(root, "Let Cyclone confirm the email from this inbox").disabled, false, "a connected inbox can confirm the email");
    byLabel(root, "Business name").value = "Acme Test Bakery";
    byLabel(root, "Instructions for the agent").value = "Standard plan, skip add-ons.";
    byLabel(root, "Vault passphrase").value = PASS;
    buttons(root, "Start")[0].click();
    await until(() => gw.calls.some((c) => c.path === "/v1/pc/agents/runs" && c.method === "POST"), 20000);

    const order = gw.calls.filter((c) => c.method === "POST").map((c) => c.path);
    assert.deepEqual(order.slice(0, 3), ["/v1/cc/accounts", "/v1/cc/vault/items", "/v1/pc/agents/runs"]);
    assert.equal(gw.calls.find((c) => c.path === "/v1/cc/accounts").body.status, "paused");
    const item = gw.calls.find((c) => c.path === "/v1/cc/vault/items").body;
    assert.ok(!JSON.stringify(item).includes("Acme") && !JSON.stringify(item).includes("Owner@"), "the vault item is ciphertext");
    const start = gw.calls.find((c) => c.path === "/v1/pc/agents/runs").body;
    assert.equal(start.signupUrl, "https://payfix.example/signup");
    assert.equal(start.vaultItemId, item.id);
    assert.ok(start.password.length >= 20);
    assert.equal(start.mailbox, "owner@example.test");
    assert.equal(start.instructions, "Standard plan, skip add-ons.");
    assert.deepEqual(Object.keys(start.context).sort(), ["business_name", "email"]);
    assert.equal(start.agent, "claude_code");
    assert.equal(start.model, "big-preview");
    assert.equal(byLabel(root, "Vault passphrase")?.value ?? "", "", "the passphrase is cleared");

    // The conversation with its details card.
    await until(() => buttons(root, "Send details").length === 1);
    assert.ok(root.querySelectorAll(".pac-msg-agent").some((m) => m.textContent.includes("I need two details.")));
    const country = byLabel(root, "Country");
    assert.equal(country.tagName.toLowerCase(), "select");
    buttons(root, "Send details")[0].click();
    await flush();
    assert.ok(said.some(([t, tone]) => tone === "error" && t.startsWith("Fill Country, Website")), "an empty card is not sent");
    assert.equal(gw.calls.some((c) => c.path.endsWith("/resume")), false);
    country.value = "Netherlands";
    byLabel(root, "Website").value = "https://acme.example";
    buttons(root, "Send details")[0].click();
    await until(() => gw.calls.some((c) => c.path.endsWith("/resume")));
    assert.deepEqual(gw.calls.find((c) => c.path.endsWith("/resume")).body.context.country, { label: "Country", kind: "choice", value: "Netherlands" });

    // The secrets card: sent to the run only, and the box is emptied.
    await until(() => buttons(root, "Send securely").length === 1);
    const tax = byLabel(root, "Tax ID");
    assert.equal(tax.type, "password");
    tax.value = "NL123456789B01";
    buttons(root, "Send securely")[0].click();
    await until(() => gw.calls.filter((c) => c.path.endsWith("/resume")).length === 2);
    assert.deepEqual(gw.calls.filter((c) => c.path.endsWith("/resume"))[1].body, { secrets: { tax_id: "NL123456789B01" } });
    assert.equal(tax.value, "");

    // A chat message, then a step only the owner can do.
    await until(() => byLabel(root, "Message to the agent").disabled === false && buttons(root, "Send details").length === 0);
    byLabel(root, "Message to the agent").value = "Use the monthly plan.";
    buttons(root, "Send")[0].click();
    await until(() => buttons(root, "I'm done").length === 1);
    assert.deepEqual(gw.calls.find((c) => c.path.endsWith("/message")).body, { text: "Use the monthly plan." });
    assert.ok(root.querySelectorAll(".pac-msg-owner").some((m) => m.textContent.includes("Use the monthly plan.")));
    assert.ok(root.querySelectorAll(".pac-card-title").some((t) => t.textContent === "Your turn: a code sent by SMS"));
    assert.equal(buttons(root, "Show the browser").length >= 1, true);
    buttons(root, "I'm done")[0].click();
    await until(() => gw.calls.filter((c) => c.path.endsWith("/resume")).length === 3);
    assert.deepEqual(gw.calls.filter((c) => c.path.endsWith("/resume"))[2].body, {});
  } finally {
    flow.destroy();
  }
});

test("an inbox that isn't connected is not sent: the owner confirms the email", async () => {
  installMiniDom();
  const gw = fakeGateway({
    "GET /v1/pc/agents": () => ({ agents: AGENTS, runs: [], recipes: [], inboxes: [INBOX], browser: BROWSER }),
    "POST /v1/cc/accounts": ({ body }) => ({ id: "acc_abcdefgh", ...body, allowedDevices: [], vaultItems: 0 }),
    "POST /v1/pc/agents/runs": () => ({ ...BASE, state: "starting", ball: "agent", events: [] }),
  });
  const flow = createPcAccountFlow(ctx(gw.fetch), () => {});
  try {
    const root = flow.element;
    await until(() => buttons(root, "Start")[0].disabled === false);
    byLabel(root, "Sign-up page (https://…)").value = "https://payfix.example/signup";
    const email = byLabel(root, "The new account's email");
    email.value = "someone-else@example.test";
    email.dispatchEvent({ type: "input" });
    assert.equal(byLabel(root, "Let Cyclone confirm the email from this inbox").disabled, true);
    byLabel(root, "Make a new password and save it in my vault").checked = false;
    buttons(root, "Start")[0].click();
    await until(() => gw.calls.some((c) => c.path === "/v1/pc/agents/runs" && c.method === "POST"));
    const start = gw.calls.find((c) => c.path === "/v1/pc/agents/runs").body;
    assert.equal(start.mailbox, undefined);
    assert.equal(start.password, undefined);
    assert.equal(gw.calls.some((c) => c.path === "/v1/cc/vault/items"), false);
  } finally {
    flow.destroy();
  }
});

test("signed out: a clear blocker with the command and Check again; Start waits for a ready agent", async () => {
  installMiniDom();
  let signedIn = false;
  const signedOut = { id: "claude_code", label: "Claude Code", interface: "CLI", available: false,
    reason: "Signed out: `claude auth status` reports no sign-in for Windows user Agent.",
    action: { kind: "sign_in", command: "claude auth login", text: "Open PowerShell on this PC as the same Windows user, run the command, then press Check again." } };
  const gw = fakeGateway({
    "GET /v1/pc/agents": ({ query }) => {
      if (query.refresh === "true") signedIn = true;
      return { agents: [signedIn ? { ...signedOut, available: true, action: null, reason: "Ready." } : signedOut], runs: [], recipes: [], inboxes: [], browser: BROWSER };
    },
  });
  const said = [];
  const flow = createPcAccountFlow(ctx(gw.fetch), (text, tone) => said.push([text, tone]));
  try {
    const root = flow.element;
    await until(() => buttons(root, "Check again").length === 1);
    assert.ok(root.querySelectorAll("code").some((c) => c.textContent === "claude auth login"), "the sign-in command is shown");
    assert.equal(buttons(root, "Start")[0].disabled, true, "no run without a ready agent");
    buttons(root, "Check again")[0].click();
    await until(() => gw.calls.some((c) => c.query.refresh === "true") && buttons(root, "Start")[0].disabled === false);
    assert.equal(buttons(root, "Check again").length, 0);
    assert.ok(said.some(([t]) => t.startsWith("Signed in.")));
  } finally {
    flow.destroy();
  }
});

test("an auth failure after a handoff refreshes readiness and offers a new account", async () => {
  installMiniDom();
  let run = { ...BASE, state: "needs_you", ball: "owner", phase: "Your turn", events: [],
    handoff: { kind: "owner_step", check: "captcha", text: "Solve the CAPTCHA in the browser window." } };
  const signedOut = { ...AGENTS[0], available: false, reason: "Signed out.",
    action: { kind: "sign_in", command: "claude auth login", text: "Sign in, then check again." } };
  const gw = fakeGateway({
    "GET /v1/pc/agents": ({ query }) => ({ agents: query.refresh === "true" ? [signedOut] : AGENTS, runs: [run], recipes: [], inboxes: [], browser: BROWSER }),
    "GET /v1/pc/agents/runs/par_1": () => run,
    "POST /v1/pc/agents/runs/par_1/resume": () => {
      run = { ...run, state: "failed", handoff: null, ball: "none", cause: "Claude Code is not signed in." };
      return run;
    },
  });
  const said = [];
  const flow = createPcAccountFlow(ctx(gw.fetch), (text, tone) => said.push([text, tone]));
  try {
    const root = flow.element;
    flow.select("par_1");
    await until(() => buttons(root, "I'm done").length === 1);
    buttons(root, "I'm done")[0].click();
    await until(() => buttons(root, "Start a new account").length === 1);
    assert.ok(gw.calls.some((c) => c.query?.refresh === "true"));
    assert.ok(said.some(([t, tone]) => tone === "error" && t.includes("signed out")));
    assert.equal(byLabel(root, "Message to the agent").disabled, true, "an ended run takes no messages");
    buttons(root, "Start a new account")[0].click();
    await until(() => buttons(root, "Check again").length === 1);
    assert.equal(buttons(root, "Start")[0].disabled, true);
  } finally {
    flow.destroy();
  }
});

test("an empty Another model is refused before anything is made", async () => {
  installMiniDom();
  const gw = fakeGateway({
    "GET /v1/pc/agents": () => ({ agents: AGENTS, runs: [], recipes: [], inboxes: [], browser: BROWSER }),
  });
  const said = [];
  const flow = createPcAccountFlow(ctx(gw.fetch), (text, tone) => said.push([text, tone]));
  try {
    const root = flow.element;
    await until(() => buttons(root, "Start")[0].disabled === false);
    byLabel(root, "Agent and model").value = "claude_code|*";
    byLabel(root, "Sign-up page (https://…)").value = "https://payfix.example/signup";
    byLabel(root, "Make a new password and save it in my vault").checked = false;
    buttons(root, "Start")[0].click();
    await flush();
    assert.ok(said.some(([t, tone]) => tone === "error" && t.startsWith("Type the model")));
    assert.equal(gw.calls.some((c) => c.method === "POST"), false, "no account and no run");
  } finally {
    flow.destroy();
  }
});

test("a saved sign-up: its route, its table, and Make account for one row with the chosen model", async () => {
  installMiniDom();
  const created = await createVault(PASS, 600_000);
  const vault = { exists: true, format: 1, minIterations: 600_000, meta: { ...created.init, keyVersion: 1, createdAt: 1, updatedAt: 1 }, items: [] };
  const TB = "tb_payfix000001";
  const opt = (id, name, group) => ({ id, name, color: "default", group });
  const TABLE = { id: TB, title: "payfix.example sign-ups", icon: "", description: "", version: 1, updatedAt: 1, rows: 3, archivedAt: null,
    properties: [
      { id: "pr_title0001", name: "Account", type: "title", config: {}, position: 1 },
      { id: "pr_email0001", name: "Email", type: "email", config: {}, position: 2 },
      { id: "pr_status001", name: "Status", type: "status", position: 3, config: { options: [
        opt("op_ready", "Ready", "todo"), opt("op_making", "Creating", "doing"), opt("op_made", "Created", "done"), opt("op_fail", "Failed", "done")] } },
    ],
    views: [{ id: "vw_all000001", name: "All", layout: "table", position: 1, config: { filters: [], match: "and", sorts: [], groupBy: null, hidden: [], widths: {} } }] };
  const ROWS = [
    { id: "rw_made000001", version: 1, createdAt: 1, updatedAt: 1, hasPage: false, cells: { pr_title0001: "Bakery", pr_email0001: "a@example.test", pr_status001: "op_made" } },
    { id: "rw_next000001", version: 1, createdAt: 1, updatedAt: 1, hasPage: false, cells: { pr_title0001: "Florist", pr_email0001: "Owner@Example.test", pr_status001: "op_ready" } },
  ];
  const RECIPE = { service: "payfix.example", tableId: TB, signupUrl: "https://payfix.example/signup", runs: 1, updatedAt: Date.now(),
    map: { pages: [
      { index: 1, title: "Create your account", continue: "Continue", fields: [
        { key: "email", label: "Email", kind: "email", required: true }, { key: "password", label: "Password", kind: "password", required: true }] },
      { index: 2, title: "Check your phone", continue: "Verify", fields: [] }] },
    stops: [{ page: "Check your phone", check: "sms_code", who: "owner" }], tips: ["Pick the business type before the country."] };
  let run = null;
  const gw = fakeGateway({
    "GET /v1/pc/agents": () => ({ agents: AGENTS, runs: run ? [run] : [], recipes: [RECIPE], inboxes: [INBOX], browser: BROWSER }),
    [`GET /v1/cc/tables/${TB}/rows`]: () => ({ table: TABLE, view: TABLE.views[0], rows: ROWS, total: 2, links: {} }),
    [`GET /v1/cc/tables/${TB}`]: () => TABLE,
    "GET /v1/cc/vault": () => vault,
    "POST /v1/cc/vault/items": ({ body }) => body,
    "POST /v1/pc/agents/tables/prepare": ({ body }) => ({ ...body, service: "payfix.example", accountId: "acc_florist1", handle: "Florist",
      username: "owner@example.test", email: "owner@example.test" }),
    "POST /v1/pc/agents/tables/start": ({ body }) => (run = { ...BASE, id: "par_2", model: body.model, row: { tableId: body.tableId, rowId: body.rowId },
      state: "running", ball: "agent", phase: "Filling the form", events: [] }),
    "GET /v1/pc/agents/runs/par_2": () => run,
  });
  const said = [];
  const flow = createPcAccountFlow(ctx(gw.fetch), (text, tone) => said.push([text, tone]));
  try {
    const root = flow.element;
    await until(() => root.querySelectorAll(".pac-saved .pac-run-button").length === 1);
    root.querySelectorAll(".pac-saved .pac-run-button")[0].click();
    await until(() => byLabel(root, "Account to make")?.querySelectorAll("option").length === 3);
    const text = root.textContent;
    assert.ok(text.includes("Create your account") && text.includes("Stops for you: a code sent by SMS"), "the route and its stop");
    assert.ok(text.includes("Pick the business type before the country."), "tips from earlier runs");
    assert.ok(text.includes("Password (vault)"));
    const rowsSelect = byLabel(root, "Account to make");
    assert.deepEqual(rowsSelect.querySelectorAll("option").map((o) => [o.value, o.disabled]),
      [["", false], ["rw_made000001", true], ["rw_next000001", false]], "a created row is not made again");
    assert.equal(rowsSelect.value, "rw_next000001", "the one open row is picked");
    assert.equal(byLabel(root, "Let Cyclone confirm this account's email from its inbox").disabled, false, "the row's email is a connected inbox");
    byLabel(root, "Agent and model for this account").value = "claude_code|small";
    buttons(root, "Make account")[0].click();
    await flush();
    assert.ok(said.some(([t, tone]) => tone === "error" && t.startsWith("Type the vault passphrase")));
    byLabel(root, "Vault passphrase for this account").value = PASS;
    buttons(root, "Make account")[0].click();
    await until(() => gw.calls.some((c) => c.path === "/v1/pc/agents/tables/start"), 20000);
    const order = gw.calls.filter((c) => c.method === "POST").map((c) => c.path);
    assert.deepEqual(order, ["/v1/pc/agents/tables/prepare", "/v1/cc/vault/items", "/v1/pc/agents/tables/start"]);
    const item = gw.calls.find((c) => c.path === "/v1/cc/vault/items").body;
    const body = gw.calls.find((c) => c.path === "/v1/pc/agents/tables/start").body;
    assert.deepEqual([body.tableId, body.rowId, body.accountId, body.vaultItemId, body.agent, body.model, body.mailbox],
      [TB, "rw_next000001", "acc_florist1", item.id, "claude_code", "small", "owner@example.test"]);
    assert.ok(body.password.length >= 20 && !JSON.stringify(item).includes(body.password), "the password is only ciphertext in the vault");
    assert.equal(byLabel(root, "Vault passphrase for this account")?.value ?? "", "", "the passphrase is cleared");
    await until(() => root.querySelectorAll(".pac-head").some((h) => h.textContent.includes("Claude Code · small")));
    assert.ok(buttons(root, "payfix.example sign-up table").length === 1, "the run leads back to its table");
  } finally {
    flow.destroy();
  }
});
