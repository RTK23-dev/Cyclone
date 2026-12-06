import test from "node:test";
import assert from "node:assert/strict";
import { installMiniDom } from "./helpers/mini-dom.mjs";
import { appIdentityIcon, appIdentityIconName } from "../.test-dist/ui/appIdentity.js";

test("app identity uses exact packages, with deterministic browser and app fallbacks", () => {
  assert.equal(appIdentityIconName("package:com.google.android.gm"), "email");
  assert.equal(appIdentityIconName("package:com.google.android.apps.maps"), "map");
  assert.equal(appIdentityIconName("package:com.google.android.gm.lookalike"), "apps");
  assert.equal(appIdentityIconName("package:com.madeup.camera"), "apps");
  assert.equal(appIdentityIconName("chrome:https://example.invalid"), "globe");
  assert.equal(appIdentityIconName("package:constructor"), "apps");
});

test("app identity is decorative local SVG, never a remote image or textual initial", () => {
  installMiniDom();
  const header = appIdentityIcon("chrome:https://example.invalid", "header");
  assert.equal(header.getAttribute("aria-hidden"), "true");
  for (const cls of ["app-avatar", "lg", "web"]) assert.equal(header.classList.contains(cls), true);
  assert.equal(header.textContent, "");
  assert.equal(header.querySelector("img"), null);
  const local = header.querySelector("svg");
  assert.equal(local.getAttribute("focusable"), "false");
  assert.ok(local.querySelectorAll("path").length > 0);
});

test("catalog, Map, and Knowledge use the same icon beside an unchanged app label", async () => {
  installMiniDom();
  const { fakeGateway, flush, READY_DEVICE } = await import("./helpers/fakeGateway.mjs");
  const { GatewayClient } = await import("../.test-dist/services/gateway.js");
  const { parseDevice } = await import("../.test-dist/services/devices.js");
  const { createAppsPage } = await import("../.test-dist/pages/appsPage.js");
  const { createAppPage } = await import("../.test-dist/pages/appPage.js");
  const { createAppKnowledgePage } = await import("../.test-dist/pages/appKnowledgePage.js");

  const placeId = "package:com.google.android.gm";
  const label = "Sample mail client";
  const g = fakeGateway({ "GET /v1/devices/d1/apps": () => ({
    apps: [{ label, placeId, packageName: "com.google.android.gm", installed: true, mapStatus: "unmapped" }],
  }) });
  const device = parseDevice(READY_DEVICE);
  const ctx = { client: new GatewayClient({ token: "fixture", fetch: g.fetch }), devices: [device], device, version: "fixture", devicesError: null,
    navigate() {}, selectDevice() {}, refreshDevices: async () => {} };
  const views = [
    createAppsPage(ctx, { name: "apps" }),
    createAppPage(ctx, { name: "app", placeId, tab: "map" }, { fetch: g.fetch, setTimer: () => 1, clearTimer() {} }),
    createAppKnowledgePage(ctx, { name: "app", placeId, tab: "scenarios" }, { fetch: g.fetch }),
  ];
  try {
    await flush();
    for (const { element } of views) {
      const glyph = element.querySelector(".app-avatar");
      assert.equal(glyph.dataset.appIcon, "email");
      assert.equal(glyph.textContent, "");
      assert.match(element.textContent, /Sample mail client/);
    }
  } finally {
    views.forEach(page => page.destroy());
  }
});
