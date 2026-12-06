import test from "node:test";
import assert from "node:assert/strict";
import { installMiniDom } from "./helpers/mini-dom.mjs";
import { fakeGateway, flush } from "./helpers/fakeGateway.mjs";
import { GatewayClient } from "../.test-dist/services/gateway.js";
import { parseApproval, parseTask } from "../.test-dist/services/command.js";
import { taskQueue } from "../.test-dist/pages/taskQueueModel.js";
import { createCommandPage } from "../.test-dist/pages/commandPage.js";

const ask = { id: "apv_1", taskId: "tsk_1", title: "Where should I save?", kind: "question", text: "Choose a folder", choices: ["Downloads"], deviceId: "phone-a", answerHere: true, state: "open", createdAt: 20 };
const approval = { id: "apv_2", taskId: "tsk_2", title: "Review send", kind: "approval", text: "Review", gate: "send", send: { recipient:"Sample", text:"Hello", app:"Notes" }, deviceId: "phone-b", approvableHere: true, answerHere: true, state: "open", createdAt: 21 };
const work = { id: "tsk_1", title: "Export", deviceId: "phone-a", status: "needs_you", createdAt: 1 };

test("merged queue puts open requests first, removes only exact linked duplicates, and filters expired requests", () => {
  const items = taskQueue([approval, ask, { ...approval, id: "old", expiresAt: 50 }].map(parseApproval), [work, { ...work, id: "tsk_2" }, { id: "done", status: "succeeded", createdAt: 3 }].map(parseTask), 100);
  assert.deepEqual(items.map((n) => n.key), ["approval:apv_2:phone-b", "approval:apv_1:phone-a", "task:tsk_2", "task:done"]);
  assert.deepEqual(items.map((n) => n.kind), ["approval", "needs", "needs", "task"]);
  assert.equal(items[3].filter, "history");
});

test("workspace Tasks and legacy Approvals show one queue; preview waits for selection and stale exact actions cannot run", async () => {
  installMiniDom();
  for (const route of ["tasks", "approvals"]) {
    let approvals = [approval, ask];
    let refresh;
    const g = fakeGateway({
      "GET /v1/cc/overview": () => ({}),
      "GET /v1/cc/accounts": () => ({ accounts: [] }),
      "GET /v1/cc/approvals": () => ({ approvals }),
      "GET /v1/cc/tasks": () => ({ tasks: [work, { ...work, id: "other", title: "Offline task", status: "waiting_device" }] }),
      "GET /v1/cc/approvals/timeouts": () => ({}),
      "POST /v1/cc/approvals/apv_2/answer": () => ({ handled: true }),
    });
    const ctx = { client: new GatewayClient({ token: "t", fetch: g.fetch }), devices:[{id:"phone-a",name:"Pixel"},{id:"phone-b",name:"Pixel"}], devicesError:null, navigate() {} };
    const page = createCommandPage(ctx,route,{ workspace:true, scheduleRefresh: fn => { refresh=fn; return () => {}; } });
    try {
      await flush();
      const rows = page.element.querySelectorAll(".v6-queue-row");
      assert.equal(rows.length,3);
      assert.match(rows[0].getAttribute("aria-label"),/^Approval: Review send · Pixel · 2 of 2$/);
      assert.match(rows[1].getAttribute("aria-label"),/^Needs you · Question:/);
      assert.equal(page.element.querySelector(".queue-screen-preview"),null);
      rows[0].click();
      assert.equal(page.element.querySelector(".v6-queue-detail-title").textContent,"Review send");
      assert.ok(page.element.querySelector(".queue-screen-preview"));
      const button = page.element.querySelectorAll("button").find((b) => b.textContent === "Approve and send");
      approvals = [ask];
      refresh();
      await flush();
      assert.equal(page.element.querySelector(".queue-screen-preview"),null);
      assert.match(page.element.querySelector(".v6-queue-detail").textContent,/no longer waiting/);
      button.click();
      await flush();
      assert.equal(g.calls.filter(c => c.method === "POST").length,0);
    } finally { page.destroy(); }
  }
});
