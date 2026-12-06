import test from "node:test";
import assert from "node:assert/strict";
import { installMiniDom } from "./helpers/mini-dom.mjs";
import { createV6Accounts } from "../.test-dist/pages/v6Accounts.js";
const devices=[{id:"pixel-usb",name:"Studio Pixel"},{id:"pixel-cloud",name:"Studio Pixel · Cloud"}];
const first={id:"account-1",handle:"Northline",service:"Payfix",allowedDevices:["pixel-usb"],status:"paused",ownerBasis:"company",twofa:"none",notes:"",lastOutcome:null,locked:false,vaultItems:1};
const second={...first,id:"account-2",allowedDevices:["pixel-cloud"],status:"active",vaultItems:2};
const setup=() => {
  const doc = installMiniDom();
  HTMLElement.prototype.focus = function () { doc.activeElement = this; };
  doc.activeElement = null;
  const writes=[];
  const view=createV6Accounts({devices,navigate:r=>writes.push(["navigate",r])},{
    reload(){writes.push(["retry"]);},
    async change(...args){writes.push(["change",...args]);return true;},
    async remove(...args){writes.push(["remove",...args]);return true;}
  });
  const button=(name)=>view.element.querySelectorAll("button").find(b=>b.textContent===name);
  const rows=()=>view.element.querySelectorAll(".v6-account-row");
  return {view,writes,button,rows};
};
test("opening a same-named account inspects the exact encrypted count and never writes",()=>{
  const {view,writes,button,rows}=setup();
  view.update({devices,accounts:[first,second],issue:null});
  const search=view.element.querySelector("input");
  search.value="northline";
  search.dispatchEvent({type:"input"});
  assert.equal(rows().length,2);
  rows()[1].click();
  assert.match(view.element.querySelector(".v6-accounts-detail").textContent,/2 encrypted items/);
  button("Back to accounts").click();
  assert.equal(document.activeElement.dataset.accountId,"account-2");
  assert.equal(search.value,"northline");
  assert.deepEqual(writes,[]);
});
test("stale Accounts stays visible, disables mutations, and requires exact confirmation after recovery", async()=>{
  const {view,writes,button,rows}=setup();
  view.update({devices,accounts:[first,second],issue:null});
  rows()[1].click();
  view.update({devices,accounts:[first,second],issue:"stale"});
  assert.equal(rows().length,2);
  assert.match(view.element.textContent,/Showing last loaded accounts/);
  assert.equal(button("Remove account").disabled,true);
  view.update({devices,accounts:[first,second],issue:null});
  button("Remove account").click();
  assert.deepEqual(writes,[]);
  button("Keep account").click();
  assert.deepEqual(writes,[]);
  button("Remove account").click();
  button("Confirm removal").click();
  await Promise.resolve();
  assert.deepEqual(writes,[["remove","account-2"]]);
});

test("changing account scope hides an unrelated inspector and a dropped phone does not widen scope",()=>{
  const {view,writes,rows}=setup();
  view.update({devices,accounts:[first,second],issue:null});
  rows()[0].click();
  const phone=view.element.querySelectorAll("select")[0];
  phone.value="pixel-cloud";
  phone.dispatchEvent({type:"change"});
  assert.equal(view.element.querySelector(".v6-accounts-detail").hidden,true);
  assert.deepEqual(rows().map(row=>row.dataset.accountId),["account-2"]);
  view.update({devices:[devices[0]],accounts:[first,second],issue:"stale"});
  assert.equal(phone.value,"pixel-cloud");
  assert.match(phone.textContent,/Studio Pixel · Cloud \(unavailable\)/);
  assert.deepEqual(rows().map(row=>row.dataset.accountId),["account-2"]);
  assert.deepEqual(writes,[]);
});

test("duplicate phones have distinct exact scope and an interrupted removal is never re-armed by recovery",()=>{
  const {view,writes,button,rows}=setup();
  const fleet=[{...devices[0],connectionLabel:"USB cable"},{...devices[1],name:"Studio Pixel",connectionLabel:"Cloud instance"}];
  view.update({devices:fleet,accounts:[first,second],issue:null});
  const options=view.element.querySelectorAll("select")[0].querySelectorAll("option");
  assert.match(options[1].textContent,/USB cable/);
  assert.match(options[2].textContent,/Cloud instance/);
  assert.match(rows()[1].textContent,/Cloud instance/);
  rows()[1].click();
  button("Remove account").click();
  assert.equal(document.activeElement.textContent,"Keep account");
  button("Keep account").click();
  assert.equal(document.activeElement.textContent,"Remove account");
  assert.equal(view.element.querySelector(".v6-account-secondary").open,true);
  button("Remove account").click();
  assert.ok(button("Confirm removal"));
  view.update({devices:fleet,accounts:[first,second],issue:"stale"});
  assert.equal(button("Confirm removal"),undefined);
  assert.equal(button("Remove account").disabled,true);
  view.update({devices:fleet,accounts:[first,second],issue:null});
  assert.equal(button("Confirm removal"),undefined);
  assert.equal(button("Remove account").disabled,false);
  assert.deepEqual(writes,[]);
});
