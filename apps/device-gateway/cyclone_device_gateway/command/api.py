"""Command Center routes for Glass (plan 33, C0). Same loopback bearer as every gateway route. Nothing here takes a
command, a secret value or a free-form phone operation: tasks are goal text that phones run as Mind missions, and
approvals answer one open Owner Moment by id.

The PC agent MCP servers do not call these routes (guarded in CI): approving stays a person's act in Glass.
"""
from __future__ import annotations

import asyncio
import json
import queue
from typing import Any

import html

from fastapi import APIRouter, Depends, Header, HTTPException, Query, Request, WebSocket, WebSocketDisconnect
from fastapi.responses import FileResponse, HTMLResponse

from ..auth import verify_bearer
from ..desktop_runtime.models import DesktopRuntimeError
from .center import CommandCenter, CommandError
from .pages import TEMPLATES as PAGE_TEMPLATES


def create_command_router(runtime: Any, token: str) -> APIRouter:
    router = APIRouter()

    def auth(authorization: str | None = Header(default=None)) -> None:
        verify_bearer(authorization, token)

    def cc() -> CommandCenter:
        center = getattr(runtime, "command", None)
        if center is None:
            raise HTTPException(status_code=503, detail={"code": "CAPABILITY_UNAVAILABLE", "message": "The Command Center is not available."})
        return center

    def call(fn):
        from .ai import AiError
        from .safe import SafeError
        from .pages import PageConflict
        from .tables import TableConflict
        try:
            return fn()
        except PageConflict as exc:
            raise HTTPException(status_code=409, detail={"code": "PAGE_CHANGED", "message": str(exc)}) from exc
        except TableConflict as exc:
            raise HTTPException(status_code=409, detail={"code": "ROW_CHANGED", "message": str(exc)}) from exc
        except AiError as exc:
            raise HTTPException(status_code=409, detail={"code": "AI_UNAVAILABLE", "message": str(exc)}) from exc
        except CommandError as exc:
            raise HTTPException(status_code=400, detail={"code": "INVALID_REQUEST", "message": str(exc)}) from exc
        except SafeError:
            raise HTTPException(status_code=409, detail={"code": "SAFE_UNAVAILABLE", "message": "Safe operation could not finish. Existing copies were kept."}) from None
        except DesktopRuntimeError as exc:
            raise HTTPException(status_code=409, detail=exc.to_dict()) from exc

    def body_of(body: Any) -> dict[str, Any]:
        if not isinstance(body, dict):
            raise HTTPException(status_code=422, detail={"code": "INVALID_REQUEST", "message": "Send a JSON object."})
        return body

    @router.get("/v1/cc/overview", dependencies=[Depends(auth)])
    def overview():
        return call(lambda: cc().overview())

    @router.get("/v1/cc/accounts", dependencies=[Depends(auth)])
    def accounts():
        return call(lambda: {"accounts": cc().list_accounts()})

    @router.post("/v1/cc/accounts", dependencies=[Depends(auth)])
    def create_account(body: dict[str, Any]):
        return call(lambda: cc().create_account(body_of(body)))

    @router.post("/v1/cc/accounts/{account_id}", dependencies=[Depends(auth)])
    def update_account(account_id: str, body: dict[str, Any]):
        return call(lambda: cc().update_account(account_id, body_of(body)))

    @router.post("/v1/cc/accounts/{account_id}/delete", dependencies=[Depends(auth)])
    def delete_account(account_id: str):
        return call(lambda: cc().delete_account(account_id))

    @router.get("/v1/cc/tasks", dependencies=[Depends(auth)])
    def tasks(status: str | None = Query(default=None, pattern=r"^(open|done)$")):
        return call(lambda: {"tasks": cc().list_tasks(status=status)})

    @router.post("/v1/cc/tasks", dependencies=[Depends(auth)])
    def create_task(body: dict[str, Any]):
        return call(lambda: cc().create_task(body_of(body)))

    @router.get("/v1/cc/tasks/{task_id}", dependencies=[Depends(auth)])
    def get_task(task_id: str):
        return call(lambda: cc().get_task(task_id))

    @router.post("/v1/cc/tasks/{task_id}/cancel", dependencies=[Depends(auth)])
    def cancel_task(task_id: str):
        return call(lambda: cc().cancel_task(task_id))

    @router.get("/v1/cc/routines", dependencies=[Depends(auth)])
    def routines():
        return call(lambda: {"routines": cc().list_routines()})

    @router.post("/v1/cc/routines", dependencies=[Depends(auth)])
    def create_routine(body: dict[str, Any]):
        return call(lambda: cc().create_routine(body_of(body)))

    @router.post("/v1/cc/routines/pause-all", dependencies=[Depends(auth)])
    def pause_all(body: dict[str, Any]):
        paused = body_of(body).get("paused")
        if not isinstance(paused, bool) or set(body) != {"paused"}:
            raise HTTPException(status_code=422, detail={"code": "INVALID_REQUEST", "message": "Send {\"paused\": true|false}."})
        return call(lambda: cc().pause_all(paused))

    @router.post("/v1/cc/routines/{routine_id}", dependencies=[Depends(auth)])
    def update_routine(routine_id: str, body: dict[str, Any]):
        return call(lambda: cc().update_routine(routine_id, body_of(body)))

    # Roadmap run 16: a webhook routine's secret link, made again (the old one stops working). Shown once.
    @router.post("/v1/cc/routines/{routine_id}/link", dependencies=[Depends(auth)])
    def routine_link(routine_id: str):
        return call(lambda: cc().new_hook(routine_id))

    # Roadmap run 16: a webhook routine's secret link. The link is its own credential (only its hash is kept); the
    # request body is never read, so a caller can start the routine's own goal and nothing else.
    @router.post("/v1/hooks/{token}")
    def routine_hook(token: str):
        try:
            return cc().automation.fire_hook(token)
        except CommandError as exc:
            raise HTTPException(status_code=404, detail={"code": "NOT_FOUND", "message": str(exc)}) from exc

    @router.post("/v1/cc/routines/{routine_id}/run", dependencies=[Depends(auth)])
    def run_routine(routine_id: str):
        return call(lambda: cc().run_routine_now(routine_id))

    @router.post("/v1/cc/routines/{routine_id}/delete", dependencies=[Depends(auth)])
    def delete_routine(routine_id: str):
        return call(lambda: cc().delete_routine(routine_id))

    @router.get("/v1/cc/results", dependencies=[Depends(auth)])
    def results(limit: int = Query(default=200, ge=1, le=1000)):
        return call(lambda: {"results": cc().results(limit)})

    @router.get("/v1/cc/approvals", dependencies=[Depends(auth)])
    def approvals(state: str = Query(default="open", pattern=r"^(open|answered|withdrawn|expired|all)$")):
        return call(lambda: {"approvals": cc().list_approvals(state=state)})

    # Roadmap run 16: "Approve all 3" for approvals of one kind, each still answered for its own request id.
    @router.post("/v1/cc/approvals/batch", dependencies=[Depends(auth)])
    def approvals_batch(body: dict[str, Any]):
        return call(lambda: cc().automation.answer_batch(body_of(body)))

    @router.get("/v1/cc/approvals/timeouts", dependencies=[Depends(auth)])
    def approval_timeouts():
        return call(lambda: {"timeouts": cc().automation.timeouts()})

    @router.put("/v1/cc/approvals/timeouts", dependencies=[Depends(auth)])
    def approval_timeouts_set(body: dict[str, Any]):
        return call(lambda: {"timeouts": cc().automation.set_timeouts(body_of(body))})

    @router.post("/v1/cc/approvals/{approval_id}/answer", dependencies=[Depends(auth)])
    def answer(approval_id: str, body: dict[str, Any]):
        return call(lambda: cc().answer(approval_id, body_of(body)))

    # Plan 33 (C1): the vault. Every body is ciphertext made in the browser; nothing here can decrypt it.
    @router.get("/v1/cc/vault", dependencies=[Depends(auth)])
    def vault():
        return call(lambda: cc().vault.get())

    @router.post("/v1/cc/vault/init", dependencies=[Depends(auth)])
    def vault_init(body: dict[str, Any]):
        return call(lambda: cc().vault.init(body))

    @router.post("/v1/cc/vault/rewrap", dependencies=[Depends(auth)])
    def vault_rewrap(body: dict[str, Any]):
        return call(lambda: cc().vault.rewrap(body))

    @router.post("/v1/cc/vault/items", dependencies=[Depends(auth)])
    def vault_put(body: dict[str, Any]):
        return call(lambda: cc().vault.put_item(body))

    @router.post("/v1/cc/vault/import", dependencies=[Depends(auth)])
    def vault_import(body: dict[str, Any]):
        items = body_of(body).get("items")
        if not isinstance(items, list) or not 1 <= len(items) <= 1000 or set(body) != {"items"}:
            raise HTTPException(status_code=422, detail={"code": "INVALID_REQUEST", "message": "Send {\"items\": [...]} (1..1000)."})
        return call(lambda: {"items": [cc().vault.put_item(item, created_by="import") for item in items]})

    @router.post("/v1/cc/vault/items/{item_id}/delete", dependencies=[Depends(auth)])
    def vault_delete(item_id: str):
        return call(lambda: cc().vault.delete_item(item_id))

    @router.post("/v1/cc/vault/restore", dependencies=[Depends(auth)])
    def vault_restore(body: dict[str, Any]):
        return call(lambda: cc().vault.restore(body))

    @router.post("/v1/cc/vault/reset", dependencies=[Depends(auth)])
    def vault_reset(body: dict[str, Any]):
        return call(lambda: cc().vault.reset(body))

    @router.post("/v1/cc/vault/audit", dependencies=[Depends(auth)])
    def vault_audit(body: dict[str, Any]):
        return call(lambda: cc().vault.client_audit(body))

    # Plan 33 (C2): phones' device keys and sealed leases. Envelopes are opaque bytes the gateway cannot open.
    @router.get("/v1/cc/phones", dependencies=[Depends(auth)])
    def phones():
        return call(lambda: {"phones": cc().delivery.phones()})

    @router.post("/v1/cc/phones/{device_id}/key", dependencies=[Depends(auth)])
    def phone_key(device_id: str):
        return call(lambda: cc().delivery.fetch_key(device_id))

    @router.post("/v1/cc/phones/{device_id}/trust", dependencies=[Depends(auth)])
    def phone_trust(device_id: str, body: dict[str, Any]):
        return call(lambda: cc().delivery.trust(device_id, body_of(body)))

    @router.post("/v1/cc/phones/{device_id}/untrust", dependencies=[Depends(auth)])
    def phone_untrust(device_id: str):
        return call(lambda: cc().delivery.untrust(device_id))

    # Plan 59 (build 1): identities bound to a Cyclone profile, and their 30-day trash. Values stay in the vault (ciphertext);
    # these routes carry ids, labels and bindings only. Deleting never touches the real account in the app.
    @router.get("/v1/cc/identities", dependencies=[Depends(auth)])
    def identities(trash: bool = Query(default=False)):
        return call(lambda: {"identities": cc().identities.list(trash=trash), "trashDays": 30})

    @router.post("/v1/cc/identities/{account_id}/bind", dependencies=[Depends(auth)])
    def identity_bind(account_id: str, body: dict[str, Any]):
        return call(lambda: cc().identities.bind(account_id, body_of(body)))

    @router.post("/v1/cc/identities/{account_id}/unbind", dependencies=[Depends(auth)])
    def identity_unbind(account_id: str):
        return call(lambda: cc().identities.unbind(account_id))

    @router.post("/v1/cc/identities/{account_id}/trash", dependencies=[Depends(auth)])
    def identity_trash(account_id: str):
        return call(lambda: cc().identities.trash(account_id))

    @router.post("/v1/cc/identities/{account_id}/restore", dependencies=[Depends(auth)])
    def identity_restore(account_id: str):
        return call(lambda: cc().identities.restore(account_id))

    @router.post("/v1/cc/identities/{account_id}/purge", dependencies=[Depends(auth)])
    def identity_purge(account_id: str):
        return call(lambda: cc().identities.purge(account_id))

    @router.get("/v1/cc/safe/{device_id}", dependencies=[Depends(auth)])
    def safe_status(device_id: str):
        return call(lambda: {**cc().safe.public(device_id), 'archives': cc().safe.store.inventory()})

    @router.post("/v1/cc/safe/{device_id}/return", dependencies=[Depends(auth)])
    def safe_return(device_id: str, body: dict[str, Any]):
        if set(body) != {'phoneId'}:
            raise HTTPException(status_code=422, detail='Select one Safe archive.')
        return call(lambda: cc().safe.approve_returning(device_id, body['phoneId']) or {'approved': True})

    @router.post("/v1/cc/safe/{device_id}/restore", dependencies=[Depends(auth)])
    def safe_restore(device_id: str, body: dict[str, Any]):
        from .safe_contract import coordinates
        if set(body) != {'user', 'seq'} or not coordinates(body['user'], body['seq']):
            raise HTTPException(status_code=422, detail='Select one Safe copy.')
        return call(lambda: cc().safe.restore(device_id, body['user'], body['seq']))

    @router.get("/v1/cc/safe-archive/{phone_id}/{user}/{seq}", dependencies=[Depends(auth)])
    def safe_header(phone_id: str, user: int, seq: int):
        return call(lambda: cc().safe.header(phone_id, user, seq))

    @router.post("/v1/cc/safe/{device_id}/key", dependencies=[Depends(auth)])
    def safe_key(device_id: str, body: dict[str, Any]):
        if set(body) != {'envelope'}:
            raise HTTPException(status_code=422, detail='Send one sealed envelope.')
        return call(lambda: cc().safe.restore_key(device_id, body['envelope']))

    # Plan 59 (build 2, run 2a): the hive. The key arrives wrapped by the vault key and sealed to each phone in the
    # browser; these routes store and relay ciphertext only.
    @router.get("/v1/cc/hive", dependencies=[Depends(auth)])
    def hive():
        return call(lambda: cc().hive.public())

    @router.post("/v1/cc/hive/key", dependencies=[Depends(auth)])
    def hive_key(body: dict[str, Any]):
        return call(lambda: cc().hive.put_key(body_of(body)))

    @router.post("/v1/cc/hive/members/{device_id}/add", dependencies=[Depends(auth)])
    def hive_add(device_id: str, body: dict[str, Any]):
        return call(lambda: cc().hive.add(device_id, body_of(body)))

    @router.post("/v1/cc/hive/members/{device_id}/remove", dependencies=[Depends(auth)])
    def hive_remove(device_id: str):
        return call(lambda: cc().hive.remove(device_id))

    # Run 2b: hive items, encrypted in the browser or on a phone with the hive key. The PC keeps ciphertext only.
    @router.get("/v1/cc/hive/items", dependencies=[Depends(auth)])
    def hive_items():
        return call(lambda: cc().hive.items())

    @router.post("/v1/cc/hive/items", dependencies=[Depends(auth)])
    def hive_put_item(body: dict[str, Any]):
        return call(lambda: cc().hive.put_item(body_of(body)))

    @router.get("/v1/cc/hive/items/{item_id}/history", dependencies=[Depends(auth)])
    def hive_item_history(item_id: str):
        return call(lambda: cc().hive.history(item_id))

    # Plan 33 §10–11 (roadmap run 14): fleet health, quarantine and alerts. Releasing a phone is the owner's act.
    @router.get("/v1/cc/health", dependencies=[Depends(auth)])
    def health():
        return call(lambda: cc().health.public())

    @router.post("/v1/cc/health/phones/{device_id}/release", dependencies=[Depends(auth)])
    def health_release(device_id: str):
        return call(lambda: cc().health.release(device_id))

    @router.post("/v1/cc/health/phones/{device_id}/quarantine", dependencies=[Depends(auth)])
    def health_quarantine(device_id: str):
        return call(lambda: cc().health.quarantine(device_id))

    @router.post("/v1/cc/health/phones/{device_id}/forget", dependencies=[Depends(auth)])
    def health_forget(device_id: str):
        return call(lambda: cc().health.forget(device_id))

    @router.post("/v1/cc/health/alerts/{alert_id}/seen", dependencies=[Depends(auth)])
    def health_seen(alert_id: str):
        return call(lambda: cc().health.seen(alert_id))

    @router.put("/v1/cc/health/settings", dependencies=[Depends(auth)])
    def health_settings(body: dict[str, Any]):
        return call(lambda: cc().health.set_settings(body_of(body)))

    @router.post("/v1/cc/health/test-alert", dependencies=[Depends(auth)])
    def health_test_alert():
        return call(lambda: cc().health.test_notify())

    @router.get("/v1/cc/leases", dependencies=[Depends(auth)])
    def leases(limit: int = Query(default=200, ge=1, le=1000)):
        return call(lambda: {"leases": cc().delivery.leases(limit)})

    @router.get("/v1/cc/leases/pending", dependencies=[Depends(auth)])
    def leases_pending():
        return call(lambda: {"pending": cc().delivery.pending()})

    @router.post("/v1/cc/tasks/{task_id}/leases", dependencies=[Depends(auth)])
    def lease_submit(task_id: str, body: dict[str, Any]):
        return call(lambda: cc().delivery.submit(task_id, body_of(body)))

    @router.post("/v1/cc/leases/{lease_id}/revoke", dependencies=[Depends(auth)])
    def lease_revoke(lease_id: str):
        return call(lambda: cc().delivery.revoke(lease_id))

    # Plan 33 (C3): connections (MCP servers), their calls and the files they make.
    @router.get("/v1/cc/connections", dependencies=[Depends(auth)])
    def connections():
        return call(lambda: {"connections": cc().connections.list(), "higgsfield": "https://mcp.higgsfield.ai/mcp"})

    @router.post("/v1/cc/connections", dependencies=[Depends(auth)])
    def connection_add(body: dict[str, Any]):
        return call(lambda: cc().connections.add(body_of(body)))

    @router.post("/v1/cc/connections/{connection_id}/refresh", dependencies=[Depends(auth)])
    def connection_refresh(connection_id: str):
        return call(lambda: cc().connections.refresh(connection_id))

    @router.post("/v1/cc/connections/{connection_id}/settings", dependencies=[Depends(auth)])
    def connection_settings(connection_id: str, body: dict[str, Any]):
        return call(lambda: cc().connections.settings(connection_id, body_of(body)))

    @router.post("/v1/cc/connections/{connection_id}/sign-in", dependencies=[Depends(auth)])
    def connection_sign_in(connection_id: str, request: Request):
        redirect = str(request.base_url).rstrip("/") + "/v1/cc/connections/oauth/callback"
        return call(lambda: cc().connections.begin_sign_in(connection_id, redirect))

    @router.post("/v1/cc/connections/{connection_id}/sign-out", dependencies=[Depends(auth)])
    def connection_sign_out(connection_id: str):
        return call(lambda: cc().connections.sign_out(connection_id))

    @router.post("/v1/cc/connections/{connection_id}/remove", dependencies=[Depends(auth)])
    def connection_remove(connection_id: str):
        return call(lambda: cc().connections.remove(connection_id))

    # Plan 34: keys, a pasted OAuth client, and local servers (approve the exact command, env keys, logs).
    @router.post("/v1/cc/connections/{connection_id}/key", dependencies=[Depends(auth)])
    def connection_key(connection_id: str, body: dict[str, Any]):
        return call(lambda: cc().connections.set_key(connection_id, body_of(body)))

    @router.post("/v1/cc/connections/{connection_id}/client", dependencies=[Depends(auth)])
    def connection_client(connection_id: str, body: dict[str, Any]):
        return call(lambda: cc().connections.set_client(connection_id, body_of(body)))

    @router.post("/v1/cc/connections/{connection_id}/approve", dependencies=[Depends(auth)])
    def connection_approve(connection_id: str, body: dict[str, Any]):
        return call(lambda: cc().connections.approve_local(connection_id, body_of(body)))

    @router.post("/v1/cc/connections/{connection_id}/config", dependencies=[Depends(auth)])
    def connection_config(connection_id: str, body: dict[str, Any]):
        return call(lambda: cc().connections.update_local(connection_id, body_of(body)))

    @router.post("/v1/cc/connections/{connection_id}/env", dependencies=[Depends(auth)])
    def connection_env(connection_id: str, body: dict[str, Any]):
        return call(lambda: cc().connections.set_env(connection_id, body_of(body)))

    @router.get("/v1/cc/connections/{connection_id}/logs", dependencies=[Depends(auth)])
    def connection_logs(connection_id: str):
        return call(lambda: {"lines": cc().connections.logs(connection_id)})

    # Plan 34 M4: connector cards. Export holds no keys or tokens; import is checked like a new connection.
    @router.get("/v1/cc/connections/{connection_id}/card", dependencies=[Depends(auth)])
    def connection_card(connection_id: str):
        return call(lambda: cc().connections.card(connection_id))

    @router.post("/v1/cc/connections/import", dependencies=[Depends(auth)])
    def connection_import(body: dict[str, Any]):
        return call(lambda: cc().connections.import_card(body_of(body)))

    @router.get("/v1/cc/calls/{call_id}", dependencies=[Depends(auth)])
    def call_get(call_id: str):
        return call(lambda: cc().connections.get_call(call_id))

    @router.post("/v1/cc/connections/{connection_id}/call", dependencies=[Depends(auth)])
    def connection_call(connection_id: str, body: dict[str, Any]):
        raw = body_of(body)
        if not set(raw) <= {"tool", "arguments", "pollTool"}:
            raise HTTPException(status_code=422, detail={"code": "INVALID_REQUEST", "message": "Send {tool, arguments, pollTool?}."})
        return call(lambda: cc().connections.call(connection_id, raw.get("tool"), raw.get("arguments", {}), poll_tool=raw.get("pollTool")))

    @router.get("/v1/cc/calls", dependencies=[Depends(auth)])
    def calls(limit: int = Query(default=100, ge=1, le=500)):
        return call(lambda: {"calls": cc().connections.calls(limit)})

    @router.get("/v1/cc/artifacts", dependencies=[Depends(auth)])
    def artifacts(limit: int = Query(default=100, ge=1, le=500)):
        return call(lambda: {"artifacts": cc().connections.artifacts(limit)})

    @router.get("/v1/cc/artifacts/{artifact_id}/file", dependencies=[Depends(auth)])
    def artifact_file(artifact_id: str):
        meta, path = call(lambda: cc().connections.artifact(artifact_id))
        return FileResponse(path, media_type=meta["mime"], filename=meta["name"],
                            headers={"X-Content-Type-Options": "nosniff", "Cache-Control": "no-store"})

    # Plan 43 (T1): tables. Typed cells only, no secrets, views computed here, every change kept, trash first.
    # Plan 43 (T5 + T6): accounts by phone and app, and the sign-ups each phone mapped.
    @router.get("/v1/cc/signup/starters", dependencies=[Depends(auth)])
    def signup_starters():
        return call(lambda: cc().signup.starters())

    @router.get("/v1/cc/signup/mapped-apps", dependencies=[Depends(auth)])
    def signup_mapped_apps():
        return signup_service_catalog()

    @router.post("/v1/cc/signup/mapped-apps/workspace", dependencies=[Depends(auth)])
    def signup_service_workspace(service: str = Query(min_length=1, max_length=160)):
        return signup_service_catalog(service)

    def signup_service_catalog(service: str | None = None):
        from .store.service_accounts import catalog, mapped_apps
        center = cc()
        with center.store.lock:
            return call(lambda: {
                "apps": catalog(center, mapped_apps(center.store), service=service, prepare=service is not None),
                "readOnly": False,
            })

    @router.get("/v1/cc/signup/maps", dependencies=[Depends(auth)])
    def signup_maps(deviceId: str = Query(max_length=120)):
        return call(lambda: cc().signup.maps(deviceId))

    @router.post("/v1/cc/signup/map", dependencies=[Depends(auth)])
    def signup_map(body: dict[str, Any]):
        return call(lambda: cc().signup.map_signup(body_of(body)))

    @router.post("/v1/cc/signup/forget", dependencies=[Depends(auth)])
    def signup_forget(body: dict[str, Any]):
        return call(lambda: cc().signup.forget(body_of(body)))

    @router.post("/v1/cc/signup/table", dependencies=[Depends(auth)])
    def signup_table(body: dict[str, Any]):
        return call(lambda: cc().signup.make_table(body_of(body)))

    # Plan 43 (T7): Create accounts from a sign-up table's Ready rows.
    @router.post("/v1/cc/signup/prepare", dependencies=[Depends(auth)])
    def signup_prepare(body: dict[str, Any]):
        return call(lambda: cc().signup.prepare(body_of(body)))

    @router.post("/v1/cc/signup/create", dependencies=[Depends(auth)])
    def signup_create(body: dict[str, Any]):
        return call(lambda: cc().signup.create(body_of(body)))

    @router.post("/v1/cc/signup/pause", dependencies=[Depends(auth)])
    def signup_pause(body: dict[str, Any]):
        return call(lambda: cc().signup.stop(body_of(body), pause=True))

    @router.post("/v1/cc/signup/cancel", dependencies=[Depends(auth)])
    def signup_cancel(body: dict[str, Any]):
        return call(lambda: cc().signup.stop(body_of(body), pause=False))

    @router.get("/v1/cc/tables", dependencies=[Depends(auth)])
    def tables():
        return call(lambda: {"tables": cc().tables.list()})

    @router.post("/v1/cc/tables", dependencies=[Depends(auth)])
    def create_table(body: dict[str, Any]):
        return call(lambda: cc().tables.create(body_of(body)))

    @router.get("/v1/cc/tables-trash", dependencies=[Depends(auth)])
    def tables_trash():
        return call(lambda: cc().tables.trash())

    @router.get("/v1/cc/tables/{table_id}", dependencies=[Depends(auth)])
    def get_table(table_id: str):
        return call(lambda: cc().tables.get(table_id))

    @router.post("/v1/cc/tables/{table_id}", dependencies=[Depends(auth)])
    def update_table(table_id: str, body: dict[str, Any]):
        return call(lambda: cc().tables.update(table_id, body_of(body)))

    @router.post("/v1/cc/tables/{table_id}/archive", dependencies=[Depends(auth)])
    def archive_table(table_id: str):
        return call(lambda: cc().tables.archive(table_id))

    @router.post("/v1/cc/tables/{table_id}/restore", dependencies=[Depends(auth)])
    def restore_table(table_id: str):
        return call(lambda: cc().tables.restore(table_id))

    @router.post("/v1/cc/tables/{table_id}/delete", dependencies=[Depends(auth)])
    def delete_table(table_id: str):
        return call(lambda: cc().tables.delete(table_id))

    @router.post("/v1/cc/tables/{table_id}/properties", dependencies=[Depends(auth)])
    def add_property(table_id: str, body: dict[str, Any]):
        return call(lambda: cc().tables.add_property(table_id, body_of(body)))

    @router.post("/v1/cc/tables/{table_id}/properties/{prop_id}", dependencies=[Depends(auth)])
    def update_property(table_id: str, prop_id: str, body: dict[str, Any]):
        return call(lambda: cc().tables.update_property(table_id, prop_id, body_of(body)))

    @router.get("/v1/cc/tables/{table_id}/properties/{prop_id}/candidates", dependencies=[Depends(auth)])
    def relation_candidates(table_id: str, prop_id: str, q: str | None = Query(default=None, max_length=100)):
        return call(lambda: {"items": cc().tables.candidates(table_id, prop_id, q)})

    # Plan 43 (T3): press a row's button. It only creates ordinary tasks; the phone's approvals still apply.
    @router.post("/v1/cc/tables/{table_id}/rows/{row_id}/buttons/{prop_id}", dependencies=[Depends(auth)])
    def press_button(table_id: str, row_id: str, prop_id: str):
        return call(lambda: cc().buttons.press(table_id, row_id, prop_id))

    @router.post("/v1/cc/tables/{table_id}/properties/{prop_id}/delete", dependencies=[Depends(auth)])
    def delete_property(table_id: str, prop_id: str):
        return call(lambda: cc().tables.delete_property(table_id, prop_id))

    @router.post("/v1/cc/tables/{table_id}/views", dependencies=[Depends(auth)])
    def add_view(table_id: str, body: dict[str, Any]):
        return call(lambda: cc().tables.add_view(table_id, body_of(body)))

    @router.post("/v1/cc/tables/{table_id}/views/{view_id}", dependencies=[Depends(auth)])
    def update_view(table_id: str, view_id: str, body: dict[str, Any]):
        return call(lambda: cc().tables.update_view(table_id, view_id, body_of(body)))

    @router.post("/v1/cc/tables/{table_id}/views/{view_id}/delete", dependencies=[Depends(auth)])
    def delete_view(table_id: str, view_id: str):
        return call(lambda: cc().tables.delete_view(table_id, view_id))

    @router.get("/v1/cc/tables/{table_id}/rows", dependencies=[Depends(auth)])
    def table_rows(table_id: str, view: str | None = Query(default=None, max_length=60), q: str | None = Query(default=None, max_length=100)):
        return call(lambda: cc().tables.rows(table_id, view, q))

    @router.get("/v1/cc/tables/{table_id}/export.csv", dependencies=[Depends(auth)])
    def table_csv(table_id: str, view: str | None = Query(default=None, max_length=60)):
        from fastapi.responses import Response
        text = call(lambda: cc().tables.export_csv(table_id, view))
        return Response(text, media_type="text/csv; charset=utf-8", headers={"Content-Disposition": 'attachment; filename="table.csv"'})

    @router.post("/v1/cc/tables/{table_id}/rows", dependencies=[Depends(auth)])
    def create_row(table_id: str, body: dict[str, Any]):
        return call(lambda: cc().tables.create_row(table_id, body_of(body)))

    @router.get("/v1/cc/tables/{table_id}/rows/{row_id}", dependencies=[Depends(auth)])
    def get_row(table_id: str, row_id: str):
        return call(lambda: cc().tables.get_row(table_id, row_id))

    @router.post("/v1/cc/tables/{table_id}/rows/{row_id}", dependencies=[Depends(auth)])
    def update_row(table_id: str, row_id: str, body: dict[str, Any]):
        return call(lambda: cc().tables.update_row(table_id, row_id, body_of(body)))

    @router.post("/v1/cc/tables/{table_id}/rows/{row_id}/page", dependencies=[Depends(auth)])
    def save_row_page(table_id: str, row_id: str, body: dict[str, Any]):
        return call(lambda: cc().tables.save_row_page(table_id, row_id, body_of(body)))

    @router.post("/v1/cc/tables/{table_id}/rows/{row_id}/undo", dependencies=[Depends(auth)])
    def undo_row(table_id: str, row_id: str):
        return call(lambda: cc().tables.undo(table_id, row_id))

    @router.post("/v1/cc/tables/{table_id}/rows/{row_id}/archive", dependencies=[Depends(auth)])
    def archive_row(table_id: str, row_id: str):
        return call(lambda: cc().tables.archive_row(table_id, row_id))

    @router.post("/v1/cc/tables/{table_id}/rows/{row_id}/restore", dependencies=[Depends(auth)])
    def restore_row(table_id: str, row_id: str):
        return call(lambda: cc().tables.restore_row(table_id, row_id))

    @router.post("/v1/cc/tables/{table_id}/rows/{row_id}/delete", dependencies=[Depends(auth)])
    def delete_row(table_id: str, row_id: str):
        return call(lambda: cc().tables.delete_row(table_id, row_id))

    # Plan 33 (C5): pages. Typed blocks only, no secrets, versioned saves, trash first.
    @router.get("/v1/cc/pages", dependencies=[Depends(auth)])
    def pages():
        return call(lambda: {"pages": cc().pages.tree(), "templates": sorted(PAGE_TEMPLATES)})

    @router.post("/v1/cc/pages", dependencies=[Depends(auth)])
    def page_create(body: dict[str, Any]):
        return call(lambda: cc().pages.create(body_of(body)))

    @router.get("/v1/cc/pages-trash", dependencies=[Depends(auth)])
    def page_trash():
        return call(lambda: {"pages": cc().pages.trash()})

    @router.get("/v1/cc/pages-search", dependencies=[Depends(auth)])
    def page_search(q: str = Query(default="", max_length=100)):
        return call(lambda: {"pages": cc().pages.search(q)})

    @router.get("/v1/cc/backlinks", dependencies=[Depends(auth)])
    def backlinks(kind: str = Query(default="", max_length=20), id: str = Query(default="", max_length=160)):  # noqa: A002
        return call(lambda: {"pages": cc().pages.backlinks(kind, id)})

    @router.get("/v1/cc/pages/{page_id}", dependencies=[Depends(auth)])
    def page_get(page_id: str):
        return call(lambda: cc().pages.get(page_id))

    @router.post("/v1/cc/pages/{page_id}", dependencies=[Depends(auth)])
    def page_update(page_id: str, body: dict[str, Any]):
        def run():
            data = body_of(body)
            if isinstance(data, dict) and "blocks" in data:
                # Plan 76 run 2a: the whole-page save is retired; a page's blocks change through operations.
                raise CommandError("Send the page's changes as operations to /v1/cc/pages/{id}/ops.")
            return cc().pages.update(page_id, data)
        return call(run)

    @router.post("/v1/cc/pages/{page_id}/ops", dependencies=[Depends(auth)])
    def page_ops(page_id: str, body: dict[str, Any]):
        """Plan 76 run 2a: a batch of operations on one page, applied all or nothing (``command/pageops.py``)."""
        return call(lambda: cc().pages.apply(page_id, body_of(body)))

    @router.post("/v1/cc/pages/{page_id}/move", dependencies=[Depends(auth)])
    def page_move(page_id: str, body: dict[str, Any]):
        return call(lambda: cc().pages.move(page_id, body_of(body)))

    @router.post("/v1/cc/pages/{page_id}/archive", dependencies=[Depends(auth)])
    def page_archive(page_id: str):
        return call(lambda: cc().pages.archive(page_id))

    @router.post("/v1/cc/pages/{page_id}/restore", dependencies=[Depends(auth)])
    def page_restore(page_id: str):
        return call(lambda: cc().pages.restore(page_id))

    @router.post("/v1/cc/pages/{page_id}/delete", dependencies=[Depends(auth)])
    def page_delete(page_id: str):
        return call(lambda: cc().pages.delete(page_id))

    @router.get("/v1/cc/pages/{page_id}/version", dependencies=[Depends(auth)])
    def page_version(page_id: str):
        return call(lambda: cc().pages.version(page_id))

    # Plan 33 §7 (C4, moved forward): the AI project manager. The OpenRouter key goes in once and never comes back out;
    # the model's changes are proposals the owner applies (tasks and routines always).
    @router.get("/v1/cc/ai", dependencies=[Depends(auth)])
    def ai_status():
        return call(lambda: cc().ai.status())

    @router.post("/v1/cc/ai/ui-result", dependencies=[Depends(auth)])
    def ai_ui_result(body: dict[str, Any]):
        return call(lambda: cc().ai.ui_result(body_of(body)))

    @router.get("/v1/cc/ai/presence", dependencies=[Depends(auth)])
    def ai_presence():
        return call(lambda: cc().ai.presence())

    @router.post("/v1/cc/ai/settings", dependencies=[Depends(auth)])
    def ai_settings(body: dict[str, Any]):
        return call(lambda: cc().ai.update_settings(body_of(body)))

    @router.post("/v1/cc/ai/key", dependencies=[Depends(auth)])
    def ai_key(body: dict[str, Any]):
        return call(lambda: cc().ai.set_key(body_of(body)))

    @router.post("/v1/cc/ai/key/test", dependencies=[Depends(auth)])
    def ai_key_test():
        return call(lambda: cc().ai.test_key())

    @router.post("/v1/cc/ai/key/forget", dependencies=[Depends(auth)])
    def ai_key_forget():
        return call(lambda: cc().ai.forget_key())

    @router.get("/v1/cc/ai/models", dependencies=[Depends(auth)])
    def ai_models(all: bool = Query(default=False), refresh: bool = Query(default=False)):
        return call(lambda: cc().ai.models(everything=all, refresh=refresh))

    @router.get("/v1/cc/ai/conversations", dependencies=[Depends(auth)])
    def ai_conversations():
        return call(lambda: {"conversations": cc().ai.conversations(), "proposals": cc().ai.open_proposals()})

    @router.post("/v1/cc/ai/conversations", dependencies=[Depends(auth)])
    def ai_new_conversation(body: dict[str, Any]):
        return call(lambda: cc().ai.create_conversation(body_of(body)))

    @router.get("/v1/cc/ai/conversations/{conversation_id}", dependencies=[Depends(auth)])
    def ai_conversation(conversation_id: str):
        return call(lambda: cc().ai.get(conversation_id))

    @router.post("/v1/cc/ai/conversations/{conversation_id}", dependencies=[Depends(auth)])
    def ai_update_conversation(conversation_id: str, body: dict[str, Any]):
        return call(lambda: cc().ai.update_conversation(conversation_id, body_of(body)))

    @router.post("/v1/cc/ai/conversations/{conversation_id}/messages", dependencies=[Depends(auth)])
    def ai_send(conversation_id: str, body: dict[str, Any]):
        return call(lambda: cc().ai.send(conversation_id, body_of(body)))

    @router.post("/v1/cc/ai/conversations/{conversation_id}/stop", dependencies=[Depends(auth)])
    def ai_stop(conversation_id: str):
        return call(lambda: cc().ai.stop(conversation_id))

    @router.post("/v1/cc/ai/conversations/{conversation_id}/delete", dependencies=[Depends(auth)])
    def ai_delete(conversation_id: str):
        return call(lambda: cc().ai.delete_conversation(conversation_id))

    @router.post("/v1/cc/ai/proposals/{proposal_id}/apply", dependencies=[Depends(auth)])
    def ai_apply(proposal_id: str):
        return call(lambda: cc().ai.apply(proposal_id))

    @router.post("/v1/cc/ai/proposals/{proposal_id}/discard", dependencies=[Depends(auth)])
    def ai_discard(proposal_id: str):
        return call(lambda: cc().ai.discard(proposal_id))

    @router.websocket("/v1/cc/ai/events")
    async def ai_events(websocket: WebSocket, afterSeq: int = Query(default=-1, ge=-1)):  # noqa: N803 - the wire name
        """Cyber's live events (plan 55 R2, ``cyclone.manager.events/1``). Same bearer as every route, sent as the
        ``cyclone-token.`` subprotocol like the fleet socket. ``afterSeq`` resumes after a drop; ``hello`` says whether
        events were lost (``gap``: reload the conversation) and carries any answer being written right now."""
        from ..desktop_runtime.api import _accepted_subprotocol, _websocket_authorized
        from .agent.events import PROTOCOL
        if not _websocket_authorized(websocket, token):
            await websocket.close(code=4401)
            return
        center = getattr(runtime, "command", None)
        if center is None:
            await websocket.close(code=4503)
            return
        await websocket.accept(subprotocol=_accepted_subprotocol(websocket))
        hub = center.ai.events
        q = hub.subscribe()  # before the replay, so nothing falls between the two; duplicates are skipped by seq
        try:
            replay, gap = hub.since(afterSeq) if afterSeq >= 0 else ([], False)
            await websocket.send_json({"type": "hello", "protocol": PROTOCOL, "seq": hub.latest, "gap": gap, "partials": hub.partials()})
            last = afterSeq
            for event in replay:
                await websocket.send_json(event)
                last = event["seq"]
            idle = 0.0
            while True:
                try:
                    item = await asyncio.to_thread(q.get, True, 1.0)
                except queue.Empty:
                    idle += 1.0
                    if idle >= 15.0:  # a quiet socket still notices when Glass went away
                        await websocket.send_json({"type": "ping", "seq": hub.latest})
                        idle = 0.0
                    continue
                idle = 0.0
                if item["seq"] <= last:
                    continue
                last = item["seq"]
                await websocket.send_json(item)
        except (WebSocketDisconnect, RuntimeError):
            pass
        finally:
            hub.unsubscribe(q)

    @router.get("/v1/cc/audit", dependencies=[Depends(auth)])
    def audit(limit: int = Query(default=200, ge=1, le=1000)):
        return call(lambda: cc().audit(limit))

    # Plan 76 (stage 1): the event ledger, read only. Nothing outside the Command Center writes to it.
    @router.get("/v1/cc/events", dependencies=[Depends(auth)])
    def events(subject: str | None = Query(default=None, max_length=180), type: str | None = Query(default=None, max_length=60),
               after: int = Query(default=0, ge=0), limit: int = Query(default=200, ge=1, le=500)):
        def run():
            with cc()._lock:
                cc().ledger.drain()
                return cc().ledger.events(subject=subject, type_name=type, after=after, limit=limit)
        return call(run)

    @router.websocket("/v1/cc/live")
    async def live(websocket: WebSocket, after: int = Query(default=-1, ge=-1)):
        """The live channel (plan 76, run 1b; ``command/live.py``): the ledger's new events for the topics a tab has
        open. ``after`` resumes from the last ``seq`` the tab saw."""
        from ..desktop_runtime.api import _accepted_subprotocol, _websocket_authorized
        from .live import MAX_REPLAY, PING_EVERY_S, PROTOCOL, SEND_TIMEOUT_S, LiveError, LiveFeed, LiveHub, check_topics, topics_of, frame_of
        if not _websocket_authorized(websocket, token):
            await websocket.close(code=4401)
            return
        center = getattr(runtime, "command", None)
        if center is None:
            await websocket.close(code=4503)
            return
        await websocket.accept(subprotocol=_accepted_subprotocol(websocket))
        hub = getattr(center, "live_hub", None)
        if hub is None:
            hub = center.live_hub = LiveHub(center)
        feed = LiveFeed(center)
        topics: set[str] = set()
        sending = asyncio.Lock()
        # Reading a batch and moving the cursor, and adding topics with their catch-up, never interleave: otherwise a
        # batch read with the old topics could move the cursor past events the new topics should get.
        progress = asyncio.Lock()
        loop = asyncio.get_running_loop()
        state: dict[str, Any] = {"cursor": 0, "sent_at": loop.time()}

        async def send(frame: dict[str, Any]) -> None:
            async with sending:
                # A tab that cannot take a frame in time is closed; it resumes from its cursor when it reconnects.
                await asyncio.wait_for(websocket.send_json(frame), SEND_TIMEOUT_S)
                state["sent_at"] = loop.time()

        async def catch_up(new: set[str], since: int) -> None:
            """Events for newly subscribed topics between what the tab last saw and the cursor, so a change made while
            the tab was loading is not missed. Only the new topics: nothing is sent twice."""
            start = max(since, state["cursor"] - MAX_REPLAY)
            while start < state["cursor"]:
                with center._lock:
                    page = center.ledger.events(after=start, limit=500)
                if not page["events"]:
                    return
                for event in page["events"]:
                    if event["seq"] > state["cursor"]:
                        return
                    start = event["seq"]
                    hits = [x for x in topics_of(event) if x in new]
                    if hits:
                        await send(frame_of(event, hits))

        async def read() -> None:
            while True:
                raw = await websocket.receive_text()
                try:
                    message = json.loads(raw) if len(raw) <= 20_000 else None
                except ValueError:
                    message = None
                if not isinstance(message, dict):
                    await send({"type": "error", "message": "Frames are JSON objects."})
                    continue
                kind = message.get("type")
                try:
                    wanted = check_topics(message.get("topics", [])) if kind in ("subscribe", "unsubscribe") else None
                except LiveError as exc:
                    await send({"type": "error", "message": str(exc)})
                    continue
                if kind == "subscribe" and wanted is not None:
                    async with progress:
                        new = wanted - topics
                        since = message.get("from")
                        if new and type(since) is int and 0 <= since < state["cursor"]:
                            await catch_up(new, since)
                        topics.update(wanted)
                        await send({"type": "subscribed", "topics": sorted(wanted), "seq": state["cursor"]})
                elif kind == "unsubscribe" and wanted is not None:
                    async with progress:
                        topics.difference_update(wanted)
                else:
                    await send({"type": "error", "message": "Send subscribe or unsubscribe."})

        reader: asyncio.Task | None = None
        await hub.join()
        try:
            head = await asyncio.to_thread(feed.head)
            state["cursor"] = after if 0 <= after <= head else head
            await send({"type": "ready", "protocol": PROTOCOL, "seq": head, "from": state["cursor"]})
            if head - state["cursor"] > MAX_REPLAY:
                state["cursor"] = head
                await send({"type": "resync", "seq": head})
            reader = loop.create_task(read())
            generation = hub.generation
            while not reader.done():
                async with progress:
                    cursor, frames = await asyncio.to_thread(feed.batch, state["cursor"], set(topics))
                    moved = cursor != state["cursor"]
                    state["cursor"] = cursor
                    for frame in frames:
                        await send(frame)
                if moved:
                    continue  # more may be waiting: read again before sleeping
                generation = await hub.wait(generation, PING_EVERY_S)
                if loop.time() - state["sent_at"] >= PING_EVERY_S and not reader.done():
                    # A quiet tab still hears from the gateway, so a dead connection is noticed on both sides.
                    await send({"type": "ping", "seq": state["cursor"]})
        except (WebSocketDisconnect, RuntimeError, asyncio.TimeoutError):
            pass
        finally:
            if reader is not None:
                reader.cancel()
            await hub.leave()
            if hasattr(websocket, "application_state") and websocket.application_state.name != "DISCONNECTED":
                try:
                    await websocket.close(code=4429)
                except RuntimeError:
                    pass

    @router.get("/v1/cc/events/verify", dependencies=[Depends(auth)])
    def events_verify():
        def run():
            with cc()._lock:
                ledger = cc().ledger
                return {"chain": ledger.verify(), "replay": ledger.replay_check(), "sources": ledger.reconcile(),
                        "skipped": ledger.skipped}
        return call(run)

    return router


