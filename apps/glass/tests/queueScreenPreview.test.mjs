import test from "node:test";
import assert from "node:assert/strict";
import { installMiniDom } from "./helpers/mini-dom.mjs";
import { createQueueScreenPreview, previewTarget } from "../.test-dist/pages/queueScreenPreview.js";

const ready = (id, opts = {}) => ({id, name:"Office Pixel", mobileVersion:"5.0.0-alpha.157", paired:true, state:"CONNECTED", aiTrust:"TRUSTED", sessionReady:true, usb:"USB_AUTHORIZED", transport:"USB", ...opts});
const alpha = ready("alpha");
const beta = ready("beta");
const context = {devices:[alpha,beta], device:alpha, devicesError:null, client:{}};

test("preview resolves the exact reported phone, never the active or similarly named one", () => {
  assert.equal(previewTarget(context, "beta").device.id, "beta");
  assert.equal(previewTarget(context, "absent").device, undefined);
  assert.equal(previewTarget(context).device, undefined);
  assert.equal(previewTarget(context, "beta", {restricted:true}).device, undefined);
  assert.equal(previewTarget(context, "beta", {pc:true}).device, undefined);
  assert.equal(previewTarget(context, "beta", {devicesError:true}).device, undefined);
  for (const bad of [{paired:false}, {sessionReady:false}, {aiTrust:"REVOKED"}, {state:"DISCONNECTED"}, {usb:"USB_UNAUTHORIZED"}]) {
    assert.equal(previewTarget(context, "beta", {devices:[alpha,ready("beta",bad)]}).device, undefined);
  }
});

test("only explicit selected targets open watch-only streams; changes and privacy close the previous stream", () => {
  const doc = installMiniDom();
  let stopped = 0;
  const opened = [];
  const preview = createQueueScreenPreview(context, (config) => {
    opened.push(config);
    return {element:doc.createElement("section"), destroy:() => stopped++};
  });
  assert.equal(opened.length,0);
  preview.update("beta");
  preview.update("beta", {devices:[alpha,ready("beta")]});
  assert.deepEqual(opened.map(item=>[item.deviceId,item.initialProfile]),[["beta","thumbnail"]]);
  preview.update("beta", {restricted:true});
  assert.equal(stopped,1);
  assert.match(preview.element.textContent,/private step/);
  preview.update(null,{pc:true});
  assert.match(preview.element.textContent,/doesn’t share/);
  assert.equal(opened.length,1);
  preview.update("alpha");
  assert.equal(opened.length,2);
  preview.destroy();
  assert.equal(stopped,2);
  preview.update("alpha");
  assert.equal(opened.length,2);
});
