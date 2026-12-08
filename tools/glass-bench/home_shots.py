"""Before/after screenshots of Glass's two homes (Glass Home `#/home`, Command Center home `#/command/home`).

A real gateway serves the built Glass with a real, seeded Command Center (workspace pages). What only a phone can
answer (the phone list, its apps, runs and knowledge) and the Command Center's tasks, approvals and routines (which need
a phone to exist) come from FIXTURES in this file, answered in the browser. Every screenshot made with fixtures says so
in its file name (`fixture-…`) and in the index. Nothing here touches the owner's Cyclone.

    python tools/glass-bench/home_shots.py --out shots/before
"""
from __future__ import annotations

import argparse
import json
import sys
import time
from pathlib import Path
from typing import Any

sys.path.insert(0, str(Path(__file__).resolve().parent))
from glass_bench import harness  # noqa: E402

NOW_MS = int(time.time() * 1000)
HOUR = 3_600_000
DAY = 24 * HOUR
VIEWPORTS = {"desktop": (1440, 900), "narrow": (760, 1000)}

PAGES = [
    ("Weekly plan", "🗓"), ("Instagram content calendar", "📸"), ("Daily app check", "✅"), ("Launch checklist", "🚀"),
    ("Accounts to warm up", "🔥"), ("Meeting notes: Thursday", "📝"), ("Ideas", "💡"), ("Reading list", "📚"),
]


def seed_workspace(runtime: Path, **_: Any) -> harness.Fixture:
    from cyclone_device_gateway.command.center import CommandCenter

    class NoPhones:
        def __getattr__(self, name: str) -> Any:
            raise RuntimeError(f"no phone in the screenshots ({name})")

    center = CommandCenter(runtime / "command" / "command.db", NoPhones(), lambda: [])
    try:
        for title, glyph in PAGES:
            page = center.pages.create({"title": title, "icon": glyph})
            center.pages.update(page["id"], {"version": page["version"], "blocks": [{"type": "p", "text": [{"t": f"{title}."}]}]})
    finally:
        center.stop()
    return harness.Fixture("", "", "", 0, "", "")


def seed_nothing(runtime: Path, **_: Any) -> harness.Fixture:
    return harness.Fixture("", "", "", 0, "", "")


# ---- fixtures: phone-owned data -------------------------------------------------------------------------------------

def device(device_id: str, name: str, *, ready: bool, transport: str = "USB", problem: str = "", version: str | None = "5.0.0-alpha.157.dev1") -> dict:
    return {
        "deviceId": device_id, "name": name, "model": name, "state": "CONNECTED" if ready or problem else "DISCONNECTED",
        "paired": True, "mobileVersion": version if ready else None, "source": transport,
        "planes": {"aiTrust": "TRUSTED"},
        "trust": {"sessionReady": ready, "pcLabel": "Desk PC", **({"lastSafeError": problem} if problem else {})},
        "connection": {"layer": "gateway", "code": "OK" if ready else "LOCKED", "ok": ready,
                       "title": "Connected" if ready else "Phone is locked", "message": "" if ready else problem},
    }


DEVICES = [
    device("pixel8-usb", "Pixel 8", ready=True),
    device("s23-lan", "Galaxy S23", ready=False, transport="LAN", problem="Unlock the phone so Cyclone can reopen the session."),
    device("pixel7a", "Pixel 7a", ready=False),
]

