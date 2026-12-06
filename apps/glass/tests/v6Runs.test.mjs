import test from "node:test";
import assert from "node:assert/strict";
import { installMiniDom } from "./helpers/mini-dom.mjs";
import { fakeGateway, flush, json, READY_DEVICE } from "./helpers/fakeGateway.mjs";
import { GatewayClient } from "../.test-dist/services/gateway.js";
import { parseDevice } from "../.test-dist/services/devices.js";
import { createRunsPage } from "../.test-dist/pages/runsPage.js";

const make = (runId, status, goal, facts = {}) => ({ runId, status, goal, startedAt: 123, ...facts });
const olderApproval = { id: "clause-1", text: "Approval", place: null, status: "needs-approval", proof: null };
const live = make("run-live", "running", "Active Goal");
const owner = make("run-owner", "suspended", "Owner Goal", { cause: { kind: "gate", headline: "Phone is waiting for approval" } });
const waiting = make("run-waiting", "suspended", "Paused Goal", { cause: { kind: "transport" } });
const finished = make("run-finished", "completed", "Completed Goal", { clauses: [olderApproval] });
const timers = { setTimer: () => 1, clearTimer: () => {} };
function context(gw, d = READY_DEVICE) {
  const device = parseDevice(d);
  return { client: new GatewayClient({ token: "fake", fetch: gw.fetch }), device, devices: [device],
    version: "fixture", navigate() {}, selectDevice() {}, refreshDevices: async () => {} };
}

test("V6 Runs distinguishes current owner work, running, unknown waits, and history", async () => {
  installMiniDom();
  const g = fakeGateway({ "GET /v1/devices/d1/runs": () => ({ runs: [finished, waiting, live, owner] }) });
  const page = createRunsPage(context(g), timers);
  await flush();
  const lanes = page.element.querySelectorAll(".v6-runs-lane");
  assert.deepEqual(lanes.map(x => x.getAttribute("aria-label")), ["Needs you", "Running", "Waiting", "History"]);
  assert.deepEqual(lanes.map(x => x.querySelector("a.run-row").dataset.runId), ["run-owner", "run-live", "run-waiting", "run-finished"]);
  assert.equal(lanes[0].querySelector("a.run-row").href, "#/runs/run-owner?device=d1");
  assert.equal(page.element.querySelector(".runs-more").open, false);
  assert.match(page.element.querySelector(".runs-more").textContent, /Export CSV/);
  page.destroy();
});

test("V6 Runs preserves device-specific return settings after opening the exact row", async () => {
  installMiniDom();
  const g = fakeGateway({ "GET /v1/devices/d1/runs": () => ({ runs: [owner, finished] }),
    "GET /v1/devices/d2/runs": () => ({ runs: [owner] }) });
  const ctx = context(g);
  let page = createRunsPage(ctx, timers);
  await flush();
  page.element.querySelector(".runs-more").open = true;
  page.element.querySelector(".segment[data-id=stopped]").click();
  await flush();
  const search = page.element.querySelector(".search-input");
  search.value = "Owner";
  search.dispatchEvent({ type: "input" });
  page.element.querySelector("a.run-row").click();
  page.destroy();
  page = createRunsPage(ctx, timers);
  await flush();
  assert.equal(g.calls.at(-1).query.filter, "stopped");
  assert.equal(page.element.querySelector(".search-input").value, "Owner");
  assert.equal(page.element.querySelector(".runs-more").open, true);
  assert.equal(page.element.querySelector("a.run-row").dataset.runId, "run-owner");

  page.element.querySelector("a.run-row").click();
  page.destroy();
  const other = createRunsPage(context(g, { ...READY_DEVICE, deviceId: "d2" }), timers);
  await flush();
  assert.equal(other.element.querySelector(".search-input").value, "");
  assert.equal(other.element.querySelector(".runs-more").open, false);
  assert.equal(g.calls.at(-1).query.filter, "all");
  other.destroy();
});

test("V6 Runs retains last known rows and labels a quiet read failure", async () => {
  installMiniDom();
  let requests = 0;
  let wake;
  const g = fakeGateway({ "GET /v1/devices/d1/runs": () => ++requests === 1
    ? { runs: [live] } : json({ detail: "Fixture read failed." }, 502) });
  const page = createRunsPage(context(g), { setTimer: fn => { wake = fn; return 1; }, clearTimer() {} });
  await flush();
  wake();
  await flush();
  assert.equal(page.element.querySelector("a.run-row").dataset.runId, "run-live");
  assert.equal(page.element.querySelector(".v6-runs-stale").hidden, false);
  assert.match(page.element.querySelector(".v6-runs-stale").textContent, /last loaded runs/);
  page.destroy();
});
