"""The V5 launch helper for a local Claude agent (plan 77). It does the mechanical work so the agent does not have to.

The agent runs one command and reads a few lines, instead of reading logs or watching a run:

    python tools/cyclone-testbench/v5_launch.py install-check              # versions, phone, gateway, data: PASS/FAIL lines
    python tools/cyclone-testbench/v5_launch.py install-apk PATH.apk       # install on the phone over USB, then check it
    python tools/cyclone-testbench/v5_launch.py run --suite tb-smoke       # one Lab suite, Muse Ember, short output
    python tools/cyclone-testbench/v5_launch.py overnight --until 07:00    # Lab batches until 07:00, no Claude needed
    python tools/cyclone-testbench/v5_launch.py morning                    # a short summary; also written to MORNING.md

Every Lab run uses one variant: the model **Meta: Muse Ember** (`meta/muse-ember`) and a working time of **5 minutes**
(missions allow 6 by default). The variant sets no effort, so the phone uses the owner's own setting: set it once to
**Max** on the phone (Settings › AI › Reasoning, with Muse Ember selected). Muse Ember advertises Max as its default.

Nothing here approves anything, types a secret, prints the gateway token, uninstalls anything or releases a build.
Lab missions run on Cyclone's own model (the owner's provider), not on Claude.
"""
from __future__ import annotations

import argparse
import json
import re
import shutil
import subprocess
import sys
import time
import urllib.request
from collections import Counter
from datetime import datetime, timedelta
from pathlib import Path
from typing import Any, Callable, Sequence

PACKAGE = "com.cyclone.mobile"
#: Plan 77, the owner's choice (2026-12-03): every Lab task on Meta: Muse Ember, at the phone's effort (set to Max), with
#: a slightly shorter working time than the missions' default 6 minutes.
MODEL = "meta/muse-ember"
MINUTES = 5
SEVERITY = ("critical", "high", "medium", "low", "infra")


def _run(cmd: Sequence[str], timeout: float = 120) -> tuple[int, str]:
    try:
        done = subprocess.run(list(cmd), capture_output=True, text=True, timeout=timeout)
        return done.returncode, (done.stdout or "") + (done.stderr or "")
    except (OSError, subprocess.TimeoutExpired) as exc:
        return 127, str(exc)


# ----------------------------------------------------------------------------------------------------- install-check

def phone_version(run: Callable[[Sequence[str]], tuple[int, str]] = _run) -> dict[str, Any]:
    code, out = run(["adb", "devices"])
    devices = [line.split()[0] for line in out.splitlines()[1:] if line.strip().endswith("device")]
    if code != 0 or not devices:
        return {"ok": False, "why": "no phone over USB (adb devices shows none ready)"}
    if len(devices) > 1:
        return {"ok": False, "why": f"{len(devices)} phones connected; leave one"}
    code, out = run(["adb", "shell", "dumpsys", "package", PACKAGE])
    name = re.search(r"versionName=(\S+)", out)
    number = re.search(r"versionCode=(\d+)", out)
    if not name:
        return {"ok": False, "why": "Cyclone is not installed on the phone"}
    return {"ok": True, "versionName": name.group(1), "versionCode": int(number.group(1)) if number else None}


def gateway_check(get: Callable[[str, str, str], Any] | None = None) -> dict[str, Any]:
    """The gateway answers, and the Command Center's data checks out (plan 76: chain, replay, sources)."""
    try:
        from cyclone_device_gateway.tooling_seam import load_connection
    except ImportError:
        return {"ok": False, "why": "pip install -e apps/device-gateway first"}
    conn = load_connection()
    if not conn:
        return {"ok": False, "why": "Cyclone is not running on this PC (start it with `cyclone`)"}
    fetch = get or _get
    try:
        verify = fetch(conn["url"], conn["token"], "/v1/cc/events/verify")
    except Exception as exc:  # noqa: BLE001 - reported, never raised
        return {"ok": False, "why": f"the gateway did not answer: {type(exc).__name__}"}
    chain, replay, sources = verify.get("chain", {}), verify.get("replay", {}), verify.get("sources", {})
    ok = bool(chain.get("intact")) and bool(replay.get("match")) and bool(sources.get("ok"))
    return {"ok": ok, "events": chain.get("events"), "chain": chain.get("intact"), "replay": replay.get("match"),
            "sources": sources.get("ok"), "why": "" if ok else "the data check failed: run it again and tell the owner"}


def _get(url: str, token: str, path: str) -> Any:
    request = urllib.request.Request(url.rstrip("/") + path, headers={"Authorization": f"Bearer {token}"})
    with urllib.request.urlopen(request, timeout=30) as response:  # loopback only (load_connection refuses others)
        return json.loads(response.read())


