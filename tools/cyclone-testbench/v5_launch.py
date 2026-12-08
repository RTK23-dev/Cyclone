"""The V5 launch helper for a local Claude agent (plan 77). It does the mechanical work so the agent does not have to.

The agent runs one command and reads a few lines, instead of reading logs or watching a run:

    python tools/cyclone-testbench/v5_launch.py install-check --help       # offline package SHA-256 comparison only
    python tools/cyclone-testbench/v5_launch.py install-apk --help         # explicit disposable emulator only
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
import hashlib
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


def install_check(apk: Path | None, apk_sha256: str | None,
                  setup: Path | None, setup_sha256: str | None) -> int:
    """Compare explicit package files to pinned hashes without contacting a device or running gateway."""
    if any(value is None for value in (apk, apk_sha256, setup, setup_sha256)):
        print("BLOCKED: No live checks were run. Provide --apk, --apk-sha256, --setup, and --setup-sha256 "
              "from a frozen candidate manifest. Run actual acceptance in a disposable Windows profile "
              "and on the explicitly selected test target.")
        return 2
    assert apk is not None and apk_sha256 is not None and setup is not None and setup_sha256 is not None
    for label, path, expected, suffix in (("APK", apk, apk_sha256, ".apk"), ("Setup", setup, setup_sha256, ".exe")):
        if path.suffix.lower() != suffix or not re.fullmatch(r"[a-fA-F0-9]{64}", expected):
            print(f"FAIL: {label} needs a {suffix} file and an exact SHA-256.")
            return 1
        try:
            if not path.is_file():
                raise OSError("not a file")
            with path.open("rb") as package:
                digest = hashlib.file_digest(package, "sha256").hexdigest()
        except OSError:
            print(f"FAIL: Could not read the explicitly supplied {label} file.")
            return 1
        if digest != expected.lower():
            print(f"FAIL: {label} does not match the pinned SHA-256.")
            return 1
    print("MATCH: Both package files match the supplied hashes. Signatures, installed builds, "
          "upgrade, restore, and acceptance remain unverified.")
    return 0


def install_apk(path: str, serial: str | None, avd: str | None, expected: str | None) -> int:
    """Manually install a pinned APK on an explicitly named, separately approved disposable AVD."""
    if not serial or not re.fullmatch(r"emulator-[0-9]+", serial) or not avd or not expected:
        print("BLOCKED: Requires an explicitly approved disposable emulator: "
              "--emulator-serial, --avd-name, and --apk-sha256. Never pass a personal phone.")
        return 2
    apk = Path(path)
    if not re.fullmatch(r"[a-fA-F0-9]{64}", expected) or not apk.is_file() or apk.suffix.lower() != ".apk":
        print("FAIL: Supply an exact APK file and its pinned SHA-256.")
        return 1
    try:
        with apk.open("rb") as package:
            digest = hashlib.file_digest(package, "sha256").hexdigest()
    except OSError:
        print("FAIL: Could not read the explicitly supplied APK.")
        return 1
    if digest != expected.lower():
        print("FAIL: APK does not match the pinned SHA-256.")
        return 1
    scoped = ["adb", "-s", serial]
    code, out = _run(scoped + ["emu", "avd", "name"])
    if code != 0 or out.splitlines()[:1] != [avd]:
        print("FAIL: The explicitly selected emulator did not prove the expected AVD name; no install issued.")
        return 1
    code, out = _run(scoped + ["install", "-r", str(apk)], timeout=600)
    if code != 0 or "Success" not in out.splitlines():
        print("FAIL: The scoped emulator install did not confirm success.")
        return 1
    code, out = _run(scoped + ["shell", "dumpsys", "package", PACKAGE])
    if code != 0 or not re.search(r"versionName=(\S+)", out):
        print("FAIL: Could not read the installed package version on the selected emulator.")
        return 1
    print("Installed pinned APK on the named emulator and read back its package version. "
          "This does not certify release acceptance.")
    return 0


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
    p = sub.add_parser("install-check", help="compare explicit APK and Windows installer hashes; never contacts live systems")
    p.add_argument("--expect", help=argparse.SUPPRESS)  # Keep older invocations safe and actionable.
    p.add_argument("--apk", type=Path)
    p.add_argument("--apk-sha256")
    p.add_argument("--setup", type=Path)
    p.add_argument("--setup-sha256")
    p = sub.add_parser("install-apk")
    p.add_argument("apk")
    p.add_argument("--emulator-serial", help="explicit emulator-NNNN target; no physical phones accepted")
    p.add_argument("--avd-name", help="preidentified disposable AVD name")
    p.add_argument("--apk-sha256", help="APK SHA-256 pinned by the candidate manifest")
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
        return install_check(args.apk, args.apk_sha256, args.setup, args.setup_sha256)
    if args.cmd == "install-apk":
        return install_apk(args.apk, args.emulator_serial, args.avd_name, args.apk_sha256)
    if args.cmd == "run":
        return run_once(args.results, args.suite, args.missions, args.reps, args.model, args.minutes)
    if args.cmd == "overnight":
        return overnight(args.until, args.suite, args.results, model=args.model, minutes=args.minutes)
    print(morning(args.results, args.hours), end="")
    return 0


if __name__ == "__main__":
    sys.exit(main())
