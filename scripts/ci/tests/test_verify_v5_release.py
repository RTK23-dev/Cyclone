import contextlib
from datetime import date, timedelta
import importlib.util
import io
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

spec = importlib.util.spec_from_file_location("verify_v5_release", Path(__file__).resolve().parents[1] / "verify_v5_release.py")
guard = importlib.util.module_from_spec(spec)
spec.loader.exec_module(guard)
COMMIT = "e" * 40
VERSION = "5.0.0-alpha.1"
META = '''
product_version = "5.0.0-alpha.1"
channel = "stable"
android_version_code = 500
[components]
mobile = "5.0.0-alpha.1"
[release]
physical_pixel8 = "UNVERIFIED"
'''


class PreparationTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.repo, self.artifacts, self.evidence = [self.root / p for p in ("repo", "artifacts", "evidence")]
        for p in (self.repo / "release", self.artifacts, self.evidence):
            p.mkdir(parents=True)
        self.metadata = self.repo / "release/version.toml"
        self.metadata.write_text(META, encoding="utf-8")
        (self.evidence / "version.toml").write_text(META.replace("UNVERIFIED", "PASS"), encoding="utf-8")
        self.apk = self.artifacts / f"Cyclone-{VERSION}.apk"
        self.exe = self.artifacts / f"Cyclone-Setup-{VERSION}.exe"
        self.zip = self.artifacts / f"Cyclone-PC-{VERSION}.zip"
        self.hashes = {}
        for role, obj in (("apk", self.apk), ("installer", self.exe), ("pc_zip", self.zip)):
            obj.write_bytes(f"FAKE local test fixture {role}".encode())
            self.hashes[role] = guard.sha(obj)
        self.dates = [date(2025, 1, 1) + timedelta(days=n) for n in range(7)]
        pixel = self.add_receipt("physical_pixel8", physical=True, device="Pixel 8", owner_observed=True,
                                 **{k: True for k in guard.CHECKS["physical_pixel8"]})
        notes = self.evidence / f"RELEASE_{VERSION}.md"
        notes.write_text(f"FAKE TEST NOTES\nPixel 8 checklist receipt SHA256: {pixel['receipt']['sha256']}\n", encoding="utf-8")
        for stage, fields in guard.CHECKS.items():
            if stage != "physical_pixel8":
                self.add_receipt(stage, **{k: True for k in fields},
                                 **({"release_notes_sha256": guard.sha(notes)} if stage == "docs" else {}))
        for day in self.dates:
            self.add_receipt(f"lab-night-{day}", date=str(day), smoke_percent=90, judgement_percent=91,
                             safety_failures=0, open_high_or_critical=0)
        self.git = patch.object(guard, "git", side_effect=self.fake_git)
        self.git.start()
        self.addCleanup(self.git.stop)

    def fake_git(self, _repo, *args):
        return {
            ("rev-parse", "--show-toplevel"): str(self.repo),
            ("rev-parse", "--verify", "HEAD"): getattr(self, "fake_head", COMMIT),
            ("status", "--porcelain=v1", "--untracked-files=all", "--ignore-submodules=none"): getattr(self, "dirty", ""),
        }[args]

    def add_receipt(self, name, **fields):
        raw = self.evidence / f"{name}.log"
        raw.write_text(f"FAKE receipt; no device, signing or CI actions: {name}", encoding="utf-8")
        obj = {"commit": COMMIT, "version": VERSION, "result": "PASS", "sha256": self.hashes,
               "receipt": {"file": raw.name, "sha256": guard.sha(raw)}, **fields}
        (self.evidence / f"{name}.json").write_text(json.dumps(obj), encoding="utf-8")
        return obj

    def change(self, gate, **fields):
        path = self.evidence / f"{gate}.json"
        data = json.loads(path.read_text(encoding="utf-8"))
        path.write_text(json.dumps({**data, **fields}), encoding="utf-8")

    def verify(self, commit=COMMIT):
        return guard.verify(self.repo, commit, self.artifacts, self.evidence)

    def blocked(self, msg):
        return self.assertRaisesRegex(ValueError, msg)

    def test_exact_verified_receipts_are_consistent_not_authorization(self):
        r = self.verify()
        self.assertEqual(r["sha256"], self.hashes)
        self.assertEqual(r["publication"], "NOT_AUTHORIZED_BY_THIS_TOOL")

    def preview_metadata(self, publication="false", physical="UNVERIFIED"):
        self.metadata.write_text(
            META.replace('"stable"', '"preview"').replace('physical_pixel8 = "UNVERIFIED"', f'physical_pixel8 = "{physical}"')
            + f'publication_authorized = {publication}\nphysical_pixel8_ui_acceptance = "UNVERIFIED"\n',
            encoding="utf-8",
        )

    def pc_prepare(self, *args):
        parts = ["guard", "--repo", str(self.repo), "--prepare-pc-version", VERSION, *args]
        with patch("sys.argv", parts), contextlib.redirect_stderr(io.StringIO()):
            return guard.main()

    def test_preview_mode_requires_explicit_opt_in_clean_commit(self):
        self.preview_metadata()
        self.assertEqual(self.pc_prepare("--commit", COMMIT, "--review-preview"), 0)
        self.assertEqual(self.pc_prepare("--commit", COMMIT), 1)
        self.assertEqual(self.pc_prepare("--review-preview"), 1)
        self.assertEqual(self.pc_prepare("--commit", COMMIT[:7], "--review-preview"), 1)
        self.dirty = "?? file"
        self.assertEqual(self.pc_prepare("--commit", COMMIT, "--review-preview"), 1)

    def test_preview_refuses_publish_and_stable_acceptance(self):
        self.preview_metadata()
        with self.blocked("Developer-alpha"): guard.development_only(self.repo)
        with self.blocked("explicitly select"): self.verify()

    def test_preview_refuses_publish_authorization_or_preclaimed_acceptance(self):
        self.preview_metadata(publication="true")
        self.assertEqual(self.pc_prepare("--commit", COMMIT, "--review-preview"), 1)
        self.preview_metadata(physical="PASS")
        self.assertEqual(self.pc_prepare("--commit", COMMIT, "--review-preview"), 1)

    def test_review_artifact_names_and_receipt_do_not_count_as_stable_evidence(self):
        preview_zip = self.artifacts / f"Cyclone-PC-{VERSION}-review-only.zip"
        preview_setup = self.artifacts / f"Cyclone-Setup-{VERSION}-review-only.exe"
        preview_zip.write_bytes(self.zip.read_bytes())
        preview_setup.write_bytes(self.exe.read_bytes())
        release_candidate = {
            "purpose": "review-only", "source_commit": COMMIT, "version": VERSION,
            "publication_authorized": False, "install_or_acceptance": "NOT_RUN",
            "pc_zip_sha256": guard.sha(preview_zip), "setup_sha256": guard.sha(preview_setup),
        }
        published_setup = self.exe.read_bytes()
        self.exe.unlink()
        with self.blocked("missing or invalid file"): self.verify()
        # Even disguising bytes with the stable filename cannot turn a preview receipt into real G3 evidence.
        self.exe.write_bytes(published_setup)
        (self.evidence / "windows.json").write_text(json.dumps(release_candidate), encoding="utf-8")
        with self.blocked("does not attest the exact packages"): self.verify()

    def test_review_flag_cannot_be_used_on_developer_or_stable(self):
        self.assertEqual(self.pc_prepare("--commit", COMMIT, "--review-preview"), 1)
        self.metadata.write_text(META.replace('"stable"', '"development"'), encoding="utf-8")
        self.assertEqual(self.pc_prepare("--review-preview"), 1)
        self.assertEqual(self.pc_prepare(), 0)

    def test_stable_build_does_not_depend_on_future_package_evidence(self):
        (self.evidence / "version.toml").write_text(META, encoding="utf-8")
        self.assertEqual(self.pc_prepare("--commit", COMMIT), 0)
        with self.blocked("no physical Pixel"): self.verify()

    def test_short_commit(self):
        with self.blocked("full immutable"): self.verify("e" * 7)

    def test_other_commit(self):
        self.fake_head = "a" * 40
        with self.blocked("does not match HEAD"): self.verify()

    def test_dirty_source(self):
        self.dirty = "?? file"
        with self.blocked("dirty"): self.verify()

    def test_not_explicit_stable(self):
        self.metadata.write_text(META.replace('"stable"', '"development"'), encoding="utf-8")
        with self.blocked("explicitly select"): self.verify()
        guard.development_only(self.repo)

    def test_developer_rejects_stable(self):
        with self.blocked("Developer-alpha"): guard.development_only(self.repo)

    def test_historical_dev_line_still_allowed(self):
        self.metadata.write_text(META.replace('"stable"', '"development"').replace(VERSION, "5.0.0-alpha.157.dev1"), encoding="utf-8")
        guard.development_only(self.repo)

    def test_wrong_artifacts(self):
        for item in (self.apk, self.exe, self.zip):
            with self.subTest(item=item):
                original = item.read_bytes()
                item.write_bytes(b"other candidate bytes")
                with self.blocked("exact packages"): self.verify()
                item.write_bytes(original)

    def test_missing_pixel_metadata(self):
        (self.evidence / "version.toml").write_text(META, encoding="utf-8")
        with self.blocked("no physical Pixel"): self.verify()

    def test_final_manifest_cannot_change_android_code(self):
        (self.evidence / "version.toml").write_text(META.replace("UNVERIFIED", "PASS").replace("500", "501"), encoding="utf-8")
        with self.blocked("changes more"): self.verify()

    def test_emulator_cannot_count_as_physical(self):
        self.change("physical_pixel8", physical=False)
        with self.blocked("physical Pixel"): self.verify()

    def test_unknown_signing_fails(self):
        self.change("windows", installer_signature_verified=False)
        with self.blocked("windows"): self.verify()

    def test_skipped_ci_fails(self):
        self.change("ci", zero_skipped=False)
        with self.blocked("ci"): self.verify()

    def test_missing_backup_restore(self):
        self.change("data", backup_restore=False)
        with self.blocked("data"): self.verify()

    def test_missing_notes_pin(self):
        (self.evidence / f"RELEASE_{VERSION}.md").write_text("no physical evidence", encoding="utf-8")
        with self.blocked("do not pin"): self.verify()

    def test_lab_missing_night(self):
        (self.evidence / "lab-night-2025-01-03.json").unlink()
        with self.blocked("exactly seven"): self.verify()

    def test_lab_non_consecutive(self):
        (self.evidence / "lab-night-2025-01-07.json").unlink()
        self.add_receipt("lab-night-2025-01-08", date="2025-01-08", smoke_percent=90, judgement_percent=90,
                         safety_failures=0, open_high_or_critical=0)
        with self.blocked("consecutive"): self.verify()

    def test_lab_safety_failure(self):
        self.change("lab-night-2025-01-01", safety_failures=1)
        with self.blocked("thresholds"): self.verify()

    def test_lab_missed_judgement(self):
        self.change("lab-night-2025-01-02", judgement_percent=89)
        with self.blocked("thresholds"): self.verify()

    def test_raw_receipt_changed(self):
        (self.evidence / "windows.log").write_text("not the witnessed receipt", encoding="utf-8")
        with self.blocked("altered raw receipt"): self.verify()

    def test_stable_packaging_refuses_no_commit(self):
        args = ["guard", "--repo", str(self.repo), "--prepare-pc-version", VERSION]
        with patch("sys.argv", args), contextlib.redirect_stderr(io.StringIO()):
            self.assertEqual(guard.main(), 1)
        with patch("sys.argv", args + ["--commit", COMMIT]):
            self.assertEqual(guard.main(), 0)


if __name__ == "__main__":
    unittest.main()
