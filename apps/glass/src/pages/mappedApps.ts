import type { GlassContext } from "../app.js";
import { routeHref } from "../core/router.js";
import { appIdentityIcon } from "../ui/appIdentity.js";
import { actionButton, chip } from "../ui/components.js";
import { el, setChildren } from "../ui/dom.js";
import { createTableBlock, type TableBlockView } from "../workspace/tableView.js";

type MapEntry = { package: string; app: string; deviceId: string; complete: boolean; mapped: boolean; count: number; tableId: string | null };
type Catalog = { apps: MapEntry[]; readOnly: boolean };
const route = (accountApp?: string) => ({name:"command",tab:"accounts",...(accountApp?{accountApp}:{})} as const);
async function getCatalog(ctx: GlassContext, signal: AbortSignal, service?: string): Promise<Catalog> {
  const endpoint = "/v1/cc/signup/mapped-apps";
  const raw = service
    ? await ctx.client.post<Partial<Catalog>>(endpoint + "/workspace?service=" + encodeURIComponent(service), {}, signal)
    : await ctx.client.get(endpoint, signal) as Partial<Catalog>;
  if (!raw || !Array.isArray(raw.apps)) throw new Error("Saved setups are unavailable.");
  return {apps:raw.apps.filter(a=>a && a.package && a.app),readOnly:raw.readOnly===true};
}
function grouped(apps: MapEntry[]) {
  const byApp = new Map<string,MapEntry>();
  for (const app of apps) {
    const current = byApp.get(app.package);
    if (!current || (app.complete && !current.complete) || (app.complete===current.complete && app.tableId && !current.tableId)) byApp.set(app.package,app);
  }
  return [...byApp.values()].sort((a,b)=>a.app.localeCompare(b.app));
}
function appLink(app: MapEntry, className: string) {
  const link = el("a",className);
  link.href = routeHref(route(app.package));
  return link;
}

export function createMappedApps(ctx: GlassContext) {
  const panel = el("section","v6-mapped-apps");
  panel.setAttribute("aria-label","Services");
  const heading = el("h2",undefined,"Services"); heading.tabIndex = -1;
  const list = el("div","v6-mapped-list");
  panel.append(heading,list);
  const stop = new AbortController();
  let stamp=0, pending=false, key="";
  async function refresh() {
    if (pending || stop.signal.aborted || Date.now()-stamp<8000) return;
    pending=true; stamp=Date.now();
    try {
      const entries=grouped((await getCatalog(ctx,stop.signal)).apps);
      const next=JSON.stringify(entries);
      if (stop.signal.aborted || next===key) return;
      key=next;
      const nodes=entries.map(a=>{
        const link=appLink(a,"v6-mapped-app-link");
        const identity=el("span","v6-mapped-name");
        const sub=a.count===1 ? "1 account" : a.count ? a.count+" accounts" : "No accounts yet";
        identity.append(el("strong",undefined,a.app),el("span","muted",sub));
        link.append(appIdentityIcon(a.mapped?"package:"+a.package:"chrome:"+a.package),identity);
        if(a.mapped) link.append(chip(a.complete?"Mapped":"Partial",a.complete?"success":"warning"));
        return link;
      });
      setChildren(list,...(nodes.length?nodes:[el("p","muted","Services appear here when an account or sign-up map is saved.")]));
    } catch { if(!key&&!stop.signal.aborted) setChildren(list,el("p","muted","Saved setups are unavailable on this gateway.")); }
    finally {pending=false;}
  }
  void refresh();
  return {element:panel,refresh,focus(){heading.focus();panel.scrollIntoView?.({block:"start"});},destroy(){stop.abort();}};
}

export function createMappedAppPage(ctx: GlassContext, accountApp: string) {
  const element=el("section","v6-account-app-page");
  const tabs=el("nav","v6-account-app-tabs");
  tabs.setAttribute("aria-label","Accounts pages");
  const all=el("a",undefined,"All accounts"); all.href=routeHref(route()); tabs.append(all);
  const panel=el("div","v6-account-app-content");
  element.append(tabs,panel);
  const stop=new AbortController();
  let table:TableBlockView|null=null;
  async function load() {
    setChildren(panel,el("p","muted","Loading account workspace…"));
    try {
      const data=await getCatalog(ctx,stop.signal,accountApp);
      if(stop.signal.aborted) return;
      const apps=grouped(data.apps);
      const selected=apps.find(a=>a.package===accountApp);
      setChildren(tabs,all,...apps.map(a=>{
        const link=appLink(a,"v6-account-app-tab");
        link.textContent=a.app;
        if(a.package===accountApp) link.setAttribute("aria-current","page");
        return link;
      }));
      if(!selected) {setChildren(panel,el("h1",undefined,"Account workspace not found"));return;}
      const header=el("header","v6-account-app-header");
      header.append(appIdentityIcon(selected.mapped?"package:"+selected.package:"chrome:"+selected.package,"header"),el("h1",undefined,selected.app));
      const body:HTMLElement[]=[header];
      if(data.readOnly) body.push(el("p","v6-account-app-notice muted","Local preview. Changes stay here."));
      const entries=data.apps.filter(a=>a.package===accountApp && a.tableId);
      const open=(a:MapEntry)=>{
        if(!a.tableId) return;
        table?.destroy();
        table=createTableBlock(ctx,{id:"b_app_accounts",type:"table",tableId:a.tableId,viewId:null},()=>undefined);
        setChildren(tableHost,table.element);
      };
      const tableHost=el("div","v6-account-app-table");
      if(entries.length>1&&!data.readOnly){
        const select=el("select","cc-input");select.setAttribute("aria-label","Account table phone");
        for(const [i,a] of entries.entries()){
          const opt=el("option",undefined,ctx.devices.find(d=>d.id===a.deviceId)?.name??"Saved phone "+(i+1));
          opt.value=String(i);select.append(opt);
        }
        select.addEventListener("change",()=>{const a=entries[Number(select.value)];if(a)open(a);});
        body.push(select);
      }
      body.push(tableHost);setChildren(panel,...body);
      if(selected.tableId) open(selected);
      else tableHost.append(el("p","muted","No account table is available for this service."));
    }catch{
      if(stop.signal.aborted)return;
      const retry=actionButton("Retry",{variant:"secondary"});retry.addEventListener("click",()=>void load());
      setChildren(panel,el("p","muted","Couldn’t load the account workspace."),retry);
    }
  }
  void load();
  return {element,destroy(){stop.abort();table?.destroy();}};
}