def create_oauth_callback_router(runtime: Any) -> APIRouter:
    """The one Command Center route without the bearer: the sign-in page sends the owner's browser back here with a
    code. It is only accepted with the single-use state (32 random bytes, 10 minutes) that Glass started, and the
    code is useless without the PKCE verifier the gateway kept. Nothing is reflected back but the connection's name."""
    router = APIRouter()

    @router.get("/v1/cc/connections/oauth/callback", response_class=HTMLResponse)
    def oauth_callback(state: str = Query(default="", max_length=200), code: str = Query(default="", max_length=2000),
                       error: str = Query(default="", max_length=200)):
        center = getattr(runtime, "command", None)
        try:
            if center is None:
                raise CommandError("The Command Center is not running.")
            name = center.connections.finish_sign_in(state, code, error or None)
            title, text = "Signed in", f"Cyclone is signed in to {name}. You can close this tab and go back to Glass."
        except CommandError as exc:
            title, text = "Not signed in", str(exc)
        page = (f"<!doctype html><meta charset=utf-8><title>{html.escape(title)}</title>"
                f"<body style=\"font:16px system-ui;margin:3rem;max-width:36rem\"><h1>{html.escape(title)}</h1><p>{html.escape(text)}</p>")
        return HTMLResponse(page, headers={"Cache-Control": "no-store", "Referrer-Policy": "no-referrer"})

    return router
