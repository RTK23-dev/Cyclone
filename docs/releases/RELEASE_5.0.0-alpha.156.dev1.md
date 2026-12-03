# Cyclone Alpha 156: the last development alpha, with Alpha 155

Developer alpha. **It installs over Alpha 154**, the last build that was published. It also delivers **Alpha 155**,
which was merged on 23 October but never published (GitHub failed while creating its release, after it was built and
signed).

**This is the last development alpha.** The next release is the V5 launch line: **5.0.0-alpha.1** (plan 77). This build
already knows that order, so `cyclone update` on your PC will offer 5.0.0-alpha.1 when it ships.

## What you will notice

- **Changes appear by themselves.** An edit made by the AI, a phone or another window shows in an open Glass tab in
  about a third of a second. It used to take 2 to 15 seconds.
- **Two windows, one page.** Edits to different blocks of a page from two windows (or you and the AI) both land; an
  edit to the same block is merged as before.
- **A few more secret-shaped texts are refused**, on the PC and on the phone: plural keywords such as `passwords:` or
  `api_keys =`, as the singular ones always were.
- **Your Command Center file is upgraded once** at the first start (four numbered steps, with a copy made first).
- Nothing else changes in how the phone works. Alpha 155's new approval rule only records what it would decide.

## Alpha 155, included here

**One approval rule for every app, in shadow mode** (`mind/one/EffectGate.kt`). Approval rules were scattered: a list
of words, a check in the step engine and per-case exceptions, which is why a calculator's own Delete key was blocked.
The new rule decides from what an action does (edit, move, reach another person or spend money, or remove something),
whether the plan names it, and whether the owner's text field has focus:
- typing and moving are free;
- sending, paying or publishing needs the plan to name it;
- deleting needs the plan to name it, unless it corrects the text being typed right now.

It runs beside the current gate and **only records its verdict**: every approval you see today is unchanged. Its notes:
`docs/releases/RELEASE_5.0.0-alpha.155.dev1.md`.

## Release safety (new)

- **A publish that hits a GitHub error tries again** (up to four times), removing any half-made draft first, and checks
  that every file in the manifest is in the published release. Alpha 155 was lost to one such error.
- **The update order knows the launch line.** `cyclone update` and the one-line installer now order the development
  alphas (`-alpha.N.devM`) before `5.0.0-alpha.1`, then beta, rc and 5.0.0.

## Versions

- **Mobile:** `5.0.0-alpha.156.dev1` (version code 310). Since Alpha 154: Alpha 155's approval rule in shadow mode, dead code
  removed and one secret rule (below).
- **Cyclone for Windows, gateway and MCP:** `5.0.0-alpha.156.dev1`.
- **Glass:** `1.0.0-alpha.69`.

## Why

Plan 76 builds the platform in stages. Stage 0 makes the rest cheap to build correctly and possible to measure. Until
now the Command Center file had no schema version: each store created its own tables and patched columns on start.

## What changed in detail

**Numbered migrations for the Command Center file** (`command/store/migrations.py`):
- Migrations are numbered 1, 2, 3…, plain SQL, and checksummed. The file's `PRAGMA user_version` is the highest
  applied one, and `cc_schema_migration` keeps the history.
- Forward only. A file written by a newer Cyclone is refused at start, and nothing is written to it.
- Each migration runs in one transaction with its bookkeeping. A failure rolls it back.
- Before a migration that changes anything, the file is copied to `command/backups/`, and the newest five copies are
  kept.
- Migration 1 adopts the alpha 155 schema as it is. It changes nothing.

**A store layer** (`command/store/database.py`): reads, writes, and transactions that nest (savepoints). New platform
code uses it.

**A guard on direct SQL** (`scripts/ci/tests/test_platform_store_guard.py`): each Command Center module's direct SQL
calls and schema statements are recorded (615 and 77 today, in 18 modules). A count may not rise. A new module may not
run SQL directly. A count that falls must be lowered in the baseline, so the improvement is kept.