APPS = [
    ("com.instagram.android", "Instagram", "mapped", 84, 212, False, {"passing": 9, "warning": 1, "critical": 2, "untested": 3}),
    ("com.google.android.gm", "Gmail", "stale", 41, 96, True, {"passing": 6, "warning": 0, "critical": 0, "untested": 2}),
    ("com.whatsapp", "WhatsApp", "mapped", 37, 88, False, {"passing": 5, "warning": 0, "critical": 0, "untested": 1}),
    ("com.android.chrome", "Chrome", "mapped", 29, 61, False, None),
    ("com.google.android.calendar", "Calendar", "mapped", 22, 47, False, {"passing": 4, "warning": 0, "critical": 0, "untested": 0}),
    ("com.google.android.deskclock", "Clock", "mapped", 12, 25, False, None),
    ("com.google.android.apps.maps", "Maps", "partial", 18, 30, False, None),
    ("com.spotify.music", "Spotify", "partial", 9, 14, False, None),
    ("com.google.android.youtube", "YouTube", "unmapped", 0, 0, False, None),
    ("com.zhiliaoapp.musically", "TikTok", "stale", 33, 70, True, None),
    ("com.google.android.apps.messaging", "Messages", "mapped", 15, 31, False, None),
    ("com.android.settings", "Settings", "mapped", 52, 140, False, None),
]


def apps_body() -> dict:
    return {"apps": [{"placeId": f"package:{pkg}", "kind": "package", "label": label, "packageName": pkg, "installed": True,
                      "mapStatus": status, "rooms": rooms, "doors": doors, "needsRemap": remap, "scenarios": scenarios,
                      "lastVerifiedAt": NOW_MS - 5 * HOUR}
                     for pkg, label, status, rooms, doors, remap, scenarios in APPS]}


GOALS = [
    ("Post today's reel with the caption from the calendar", "com.instagram.android"),
    ("Reply to Sara on WhatsApp: running 10 min late", "com.whatsapp"),
    ("Set an alarm for 6:45 tomorrow", "com.google.android.deskclock"),
    ("Find the invoice email from March and star it", "com.google.android.gm"),
    ("Add dentist on Friday at 14:00 to the calendar", "com.google.android.calendar"),
    ("Open the Lab test page in Chrome", "com.android.chrome"),
    ("Warm up the second Instagram account: 10 minutes of reels", "com.instagram.android"),
]


def runs_body() -> dict:
    runs = []
    for i in range(34):
        goal, pkg = GOALS[i % len(GOALS)]
        started = NOW_MS - int(i * 4.7 * HOUR) - 9 * 60_000
        status = "running" if i == 0 else "failed" if i in (2, 9, 15, 23) else "cancelled" if i == 12 else "completed"
        cause = {"kind": "timeout", "headline": "Ran out of time"} if status == "failed" else {}
        runs.append({"runId": f"run_fixture_{i:03d}", "goal": goal, "model": "meta/muse-ember", "status": status,
                     "startedAt": started, "endedAt": None if status == "running" else started + 95_000,
                     "durationMs": 95_000, "stepCount": 9, "decisions": 9, "cause": cause,
                     "places": [{"placeId": f"package:{pkg}", "route": []}], "expected": False})
    return {"runs": runs}


KNOWLEDGE = {"vault": {"slotCount": 9, "setCount": 7, "slots": []},
             "skills": [{"id": f"s{i}", "name": f"Skill {i}", "steps": 4, "enabled": True, "version": 1} for i in range(14)],
             "automations": [{"id": f"a{i}", "name": f"Automation {i}", "trigger": "time", "steps": 3, "enabled": True} for i in range(3)],
             "atlas": {"places": 12, "rooms": 352, "doors": 818},
             "guarded": [{"placeId": "package:com.instagram.android", "label": "Instagram", "persona": "live", "danger": "payment", "doors": 4, "rooms": 1},
                         {"placeId": "package:com.whatsapp", "label": "WhatsApp", "persona": "live", "danger": "send-public", "doors": 6, "rooms": 2}]}
EMPTY_KNOWLEDGE = {"vault": {"slotCount": 0, "setCount": 0, "slots": []}, "skills": [], "automations": [],
                   "atlas": {"places": 0, "rooms": 0, "doors": 0}, "guarded": []}

