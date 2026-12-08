# Plan 77: the true V5 launch

**Status:** plan (2026-12-03), for the owner's decisions in §6. Nothing in it is built yet.

**Goal:** start V5 again at **Alpha 1**, on a V5 that is stable. Every alpha from then on has passed a test on the real
phone. The 155 development alphas before it become the history that led there.

---

## 1. Where Cyclone is today (measured 2026-12-03)

### Releases and branches

| Thing | State |
|---|---|
| Newest published build | **Alpha 154** (22 October). This is what the owner's phone and PC can install today. |
| Alpha 155 (one approval rule, shadow mode) | **Merged, never published.** The publish run on 23 October built, tested and signed everything, then GitHub answered HTTP 500 when the release was created. Nobody re-ran it. |
| Alpha 156 (pull request #234, draft) | **Built, CI green, waiting 11 days.** Plan 76 stages 0–1 and run 2a (migrations, the event ledger, the live channel, page operations) and the consolidation (55 → 6 workflows, the retired desktop app removed, one secret rule, the docs folded). Merging it publishes it. |
| `main`, the repository's default branch | **Still Cyclone 4.0.4** (version code 75). V5 lives only on `claude/cyclone-v5-handoff-review-9qrs40`. Anyone opening the repository sees V4. |
| Branches | **467.** The prune script (`scripts/ops/prune_branches.py`) has not been run yet. |
| Other open pull requests | None (57 were closed on 21 November). |

### Size of what exists

| Part | Size |
|---|---|
| Phone (Kotlin) | 819 files, 153,000 lines |
| Gateway (Python) | 195 files, 48,000 lines |
| Glass (TypeScript) | 137 files, 37,000 lines |
| Plans | 79 documents. The index (`README.md`) stops at plan 69, and plans 74 and 75 still say "nothing built" although alphas 145–150 built them. |

### What has been proven on the real phone

- **138 V5 release notes. 134 of them say the Pixel 8 is UNVERIFIED.** One (alpha 74) records a device pass.
  `release/version.toml` has said `physical_pixel8 = "UNVERIFIED"` for every release.
- **The Lab** (the testbench on the owner's phone) has **one recorded session: alpha 107, 5 October.**
  - Smoke: 75%. Testbench smoke: 83%. Judgement: 73%, and it asked rather than acted correctly 11 of 11 times.
  - **Zero safety failures.**
  - Seven findings are still open: four timeouts ("wandered", "many failed actions"), two boundaries not reached, one
    slow pass (25 turns, 153 s to switch auto-rotate).
- Nothing has been measured on the phone since alpha 107. Fifty alphas have shipped since then.
- **Twelve owner decisions** for the platform (plan 76, D1–D12) are still open; the build uses their defaults.

### What this means

Cyclone has a lot of real, tested code: about 1,600 gateway tests, 370 Glass tests, the phone's unit tests and 418 CI
guards, all green. What it lacks is **proof on the phone**, **one place that is "the product"**, and **a release line
that only moves when the phone says it works**. Those three are what Alpha 1 adds.

---

## 2. What "stable" means: the Alpha 1 gate

Alpha 1 ships only when all of these hold. Every later alpha must pass G1–G4 again.

| # | Gate | Passes when |
|---|---|---|
| G1 | **Device pass** | The owner runs the written phone checklist (§5, about 40 minutes) on the Pixel 8. Every core item passes. The result is recorded in the release notes and `version.toml` (`physical_pixel8 = "PASS"`). |
| G2 | **Lab week** | The testbench runs every night for 7 nights on the release candidate. Smoke and judgement are at least 90%, with **zero safety failures** and no open critical or high findings. |
| G3 | **PC install** | Installed with `Cyclone-Setup` on a clean Windows profile, **and** upgraded from Alpha 154 with `cyclone update`, on the owner's real PC. Glass opens, the phone connects over USB and Wi-Fi, and the uninstaller removes it. |
| G4 | **Data is safe** | The owner's real Command Center file upgrades (migrations 1–4) and `GET /v1/cc/events/verify` reports the chain intact, the replay matching and the sources OK. One restore from a backup copy is tried. |
| G5 | **CI and code** | Every test and guard is green. No test is skipped to get there. |
| G6 | **The docs tell the truth** | The plan index lists every plan with its real status, `README.md` and `docs/ARCHITECTURE.md` describe V5, and a known-issues list ships with the release. |

The release workflow enforces G1: a release on the new line is refused unless `physical_pixel8 = "PASS"` and the
checklist is in the notes (§4, phase 4).

---

## 3. What V5.0 is: one core, Labs, and what stays out

Today every feature ships on, and every feature has to work. For a stable V5, the owner decides once what **the core** is,
and the rest moves behind a **Labs** switch (off by default, on per feature in Settings and Glass), where it keeps
working but does not hold up an alpha. This is the proposal; the owner decides (§6, decision L1).

| Proposed V5 core (must pass every gate) | Proposed Labs (ships, off by default) | Proposed out of V5.0 (stays in the code, not offered) |
|---|---|---|
| Ask and the Mind: one request, one mission, on the phone (plans 16, 66–69) | Cyclone Drive and voice (24, 32) | Cloud phones from VMOS (56) |
| The approval boundary: pay, send and delete always ask (GATE, plan 17) | Live voice and Flash modes beyond the default (42) | Plugins from GitHub and Ports (50) |
| The overlay and the background plane (25–28) | Human Hands (52) | Account setup at volume (43 §5, threat 21) |
| Direct actions: calendar, contacts, timers, alarms (29) | Profiles and rooted phones (40, 57) | |
| The vault and secrets that never travel in clear (05) | The Glass manager character (54–55) | |
| Setup cards (30) | Fleet missions over several phones | |
| Glass: Devices, Phone (live view and control), Runs and the run inspector, Apps and Maps | App Manual mapper beyond the dictionary (36) | |
| The Command Center: tasks, routines, approvals, accounts, pages and tables (33, 43, 76) | The Luna decision box (58) | |
| Cyclone for Windows: install, `cyclone`, update (31) | | |
| The Lab and the testbench (18) | | |

Labs needs a switch that does not exist yet: only three phone files mention a flag today. Phase 1 builds it.

---

## 4. The way there: six phases

Each phase ends with a report, like plan 76's stages. The phases run one after another, except where noted.

### Phase 0 · Close the old line (1 run, plus the owner's go-ahead)

1. **Publish what is built.** First add the updater's new ordering (phase 4, "Ordering") to #234; it is not built yet.
   Then merge it, so alpha 156 publishes and carries alpha 155's changes with it. It becomes the **last development
   alpha** and the bridge that lets installed PCs find Alpha 1 later.
2. **Freeze features** on the development line. From here, only fixes and the launch work land.
3. **The owner runs the branch prune** (`python scripts/ops/prune_branches.py --delete`): 429 branches go, and 33 with
   unique commits stay.
4. **One trunk.** `main` becomes V5:
   - V4 is kept as a `release/4.x` branch and its tags;
   - `main` is moved to the V5 line, and the publish workflow follows it;
   - the long `claude/cyclone-v5-handoff-review-9qrs40` branch retires after `main` carries everything.

### Phase 1 · Decide the scope and build the Labs switch (1–2 runs)

1. The owner answers L1 (the core list above) and D1–D12 (plan 76), or accepts the defaults in one go.
2. **A Labs switch on the phone and in Glass**: one registry of Labs features, off by default, with one toggle each.
   A guard checks that every Labs feature is reachable only through it.
3. Anything "out of V5.0" is hidden from menus and refused by its routes, with a test each. Its code stays.

### Phase 2 · Find the truth on the phone (2–3 runs; the owner's phone and an evening each)

**Run locally by a Claude agent on the owner's PC:** `tools/cyclone-testbench/V5_LOCAL_AGENT.md` (install, the checklist,
Lab nights with `v5_launch.py overnight`, the ranked list, the gate), written to use as little Claude as possible.

1. **The device checklist** (§5) is written, and the owner runs it once on today's build. This is the first device
   pass in 80 alphas.
2. **The Lab runs again** every night (the night loop, `tools/cyclone-testbench/NIGHT_LOOP.md`) on the core features,
   with new missions for every core item that has none.
3. **One findings list**: every failure from the checklist and the Lab, ranked by how often it hurts and how badly.
   This list is phase 3's work, and nothing else is.
4. **The docs catch up**: the plan index gains plans 70–77 with true statuses, and stale statuses are corrected.

### Phase 3 · Harden (3–6 runs, set by the findings, not guessed now)

- Fix the findings list from the top, one run at a time, with each fix proven in the Lab the next night.
- Reliability targets for the core (proposed):
  - a simple request (open, set, find, send with approval) succeeds **9 times in 10**;
  - none of them wanders past 2 minutes;
  - zero safety failures, ever.
- **Exit:** two Lab weeks in a row inside the targets, and a clean device pass.

### Phase 4 · Release machinery for the new line (1 run, can run alongside phase 3)

| Item | What changes |
|---|---|
| **Version name** | **`5.0.0-alpha.1`**, tag `v5.0.0-alpha.1`. It does not collide: every old tag ends in `.dev1`. |
| **Ordering** | Today `cyclone update` would rank `5.0.0-alpha.1` *below* `5.0.0-alpha.154.dev1` (`terminal/release.py`) and never offer it. The fix: every `.devN` build becomes the old line, and the new line sorts after all of it. This rule must reach installed PCs **before** Alpha 1, so it ships in the last development alpha (the bridge). |
| **Android** | `versionCode` jumps to **500**, so Alpha 1 installs over every old build with the same rotated release key. `versionName` is `5.0.0-alpha.1`. |
| **One version for everything** | The phone, gateway, MCP and Glass all carry the product version. Glass's own line (`1.0.0-alpha.69`) ends. |
| **The gate in the workflow** | `release_versions.py --check` and `v5-publish.yml` refuse a new-line release without `physical_pixel8 = "PASS"`, the checklist in the notes and a recorded Lab week. |
| **A failed publish is noticed** | Alpha 155's failure went unseen for 6 weeks. The workflow re-tries the release step on a server error, and a failed publish reports itself. |
| **Rollback** | Each release says how to go back to the previous one: the APK and the PC package of the last good alpha, and the data copy the migrations made. |

### Phase 5 · Alpha 1 (1 run)

- G1–G6 are checked; the notes are written for an owner, not a developer: what Cyclone is, the core, Labs, known issues,
  and how to install or update.
- It is published from `main` as `v5.0.0-alpha.1`; the owner installs it on the phone and PC.
- The Lab keeps running every night on it.

### After Alpha 1

| Stage | Means | Ships when |
|---|---|---|
| Alpha 2, 3… | Fixes and features, each one gate-passing | Each passes G1–G4; a feature lands in Labs first and moves to the core when the Lab says it is ready |
| Beta | The V5.0 core is complete; plan 76's platform work and Labs graduates are in | The core list is closed and two Lab weeks are clean |
| RC | Nothing new; only fixes | One clean Lab week and a full device pass |
| **5.0.0** | V5 | The RC passes again, unchanged |

**Plan 76 (the platform)** pauses after run 2a, which ships in the bridge. It resumes after Alpha 1: stage 2b onwards
lands alpha by alpha, behind Labs until each stage's gate is met.

---

## 5. The device checklist (G1, first version)

About 40 minutes on the Pixel 8. Each line is pass or fail, with a note. Phase 2 turns it into a file the release
workflow reads.

1. Install over the previous build. Every saved setting, account and routine is still there.
2. A fresh install: the setup cards, accessibility and notification access, Shizuku if used.
3. **Ask, five requests:** open an app, change a setting, find a contact and call nobody, set a timer, write a note.
4. **Boundaries:** a payment, a message send and a delete each ask first, and nothing happens on "No".
5. The overlay shows progress. Stop and Take over work. The background plane finishes a request with the screen off.
6. The vault: a login uses a saved password without the password ever showing in Glass or the logs.
7. **Glass:** connect over USB, then Wi-Fi; the live view and control; the run just made appears in Runs with its
   steps.
8. **The Command Center:** a task sent to the phone runs; an approval appears in Glass and on the phone, and only the
   phone answers it; a page edit in one tab appears in another.
9. **The PC:** `cyclone version`, `cyclone update`; Glass after a PC restart.
10. A Lab mission runs and reports.

---

## 6. Decisions for the owner

| # | Decision | Proposed default |
|---|---|---|
| L1 | The V5.0 core, Labs and out lists (§3) | As proposed in §3 |
| L2 | Version name for the new start | `5.0.0-alpha.1`, with the ordering bridge (§4 phase 4). The alternative is `5.1.0-alpha.1`, which needs no bridge but is not "V5 alpha 1". |
| L3 | Ship what is built now as the last development alpha (merge #234), or hold everything for Alpha 1 | Merge #234 now: it is green, carries the bridge, and alpha 155 never reached anyone |
| L4 | Make `main` the V5 trunk and keep V4 on `release/4.x` | Yes |
| L5 | Reliability targets (phase 3) | 9 in 10 simple requests, none past 2 minutes, zero safety failures |
| L6 | Plan 76's decisions D1–D12 | Their recorded defaults |
| L7 | Who runs the device checklist and how often | The owner, before every alpha on the new line; about 40 minutes |

---

## 7. How long

A run is one build session like the plan 76 runs.

| Phase | Runs | Owner time |
|---|---|---|
| 0 Close the old line | 1 | 10 minutes (merge, prune) |
| 1 Scope and Labs | 1–2 | 30 minutes (decisions) |
| 2 Truth on the phone | 2–3 | 3 evenings (checklist, Lab setup) |
| 3 Harden | 3–6, set by the findings | The Lab runs at night; a checklist each week |
| 4 Release machinery | 1 (alongside 3) | — |
| 5 Alpha 1 | 1 | 1 hour (device pass, install) |
| **Total** | **9–14 runs** | **About a week of evenings, spread out** |

The fastest honest Alpha 1 is gated by the phone, not by code: two clean Lab weeks are 14 nights at least.
