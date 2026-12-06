import test from "node:test";
import assert from "node:assert/strict";
import { installMiniDom } from "./helpers/mini-dom.mjs";
import { fakeGateway, flush, json, READY_DEVICE } from "./helpers/fakeGateway.mjs";
import { appTabs, createAppKnowledgePage } from "../.test-dist/pages/appKnowledgePage.js";
import { GatewayClient } from "../.test-dist/services/gateway.js";
import { parseDevice } from "../.test-dist/services/devices.js";
import { parseRoute } from "../.test-dist/core/router.js";

const PLACE = "package:example.notes";
const A = "screen:home:aaaaaaaaaaaaaaaa";
const B = "screen:editor:bbbbbbbbbbbbbbbb";
const C = "screen:share:cccccccccccccccc";
const NOW = Date.now() - 3_600_000;
const RISK = { danger: false, classes: [] };
const screen = (screenId, label, purpose, lastObservedAt = null) => ({
  screenId, label, purpose, lastObservedAt, lastVerifiedAt: null, confidence: 0.8, risk: RISK,
  factSlots: [], layout: { x: 0, y: 0 },
});
const edge = (fromScreenId, toScreenId, edgeId, risk = RISK) => ({
  edgeId, fromScreenId, toScreenId, risk, actionHint: "Open", confidence: 0.8, lastVerifiedAt: null,
});
const atlas = (persona = "mapping") => ({
  place: { placeId: PLACE, kind: "package", label: "Notes", packageName: "example.notes" },
  persona, mapStatus: "partial", confidence: 0.8,
  screens: [screen(A, "Notes", "Folder list", new Date(NOW).toISOString()), screen(B, "Notes", "Note editor"), screen(C, "Share", "Share panel")],
  edges: [edge(A, B, "edge:a"), edge(B, C, "edge:b", { danger: true, classes: ["external-send"] })],
  capabilities: [], lastObservedAt: null, lastVerifiedAt: null,
});
const scenarios = () => ({
  placeId: PLACE, persona: "mapping", entryScreenId: A,
  scenarios: [
    { scenarioId: "a", title: "Open a note", route: [A, B], health: "passing", lastVerifiedAt: NOW, appVersion: "2.1" },
    { scenarioId: "b", title: "Export a note", route: [A, B, C], health: "passing", lastVerifiedAt: NOW, appVersion: "2.1" },
    { scenarioId: "c", title: "Restore archive", route: [A, C], health: "untested" },
  ],
});
function setup(init = {}) {
  installMiniDom();
  const gateway = fakeGateway({
    "GET /v1/devices/d1/apps": () => ({ apps: [], truncated: false }),
    "GET /v1/devices/d1/atlas": ({ query }) => atlas(query.persona),
    "GET /v1/devices/d1/apps/versions": () => ({ installedVersion: { versionName: "2.1", versionCode: 21 } }),
    "GET /v1/devices/d1/apps/scenarios": scenarios,
    ...init,
  });
  const device = parseDevice({ ...READY_DEVICE, mobileVersion: "5.0.0-alpha.11.dev1" });
  const navigated = [];
  const ctx = { client: new GatewayClient({ token: "t", fetch: gateway.fetch }), version: "1.0", devices: [device], device, devicesError: null,
    navigate(route) { navigated.push(route); }, selectDevice() {}, refreshDevices: async () => {} };
  return {
    gateway, navigated,
    open(tab) { return createAppKnowledgePage(ctx, { name: "app", placeId: PLACE, tab }, { fetch: gateway.fetch }); },
  };
}

test("all ten app tabs are visible in their existing order, without a More menu", () => {
  installMiniDom();
  assert.deepEqual([...appTabs(PLACE, "coverage").children].map((tab) => tab.textContent),
    ["Map", "Coverage", "Abilities", "Skills", "Runs", "Changes", "Scenarios", "Screens", "Dictionary", "Issues"]);
});

test("Coverage leads with exact paths; guarded routes and unknown evidence aren't verified", async () => {
  const { open, gateway } = setup();
  const page = open("coverage");
  await flush();
  const rows = [...page.element.querySelectorAll(".app-evidence-path")];
  assert.deepEqual(rows.map((row) => row.dataset.pathStatus), ["verified", "review", "unknown"]);
  assert.match(rows[1].textContent, /Includes a guarded action/);
  assert.match(rows[2].textContent, /No confirmed run recorded/);
  assert.deepEqual(parseRoute(rows[0].querySelector("a").href).route, [A, B]);
  assert.match(page.element.querySelector("details summary").textContent, /Map totals and confidence/);
  assert.ok(gateway.calls.every((call) => call.method === "GET"));
  page.destroy();
});

test("An old pass on the same installed version still needs review", async () => {
  const page = setup({
    "GET /v1/devices/d1/apps/scenarios": () => {
      const fixture = scenarios();
      fixture.scenarios[0].lastVerifiedAt = Date.now() - 21 * 86_400_000;
      return fixture;
    },
  }).open("coverage");
  await flush();
  const first = page.element.querySelector(".app-evidence-path");
  assert.equal(first.dataset.pathStatus, "review");
  assert.match(first.textContent, /check again/);
  page.destroy();
});

test("Coverage distinguishes failed scenario reads and a failed version check", async () => {
  const down = () => json({ detail: "Offline" }, 503);
  const a = setup({ "GET /v1/devices/d1/apps/scenarios": down }).open("coverage");
  await flush();
  assert.match(a.element.textContent, /Couldn't load path checks/);
  assert.doesNotMatch(a.element.textContent, /No recorded paths/);
  a.destroy();
  const b = setup({ "GET /v1/devices/d1/apps/versions": down }).open("coverage");
  await flush();
  assert.match(b.element.querySelector(".app-evidence-path").textContent, /Version match not known/);
  assert.equal(b.element.querySelector(".app-evidence-path").dataset.pathStatus, "unknown");
  b.destroy();
});

test("Screens disambiguates duplicates, previews before navigation and restores search + exact selection", async () => {
  const { open, gateway, navigated } = setup();
  const page = open("screens");
  await flush();
  const search = page.element.querySelector(".search-input");
  search.value = "Notes";
  search.dispatchEvent({ type: "input" });
  const buttons = [...page.element.querySelectorAll(".app-evidence-screen-select")];
  const editor = buttons.find((button) => button.dataset.screenId === B);
  assert.match(editor.textContent, /Note editor/);
  assert.equal(buttons.filter((button) => !button.parentElement.hidden).length, 2);
  editor.click();
  const pane = page.element.querySelector(".app-evidence-screen-pane");
  assert.match(pane.textContent, /Last seen not recorded/);
  assert.match(pane.textContent, /No recorded image/);
  assert.equal(pane.querySelector("img"), null);
  assert.equal(navigated.length, 0);
  pane.querySelector("button").click();
  assert.deepEqual(navigated, [{ name: "app", placeId: PLACE, tab: "map", route: [B] }]);
  page.destroy();
  const back = open("screens");
  await flush();
  assert.equal(back.element.querySelector(".search-input").value, "Notes");
  assert.equal(back.element.querySelector('[aria-pressed="true"]').dataset.screenId, B);
  assert.ok(gateway.calls.every((call) => call.method === "GET"));
  back.destroy();
});
