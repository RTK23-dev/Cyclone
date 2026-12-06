# PC homes redesign: Glass World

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