APPROVALS = [
    {"id": "ap1", "taskId": "t1", "title": "Reply to Sara", "deviceId": "pixel8-usb", "kind": "send", "state": "open",
     "text": "Send “Running 10 min late” to Sara on WhatsApp?", "send": {"text": "Running 10 min late", "recipient": "Sara", "app": "WhatsApp"},
     "createdAt": NOW_MS - 6 * 60_000, "expiresAt": NOW_MS + 54 * 60_000},
    {"id": "ap2", "taskId": "t2", "title": "Post today's reel", "deviceId": "pixel8-usb", "kind": "approval", "state": "open",
     "text": "Publish the reel “Morning routine” to @studio.cyclone?", "createdAt": NOW_MS - 22 * 60_000},
    {"id": "ap3", "taskId": "t3", "title": "Sign in to Gmail", "deviceId": "s23-lan", "kind": "question", "state": "open",
     "text": "Which Gmail account should Cyclone use on the Galaxy S23?", "choices": ["Work", "Personal"], "createdAt": NOW_MS - 2 * HOUR},
]

TASKS = [
    {"id": "t2", "title": "Post today's reel", "goal": "Post today's reel", "deviceId": "pixel8-usb", "status": "needs_you",
     "cause": "Waiting for your OK to publish", "createdAt": NOW_MS - 25 * 60_000},
    {"id": "t4", "title": "Warm up the second Instagram account", "goal": "Warm up", "deviceId": "pixel8-usb", "status": "running",
     "cause": "", "createdAt": NOW_MS - 7 * 60_000, "run": {"id": "run_fixture_000", "deviceId": "pixel8-usb", "status": "running", "startedAt": NOW_MS - 7 * 60_000}},
    {"id": "t5", "title": "Daily app check", "goal": "Daily app check", "deviceId": "s23-lan", "status": "waiting_device",
     "cause": "Waiting for the Galaxy S23 to unlock", "createdAt": NOW_MS - 40 * 60_000},
    {"id": "t6", "title": "Backup photos to Drive", "goal": "Backup", "deviceId": "pixel8-usb", "status": "scheduled",
     "cause": "", "dueAt": NOW_MS + 3 * HOUR, "createdAt": NOW_MS - DAY},
]

ROUTINES = [
    {"id": "r1", "title": "Morning reel", "goal": "Post the day's reel", "deviceIds": ["pixel8-usb"], "schedule": {"kind": "daily", "time": "09:00", "days": []},
     "scheduleLabel": "Every day at 09:00", "nextRunAt": NOW_MS + 14 * HOUR, "lastRunAt": NOW_MS - 10 * HOUR, "succeeded": 21, "failed": 2},
    {"id": "r2", "title": "Inbox sweep", "goal": "Archive newsletters", "deviceIds": ["pixel8-usb"], "schedule": {"kind": "every", "minutes": 240},
     "scheduleLabel": "Every 4 hours", "nextRunAt": NOW_MS + 2 * HOUR, "lastRunAt": NOW_MS - 2 * HOUR, "succeeded": 40, "failed": 1},
    {"id": "r3", "title": "Warm-up: second account", "goal": "Warm up", "deviceIds": ["s23-lan"], "schedule": {"kind": "daily", "time": "20:30", "days": [1, 3, 5]},
     "scheduleLabel": "Mon, Wed, Fri at 20:30", "nextRunAt": NOW_MS + 30 * HOUR, "lastRunAt": NOW_MS - 2 * DAY, "succeeded": 9, "failed": 0},
    {"id": "r4", "title": "Weekly invoices", "goal": "Collect invoices", "deviceIds": ["pixel8-usb"], "schedule": {"kind": "daily", "time": "08:00", "days": [1]},
     "scheduleLabel": "Mondays at 08:00", "paused": True, "nextRunAt": None, "succeeded": 3, "failed": 1},
]