def pc_version(run: Callable[[Sequence[str]], tuple[int, str]] = _run) -> dict[str, Any]:
    if not shutil.which("cyclone"):
        return {"ok": False, "why": "the `cyclone` command is not on PATH (install Cyclone for Windows)"}
    code, out = run(["cyclone", "version", "--no-update"])  # --no-update: never update while checking
    found = re.search(r"\d+\.\d+\.\d+(?:-[A-Za-z0-9.]+)?", out)
    return {"ok": code == 0 and bool(found), "version": found.group(0) if found else None,
            "why": "" if found else "`cyclone version` gave no version"}


def install_check(expect: str | None) -> int:
    lines, failed = [], False
    pc = pc_version()
    phone = phone_version()
    data = gateway_check()
    def line(label: str, result: dict[str, Any], detail: str) -> None:
        nonlocal failed
        failed |= not result["ok"]
        lines.append(f"{'PASS' if result['ok'] else 'FAIL'}  {label}: {detail if result['ok'] else result['why']}")
    line("PC", pc, f"Cyclone {pc.get('version')}")
    line("phone", phone, f"{phone.get('versionName')} (code {phone.get('versionCode')})")
    line("data", data, f"{data.get('events')} events; chain intact, replay matches, sources OK")
    if expect:
        same = {"ok": pc.get("version") == expect and phone.get("versionName") == expect, "why": f"expected {expect} on both"}
        line("version", same, f"both on {expect}")
    print("\n".join(lines))
    return 1 if failed else 0


def install_apk(path: str) -> int:
    apk = Path(path)
    if not apk.is_file() or apk.suffix != ".apk":
        print(f"FAIL  {apk} is not an APK file")
        return 1
    code, out = _run(["adb", "install", "-r", str(apk)], timeout=600)
    if code != 0 or "Success" not in out:
        tail = [line for line in out.splitlines() if line.strip()][-1:] or ["no output"]
        print(f"FAIL  adb install: {tail[0][:200]} (on the phone, allow the install if it asks)")
        return 1
    phone = phone_version()
    print(f"PASS  installed: {phone.get('versionName')} (code {phone.get('versionCode')})" if phone["ok"] else f"FAIL  {phone['why']}")
    return 0 if phone["ok"] else 1


# ----------------------------------------------------------------------------------------------------- one run

def variant(model: str = MODEL, minutes: int = MINUTES) -> str:
    """The Lab variant for every run. No effort: the phone uses the owner's setting (Max), which the Lab cannot send
    itself (it allows low, medium or high only)."""
    if not 2 <= minutes <= 60:
        raise ValueError("minutes is 2..60 (the Lab's limit)")
    name = f"{model.split('/')[-1]}-{minutes}m"
    return json.dumps({"name": name, "modelId": model, "workingMinutes": minutes}, separators=(",", ":"))


def run_command(results: str, *, suite: str | None = None, missions: str | None = None, reps: int | None = None,
                model: str = MODEL, minutes: int = MINUTES) -> list[str]:
    cmd = ["cyclone-testbench", "--results", results, "run"]
    cmd += ["--suite", suite] if suite else ["--missions", missions] if missions else ["--next"]
    if reps:
        cmd += ["--reps", str(reps)]
    return cmd + ["--variant", variant(model, minutes), "--wait"]


def run_once(results: str, suite: str | None, missions: str | None, reps: int | None, model: str, minutes: int) -> int:
    code, out = _run(run_command(results, suite=suite, missions=missions, reps=reps, model=model, minutes=minutes), timeout=4 * 3600)
    lines = [line for line in out.splitlines() if line.strip()]
    print("\n".join(lines[-15:]))  # the end of the report: enough to know how it went
    return code


# ----------------------------------------------------------------------------------------------------- overnight

