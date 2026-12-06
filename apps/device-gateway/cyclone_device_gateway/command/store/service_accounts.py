"""Account service index and a workspace table projection of account records."""
from collections import defaultdict
from ..center import SERVICE, CommandError
import json

def _label(service):
    if service == "com.instagram.android":
        return "Instagram"
    if service.startswith("com.") and service.endswith(".android"):
        return service.split(".")[1].replace("-", " ").capitalize()
    return service

def catalog(center, maps, *, service=None, imported=(), prepare=False):
    if service is not None and (len(service)>160 or not SERVICE.fullmatch(service)):
        raise CommandError("Choose a saved account service.")
    with center.store.lock:
        rows = list(center.store.query("SELECT id,service,handle,status FROM account ORDER BY service,handle"))
        entries = defaultdict(dict)
        for rid, key, handle, state in (*imported, *rows):
            key = key.lower()
            if SERVICE.fullmatch(key):
                entries[key][rid] = (handle,state)
        by_service = {}
        for m in maps:
            key = m["package"].lower()
            prev = by_service.get(key)
            if not prev or (m["complete"] and not prev["complete"]):
                by_service[key] = {"package":key,"app":m["app"],"complete":m["complete"],"mapped":True}
        for key in entries:
            by_service.setdefault(key,{"package":key,"app":_label(key),"complete":False,"mapped":False})
        for key, app in by_service.items():
            app["count"] = len(entries.get(key,()))
            app["tableId"] = None
        if prepare and service in by_service:
            with center.store.transaction():
                by_service[service]["tableId"] = _table(center, service, by_service[service]["app"], entries.get(service, {}))
        return sorted(by_service.values(),key=lambda a:(a["app"].casefold(),a["package"]))

def _table(center, service, title, source_rows):
    db, store = center.store, center.tables
    layout = db.one("SELECT table_id,title_prop,status_prop FROM account_service_workspace WHERE service=?", (service,))
    if layout and not db.scalar("SELECT 1 FROM cc_table WHERE id=? AND archived_at IS NULL", (layout[0],)):
        db.execute("DELETE FROM account_service_workspace WHERE service=?",(service,))
        db.execute("DELETE FROM account_service_workspace_row WHERE service=?",(service,))
        layout = None
    if not layout:
        table = store.create({"title":title+" accounts"})
        tid = table["id"]
        account = next(x["id"] for x in table["properties"] if x["type"]=="title")
        status = next(x["id"] for x in table["properties"] if x["type"]=="status")
        store.update_property(tid,account,{"name":"Account"})
        store.update_property(tid,status,{"config":{"options":[
            {"id":"op_active","name":"Active","color":"green","group":"done"},
            {"id":"op_paused","name":"Paused","color":"gray","group":"todo"}]}})
        store.add_view(tid,{"name":"List","layout":"list","config":{"sorts":[{"property":status,"direction":"asc"}]}})
        db.execute("INSERT INTO account_service_workspace VALUES (?,?,?,?)",(service,tid,account,status))
    else:
        tid, account, status = layout
    linked = {r[0]:(r[1],r[2],r[3]) for r in db.query(
        """SELECT a.account_id,a.row_id,r.cells,r.archived_at
           FROM account_service_workspace_row a LEFT JOIN cc_row r ON r.id=a.row_id WHERE a.service=?""",(service,))}
    for key in linked.keys()-source_rows.keys():
        rid, old, archived = linked[key]
        if old is not None and archived is None:
            store.archive_row(tid,rid)
        db.execute("DELETE FROM account_service_workspace_row WHERE service=? AND account_id=?",(service,key))
    props = {prop["id"]:prop for prop in store.get(tid)["properties"]}
    valid_status = props.get(status,{}).get("type") == "status"
    if valid_status:
        actual_ids = {o["id"] for o in props[status]["config"].get("options",())}
    for key,(handle,state) in source_rows.items():
        handle = "@"+handle if service=="com.instagram.android" and not handle.startswith("@") else handle
        cells = {account:handle} if props.get(account,{}).get("type")=="title" else {}
        option = "op_active" if state=="active" else "op_paused"
        if valid_status and option in actual_ids:
            cells[status]=option
        rid, old, archived = linked.get(key,(None,None,None))
        if old is None or archived is not None:
            new = store.create_row(tid,{"cells":cells})
            db.execute("INSERT OR REPLACE INTO account_service_workspace_row VALUES (?,?,?)",(service,key,new["id"]))
        else:
            current = json.loads(old)
            if any(current.get(k)!=v for k,v in cells.items()):
                store.update_row(tid,rid,{"cells":cells})
    return tid

def mapped_apps(db):
    rows = db.query(
        """SELECT m.device_id,m.package,m.map,m.fetched_at,t.title,t.id
           FROM signup_map m LEFT JOIN signup_table s
             ON s.device_id=m.device_id AND s.package=m.package
           LEFT JOIN cc_table t ON t.id=s.table_id AND t.archived_at IS NULL
           ORDER BY m.fetched_at DESC,m.package,m.device_id"""
    )
    result = []
    for device, package, raw, stamp, title, table_id in rows:
        try:
            item = json.loads(raw)
            if not isinstance(item, dict):
                continue
            pages = item.get("pages")
            if not isinstance(pages, list) or not pages:
                continue
            result.append({"deviceId": device, "package": package, "app": str(item.get("app") or package),
                           "complete": item.get("complete") is True,
                           "screens": [str(page.get("title") or "Untitled screen")[:160] for page in pages if isinstance(page, dict)],
                           "savedAt": stamp, "table": title, "tableId": table_id})
        except (ValueError, TypeError):
            continue
    return result