STATES: dict[str, dict[str, Any]] = {
    "dense": {"fleet": {"devices": DEVICES}, "apps": apps_body(), "runs": runs_body(), "knowledge": KNOWLEDGE,
              "approvals": {"approvals": APPROVALS}, "tasks": {"tasks": TASKS}, "routines": {"routines": ROUTINES}, "pages": True},
    "empty": {"fleet": {"devices": [DEVICES[0]]}, "apps": {"apps": []}, "runs": {"runs": []}, "knowledge": EMPTY_KNOWLEDGE,
              "approvals": {"approvals": []}, "tasks": {"tasks": []}, "routines": {"routines": []}, "pages": False},
    # No fixtures at all: the real gateway with no phone and an empty Command Center.
    "disconnected": {"pages": False},
}


def install_fixtures(page, state: dict[str, Any]) -> None:
    def answer(body: Any):
        return lambda route: route.fulfill(status=200, content_type="application/json", body=json.dumps(body))

    if "fleet" in state:
        page.route("**/v1/fleet", answer(state["fleet"]))
    for key, pattern in (("apps", "**/v1/devices/*/apps"), ("runs", "**/v1/devices/*/runs?*"), ("knowledge", "**/v1/devices/*/knowledge")):
        if key in state:
            page.route(pattern, answer(state[key]))
    for key in ("approvals", "routines"):
        if key in state:
            page.route(f"**/v1/cc/{key}", answer(state[key]))
    if "tasks" in state:
        page.route("**/v1/cc/tasks?*", answer(state["tasks"]))


def shoot(out: Path, label: str, states: list[str]) -> list[str]:
    from playwright.sync_api import sync_playwright

    out.mkdir(parents=True, exist_ok=True)
    lines = []
    for state_name in states:
        state = STATES[state_name]
        harness.seed = seed_workspace if state["pages"] else seed_nothing  # type: ignore[assignment]
        with harness.gateway() as (gw, _), sync_playwright() as p:
            chromium = harness.CHROMIUM
            browser = p.chromium.launch(executable_path=str(chromium) if chromium.exists() else None)
            try:
                for view, (w, h) in VIEWPORTS.items():
                    context = browser.new_context(viewport={"width": w, "height": h}, device_scale_factor=1)
                    page = context.new_page()
                    page.route("**/v1/pc/welcome", lambda route: route.fulfill(status=200, content_type="application/json", body='{"seen": true}'))
                    install_fixtures(page, state)
                    page.goto(gw.launch_url())
                    page.wait_for_timeout(1500)
                    for home, hash_ in (("glass-home", "#/home"), ("command-home", "#/command/home")):
                        page.evaluate(f"location.hash = '{hash_}'")
                        page.wait_for_timeout(2200)
                        prefix = "" if state_name == "disconnected" else "fixture-"
                        name = f"{label}-{home}-{prefix}{state_name}-{view}.png"
                        overflow = page.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")
                        # Grow the window to the page so the rail and the fixed canvas are drawn at full height.
                        tall = max(h, page.evaluate("document.documentElement.scrollHeight"))
                        page.set_viewport_size({"width": w, "height": tall})
                        page.wait_for_timeout(300)
                        page.screenshot(path=str(out / name))
                        page.set_viewport_size({"width": w, "height": h})
                        lines.append(f"{name}\t{w}x{h}\thorizontal overflow {overflow}px")
                    context.close()
            finally:
                browser.close()
    (out / "INDEX.txt").write_text(
        "Fixture screens: phone data, tasks, approvals and routines come from tools/glass-bench/home_shots.py; workspace pages\n"
        "come from a real gateway. 'disconnected' screens use no fixtures at all.\n\n" + "\n".join(lines) + "\n", encoding="utf-8")
    return lines


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", required=True)
    parser.add_argument("--label", default="shot")
    parser.add_argument("--states", default="dense,empty,disconnected")
    args = parser.parse_args()
    for line in shoot(Path(args.out), args.label, args.states.split(",")):
        print(line)
    return 0


if __name__ == "__main__":
    sys.exit(main())
