import test from "node:test";
import assert from "node:assert/strict";
import { installMiniDom } from "./helpers/mini-dom.mjs";
import { fakeGateway, flush, json, READY_DEVICE } from "./helpers/fakeGateway.mjs";
import { createHomePage } from "../.test-dist/pages/homePage.js";
import { GatewayClient } from "../.test-dist/services/gateway.js";
import { parseDevice } from "../.test-dist/services/devices.js";

const time = Date.now();
const PLACE = "package:com.example.safe";
const APP = { placeId: PLACE, kind: "package", label: "Fixture App", mapStatus: "mapped", rooms: 1, doors: 1, needsRemap: false };
const run = (runId, status, age) => ({ runId, goal: "Same visible goal", status, startedAt: time - age, places: [] });
const focus = (page) => page.element.querySelector(".v6-home-feature");
const refresh = (page) => [...page.element.querySelectorAll(".btn")].find((node) => node.textContent === "Refresh");
function fixture(routes) {
  installMiniDom();
  const gateway = fakeGateway(routes);
  const device = parseDevice(READY_DEVICE);
  const page = createHomePage({ client: new GatewayClient({ token: "fixture", fetch: gateway.fetch }), version: "fixture", devices: [device], device, devicesError: null, navigate() {}, selectDevice() {}, refreshDevices: async () => {} });
  return { page, gateway };
}

test("V6 Home favors a waiting run and opens its exact device/run ID", async () => {
  const { page, gateway } = fixture({
    "GET /v1/devices/d1/apps": () => ({ apps: [APP] }),
    "GET /v1/devices/d1/runs": () => ({ runs: [run("ai-run-done", "completed", 2), run("ai-run-waiting", "suspended", 10)] }),
  });
  await flush();
  assert.match(focus(page).textContent, /Waiting run.*Same visible goal/);
  assert.equal(focus(page).querySelector("a").href, "#/runs/ai-run-waiting?device=d1");
  assert.match(page.element.querySelector(".home-runs").textContent, /Recent runs/);
  assert.equal(page.element.querySelector(".home-attention").hidden, true);
  assert.equal(page.element.querySelector(".v6-home-diagnostics").open, undefined);
  assert.ok(gateway.calls.every((call) => call.method === "GET"));
  page.destroy();
});

test("V6 Home does not wait on diagnostics to show the run, and retains it through a failed refresh", async () => {
  let failed = false;
  let finishKnowledge;
  const delayKnowledge = new Promise((resolve) => { finishKnowledge = resolve; });
  const { page } = fixture({
    "GET /v1/devices/d1/apps": () => ({ apps: [APP] }),
    "GET /v1/devices/d1/runs": () => failed ? json({ detail: "fixture unavailable" }, 503) : { runs: [run("ai-run-latest", "completed", 1)] },
    "GET /v1/devices/d1/knowledge": () => delayKnowledge,
  });
  await flush();
  assert.equal(focus(page).querySelector("a").href, "#/runs/ai-run-latest?device=d1");
  assert.match(page.element.querySelector(".home-knowledge").textContent, /Checking knowledge/);
  failed = true;
  refresh(page).click();
  await flush();
  assert.equal(focus(page).querySelector("a").href, "#/runs/ai-run-latest?device=d1");
  assert.match(page.element.textContent, /Runs could not refresh. Showing the last loaded data./);
  assert.doesNotMatch(page.element.textContent, /No app issues reported. Runs could not be checked./);
  assert.equal(page.element.querySelector(".home-attention").hidden, true);
  finishKnowledge({ vault: { slotCount: 0, setCount: 0, slots: [] }, skills: [], automations: [], atlas: { places: 0, rooms: 0, doors: 0 } });
  await flush();
  page.destroy();
});

test("V6 Home empty state offers the exact phone without starting a run", async () => {
  const { page, gateway } = fixture({
    "GET /v1/devices/d1/apps": () => ({ apps: [APP] }),
    "GET /v1/devices/d1/runs": () => ({ runs: [] }),
  });
  await flush();
  assert.match(focus(page).textContent, /No runs yet/);
  assert.equal(focus(page).querySelector("a").href, "#/phone/d1");
  assert.ok(gateway.calls.every((call) => call.method === "GET"));
  page.destroy();
});
