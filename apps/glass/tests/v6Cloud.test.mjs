import test from "node:test";
import assert from "node:assert/strict";
import { installMiniDom } from "./helpers/mini-dom.mjs";
import { fakeGateway, flush, json } from "./helpers/fakeGateway.mjs";
import { GatewayClient } from "../.test-dist/services/gateway.js";
import { createCloudPhonesView } from "../.test-dist/pages/cloudPhonesView.js";

installMiniDom();
const account = (id, label, phones) => ({ id, label, provider: "vmos", providerLabel: "VMOS Cloud", phones });
const phone = (name, deviceId, extra = {}) => ({ remoteId: "same-remote-id", name, deviceId, keep: !!deviceId, state: deviceId ? "connected" : "off", ...extra });
const create = (gw) => createCloudPhonesView(new GatewayClient({ token: "fixture", fetch: gw.fetch }),
  { later: () => () => {} });
const button = (root, label) => root.querySelectorAll("button").find((b) => b.textContent === label);

test("V6 flattens provider phones into one truthful inventory and keeps viewing read-only", async () => {
  const gw = fakeGateway({ "GET /v1/cloud": () => ({ ssh: true, accounts: [
    account("one", "Studio", [phone("Test handset", "exact-device")]),
    account("two", "Office", [phone("Test handset", null)]),
  ] }) });
  const view = create(gw);
  await flush();
  const rows = view.element.querySelectorAll("li");
  assert.equal(rows.length, 2);
  assert.match(rows[0].textContent, /Test handsetStudio · VMOS CloudConnected/);
  assert.match(rows[1].textContent, /Test handsetOffice · VMOS CloudNot kept/);
  assert.equal(rows[0].querySelectorAll("a").length, 1);
  assert.match(rows[0].querySelector("a").href, /exact-device/);
  assert.equal(rows[1].querySelectorAll("a").length, 0);
  assert.equal(view.element.querySelectorAll("input").length, 0);
  assert.deepEqual(gw.calls.map(({ method, path }) => [method, path]), [["GET", "/v1/cloud"]]);
  view.destroy();
});

test("V6 setup opens without writes, survives polling, and discards secrets on close", async () => {
  let label = "Studio";
  const gw = fakeGateway({ "GET /v1/cloud": () => ({ ssh: true, accounts: [account("one", label, [])] }) });
  const view = create(gw);
  await flush();
  button(view.element, "Add cloud phones").click();
  const secret = view.element.querySelectorAll("input").find((input) => input.type === "password");
  secret.value = "fixture-only draft";
  label = "Changed provider fixture";
  await view.refresh();
  assert.equal(view.element.querySelectorAll("input").find((input) => input.type === "password"), secret);
  assert.equal(secret.value, "fixture-only draft");
  assert.match(view.element.textContent, /Changed provider fixture/);
  button(view.element, "Close setup").click();
  assert.equal(view.element.querySelectorAll("input").length, 0);
  button(view.element, "Add cloud phones").click();
  assert.equal(view.element.querySelectorAll("input").find((input) => input.type === "password").value, "");
  assert.equal(gw.calls.some((c) => c.method === "POST"), false);
  view.destroy();
});

test("V6 distinguishes unavailable, empty, stale and recovered inventory", async () => {
  let fail = true;
  const gw = fakeGateway({ "GET /v1/cloud": () => fail ? json({}, 503) : ({ ssh: true, accounts: [] }) });
  const view = create(gw);
  await flush();
  assert.match(view.element.textContent, /Couldn’t load cloud inventory/);
  assert.doesNotMatch(view.element.textContent, /Connect VMOS/);
  fail = false;
  button(view.element, "Retry inventory").click();
  await flush();
  assert.match(view.element.textContent, /Connect VMOS/);
  fail = true;
  await view.refresh();
  assert.match(view.element.textContent, /Showing the last known state/);
  assert.equal(gw.calls.some((c) => c.method === "POST"), false);
  view.destroy();
});