**Plural secret keywords are refused:** `passwords:`, `credentials =`, `tokens:` and their kind were accepted in
Command Center texts. The gateway now refuses them, and Glass warns about them, like the singular forms. A new
synthetic secret corpus found the gap and now proves every entry is refused at 13 places that take text.

**For measuring the next stages:**
- `scripts/platform/seed.py`: synthetic data through the stores' own APIs.
- `scripts/platform/command_center_bench.py`: query times at the plan's scale. The baseline is in
  `Cyclone V5 plan/76-stage-reports/s00a-bench.md`.

**The event ledger (plan 76, stage 1, run 1a)** (`command/store/ledger.py`, migration 2):
- **Every fact is recorded:** every audited action (in every module), and the state of every account, task, run,
  approval and phone after each change, as one append-only, hash-chained list of events. The database refuses to
  change or delete an event.
- **Nothing is missed:** triggers on those tables write an outbox row in the same statement as each change, and the
  outbox is drained after every action and every engine tick. A crash before a drain is caught up at the next start.
- **Today's data is included:** the first start of this build turns every existing account, task, run, approval and
  phone into events (the backfill), once.
- **Projections** keep each subject's latest state, and can be rebuilt from the events alone and compared.
- **Two read routes:** `GET /v1/cc/events` (by subject or type, paged) and `GET /v1/cc/events/verify` (chain, replay
  and sources).
- **Measured:** append p95 0.3 ms; replay of 100,000 events matches. Audited writes take about 0.8 ms longer, and the
  file grows about 0.65 KB per event.

**The live channel (plan 76, stage 1, run 1b):** changes now appear in Glass by themselves, in about a third of a
second.
- **Before:** an open page checked for changes every 4 seconds, and the sidebar, Home and tables every 10 to 15. A
  change made by the AI, a phone or another tab took about 2.3 seconds to show.
- **Now:** one connection per tab (`/v1/cc/live`) tells Glass what changed, wherever the change came from. Measured:
  364 ms. The workspace has no polling timers left; a CI guard keeps it that way.
- **Nothing is missed.** After a drop, a tab reconnects and gets every change it missed, in order. "Reconnecting…"
  shows quietly at the foot of the sidebar, only after 3 seconds offline.
- **Your edits are safe.** A table with a cell being edited waits until you finish before it reloads.
- **The ledger now also records** pages, tables, properties, rows, views and routines (migration 3), as ids, versions
  and a fingerprint, never their text. The first start backfills today's ones once.
- **No cost measured.** The other speed budgets are the same before and after, on the same machine; a page save takes
  the same time. Report: `Cyclone V5 plan/76-stage-reports/s01b.md`.
- **Not live yet:** the connections list (it is not in the ledger) and the Command Center screens outside the workspace.

**Pages are edited through operations (plan 76, stage 2, run 2a):**
- **Every edit is an operation.** Typing, deleting, moving a block, turning it into another type, ticking a to-do,
  bold or italic: Glass sends only what changed (`POST /v1/cc/pages/{id}/ops`), never the whole page.
- **Two people, one page.** Every block has its own version. Edits to different blocks from two windows (or you and the
  AI) both land. An edit to a block that changed elsewhere is refused and merged, as before.
- **Blocks can nest.** A text block can hold other blocks; Glass shows them indented. Making nested blocks with Tab
  comes in a later run.
- **Your pages are converted once** at the first start (migration 4): every block gains a version, and each page is
  checked block by block. Nothing else changes; a page that could not be read stops the conversion and nothing is
  written.
- **Changes from elsewhere show faster:** about 300 ms.
- **For integrations:** `POST /v1/cc/pages/{id}` with `blocks` is refused. Send operations instead; the AI's own tools
  already do.

**The Glass benchmark (plan 76, stage 0, run 0b)**, in `tools/glass-bench/`. It runs the real gateway and Glass in a
browser on synthetic data, without touching the owner's Cyclone. Today's baseline:
- **7 of 13 speed budgets met.** Writing, page opens and search are fast. A 10,000-row table takes 1.3 s to show
  its first rows and scrolls at 32 fps, a cell edit takes 1.8 s to appear, a change made elsewhere takes 2.3 s, and
  undo does not exist yet.
