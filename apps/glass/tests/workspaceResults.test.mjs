import test from "node:test";
import assert from "node:assert/strict";
import { installMiniDom } from "./helpers/mini-dom.mjs";
import { parseResult } from "../.test-dist/services/command.js";
import { createWorkspaceResults, receiptCostLabel, receiptEvidenceHref } from "../.test-dist/pages/workspaceResults.js";

const raw = { id: "run-local-42", missionId: "mission-phone-42", deviceId: "d1", title: "Export weekly notes",
  taskId: "task-42", status: "failed", startedAt: 1765000000000, endedAt: 1765000012000,
  turns: 2, summary: "Stopped at export.", cause: "Export button not present." };

test("results do not guess a trace from the gateway id or phone mission id", () => {
  for (const patch of [{}, { evidenceRunId: raw.id }, { evidenceRunId: raw.missionId },
    { evidenceRunId: "bad trace" }, { evidenceRunId: "detected-trace-id", deviceId: "" },
    { evidenceRunId: "detected-trace-id", deviceId: "wrong / syntax" }]) {
    assert.equal(receiptEvidenceHref(parseResult({ ...raw, ...patch })), null);
  }
  assert.equal(receiptEvidenceHref(parseResult({ ...raw, evidenceRunId: "detected-trace-id", deviceId: "phone:usb-2" })),
    "#/runs/detected-trace-id?device=phone%3Ausb-2");
});

test("reported zero, unknown, still measuring and provisional cost are distinct", () => {
  assert.equal(receiptCostLabel(parseResult({ ...raw, costUsd: 0 })), "$0.00");
  for (const costUsd of [undefined, null, "0", -1, Infinity]) {
    assert.equal(receiptCostLabel(parseResult({ ...raw, costUsd })), "Cost not recorded");
  }
  assert.equal(receiptCostLabel(parseResult({ ...raw, status: "running", costUsd: 0 })), "Cost still measuring");
  assert.equal(receiptCostLabel(parseResult({ ...raw, status: "running", costUsd: 0.015 })), "$0.015 so far");
});

test("receipts keep filters on reopen, retain disclosures on newer data, and say whether proof exists", () => {
  installMiniDom();
  const client = {};
  const name = () => "Office Pixel";
  const first = createWorkspaceResults(client, name);
  const known = parseResult({ ...raw, evidenceRunId: "detected-trace-id", costUsd: 0 });
  const other = parseResult({ ...raw, id: "run-local-43", taskId: "task-43", title: "Read folder titles", status: "succeeded" });
  first.update([known, other]);
  assert.match(first.element.textContent, /Reported cost \$0\.00/);
  assert.match(first.element.textContent, /No run evidence link/);
  const target = first.element.querySelector(".v6-receipt-evidence");
  assert.equal(target.href, "#/runs/detected-trace-id?device=d1");
  assert.match(target.getAttribute("aria-label"), /Office Pixel/);
  first.element.querySelector('[data-mgr-filter="failed"]').click();
  assert.equal(first.element.querySelectorAll(".v6-receipt").length, 1);
  assert.equal(first.element.querySelector('[data-mgr-filter="failed"]').getAttribute("aria-pressed"), "true");
  const detail = first.element.querySelector(".v6-receipt-details");
  detail.open = true;
  detail.dispatchEvent({ type: "toggle" });
  first.update([{ ...known, summary: "New outcome" }, other]);
  assert.match(first.element.textContent, /New outcome/);
  assert.equal(first.element.querySelector(".v6-receipt-details").open, true);
  const restored = createWorkspaceResults(client, name);
  restored.update([known, other]);
  assert.equal(restored.element.querySelectorAll(".v6-receipt").length, 1);
  assert.equal(restored.element.querySelector(".v6-receipt-details").open, true);
  restored.update([other]);
  assert.match(restored.element.textContent, /No failed results/);
});
