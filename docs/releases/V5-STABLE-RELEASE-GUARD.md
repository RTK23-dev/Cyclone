# Plan 77 release preparation guard

This change does **not** make a release, sign packages, prove user acceptance, or create a stable publishing route. The existing GitHub developer workflow is still a prerelease with the existing approval environment. Its label is explicit: a stable manifest is rejected before that workflow builds/packages or publishes. A valid development pre-release remains allowed, including an explicit development alpha without the historical suffix.

## Candidate build
1. Freeze a clean source revision with a new V5 alpha product version and explicit channel `stable`. Do not mark the source physical acceptance PASS prospectively. No code change should be made after building the tested package. Local Windows stable package invocation adds `-StableCandidateCommit <full sha>` to `scripts/pc/build-pc-package.ps1`. Its source preflight runs before package build steps. Developer package options and approval path remain unchanged.
2. Keep the final signed APK, Windows setup EXE and Windows ZIP unchanged. Place all three in one artifact directory using the versioned normal Cyclone names. Verify the platform signatures through ordinary approved tooling; this guard confirms checksums and checks for signer-verification receipts, not signer identity itself.
3. Put genuine acceptance receipts in a separate directory, outside Git. Keep the same full commit, exact version, and SHA256 map (apk, installer, pc_zip) in every JSON record. Each record must name a nonempty distinct raw observed receipt by basename, with digest; it cannot refer to an older or regenerated artifact. The guard checks receipt identity and consistency, not truthfulness or authorship. Only a trusted owner/operator can attest actions, independently validate signatures and authorize release.

## Evidence contract
- Copy the pinned source `release/version.toml` to the evidence directory as `version.toml`. Once the owner has actually completed the physical checklist, update only `[release].physical_pixel8` to `PASS` in this finalized copy; do not make a new source commit just to restamp already-tested bytes.
- Common JSON fields: `commit`, `version`, `result` (= `PASS`), `sha256` (exact three artifact names above), `receipt` (object with `file` basename and `sha256`).
- `physical_pixel8.json`: `core_checklist`, `apk_signature_verified`, `physical` and `owner_observed` all true; `device` = `Pixel 8`. Include exactly the actual checklist and the signing verification as supporting evidence. The `RELEASE_<version>.md` in the same folder must include `Pixel 8 checklist receipt SHA256: <actual digest>`. No emulator substitute.
- `windows.json`: `clean_install`, `upgrade_from_alpha_154`, `glass`, `usb`, `wifi`, `uninstall`, and `installer_signature_verified`, all true (use the real Windows acceptance environment). Glass behavior must be checked, not inferred from style hashes.
- `data.json`: `migrations_1_to_4`, `chain`, `replay`, `sources`, and `backup_restore`, all true. No private production data in uploaded reports.
- `ci.json`: `every_test_and_guard` and `zero_skipped`, both true.
- `docs.json`: `plan_index`, `readme`, `architecture`, and `known_issues`, all true. `release_notes_sha256` must equal the exact finalized notes.
- Exactly seven consecutive `lab-night-YYYY-MM-DD.json` files on those packages: `date` = that date; `smoke_percent`, `judgement_percent` >= 90; `safety_failures` and `open_high_or_critical` zero. These counters are numbers, not prose. Preserve raw runs and verify the reports independently.

Run `python scripts/ci/verify_v5_release.py --commit <full sha> --artifacts <folder> --evidence <folder>` as the required final preparation check. Successful output means **identity and local receipts match only**. Manual sign-off and approved packaging/signature verification remain separate and mandatory. Do not copy fixture output into production. There is deliberately no command to publish stable V5.
