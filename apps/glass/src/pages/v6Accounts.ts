import type { GlassContext } from "../app.js";
import { basisLabel, twofaLabel, type CcAccount } from "../services/command.js";
import { actionButton, chip, emptyState, searchInput } from "../ui/components.js";
import { phoneDisplayLabel } from "../services/devices.js";
import { el, setChildren } from "../ui/dom.js";

export type AccountsUpdate = { accounts: readonly CcAccount[]; devices: GlassContext["devices"]; issue: "loading" | "stale" | "unavailable" | null };

export function createV6Accounts(ctx: GlassContext, options: {
  reload: () => void;
  change: (id: string, status: "active" | "paused") => Promise<boolean>;
  remove: (id: string) => Promise<boolean>;
}) {
  const element = el("section", "v6-accounts");
  const toolbar = el("div", "v6-accounts-toolbar");
  const list = el("div", "v6-accounts-list");
  const detail = el("div", "v6-accounts-detail");
  const base = el("div", "v6-accounts-grid");
  const issue = el("div", "v6-accounts-issue");
  issue.setAttribute("role", "status");
  const phone = el("select", "cc-input");
  phone.setAttribute("aria-label", "Filter by phone");
  const state = el("select", "cc-input");
  state.setAttribute("aria-label", "Filter by account state");
  const opt = (value: string, label: string) => {const option = el("option", undefined, label); option.value = value; return option;};
  state.append(opt("", "All states"), opt("active", "Active"), opt("paused", "Paused"));
  let data: AccountsUpdate = { accounts: [], devices: ctx.devices, issue: "loading" };
  let query = "", phoneId = "", selected: string | null = null, catalogKey = "", detailKey = "", issueKey = "";
  let confirming: string | null = null;
  let settingsOpen = false;
  let busy: string | null = null;
  let phoneLabel = "";
  function filtersChanged() {
    // When the user explicitly changes scope, don't leave an unrelated account
    // inspector covering the filtered results on a narrow panel.
    if (selected && !show().some((a)=>a.id===selected)) {selected=null; confirming=null; settingsOpen=false;}
    draw();
  }
  const search = searchInput("Search accounts", (value) => {query = value; filtersChanged();});
  phone.addEventListener("change", () => {
    phoneId = phone.value;
    const exact = data.devices.find((d)=>d.id===phoneId);
    if (exact) phoneLabel=phoneDisplayLabel(exact,data.devices);
    filtersChanged();
  });
  state.addEventListener("change", filtersChanged);
  toolbar.append(search, phone, state);
  base.append(list, detail);
  element.append(issue, toolbar, base);
  const scope = (a: CcAccount) => a.allowedDevices.length
    ? a.allowedDevices.map((id) => {
        const d = data.devices.find((entry) => entry.id === id);
        return d ? phoneDisplayLabel(d,data.devices) : "Unavailable phone";
      }).join(", ")
    : "Any authorized phone";
  const label = (a: CcAccount) => a.locked ? "In use" : a.status === "paused" ? "Paused" : a.lastOutcome === "failed" ? "Last task failed" : "Active";
  const tone = (a: CcAccount) => a.locked ? "accent" : a.status === "paused" ? "neutral" : a.lastOutcome === "failed" ? "warning" : "success";
  const show = () => data.accounts.filter((a) =>
    (!state.value || a.status === state.value) && (!phoneId || a.allowedDevices.includes(phoneId)) &&
      (!query || [a.handle,a.service,scope(a)].some((v) => v.toLowerCase().includes(query.trim().toLowerCase()))));
  const open = (id: string) => {
    if (!data.accounts.some((entry) => entry.id === id)) return;
    if (!show().some((entry) => entry.id === id)) {
      query = ""; phoneId = ""; phone.value = ""; state.value = "";
      const input = search.querySelector<HTMLInputElement>("input") ?? (search as unknown as HTMLInputElement);
      input.value = "";
    }
    selected = id; confirming = null; settingsOpen = false; draw();
    detail.querySelector<HTMLElement>("h2")?.focus();
  };
  const buttonFor = (id: string) => [...list.querySelectorAll<HTMLButtonElement>("button")].find((item) => item.dataset.accountId === id);
  const close = () => {
    const id = selected; selected = null; confirming = null; settingsOpen = false; draw();
    const target = (id ? buttonFor(id) : null) ?? search.querySelector<HTMLInputElement>("input");
    target?.focus();
  };
  function draw() {
    if (issueKey !== String(data.issue)) {
      issueKey = String(data.issue);
      const copy = data.issue === "loading" ? "Loading accounts…" : data.issue === "stale" ? "Couldn’t refresh. Showing last loaded accounts." : data.issue === "unavailable" ? "Accounts aren’t available right now." : "";
      const retry = actionButton("Retry", {variant:"ghost"});
      retry.addEventListener("click", options.reload);
      setChildren(issue, ...(copy ? [el("span", undefined, copy), ...(data.issue === "loading" ? [] : [retry])] : []));
      issue.hidden = !copy;
    }
    const devicesKey = JSON.stringify(data.devices.map(d => [d.id,phoneDisplayLabel(d,data.devices)]));
    if (phone.dataset.signature !== devicesKey) {
      phone.dataset.signature = devicesKey;
      const selectedPhone = data.devices.find(d=>d.id===phoneId);
      if (selectedPhone) phoneLabel=phoneDisplayLabel(selectedPhone,data.devices);
      // Do not widen a selected phone's scope silently if it drops out of the fleet.
      const missing = phoneId && !selectedPhone ? [opt(phoneId, `${phoneLabel || "Selected phone"} (unavailable)`)] : [];
      setChildren(phone, opt("", "All phones"), ...data.devices.map(d=>opt(d.id,phoneDisplayLabel(d,data.devices))), ...missing);
      phone.value = phoneId;
    }
    const shown = show();
    const nextCatalog = JSON.stringify([data.issue === "loading",data.issue === "unavailable", selected, shown.map(a=>[a.id,a.handle,a.service,scope(a),label(a)])]);
    if (catalogKey !== nextCatalog) {
      catalogKey = nextCatalog;
      const focused = [...list.querySelectorAll<HTMLButtonElement>("button")].find(b=>b===document.activeElement)?.dataset.accountId;
      const rows = shown.map((a) => {
        const row = el("button", "v6-account-row");
        row.type = "button"; row.dataset.accountId = a.id;
        row.setAttribute("aria-expanded", String(a.id === selected));
        const name = el("span", "v6-account-name"); name.append(el("strong", undefined, a.handle), el("span", "muted", a.service));
        row.append(name, el("span", "v6-account-scope muted", scope(a)), chip(label(a),tone(a)));
        row.addEventListener("click", () => open(a.id));
        return row;
      });
      const headings = el("div", "v6-account-captions");
      headings.setAttribute("aria-hidden", "true");
      headings.append(el("span",undefined,"Account"),el("span",undefined,"Phone access"),el("span",undefined,"Status"));
      const empty = data.issue === "loading" || data.issue === "unavailable" ? [] : [emptyState({icon:"user",title:data.accounts.length ? "No matching accounts" : "No accounts yet"})];
      setChildren(list, ...(rows.length ? [headings,...rows] : empty));
      if (focused && focused !== selected) buttonFor(focused)?.focus({preventScroll:true});
    }
    element.classList.toggle("v6-account-focused", Boolean(selected));
    const a = data.accounts.find(a=>a.id===selected);
    if (confirming && (!a || data.issue || a.locked) && !busy) confirming=null;
    const nextDetail = JSON.stringify([selected,a,a?scope(a):null,data.issue,confirming,busy]);
    if (detailKey === nextDetail) return;
    detailKey = nextDetail;
    const currentFocus = document.activeElement as HTMLElement | null;
    const restore = currentFocus && [...detail.querySelectorAll<HTMLElement>("[data-detail-focus]")].includes(currentFocus) ? currentFocus.dataset.detailFocus : null;
    detail.hidden = !selected;
    if (!selected) {setChildren(detail);return;}
    const back = actionButton("Back to accounts", {variant:"ghost"});
    back.dataset.detailFocus="back";
    back.addEventListener("click", close);
    if (!a) {
      setChildren(detail,back,el("h2",undefined,"Account unavailable"));
      if (restore) back.focus({preventScroll:true});
      return;
    }
    const heading = el("h2", undefined, a.handle); heading.tabIndex = -1; heading.dataset.detailFocus="title";
    const context = el("dl","v6-account-fields");
    const field = (k:string,v:string) => context.append(el("dt",undefined,k),el("dd",undefined,v));
    field("Phone access",scope(a)); field("Owner",basisLabel(a.ownerBasis)); field("Two-step sign-in",twofaLabel(a.twofa));
    field("Vault",a.vaultItems ? (a.vaultItems === 1 ? "1 encrypted item" : `${a.vaultItems} encrypted items`) : "No linked item");
    if (a.notes) field("Notes",a.notes);
    const vault = actionButton("Open Vault", {variant:"secondary"});
    vault.dataset.detailFocus="vault";
    vault.addEventListener("click", () => ctx.navigate({name:"command",tab:"vault"}));
    const actions = el("div","v6-account-actions"); actions.append(vault);
    const secondary = el("details","v6-account-secondary");
    const summary=el("summary",undefined,"Account settings");
    summary.dataset.detailFocus="settings";
    secondary.open = settingsOpen || confirming===a.id;
    secondary.append(summary);
    secondary.addEventListener("toggle",()=>{if (secondary.parentNode===detail) settingsOpen=secondary.open;});
    const change = actionButton(a.status==="paused"?"Set active":"Pause account",{variant:"ghost"});
    const remove = actionButton("Remove account",{variant:"ghost"});
    change.dataset.detailFocus="change"; remove.dataset.detailFocus="remove";
    change.disabled = remove.disabled = Boolean(busy || data.issue || a.locked);
    change.addEventListener("click", async () => {
      if (busy || data.issue || a.locked) return;
      busy=a.id; draw(); await options.change(a.id,a.status==="paused"?"active":"paused"); busy=null; draw();
    });
    remove.addEventListener("click", () => {
      if (data.issue || busy || a.locked) return;
      settingsOpen=true; confirming=a.id; draw();
      detail.querySelector<HTMLButtonElement>("[data-remove-cancel]")?.focus();
    });
    if(confirming===a.id){
      secondary.open=true;
      const confirm=actionButton("Confirm removal",{variant:"danger"});
      const cancel=actionButton("Keep account",{variant:"secondary"});
      cancel.dataset.removeCancel="true"; cancel.dataset.detailFocus="cancel"; confirm.dataset.detailFocus="confirm";
      confirm.disabled=Boolean(busy || data.issue || a.locked);
      cancel.disabled=Boolean(busy);
      const cancelRemoval=()=>{
        if (busy) return;
        confirming=null; settingsOpen=true; draw();
        detail.querySelector<HTMLElement>('[data-detail-focus="remove"]')?.focus();
      };
      cancel.addEventListener("click",cancelRemoval);
      secondary.addEventListener("keydown",(event)=>{
        if (event.key==="Escape" && !busy) {event.preventDefault();cancelRemoval();}
      });
      confirm.addEventListener("click",async()=>{
        if (busy || data.issue || a.locked || confirming!==a.id) return;
        busy=a.id;draw();
        if(await options.remove(a.id)){confirming=null;selected=null;settingsOpen=false;}
        busy=null;draw();
      });
      const confirmation=el("div","v6-account-confirm");
      confirmation.append(el("p","muted",`Remove ${a.handle} from Cyclone? This does not close the account at ${a.service}.`));
      const choices=el("div","v6-account-actions"); choices.append(cancel,confirm);
      confirmation.append(choices); secondary.append(confirmation);
    } else secondary.append(change,remove);
    const identity=el("div","v6-account-identity");
    identity.append(el("p","muted",a.service),chip(label(a),tone(a)));
    setChildren(detail,back,heading,identity,context,actions,secondary);
    if (restore) {
      const match = [...detail.querySelectorAll<HTMLElement>("[data-detail-focus]")]
        .find(node=>node.dataset.detailFocus===restore);
      const safeFocus = match && !match.hasAttribute("disabled") && !(match as HTMLButtonElement).disabled
        ? match : summary;
      safeFocus.focus({preventScroll:true});
    }
  }
  draw();
  return {element,update(next:AccountsUpdate){data=next;draw();},open};
}
