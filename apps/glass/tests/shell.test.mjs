import test from "node:test";
import assert from "node:assert/strict";
import { installMiniDom } from "./helpers/mini-dom.mjs";
import { GlassApp } from "../.test-dist/app.js";
import { GatewayClient } from "../.test-dist/services/gateway.js";
import { flush } from "./helpers/fakeGateway.mjs";

const READY = { deviceId: "d1", name: "Pixel 8", state: "READY", paired: true, planes: { aiTrust: "TRUSTED" }, mobileVersion: "5.0.0-alpha.7.dev1" };

function start({ devices = [READY], hash = "#/apps", fail = null, catalog = [], replaceMode = "normal" } = {}) {
  installMiniDom();
  const root = document.createElement("div");
  const location = { hash };
  const listeners = [];
  const storage = new Map();
  const client = new GatewayClient({
    token: "t",
    fetch: async (url) => {
      if (fail) return new Response(JSON.stringify(fail.body ?? {}), { status: fail.status });
      if (url === "/v1/fleet") return new Response(JSON.stringify({ devices }), { status: 200 });
      if (/^\/v1\/devices\/d[12]\/apps$/.test(url)) return new Response(JSON.stringify({ apps: catalog, truncated: false }), { status: 200 });
      return new Response(JSON.stringify({ detail: { code: "NOT_FOUND", message: url } }), { status: 404 });
    },
  });
  const app = new GlassApp({
    root,
    client,
    version: "1.0.0-alpha.1",
    location,
    storage: { getItem: (k) => storage.get(k) ?? null, setItem: (k, v) => storage.set(k, v) },
    setHash: (h) => {
      location.hash = h;
      listeners.forEach((fn) => fn());
    },
    replaceHash: (h) => {
      if (replaceMode === "throws") throw new DOMException("Too many updates", "SecurityError");
      if (replaceMode !== "ignored") location.hash = h;
    },
    onHashChange: (fn) => {
      listeners.push(fn);
      return () => {};
    },
    setInterval: () => 1,
    clearInterval() {},
  });
  return { app, root, location, storage };
}

test("shell renders brand, phone picker and nav, and marks the active section", async () => {
  const { app, root } = start();
  await app.start();
  assert.match(root.textContent, /Cyclone Glass/);
  assert.match(root.textContent, /1\.0\.0-alpha\.1/);
  assert.match(root.querySelector(".device-picker").textContent, /Connected/);
  assert.doesNotMatch(root.querySelector(".device-picker").textContent, /alpha/);
  const active = root.querySelector(".nav-item.active");
  assert.equal(active.dataset.section, "apps");
  assert.match(root.querySelector(".page-title").textContent, /Apps/);
  app.stop();
});

test("navigation swaps pages; app routes keep Apps active", async () => {
  const { app, root, location } = start();
  await app.start();
  location.hash = "#/settings";
  app["onHashChange"]();
  assert.match(root.querySelector(".page-title").textContent, /Settings/);
  assert.match(root.textContent, /Gateway connected/);
  assert.doesNotMatch(root.textContent, /Cyclone Mobile runs every decision/);
  location.hash = "#/apps/package%3Acom.google.android.gm/map";
  app["onHashChange"]();
  assert.equal(root.querySelector(".nav-item.active").dataset.section, "apps");
  app.stop();
});

test("honest states: gateway down, expired session, no phone, old Cyclone", async () => {
  let s = start({ fail: { status: 503, body: { detail: { code: "PROVIDER_UNAVAILABLE", message: "x" } } } });
  await s.app.start();
  assert.match(s.root.textContent, /gateway is not answering/);
  s = start({ fail: { status: 401 } });
  await s.app.start();
  assert.match(s.root.textContent, /session has ended/);
  s = start({ devices: [] });
  await s.app.start();
  assert.match(s.root.textContent, /No phone connected/);
  s = start({ devices: [{ ...READY, mobileVersion: "4.8.0" }] });
  await s.app.start();
  assert.match(s.root.textContent, /Update Cyclone on the phone/);
});

test("choosing a phone is remembered for the tab", async () => {
  const other = { ...READY, deviceId: "d2", name: "Pixel 7" };
  const { app, storage, root } = start({ devices: [READY, other] });
  await app.start();
  app["selectDevice"]("d2");
  assert.equal(storage.get("cyclone.glass.device.v1"), "d2");
  assert.match(root.querySelector(".device-picker").textContent, /Pixel 7/);
});

