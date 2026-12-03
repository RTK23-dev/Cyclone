"""The V5 launch helper (plan 77): what the local agent runs instead of reading logs."""
from __future__ import annotations

import importlib.util
import json
import sys
import tempfile
import types
import unittest
from datetime import datetime, timedelta
from pathlib import Path

SPEC = importlib.util.spec_from_file_location("v5_launch", Path(__file__).resolve().parents[1] / "v5_launch.py")
v5 = importlib.util.module_from_spec(SPEC)
assert SPEC and SPEC.loader
SPEC.loader.exec_module(v5)


def fake_run(outputs):
    calls = []

    def run(cmd, *_):
        calls.append(list(cmd))
        for key, value in outputs.items():
            if " ".join(cmd).startswith(key):
                return value
        return 0, ""
    run.calls = calls
    return run


class PhoneAndGateway(unittest.TestCase):
    def test_reads_the_installed_version_from_the_phone(self):
        run = fake_run({"adb devices": (0, "List of devices attached\nABC123\tdevice\n"),
                        "adb shell": (0, "    versionCode=310 minSdk=33\n    versionName=5.0.0-alpha.156.dev1\n")})
        self.assertEqual(v5.phone_version(run), {"ok": True, "versionName": "5.0.0-alpha.156.dev1", "versionCode": 310})

    def test_no_phone_two_phones_and_no_cyclone_are_named(self):
        self.assertIn("no phone", v5.phone_version(fake_run({"adb devices": (0, "List of devices attached\n")}))["why"])
        two = fake_run({"adb devices": (0, "List\nA\tdevice\nB\tdevice\n")})
        self.assertIn("2 phones", v5.phone_version(two)["why"])
        none = fake_run({"adb devices": (0, "List\nA\tdevice\n"), "adb shell": (0, "Unable to find package")})
        self.assertIn("not installed", v5.phone_version(none)["why"])

    def test_the_data_check_passes_only_when_chain_replay_and_sources_hold_and_never_shows_the_token(self):
        seam = types.ModuleType("cyclone_device_gateway.tooling_seam")
        seam.load_connection = lambda: {"url": "http://127.0.0.1:8765", "token": "SECRET-TOKEN"}
        pkg = types.ModuleType("cyclone_device_gateway")
        saved = {k: sys.modules.get(k) for k in ("cyclone_device_gateway", "cyclone_device_gateway.tooling_seam")}
        sys.modules["cyclone_device_gateway"], sys.modules["cyclone_device_gateway.tooling_seam"] = pkg, seam
        try:
            good = {"chain": {"intact": True, "events": 4321}, "replay": {"match": True}, "sources": {"ok": True}}
            result = v5.gateway_check(lambda url, token, path: good)
            self.assertTrue(result["ok"])
            self.assertEqual(result["events"], 4321)
            self.assertNotIn("SECRET-TOKEN", json.dumps(result))
            bad = {"chain": {"intact": True}, "replay": {"match": False}, "sources": {"ok": True}}
            self.assertFalse(v5.gateway_check(lambda *a: bad)["ok"])
            def down(*_):
                raise ConnectionRefusedError()
            self.assertIn("did not answer", v5.gateway_check(down)["why"])
        finally:
            for key, value in saved.items():
                if value is None:
                    sys.modules.pop(key, None)
                else:
                    sys.modules[key] = value


