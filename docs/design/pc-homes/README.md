# PC redesign: Glass World (V1 and V2 homes, V3 every page)

> **Current: V2** (see [V2](#v2-calmer-lighter-one-glass-layer) below). V1 is kept for the record; `after/` is V1, `v2/` is V2.

Both PC home pages now use Cyclone Mobile's glass: Glass Home (`#/home`) and the Command Center home (`#/command/home`).

**Reference.** The accepted phone build is 5.0.0-alpha.156/157. Its AskCalm canvas and SmokedGlass recipe did not change
in 157; see `docs/design/MOBILE_DESIGN_HANDOFF.md` and `docs/design/screens/`. The rejected V5 mobile changes were not
used.

## Direction

**Shared look (Glass World, `apps/glass/src/styles/glass-world.css`)**

- **Canvas.** The phone's cobalt canvas: five stops from `#2B3BF2` down to `#090C2B`, a glow at the top and a violet
  glow at the side.
- **Content glass.** Smoked black at 0.40 over a 20 px blur, a 7 % top sheen and a thin white rim, for data panels.
- **Chrome glass.** Darker (0.58, 26 px blur) for the toolbar, the rail, the Ask bar and the round actions.
- **Selection.** The selected item gets the white veil and rim of the phone's selection lens.
- **Status.** A dot plus words for Done, Waiting, Problem and Live, never colour alone.
- **Shape.** Concentric corners (22 outer, 14 inner) and a squircle where the browser supports it.
- **Text.** The phone's four ink levels.
- **Scope.** The root's `data-glass-world="on"` is set only on the two home routes. Every other page keeps its current
  look, so nothing else regresses. Going global is a one-line change once each page has been checked.

**Glass Home: across your phones, then into the right one.**

- **Header.** A factual line, e.g. "3 phones · 1 ready · 1 run in progress on Pixel 8", with Ask Cyclone and Refresh.
- **Phones strip.** One glass card per phone: its state, transport and version, the current run, and "Open phone" or
  "Fix in Devices". Picking a card only selects that phone. It never opens or redeploys a live view.
- **Main column.** The selected phone's runs, with "In progress" first and a 7-day trend in the panel's heading.
- **Side column.** Needs attention (dots, no left stripe), Today (three numbers), Knowledge, and a closed "Profile
  details and report" disclosure.
- **Removed.** The four shortcut bubbles, which repeated the sidebar.

**Command Center home: the work you can act on first.**

- **Header.** A greeting with the date, a factual line ("3 waiting for you · 3 in progress · next in 2 h") and the
  phone's Ask bar ("Ask Cyclone…"). The Ask bar opens Cyber with the question.
- **Start a page.** Four round glass actions replace the large template tiles.
- **Main column.**
  - Needs you lists open approvals with their kind, device, age and expiry. Its only action is "Review", which opens the
    Approvals tab. No approve or send route is added.
  - In progress lists open tasks, with "Needs you" first.
  - Recent pages is a compact list with our own icons. A page's emoji is shown only on the page itself.
- **Side column.** Next up (routines and scheduled tasks, merged by time) and Phones.
- **Narrow windows.** The panels stack in priority order.

## Screens

`before/` and `after/` were taken with the same data and viewports: 1440×900 desktop and 760×1000 narrow, captured at
full page height.

- **`fixture-dense` and `fixture-empty`.** Phone data, tasks, approvals and routines are fixtures defined in
  `tools/glass-bench/home_shots.py`. Workspace pages come from a real local gateway.
- **`disconnected`.** A real gateway with no phone and no fixtures.

These are not screenshots of a real phone. Horizontal overflow (`INDEX.txt`) was 0 everywhere after the change; before
it, the dense Command Center overflowed by 29 px.

To regenerate:

```bash
cd apps/glass && npm run build && cd ../..
python3 tools/glass-bench/home_shots.py --out /tmp/after --label after
# a "before" build: GLASS_BENCH_DIST=<other checkout>/apps/glass/dist python3 tools/glass-bench/home_shots.py ...
```

## Left alone

- Other pages, the sidebar contents and the toolbar layout. Only the toolbar and rail take chrome glass on the homes.
- The mobile source.
- The PC Accounts/Instagram work.
- Release metadata. Nothing was released.

## Could still improve

- Take the cobalt canvas to every page after checking each one, and the data-heavy tables in particular.
- Show runs for every phone in the strip. Today only the selected phone's runs are loaded, to keep requests low.
- Give the Ask bar typed suggestions, like the phone's AI page.
- Add the phone's animated shine on the selected card, honouring reduced motion.

## V2: calmer, lighter, one glass layer

**Why.** The owner liked V1 but said something still felt off: some elements were "that dark black" and the
background was "a little bit too blue for comfort". V2 applies lessons from the owner's design skill
(*ultimate web designer* 2.3.3: `domains/dark-mode.md`, `phases/P05.md`, `domains/apple-foundations.md` §4–§6,
`modes/operate.md`, `commands/quieter.md`, `catalogues/TELLS.md`). The skill was used as reference only; nothing from
it ships.

### Lessons applied

| Lesson (skill) | V1 | V2 |
|---|---|---|
| Dark surfaces are never near-black; elevation in dark is a lighter surface (dark-mode §1.2–1.3) | panels were black smoke (black .40) over the canvas, so they read darker than the page | panels are solid `oklch(27% .045 268)`, lighter than the canvas; hover/selected step up to 32 % / 35 % |
| Lower saturation for large dark areas (dark-mode §1.4); no blue/violet gradient as decoration (tell `ai-color-palette`) | canvas `#2B3BF2` → `#090C2B` (chroma up to .26), plus two radial glows | one linear gradient in OKLCH, Cyclone hue 268 at chroma ≤ .08: `33 %` top → `23 %` → `18 %` |
| No chromatic glow decoration (tell `radial-glow`) | top glow and violet side glow | none |
| Glass only in the functional layer, one layer, never on content (apple-foundations §6; tells `glass-in-content`, `glass-on-glass`) | blur on every panel, phone card, round button and the Ask bar | only the toolbar is translucent (solid fallback first); content is solid. The glass feel stays as a colourless 4.5 % top sheen plus a 1px top highlight |
| In dark UI use a hairline and a top inner highlight, not black shadows (P05 §8) | black shadows on panels and round buttons | `1px` white-10 % edge + inset highlight, no shadow |
| Accent only on the primary action (apple-foundations §4; tell `tinted-every-control`) | white veils everywhere | cobalt `oklch(50% .21 268)` only on Ask Cyclone and the Ask send button; the rest monochrome |
| Tinted ink, not grey on colour (tell `grey-on-colour`); every pair ≥ 4.5:1 (P05 §7) | white-alpha greys | tinted ink levels 97 / 83 / 72 % L; status text tints |
| No eyebrow above a heading, sentence case (tells `eyebrow-kicker`, `all-caps-text`) | "Monitor" / "Workspace · date" eyebrows, "IN PROGRESS" | removed; the date leads the Command Center's summary sentence; "In progress" in sentence case |
| No sparkles for AI (tell `ai-sparkle`) | sparkles on Ask | chat icon |
| No boxes in boxes, no icon tiles (tells `nested-cards`, `icon-tile`) | Today numbers in tiles, row icons in tiles | numbers grouped by space, icons inline with the label |
| Font-default tracking (tell `negative-tracking`); 16px inputs (`small-input-mobile`); Apple ramp with a 12px floor | −.02em title, 15px input | ramp 34 / 17 / 15 / 13 / 12; 16px input |
| 44px targets and a press state (apple-foundations §8) | 40px buttons, no press state | 44px capsules and send button, `scale .97` on press (off with reduced motion) |
| Concentric corners with a fallback (apple-foundations §5) | fixed 22 / 14 | outer 20, inner `max(8px, 20 − 8 − 1)` |
| Increased-contrast values (apple-foundations §4) | none | `prefers-contrast: more` raises muted ink and edges |

### Contrast (the skill's `tools/contrast.py`)

| Text | On canvas mid (23 %) | On top canvas (33 %) | On panel (27 %) | On lifted (32 %) |
|---|---|---|---|---|
| ink `oklch(97% .01 268)` | 16.3:1 | 12.3:1 | 14.3:1 | 12.1:1 |
| muted `oklch(83% .035 268)` | 10.5:1 | 8.0:1 | 9.2:1 | 7.8:1 |
| faint `oklch(72% .045 268)` | 7.2:1 | 5.4:1 | 6.3:1 | 5.3:1 |

White on the accent: 6.4:1. Status text on the panel: done 8.9:1, waiting 9.4:1, problem 7.4:1.

### The skill's tell detector (`tools/tells_detect.py`), rendered homes plus `glass-world.css`

| | V1 | V2 |
|---|---|---|
| Glass Home | 3 errors, 7 warnings | 1 error, 3 warnings |
| Command Center | 2 errors, 7 warnings | 1 error, 3 warnings |

What remains is outside the two homes, in the shared shell:
- **`emoji-icons` error.** The `⇄` mode switch in the sidebar.
- **`confetti` and `shape-clipart` warnings.** The Cyber mascot SVG in the sidebar dock.
- **`anthropic-template-chrome` warning.** The "A · B" separators in row metadata. These are kept on purpose because
  they separate real facts (app · time · cause).

### Screens

`v2/` uses the same fixtures, states and viewports as `before/` and `after/` (V1).

## V3: every Monitor and Workspace page

V3 sets `data-glass-world="on"` on every route (`app.ts`), so the whole of Glass sits on the V2 canvas. The earlier
pages still used older token families (`calm`, `v3-web`, `v4-web`, r11 chrome, `workspace`, tables, phone stage).
V3 does not restyle each page. Instead a **token bridge** inside the Glass World root block maps each of those
families to the V2 tokens, so a page built on any of them picks up the cobalt canvas, the raised surfaces, the ink
and the status colours.

Rules added on top of the bridge (all in `apps/glass/src/styles/glass-world.css`):

- **Cards and sections:** `.card`, `.stat`, `.ws-section`, the market inspector, timeline cards and step detail all
  get one surface: a sheen over `--gw-surface`, a white edge at .1 and an inset highlight. There is no black shadow.
- **Sentence case:** there are no upper-case table heads, group titles or kickers, and their wide tracking is reset.
  The two eyebrow kickers ("Workspace settings" on AI setup, "Cyclone Ports" on Plugins) are removed. Each page title
  already says where you are.
- **Warnings:** a warning is the lifted surface with an amber edge. The brown `--warning-soft` blocks (for example
  "Phone is locked" in Devices) are gone.
- **Market:** the connections column may now shrink, and long client names wrap. This fixes a 240px horizontal
  overflow at 1440px that was there before V3.

### Screens

`v3/` holds every Monitor and Workspace route at 1440×900 and 760×1000, with the same dense fixtures, captured by
`tools/glass-bench/all_pages_shots.py`. `v3/INDEX.txt` gives the route and horizontal overflow for each shot. Every
shot reports 0px. `v3/before-*.jpg` and `v3/after-*.jpg` are contact sheets of the desktop shots before and after V3.

```bash
cd apps/glass && npm run build && cd ../..
python3 tools/glass-bench/all_pages_shots.py --out docs/design/pc-homes/v3 --label v3 --narrow
```

Left alone in V3:

- The phone stage stays black, because it is the phone's own screen.
- The Cyber mascot and the brand switch are unchanged.
- Page layouts and wording are unchanged, apart from the two removed kickers.

## Light (opt-in)

Glass ships dark only and has no theme switch. `glass-world.css` now also has a light Glass World. It uses the same
hue, shapes and status language, with a pale cobalt-grey canvas, white raised panels, dark tinted ink and darker
status inks for text. It turns on when `data-theme="light"` is set on `<html>`, and the token bridge carries it to
every page. The screens are in `v3-light/`, from `all_pages_shots.py --theme light`; every shot reports 0px overflow.
To carry this into the local build, see `HANDOFF-local-merge.md`.