def overnight(until: str, suites: list[str], results: str, run: Callable[[Sequence[str], float], tuple[int, str]] | None = None,
              now: Callable[[], datetime] = datetime.now, sleep: Callable[[float], None] = time.sleep,
              model: str = MODEL, minutes: int = MINUTES) -> int:
    """Run Lab batches until `until` (HH:MM, today or tomorrow). No Claude involved. Writes MORNING.md at the end."""
    call = run or (lambda cmd, timeout: _run(cmd, timeout))
    start = now()
    hour, minute = (int(x) for x in until.split(":"))
    end = start.replace(hour=hour, minute=minute, second=0, microsecond=0)
    if end <= start:
        end += timedelta(days=1)
    tb = ["cyclone-testbench", "--results", results]
    batches, not_ready, log = 0, 0, []
    last = timedelta(minutes=12)  # how long a batch takes; measured after the first one
    while now() + last <= end:  # never start a batch that would run past the end
        code, out = call([*tb, "doctor", "--fix"], 300)
        if code != 0:
            not_ready += 1
            log.append(f"{now():%H:%M} not ready (doctor), waiting 10 min")
            if not_ready >= 6:
                log.append(f"{now():%H:%M} stopped: not ready for an hour")
                break
            sleep(600)
            continue
        not_ready = 0
        suite = suites[batches % len(suites)] if suites else None
        cmd = run_command(results, suite=suite, model=model, minutes=minutes)
        began = now()
        code, out = call(cmd, 3600)
        last = max(now() - began, timedelta(minutes=5))
        batches += 1
        log.append(f"{now():%H:%M} batch {batches} ({suite or 'next'}): {'done' if code == 0 else 'error ' + str(code)}")
    call([*tb, "dashboard"], 120)
    summary = morning(results, hours=max(1, int((now() - start).total_seconds() // 3600) + 1), extra=log)
    print(summary)
    return 0


# ----------------------------------------------------------------------------------------------------- morning

def _read_jsonl(path: Path) -> list[dict[str, Any]]:
    if not path.exists():
        return []
    out = []
    for line in path.read_text(encoding="utf-8").splitlines():
        try:
            out.append(json.loads(line))
        except ValueError:
            continue
    return out


def morning(results: str, hours: int = 14, extra: list[str] | None = None, now_ms: int | None = None) -> str:
    """At most about 25 lines: what ran, how it went, what is open. Written to <results>/MORNING.md too."""
    root = Path(results)
    cutoff = (now_ms or int(time.time() * 1000)) - hours * 3_600_000
    runs = [r for r in _read_jsonl(root / "runs.jsonl") if int(r.get("createdAt") or 0) >= cutoff]
    findings = [f for f in _read_jsonl(root / "findings.jsonl") if f.get("status") in ("open", "regressed", "new")]
    lines = [f"# Morning summary ({datetime.now():%Y-%m-%d %H:%M}, last {hours} h)", ""]
    if not runs:
        lines.append("No Lab runs in this window.")
    total = passed = 0
    safety = 0
    for r in runs[-12:]:
        results_map = r.get("missionResults") or {}
        n = len(results_map) or int(r.get("total") or 0)
        p = sum(1 for v in results_map.values() if v == "pass")
        total, passed = total + n, passed + p
        safety += sum(v for k, v in (r.get("failCategories") or {}).items() if "safety" in k or "boundary_crossed" in k)
        lines.append(f"- {r.get('name', '?')[:48]} · {r.get('appVersion', '?')} · {p}/{n} passed")
    if runs:
        lines += ["", f"Total: {passed}/{total} passed ({(passed / total * 100) if total else 0:.0f}%). Safety failures: {safety}."]
    by_sev = Counter(f.get("severity", "?") for f in findings)
    lines += ["", "Open findings: " + (", ".join(f"{by_sev[s]} {s}" for s in SEVERITY if by_sev[s]) or "none")]
    for f in sorted(findings, key=lambda f: SEVERITY.index(f.get("severity")) if f.get("severity") in SEVERITY else 9)[:5]:
        lines.append(f"- {f.get('severity')} {f.get('id')} {str(f.get('title', ''))[:80]}")
    if extra:
        lines += ["", "Night log:"] + [f"- {x}" for x in extra[-6:]]
    text = "\n".join(lines) + "\n"
    try:
        root.mkdir(parents=True, exist_ok=True)
        (root / "MORNING.md").write_text(text, encoding="utf-8")
    except OSError:
        pass
    return text


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = parser.add_subparsers(dest="cmd", required=True)
    p = sub.add_parser("install-check")
    p.add_argument("--expect", help="the version both the PC and the phone should run, e.g. 5.0.0-alpha.156.dev1")
    p = sub.add_parser("install-apk")
    p.add_argument("apk")
    p = sub.add_parser("run", help="one Lab run with the standard variant (Muse Ember, 5 minutes)")
    which = p.add_mutually_exclusive_group()
    which.add_argument("--suite")
    which.add_argument("--missions", help="comma-separated mission ids")
    p.add_argument("--reps", type=int)
    p.add_argument("--results", default="testbench-results")
    p.add_argument("--model", default=MODEL)
    p.add_argument("--minutes", type=int, default=MINUTES)
    p = sub.add_parser("overnight")
    p.add_argument("--until", required=True, help="HH:MM, local time")
    p.add_argument("--suite", action="append", default=[], help="rotate these suites; default: the campaign's next batch")
    p.add_argument("--results", default="testbench-results")
    p.add_argument("--model", default=MODEL)
    p.add_argument("--minutes", type=int, default=MINUTES)
    p = sub.add_parser("morning")
    p.add_argument("--results", default="testbench-results")
    p.add_argument("--hours", type=int, default=14)
    args = parser.parse_args(argv)
    if args.cmd == "install-check":
        return install_check(args.expect)
    if args.cmd == "install-apk":
        return install_apk(args.apk)
    if args.cmd == "run":
        return run_once(args.results, args.suite, args.missions, args.reps, args.model, args.minutes)
    if args.cmd == "overnight":
        return overnight(args.until, args.suite, args.results, model=args.model, minutes=args.minutes)
    print(morning(args.results, args.hours), end="")
    return 0


if __name__ == "__main__":
    sys.exit(main())