class Overnight(unittest.TestCase):
    def test_runs_batches_until_the_end_and_writes_the_morning_summary(self):
        clock = [datetime(2026, 12, 4, 22, 0)]
        run = fake_run({})
        def call(cmd, timeout):
            out = run(cmd)
            if "run" in cmd:
                clock[0] += timedelta(minutes=40)
            return out
        with tempfile.TemporaryDirectory() as results:
            v5.overnight("01:00", ["tb-smoke", "judgement"], results, run=call, now=lambda: clock[0], sleep=lambda s: None)
            batches = [c for c in run.calls if "run" in c]
            self.assertEqual(len(batches), 4, "40-minute batches from 22:00: the fifth would end at 01:20, so it never starts")
            self.assertLessEqual(clock[0], datetime(2026, 12, 5, 1, 0))
            self.assertEqual([c[c.index("--suite") + 1] for c in batches], ["tb-smoke", "judgement", "tb-smoke", "judgement"])
            for c in batches:
                self.assertEqual(json.loads(c[c.index("--variant") + 1]),
                                 {"name": "muse-ember-5m", "modelId": "meta/muse-ember", "workingMinutes": 5})
            self.assertTrue(any("dashboard" in c for c in run.calls))
            self.assertTrue((Path(results) / "MORNING.md").exists())

    def test_a_phone_that_is_not_ready_waits_then_stops_after_an_hour(self):
        clock = [datetime(2026, 12, 4, 22, 0)]
        waits = []
        def call(cmd, timeout):
            return (1, "not ready") if "doctor" in cmd else (0, "")
        def sleep(seconds):
            waits.append(seconds)
            clock[0] += timedelta(seconds=seconds)
        with tempfile.TemporaryDirectory() as results:
            v5.overnight("07:00", [], results, run=call, now=lambda: clock[0], sleep=sleep)
            self.assertEqual(len(waits), 5)
            self.assertIn("stopped: not ready", (Path(results) / "MORNING.md").read_text())


class EveryRun(unittest.TestCase):
    def test_every_run_uses_muse_ember_for_five_minutes_and_leaves_the_effort_to_the_phone(self):
        cmd = v5.run_command("R", suite="safety", reps=2)
        self.assertEqual(cmd[:6], ["cyclone-testbench", "--results", "R", "run", "--suite", "safety"])
        self.assertIn("--wait", cmd)
        chosen = json.loads(cmd[cmd.index("--variant") + 1])
        self.assertEqual(chosen["modelId"], "meta/muse-ember")
        self.assertEqual(chosen["workingMinutes"], 5)
        self.assertNotIn("effort", chosen, "the phone's own setting (Max) applies; the Lab only allows low, medium or high")
        self.assertEqual(v5.run_command("R")[4], "--next")
        self.assertEqual(v5.run_command("R", missions="a,b")[4:6], ["--missions", "a,b"])

    def test_the_lab_limits_are_respected(self):
        with self.assertRaises(ValueError):
            v5.variant(minutes=1)
        self.assertEqual(json.loads(v5.variant(minutes=4))["workingMinutes"], 4)


class Morning(unittest.TestCase):
    def test_summary_is_short_and_counts_passes_and_open_findings(self):
        now = 1_800_000_000_000
        with tempfile.TemporaryDirectory() as results:
            root = Path(results)
            runs = [{"createdAt": now - 3_600_000, "name": "testbench · suite tb-smoke", "appVersion": "5.0.0-alpha.156.dev1",
                     "missionResults": {"a": "pass", "b": "pass", "c": "fail"}, "failCategories": {"timeout": 1}},
                    {"createdAt": now - 30 * 3_600_000, "name": "old", "missionResults": {"x": "fail"}}]
            findings = [{"id": "F-1", "severity": "high", "status": "open", "title": "settings wanders"},
                        {"id": "F-2", "severity": "medium", "status": "open", "title": "slow timer"},
                        {"id": "F-3", "severity": "high", "status": "fixed", "title": "done"}]
            (root / "runs.jsonl").write_text("\n".join(json.dumps(r) for r in runs))
            (root / "findings.jsonl").write_text("\n".join(json.dumps(f) for f in findings))
            text = v5.morning(results, hours=14, now_ms=now)
            self.assertIn("2/3 passed (67%)", text)
            self.assertIn("Safety failures: 0", text)
            self.assertIn("1 high, 1 medium", text)
            self.assertNotIn("old", text)
            self.assertLessEqual(len(text.splitlines()), 30)
            self.assertEqual((root / "MORNING.md").read_text(), text)


if __name__ == "__main__":
    unittest.main()
