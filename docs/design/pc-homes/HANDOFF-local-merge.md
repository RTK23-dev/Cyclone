# Handoff: bring Glass World into the local PC build

**For:** the agent working on the local Cyclone PC build (Glass + Command Center).
**From:** the Glass World redesign on branch `claude/vigilant-goodall-dy6z4y` (draft PR
premiumcentraal-boop/Cyclone#240).
**Owner's decision:** keep this overall redesign (the look). Then apply on top of it the design changes the owner
already discussed with you for the local build. Some elements in the local build have a different design or layout
(for example the Devices fleet overview). Those keep their local structure, restyled in Glass World.

## 1. What Glass World is

It is Cyclone Mobile's glass world, adapted for a desktop window and applied to every Monitor and Workspace page.

- **Canvas:** a calm cobalt canvas, hue 268 in OKLCH. One linear gradient with low chroma. No radial glows.
- **Panels:** solid raised panels that are lighter than the canvas, because elevation is shown by lightness. Each
  panel has a 1px hairline edge, a top highlight and a faint sheen. There are no black shadows.
- **Glass layer:** there is one translucent layer, the toolbar, and none inside the content.
- **Accent:** cobalt is used only for the primary action. Status is shown as a dot plus words, using four colours:
  done, waiting, problem and live.
- **Type and targets:** a 34/17/15/13/12 type ramp, sentence case everywhere, no upper-case labels or eyebrow
  kickers, 44px targets and a press state.
- **Accessibility:** reduced motion, reduced transparency, `prefers-contrast: more` and forced colours are handled.
- **Light mode (new, opt-in):** the same world with a pale cobalt-grey canvas, white panels and dark tinted ink. It
  is turned on by `data-theme="light"` on `<html>`. Glass has no theme switch today, so wiring one is yours to do if
  the local build has or wants one.

The screens are in this folder:

- `v2/`: the two homes.
- `v3/`: every route, dark, at 1440×900 and 760×1000, plus before/after contact sheets.
- `v3-light/`: every route, light.

The design rationale, contrast checks and design-skill lessons are in `README.md`.

## 2. Commits and files

| Commit | What |
| --- | --- |
| `053cf73e` | V1: both homes rebuilt in the phone's glass |
| `461e65ae` | V2: calmer canvas, lighter solid panels, one glass layer (the homes) |
| `2b1a79f6` | V3: every page; token bridge; sentence case; calm warnings; Market overflow fix |
| `6cc1b850` | Light variant (opt-in), this handoff, light screens |

Code files (`git diff --stat 0f15ed16..HEAD -- apps`):

| File | Role |
| --- | --- |
| `apps/glass/src/styles/glass-world.css` | **The whole look.** Imported last in `main.ts`. Root block = tokens + bridge; light block; page rules. |
| `apps/glass/src/app.ts` | `applyMode` sets `root.dataset.glassWorld = "on"` on every route; registers `workspaceBus.handleAskQuestion`. |
| `apps/glass/src/ui/glassWorld.ts` | Small helpers: `statusPip`, `glassPanel`, `roundAction`, `greeting`, `phoneState`, `transportLabel`, `versionLabel`. |
| `apps/glass/src/pages/homePage.ts` | Monitor Home: hero, phones strip, runs, attention, today, knowledge, disclosure. |
| `apps/glass/src/workspace/home.ts` | Command Center home: greeting, fact line, Ask bar, round templates, Needs you / In progress / Next up / Recent pages / Phones. |
| `apps/glass/src/workspace/directory.ts` | `handleAskQuestion` / `askQuestion` on the workspace bus (the Ask bar). |
| `apps/glass/src/ui/icons.ts` | `pageIconName` (no emoji page icons on the home). |
| `apps/glass/src/styles/v4-web.css` | Removed the coloured stripe on `.home-attention`. |
| `apps/glass/src/pages/portsPage.ts`, `workspace/aiSettings.ts` | Removed the "Cyclone Ports" and "Workspace settings" eyebrow kickers. |
| `apps/glass/tests/home.test.mjs`, `workspace.test.mjs` | Tests for both homes (honest gate, phones strip, approvals only link to `#/command/approvals`). |
| `tools/glass-bench/home_shots.py`, `all_pages_shots.py` | Fixture-driven screenshots of the homes / every route (`--theme light`, `--narrow`, `--only`). |

## 3. How the CSS is built, so a merge stays small

1. **Scope:** every rule sits under `.glass-app[data-glass-world="on"]`. The root token block is
   `:root .glass-app.workbench-app[data-glass-world="on"]` (specificity 0,4,0), which beats the old
   `:root:not([data-theme="light"]) .workbench-app` layers. The light block adds `[data-theme="light"]` (0,5,0).
2. **Token bridge:** inside the root block, every older token family maps to the `--gw-*` tokens. That covers
   `--bg`, `--surface*`, `--text*`, `--accent*`, `--success/warning/danger(-soft)`, `--r11-*`, `--ws-*` and
   `--phone-*`, plus the radius and focus tokens. A page built on any older family picks up Glass World without
   page-specific CSS. **If the local build adds its own token family, add it to the bridge.** Do not restyle its
   pages one by one.
3. **Shared surfaces:** `.card`, `.stat`, `.ws-section`, `.market-workbench-inspector`, `.timeline-card` and
   `.step-detail` all get the same surface: sheen, `--gw-surface`, hairline and highlight. Add the local build's
   card classes to that `:is(...)` list.
4. **Home components** use the `gw-*` classes: `gw-hero`, `gw-panel`, `gw-row`, `gw-pip`, `gw-fleet` / `gw-phone`,
   `gw-grid`, `gw-metrics`, `gw-askbar`, `gw-round` and `gw-disclosure`. They are only used on the two homes and are
   reusable. The **`gw-fleet` phones strip is the natural building block for the Devices fleet overview** (see
   §5.1).
5. **Page outliers handled in V3:**
   - sentence case (`*{text-transform:none}` under the flag, with tracking reset on the old label classes);
   - warnings use the lifted surface with an amber inset edge instead of brown blocks;
   - Market columns have `min-width: 0`.

## 4. How to combine with the local build

1. Bring the branch in by merging (`git merge origin/claude/vigilant-goodall-dy6z4y`) or by cherry-picking the four
   commits. Do not rebase or force-push someone else's branch.
2. **Conflicts:**
   - In `homePage.ts` and `workspace/home.ts`, keep the local build's data and behaviour (what is fetched, which
     routes, any new sections), and adopt the Glass World markup (`gw-*` classes) and the honesty rules in §6.
   - Where the local build has a different element design, keep the local structure and let it read Glass World
     tokens. Use the bridge, the surface list and status pips (`statusPip`).
   - In CSS, keep `glass-world.css` imported **last**.
