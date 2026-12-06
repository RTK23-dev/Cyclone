import test from "node:test";
import assert from "node:assert/strict";
import { installMiniDom } from "./helpers/mini-dom.mjs";
import { icon, identitySlot, paintLabeledIcon, paintPageIcon, pageIconLabel } from "../.test-dist/ui/icons.js";

test("Tabler is a local, inherited, non-interactive 24px icon", () => {
  installMiniDom();
  const graphic = icon("phone");
  assert.equal(graphic.getAttribute("viewBox"), "0 0 24 24");
  assert.equal(graphic.getAttribute("stroke"), "currentColor");
  assert.equal(graphic.getAttribute("stroke-width"), "2");
  assert.equal(graphic.getAttribute("focusable"), "false");
  assert.equal(graphic.getAttribute("aria-hidden"), "true");
  assert.ok(graphic.children.length > 0);
});

test("mapped legacy choices use vectors, with text fallback for custom identities", () => {
  installMiniDom();
  const elem = identitySlot("span", "", "🗓️");
  assert.equal(elem.textContent, "");
  assert.ok(elem.querySelector("svg"));
  assert.equal(pageIconLabel("🗓️"), "Calendar");
  paintPageIcon(elem, "🐝");
  assert.equal(elem.textContent, "🐝");
  assert.equal(elem.querySelector("svg"), null);
  paintPageIcon(elem, "__proto__");
  assert.equal(elem.textContent, "__proto__");
  paintPageIcon(elem, "");
  assert.ok(elem.querySelector("svg"));
});

test("graphics never replace an action's meaningful label", () => {
  installMiniDom();
  const button = document.createElement("button");
  paintLabeledIcon(button, "chat", "Ask AI");
  assert.equal(button.textContent, "Ask AI");
  assert.ok(button.querySelector("svg"));
});