- **The acceptance script: 7 of 12 tasks pass; 5 features are missing.** None fails.
- **The design audit:** 191 colours, 742 spacing values and 102 glyphs outside the design system.

**A consolidation: fewer, solid parts** (report: `Cyclone V5 plan/76-stage-reports/consolidation-1.md`):
- **One release lane, one PC lane.** 49 dead workflows are gone: the per-release publishers (alpha 4–43, the 3.9.x
  phone publishers, the combined and dev-alpha publishers), the retired desktop window's publish and release lanes, an
  unused action and the scripts only they called. 55 workflows become 6. `v5-publish.yml` is the one release lane.
- **PC CI tests the product it ships.** It no longer builds the retired Tauri window and its installer on every pull
  request. It runs the full PC tests on Windows, then builds, installs and smoke-tests the real Cyclone for Windows
  package with the release's own script. Its check keeps its name.
- **Phone code nothing runs is removed:** 14 files (1,251 lines) that only their own tests used, and their tests. The
  gateway's unused `api/stream_schemas.py` goes too.
- **One secret-shape rule per runtime.** The phone had seven copies with five keyword lists. They are now one,
  `secrets/SecretShape.kt`, the gateway's rule exactly. Glass uses one copy, and the gateway's debug redaction is built
  from its rule. A new guard (`test_secret_shape_parity.py`) keeps the three in step and fails on a new copy.
- **The phone now refuses plural secret keywords** (`passwords:`, `api_keys =`) and `typed_text:`, as the gateway does.
  This closes the gap the stage 0 report listed.

**The old parts are removed (owner approved):**
- **The retired Cyclone One desktop window is deleted** (`apps/pc-companion`). The files the Windows package used from
  it moved to `packaging/pc` and `scripts/pc`; the package is built from there. Existing installs are unaffected: their
  folders keep their names.
- **The docs are folded.** Release notes are in `docs/releases/` (the release lane reads them there), history is in
  `docs/archive/` and `Cyclone V5 plan/archive/`, and `docs/` keeps 21 live documents with an index.
- **57 stale pull requests are closed.** `scripts/ops/prune_branches.py` deletes the 429 old branches whose commits are
  kept elsewhere, when the owner runs it.

**Plan documents:** decision records (`76-decisions.md`), the threat model (`76-threat-model.md`), the test-data policy
(`76-test-data-policy.md`) and the stage report (`76-stage-reports/s00a.md`).

## What did not change

- Every store's tables and data. Migration 1 records them; it does not touch them.
- Approvals, the vault, sealed delivery, and every phone behaviour.

## Validation

- Gateway: 1,631 pass, 3 skipped. New: `test_platform_live.py` (13) and `test_platform_pageops.py` (14). New: `test_platform_store.py` (25),
  `test_platform_secret_corpus.py` (326), `test_platform_threat_controls.py` (1) and `test_platform_ledger.py` (23).
- Glass: 371 of 371 tests pass (new: `live.test.mjs`, 5, and `pageops.test.mjs`, 5); the build and `glass_guard.py` pass.
- CI guards: 418 tests pass (the deleted release scripts took their tests with them), including the store guard, the
  live-channel polling guard (`test_glass_live_guard.py`) and
  `test_glass_bench_tools.py` (10).
- `release_versions.py --check` and `mobile_product_guard.py` pass.
- CI guards: `test_secret_shape_parity.py` (3) added; the workflow and signing guards now read the live lanes.
- Android unit tests were not run in this container (no Android SDK). Mobile CI runs `:app:testDebugUnitTest` and
  builds the APK. A scan of the phone tests found no test text that the stricter rule now refuses.

## What is UNVERIFIED on a real PC or phone

- Opening an owner's existing Command Center file. The upgrade test proves it on a production-shaped synthetic file;
  the owner's own file is upgraded on first start of this build.
- The phone's stricter secret rule on a real phone. Its unit tests run in Mobile CI.
- The slimmed PC CI on its first Windows run, on this pull request.
