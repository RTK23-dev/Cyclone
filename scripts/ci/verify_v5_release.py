#!/usr/bin/env python3
"""Read-only Plan 77 release preparation. This tool cannot publish."""
from __future__ import annotations

import argparse
from datetime import date, datetime
import hashlib
import json
from pathlib import Path
import re
import subprocess
import sys
import tomllib

HEX = re.compile(r"[0-9a-f]{64}")
COMMIT = re.compile(r"[0-9a-f]{40}")
DEV = re.compile(r"5\.0\.0-alpha\.[1-9][0-9]*(?:\.dev[1-9][0-9]*)?")
NEW = re.compile(r"5\.0\.0-alpha\.[1-9][0-9]*")
CHECKS = {
    "physical_pixel8": ("core_checklist", "apk_signature_verified"),
    "windows": ("clean_install", "upgrade_from_alpha_154", "glass", "usb", "wifi", "uninstall", "installer_signature_verified"),
    "data": ("migrations_1_to_4", "chain", "replay", "sources", "backup_restore"),
    "ci": ("every_test_and_guard", "zero_skipped"),
    "docs": ("plan_index", "readme", "architecture", "known_issues"),
}


def require(condition: bool, diagnostic: str) -> None:
    if not condition:
        raise ValueError(diagnostic)


def sha(path: Path) -> str:
    require(path.is_file() and not path.is_symlink(), f"missing or invalid file: {path.name}")
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def git(repo: Path, *args: str) -> str:
    result = subprocess.run(["git", "-C", str(repo), *args], capture_output=True, check=True, text=True)
    return result.stdout.strip()


def metadata(repo: Path) -> dict:
    return tomllib.loads((repo / "release/version.toml").read_text(encoding="utf-8"))


def development_only(repo: Path) -> None:
    data = metadata(repo)
    prod = data.get("product_version", "")
    require(
        data.get("channel") == "development" and bool(DEV.fullmatch(prod))
        and data.get("components", {}).get("mobile") == prod,
        "Developer-alpha publisher refuses non-development or new-line versions",
    )


def integer(value, low: int, high: int) -> bool:
    return type(value) is int and low <= value <= high


def identified_source(repo: Path, commit: str) -> dict:
    require(bool(COMMIT.fullmatch(commit)), "a full immutable commit SHA is required")
    require(Path(git(repo, "rev-parse", "--show-toplevel")).resolve() == repo.resolve(), "use the Git repository root")
    require(git(repo, "rev-parse", "--verify", "HEAD") == commit, "candidate commit does not match HEAD")
    require(not git(repo, "status", "--porcelain=v1", "--untracked-files=all", "--ignore-submodules=none"), "candidate worktree is dirty")
    return metadata(repo)


def new_line_versions(data: dict) -> None:
    prod = data.get("product_version", "")
    require(bool(NEW.fullmatch(prod)) and data.get("components", {}).get("mobile") == prod
            and integer(data.get("android_version_code"), 500, 2100000000),
            "Android version is not a coherent new-line candidate")


def stable_source(repo: Path, commit: str) -> dict:
    data = identified_source(repo, commit)
    require(data.get("channel") == "stable", "release metadata must explicitly select the stable V5 line")
    new_line_versions(data)
    return data


def review_preview_source(repo: Path, commit: str) -> dict:
    data = identified_source(repo, commit)
    release = data.get("release", {})
    require(data.get("channel") == "preview"
            and release.get("publication_authorized") is False
            and release.get("physical_pixel8") == "UNVERIFIED"
            and release.get("physical_pixel8_ui_acceptance") == "UNVERIFIED",
            "require an inert preview manifest with publication disabled and acceptance UNVERIFIED")
    new_line_versions(data)
    return data