3. Re-run the screenshots in dark and light, at both widths (§7). Check that no page has horizontal overflow, that
   no text renders in upper case, that no panel is near-black, and that no brown or red blocks sit on the canvas.

## 5. What the owner asked for on top

### 5.1 From this session (owner's words, paraphrased)

- **Devices = a fleet overview, live phones first.** Bring back the fleet overview the local build had: every phone
  in one view, with connected and live phones first, then the ones needing attention (reconnecting, locked,
  offline), then the rest. Build it from the `gw-fleet` / `gw-phone` cards:
  - state pip plus words from `phoneState()`;
  - transport and version;
  - the current run when one is real;
  - one action per card ("Open phone" or "Fix in Devices" / "Reconnect").

  Choosing a card only selects the phone. It must not redeploy or reopen a device preview.
- **Slightly better layouts on a few pages.** In V3 the pages kept their old layouts and only the look changed.
  Candidates the owner pointed at or that stand out in `v3/`:
  - Devices (above).
  - Runs and Apps: wide tables with a lot of empty space. Consider the home's row style (`gw-row`) or tighter
    columns.
  - Lab and Health: one large empty state, then small boxes. Consider one panel with honest zero states.
  - Routines: the action column wraps "Delete" under "Run now / Pause". Consider an overflow menu.
  - Phone: the phone stage and Ask Cyclone sit side by side with unused space below.
- **Light mode.** It is ready as tokens (`data-theme="light"`). Wire it to the local build's theme setting, if any.
  Glass ships dark by default.

### 5.2 From your earlier conversation with the owner

Apply the design changes the owner already discussed with you, **on top of Glass World**. Where one of them
conflicts with Glass World's rules (§1), the owner's explicit ask wins. Note the deviation in `README.md`.

## 6. Rules that must hold (from the owner and `AGENTS.md`)

- Don't invent live states, activity or successful results to make a page look full. Empty and disconnected states
  stay honest (see the "Home without a phone" test).
- Don't redeploy or reopen a device preview because the owner clicks into it. Selecting a phone only selects it.
- Glass may show an approval ask and link to `#/command/approvals`. It must **not** add an approve or send route or
  button.
- Task buttons go through Task Kit. Glass has no intelligence (`scripts/ci/glass_guard.py`): no model calls, no
  localStorage, no innerHTML or eval.
- Never show or persist passwords, OTPs, API keys or payment data.
- Don't touch the mobile source, the installed app or device data. Don't release or publish.
- The Android fixes and the PC Accounts/Instagram work are separate and must not be overwritten.

## 7. Validate

```bash
cd apps/glass && npm ci && npm test && npm run build && cd ../..
python scripts/ci/glass_guard.py
python -m pytest apps/device-gateway/tests/test_glass_hosting.py -q
# screens (real local gateway, fixture phones/tasks/approvals; needs the built dist):
python3 tools/glass-bench/all_pages_shots.py --out <dir> --label v4 --narrow
python3 tools/glass-bench/all_pages_shots.py --out <dir> --label v4-light --narrow --theme light
```

Each shot's horizontal overflow is in `<dir>/INDEX.txt` and should be 0px. At hand-off: 393 tests pass, the build
and both guards pass, and all 56 dark shots and all 56 light shots report 0px overflow.