test("like WhatsApp Web: with no connected phone, Glass opens on Devices; with one, on Home", async () => {
  let s = start({ devices: [{ deviceId: "d2", name: "Galaxy", state: "UNPAIRED", paired: false }], hash: "#/" });
  await s.app.start();
  assert.equal(s.location.hash, "#/devices");
  assert.match(s.root.querySelector(".page-title").textContent, /Devices/);
  assert.equal(s.root.querySelector(".nav-item.active").dataset.section, "devices");
  s.app.stop();
  s = start({ hash: "#/" });
  await s.app.start();
  assert.match(s.root.querySelector(".page-title").textContent, /Home/);
  s.app.stop();
  // A phone that is not connected yet links directly to the exact phone’s management view.
  s = start({ devices: [{ deviceId: "d2", name: "Galaxy", state: "UNPAIRED", paired: false }], hash: "#/apps" });
  await s.app.start();
  assert.match(s.root.textContent, /not connected to Glass yet/);
  assert.match(s.root.textContent, /Connect this phone/);
  s.root.querySelectorAll("button").find((button) => button.textContent.includes("Connect this phone")).click();
  assert.equal(s.location.hash, "#/devices/manage/d2");
  s.app.stop();
});

test("workbench modes keep their last route and the sidebar is independently collapsible", async () => {
  const { app, root, location } = start({ hash: "#/runs" });
  await app.start();
  const toolbar = root.querySelector(".workbench-toolbar");
  const byName = (name) => [...toolbar.querySelectorAll("button")].find((button) => button.getAttribute("aria-label") === name);
  const toggle = byName("Toggle sidebar");
  assert.equal(toggle.getAttribute("aria-expanded"), "true");
  toggle.click();
  assert.equal(toggle.getAttribute("aria-expanded"), "false");
  assert.ok(root.classList.contains("workbench-sidebar-hidden"));
  toggle.click();
  assert.ok(!root.classList.contains("workbench-sidebar-hidden"));
  byName("Workspace").click();
  assert.equal(location.hash, "#/command/home");
  assert.equal(byName("Workspace").getAttribute("aria-pressed"), "true");
  byName("Monitor").click();
  assert.equal(location.hash, "#/runs");
  assert.equal(byName("Monitor").getAttribute("aria-pressed"), "true");
  app.stop();
});


test("catalog deep-link restores controls, writes in place, and restores after returning", async () => {
  const { app, location, root } = start({ hash: "#/apps?filter=web&sort=name&q=old+search" });
  await app.start();
  const search = () => root.querySelector(".search-input");
  const chip = (id) => root.querySelectorAll(".segment").find((node) => node.dataset.id === id);
  const initial = search();
  assert.equal(initial.value, "old search");
  assert.equal(chip("web").getAttribute("aria-selected"), "true");
  assert.equal(chip("name").getAttribute("aria-selected"), "true");
  initial.value = "Clock & café";
  initial.dispatchEvent({ type: "input" });
  chip("unmapped").click();
  assert.equal(search(), initial, "typing and filters leave the original search mounted");
  const edited = location.hash;
  assert.equal(edited, "#/apps?filter=unmapped&sort=name&q=Clock+%26+caf%C3%A9");
  location.hash = "#/settings";
  app["onHashChange"]();
  location.hash = edited;
  app["onHashChange"]();
  assert.equal(search().value, "Clock & café");
  assert.equal(chip("unmapped").getAttribute("aria-selected"), "true");
  app.stop();
});


for (const replaceMode of ["throws", "ignored"]) {
  test(`App search still updates locally when history ${replaceMode}`, async () => {
    const { app, location, root } = start({ replaceMode, hash: "#/apps?q=clock", catalog: [{ placeId: "package:com.example.clock", label: "Clock" }] });
    await app.start();
    await flush();
    try {
      const selector = ".page-apps .search-input";
      const search = root.querySelector(selector);
      assert.equal(search.value, "clock");
      assert.equal(root.querySelectorAll(".page-apps a.app-row").length, 1);
      search.value = "not a match";
      assert.doesNotThrow(() => search.dispatchEvent({ type: "input" }));
      assert.match(root.querySelector(".page-apps").textContent, /No apps match/);
      assert.equal(location.hash, "#/apps?q=clock");
      app["onHashChange"]();
      assert.equal(root.querySelector(selector), search, "same actual hash must not remount the catalog");
      search.value = "clock";
      search.dispatchEvent({ type: "input" });
      assert.equal(root.querySelectorAll(".page-apps a.app-row").length, 1);
    } finally { app.stop(); }
  });
}