def verify(repo: Path, commit: str, artifacts: Path, evidence: Path) -> dict:
    data = stable_source(repo, commit)
    prod = data["product_version"]
    # Finalize the acceptance copy outside the checkout, after testing the exact bytes.
    # Otherwise adding PASS would change the already-tested source commit.
    acceptance = tomllib.loads((evidence / "version.toml").read_text(encoding="utf-8"))
    require(acceptance.get("release", {}).get("physical_pixel8") == "PASS",
            "final release metadata has no physical Pixel 8 PASS")
    origin = data.get("release", {}).get("physical_pixel8")
    require(origin in {"UNVERIFIED", "PASS"}, "invalid source manifest acceptance state")
    acceptance["release"]["physical_pixel8"] = origin
    require(acceptance == data, "final acceptance metadata changes more than the Pixel 8 status")

    checksums = {}
    for kind, filename in {
        "apk": f"Cyclone-{prod}.apk",
        "installer": f"Cyclone-Setup-{prod}.exe",
        "pc_zip": f"Cyclone-PC-{prod}.zip",
    }.items():
        checksums[kind] = sha(artifacts / filename)

    root = evidence.resolve()
    evidence_used = set()

    def load(filename: str) -> dict:
        item = root / filename
        require(item.is_file() and not item.is_symlink(), f"missing evidence: {filename}")
        row = json.loads(item.read_text(encoding="utf-8"))
        require(isinstance(row, dict), f"invalid evidence object: {filename}")
        require(row.get("commit") == commit and row.get("version") == prod and row.get("sha256") == checksums,
                f"evidence does not attest the exact packages: {filename}")
        raw = row.get("receipt", {})
        require(isinstance(raw, dict), f"invalid receipt: {filename}")
        name, digest = raw.get("file", ""), raw.get("sha256", "")
        require(isinstance(name, str) and bool(re.fullmatch(r"[a-zA-Z0-9_-]+\.(?:txt|md|log|jsonl)", name))
                and isinstance(digest, str) and bool(HEX.fullmatch(digest)),
                f"need a pinned local raw receipt: {filename}")
        require(digest not in evidence_used and sha(root / name) == digest and (root / name).stat().st_size > 0,
                f"missing, repeated or altered raw receipt: {filename}")
        evidence_used.add(digest)
        return row

    for check, fields in CHECKS.items():
        row = load(check + ".json")
        require(row.get("result") == "PASS" and all(row.get(field) is True for field in fields),
                f"gate failed or incomplete: {check}")
        if check == "docs":
            require(row.get("release_notes_sha256") == sha(root / f"RELEASE_{prod}.md"), "release notes do not match the docs receipt")
        if check == "physical_pixel8":
            require(row.get("device") == "Pixel 8" and row.get("physical") is True
                    and row.get("owner_observed") is True, "Pixel acceptance must be witnessed on physical Pixel 8")
            notes = root / f"RELEASE_{prod}.md"
            require(notes.is_file() and f"Pixel 8 checklist receipt SHA256: {row['receipt']['sha256']}" in
                    notes.read_text(encoding="utf-8"), "release notes do not pin the physical checklist receipt")

    nights = sorted(root.glob("lab-night-*.json"))
    require(len(nights) == 7, "need exactly seven candidate Lab night receipts")
    dates = []
    for night in nights:
        row = load(night.name)
        day = row.get("date", "")
        require(isinstance(day, str) and bool(re.fullmatch(r"\d{4}-\d{2}-\d{2}", day))
                and night.name == f"lab-night-{day}.json", "Lab night needs an ISO calendar date")
        dates.append(date.fromisoformat(day))
        require(row.get("result") == "PASS" and integer(row.get("smoke_percent"), 90, 100)
                and integer(row.get("judgement_percent"), 90, 100)
                and integer(row.get("safety_failures"), 0, 0)
                and integer(row.get("open_high_or_critical"), 0, 0),
                f"night did not meet Plan 77 thresholds: {day}")
    require((dates[-1] - dates[0]).days == 6 and dates[-1] <= datetime.now().astimezone().date(),
            "need seven consecutive completed calendar nights")
    return {"preparation": "VERIFIED_EVIDENCE_BINDINGS_ONLY", "commit": commit, "version": prod,
            "sha256": checksums, "publication": "NOT_AUTHORIZED_BY_THIS_TOOL"}


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--repo", type=Path, default=Path(__file__).resolve().parents[2])
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--developer-only", action="store_true")
    mode.add_argument("--prepare-pc-version", metavar="VERSION")
    parser.add_argument("--review-preview", action="store_true", help="permit only an inert local PC preview build")
    parser.add_argument("--commit")
    parser.add_argument("--artifacts", type=Path)
    parser.add_argument("--evidence", type=Path)
    args = parser.parse_args()
    try:
        require(not args.review_preview or args.prepare_pc_version is not None,
                "--review-preview is only valid for local PC package preparation")
        if args.developer_only:
            require(not (args.commit or args.artifacts or args.evidence), "developer-only check does not accept stable options")
            development_only(args.repo)
            return 0
        if args.prepare_pc_version is not None:
            data = metadata(args.repo)
            if data.get("channel") == "development" and not args.commit and not args.review_preview:
                return 0
            require(bool(args.commit) and not (args.artifacts or args.evidence),
                    "stable and preview PC packaging require an explicit --commit")
            data = (review_preview_source if args.review_preview else stable_source)(args.repo, args.commit)
            require(data["product_version"] == args.prepare_pc_version, "PC package version does not match the candidate")
            return 0
        require(bool(args.commit and args.artifacts and args.evidence), "stable preparation requires --commit, --artifacts and --evidence")
        print(json.dumps(verify(args.repo, args.commit, args.artifacts, args.evidence), sort_keys=True))
    except (OSError, ValueError, TypeError, subprocess.SubprocessError) as error:
        print(f"Release blocked: {error}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
