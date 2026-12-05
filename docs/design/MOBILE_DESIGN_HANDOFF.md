# Cyclone phone app: design handoff

Everything a designer or coding agent needs to continue the phone app's design without rediscovering it: the
libraries, the two materials, every token, the components, motion and quality, the real screens of the shipped app,
and the rules that keep a redesign buildable.

- **Shipped build shown here:** `5.0.0-alpha.156.dev1` (version code 310), the published release APK.
- **Source of truth:** the Kotlin in `apps/mobile/app/src/main/java/com/cyclone/mobile/ui/**`. When this file and the
  code disagree, the code wins; fix this file in the same change.
- **How a redesign is run:** [the redesign loop](redesign/README.md) (canvas → agreed round → contract → build).

---

## 1. Libraries and platform

| What | Version | Used for |
| --- | --- | --- |
| Kotlin + Jetpack Compose | Compose BOM `2025.05.01` | All UI. No XML layouts, no Views except the overlay's window host. |
| Material 3 | from the BOM | `MaterialTheme`, colour scheme, typography, shapes. Material components are restyled, never shown stock. |
| Material icons extended | from the BOM | Every icon (`Icons.Rounded.*` / `Icons.Outlined.*`). No icon font, no custom SVG set. |
| `io.github.kyant0:backdrop` | `1.0.0` | Live backdrop capture and blur: the glass samples what is drawn under it. |
| `io.github.kyant0:capsule` | `2.1.1` | `ContinuousRoundedRectangle`: the smooth (squircle) corners on every glass surface. |
| AGSL `RuntimeShader` | Android 13+ | The rain (`AskRain.kt`), Teal Matrix field, Kyant liquid lens and the Trace Field. |
| activity-compose | `1.10.1` | Edge-to-edge host. |
| kotlinx-coroutines | `1.10.2` | Off-main-thread data for pages (profiles, search). |

- **minSdk 33** (Android 13), target 35, compile 36. AGSL is always available, so there is no non-shader fallback.
- **Fonts:** the system default (Roboto / the OEM font). No custom typeface is bundled. Weight and size do the work.
- **No other UI library.** No Accompanist, Lottie, Coil-for-UI-art or third-party component kit. Adding one is a
  reviewed decision, not a design detail.

## 2. Two worlds, one rule

The app has two visual worlds. A page lives in exactly one.

| World | Where | Material | Code |
| --- | --- | --- | --- |
| **Glass world** (R5, R6) | The whole app shell: Home, Profiles, AI, Skills, Brain, Settings, search | Smoked glass over a backdrop | `ui/v32/ask/**` |
| **Tilt Glass** | The overlay that floats over other apps while Cyclone works (task cards, island, composer) | Tilt-lit glass, teal ink | `ui/overlay/**`, [CYCLONE_TILT_GLASS.md](CYCLONE_TILT_GLASS.md) |

Older material still in the code: **Teal Matrix** ([CYCLONE_TEAL_MATRIX.md](CYCLONE_TEAL_MATRIX.md)) for the
non-glass `CycloneTheme` screens, and the **Trace Field** ([CYCLONE_TRACE_FIELD.md](CYCLONE_TRACE_FIELD.md)) shader
behind the overlay's work view. New pages go in the glass world.

**The rule:** content sits on glass, navigation (chrome) sits on darker glass above it, and both sample one backdrop.

### 2.1 Backdrops

| Backdrop | Pages | What it is |
| --- | --- | --- |
| **Calm blue** `AskCalmField` (`ask/AskCalm.kt`) | Every page but AI | A still five-stop vertical gradient, a wide soft light from the top and a faint violet light at the right. Drawn once per size, no frame clock. The cheapest backdrop. |
| **Rain** `AskRain.kt` | AI page | An AGSL shader of rain on glass, 30 fps (20 in Lite). Holds still while a list scrolls, resumes 350 ms after. |
| Official scene / owner's video | AI page, when chosen | `AskScene.kt`, `AskBackground.kt`. |

Calm blue stops (`AskCalm.STOPS`, top → bottom):

| Stop | Hex |
| --- | --- |
| Top | `#2B3BF2` |
| Upper | `#1B28C9` |
| Middle | `#111A86` |
| Lower | `#0C1150` |
| Bottom | `#090C2B` |
| Glow (top light) | `#5A6CFF` |
| Veil (round actions, pills) | `0x26FFFFFF` (white at 15 %) with a soft rim |

### 2.2 Smoked glass (`ask/SmokedGlass.kt`)

One call for every surface:

```kotlin
Modifier.askGlass(
    radius = 22.dp,
    tier = GlassTier.CONTENT,     // or GlassTier.CHROME for navigation
    shineOffset = 0.3f,           // so neighbours do not flash together
)
```

The recipe: a live blur of the backdrop, lensed at the rim like thick glass, then darkened ("smoked") so text reads.
A thin white highlight runs along the rim; one soft diagonal **shine** crosses every surface every six seconds on its
own layer (it never re-runs a blur).

| Tier | Smoke on rain | Smoke on calm blue | Blur | Extra |
| --- | --- | --- | --- | --- |
| `CONTENT` | 0.52 | 0.40 | 20 dp | lens + cast shadow in Full; Lite shares one blur, no lens |
| `CHROME` (tab bar, top bar, sheets' handles) | 0.72 | 0.58 | 26 dp | darker, bends more, brighter rim, deeper shadow, in both qualities |

Without a backdrop (no layer yet) glass is painted: `Painted 0xE0121418`, `PaintedChrome 0xF00B0C0F`.

Also in that file: `Modifier.smokedGlass(...)` (the raw recipe) and `Modifier.askWhorls(color)` (the faint whorl
texture on the Cyclone mark).

## 3. Tokens

### 3.1 Glass-world ink (`AskGlass`)

| Token | Value | Use |
| --- | --- | --- |
| `Ink` | `0xF5FFFFFF` | Titles, body |
| `Muted` | `0xA8FFFFFF` | Secondary lines |
| `Faint` | `0x70FFFFFF` | Hints, captions, disabled |
| `Hairline` | `0x2EFFFFFF` | Dividers inside a list |
| `Done` | `#34C759` | Status pip / chip: done |
| `Waiting` | `#FFB340` | Waiting, needs you |
| `Problem` | `#FF6B5E` | Failed, needs repair |

### 3.2 Material scheme in the glass world (`AskGlassScheme`)

| Role | Hex |
| --- | --- |
| primary | `#F5F7FA` |
| surface | `#15171B` |
| background | `#050608` |
| secondary | `#7EE2A8` |
| tertiary | `#FFC46B` |
| error | `#FF8A80` |

### 3.3 Typography (`CycloneTypography`, system font)

| Style | Size / line (sp) | Weight | Tracking |
| --- | --- | --- | --- |
| displaySmall | 34 / 40 | SemiBold | −0.6 |
| headlineLarge | 32 / 38 | SemiBold | −0.5 |
| headlineMedium | 28 / 34 | SemiBold | −0.4 |
| headlineSmall | 22 / 28 | SemiBold | −0.2 |
| titleLarge | 20 / 25 | SemiBold | |
| titleMedium | 16 / 22 | SemiBold | |
| titleSmall | 15 / 20 | SemiBold | |
| bodyLarge | 16 / 23 | Normal | |
| bodyMedium | 14 / 20 | Normal | |
| bodySmall | 13 / 18 | Normal | |
| labelLarge | 14 / 18 | SemiBold | |
| labelMedium | 12 / 16 | SemiBold | |
| labelSmall | 11 / 14 | Medium | |

Big type tracks tighter; there is no bold above SemiBold.

### 3.4 Shapes and spacing

- **Shapes** (`CycloneV32Shapes`): 10, 14, 18, 22, 28 dp, all `ContinuousRoundedRectangle` on glass.
- **Conversation tokens** (`CycloneConversationTokens`):
  - spacing 4 · 8 · 12 · 16 · 24 dp;
  - radii: bubble 18, task card 22, sheet 28, composer 30 dp;
  - transitions 200 ms in / 140 ms out;
  - drawer spring damping 0.9, stiffness 560.

### 3.5 Settings group colours

Each Settings group has one icon tint, iOS-style:

| Group | Colour |
| --- | --- |
| AI | violet |
| Drive | green |
| Appearance | blue |
| Phone | orange |
| Profiles | cyan `#32ADE6` |
| Knowledge | indigo |
| Connections | sky |
| Privacy | blue |
| About | grey |

### 3.6 Tilt Glass (overlay)

| Token | Value |
| --- | --- |
| ink | `#E0F5F3` |
| muted | `#A6CCCA` |
| dim | `#6F9896` |
| teal (accent) | `#83DBD7` |
| warm (attention) | `#E9C78B` |
| card | `Modifier.tiltGlass(30.dp)` |
| bars (island, composer) | 33 dp radius, 66 dp high |
| gaps | 10 / 14 dp |

Full spec, lighting and press glow: [CYCLONE_TILT_GLASS.md](CYCLONE_TILT_GLASS.md).

## 4. Components

Use these before writing a new one. A new component is named in the round's contract first.

**Glass world** (`ui/v32/ask/AskGlassKit.kt`)

| Component | What it is |
| --- | --- |
| `AskGlassPage` | A page in the glass world: backdrop, insets, scroll that pauses the rain |
| `AskHomeHeader`, `AskGreeting` | Home's top bar (burger, search pill, Cyclone mark) and greeting |
| `AskSectionHeader` | Section title above a list |
| `AskGlassList`, `AskListRow` | Smoked list with hairline dividers; a row with icon, title, subtitle, trailing |
| `AskTile` | Square action tile |
| `AskChip` | Glass chip / filter |
| `AskStatePip`, `AskStatusChip` | Done / Waiting / Problem dot and chip |
| `AskSheets.kt` | Bottom sheets (model picker, search) |

**Liquid chrome** (`CycloneV32Components.kt`): `CycloneLiquidTray`, `CycloneLiquidPanel`,
`CycloneLiquidSelectionLens` (the moving lens under the selected tab), `CycloneLiquidTextAction`,
`CycloneLiquidDestructiveAction`, `CycloneLiquidSearchField`, `CycloneLiquidFilterChip`, `CycloneTrayIconAction`.
Kyant lens buttons: `CycloneKyantLiquidButton`, `CycloneKyantLiquidIconButton`.

**Design-system basics** (`CycloneV32DesignSystem.kt`): `CycloneHeroCard`, `CyclonePageHeader`, `CyclonePageIntro`,
`CycloneBackRow`, `CycloneSectionTitle`, `CycloneStatusPill`, `CycloneSimpleCard`, `CycloneSurface`,
`CycloneGlassSurface`, `CycloneHairline`, `CycloneSegmentedControl`, `CycloneRoutineCard`, `CyclonePermissionRow`.

**Signature glass**: `CycloneSignatureTheme`, `CycloneSignatureCard`, `CycloneSignatureGlass`, `SignatureIcon`,
`SignatureAction`, `CycloneSignatureSystemBars`.

**In-app task glass**: `InAppTaskStack`, `InAppGlassSheet`, `InAppForegroundCard`, `GlassComposerBar`.

**Overlay** (`ui/overlay/**`): `WorkIsland`, `WhisperCapsule`, `OverlayWorkCard`, `WorkCard`,
`OverlayForegroundCard`, `OverlayOwnerCard`, `CyBeside`, `ContextBox`, `PlaneRow`, `PlanePill`, `PlaneSymbol`,
`GlassCard`, `GlassCapsuleButton`, `GlassSpinner`, `GlassProgress`, `BackgroundGlimpse`.

**Teal Matrix** (older pages): `TealMatrixStaticBackdrop`, `CycloneMatrixCard`, `CycloneMatrixIconTile`,
`CycloneMatrixQuickAction`, `CycloneMatrixCheck`, `CycloneMatrixAttention`, `CycloneMatrixRing`,
`CycloneMatrixAppBar`, `CycloneMatrixSectionHeader`.

## 5. Navigation

- **Tabs** (`V32Destination`): Home · Profiles · AI · Skills · Brain, in a chrome-glass tab bar with the liquid
  selection lens.
  R10: normal widths remain equal. Compact labels use a 1 dp inset on each side inside their cell; the existing
  48 dp target minimum is retained wherever five targets fit. Wider labels borrow space from shorter ones without
  changing order or type scale. If they still cannot fit, use an ellipsis and retain the full spoken label.
- **Settings:** the burger at Home's top left (and More on Home's round actions).
- **Search:** the "Search Cyclone" pill opens one sheet over any page; results grouped by kind.
- **Ask bar:** pinned above the tab bar on Home.

## 6. Motion

| Where | Spec |
| --- | --- |
| Page / sheet transitions | 200 ms in, 140 ms out |
| Drawer | spring damping 0.9, stiffness 560 |
| Overlay (`OverlayMotion`) | no-bounce spring, stiffness 420; content swap 160 / 120 ms |
| Shine | one diagonal sweep per 6 s, offset per surface |
| Rain | 30 fps Full, 20 fps Lite; still while scrolling, resumes 350 ms after |
| Tap settle (engine, not UI) | the agent re-observes after 300 ms, then +500 / +1000 |

No bounce anywhere: Cyclone feels calm and certain, not playful.

## 7. Quality: Full, Lite, Auto

Settings › Appearance › **Visual quality** (`GlassQuality` FULL/LITE, `QualityMode` AUTO/FULL/LITE):

- **Full:** the design as specified.
- **Lite:** identical words, layout, colours, rims, highlight and shine. The backdrop is blurred once per frame into
  a shared layer for all content glass; content drops its own lens and shadow; chrome keeps the full recipe.
- **Auto:** starts Lite on low-RAM, < 4.5 GB, < 6 cores, or no media performance class with < 6 GB; otherwise Full.
  A frame watch (`AskFrameWatch`) steps down to Lite when > 12 % of ≥ 90 frames run over 1.5 × a 60 Hz frame.

A design that only works in Full is not done: check it in Lite.

## 8. The real screens

Captured from the published `5.0.0-alpha.156.dev1` APK on an Android 14 emulator (Pixel 7 profile, 1080 × 2400 px,
412 × 915 dp) by [`scripts/design/capture_screens.py`](../../scripts/design/capture_screens.py) through
`.github/workflows/design-screens.yml`. Each PNG has a `.txt` beside it with the labels on that screen, so an agent can
name elements exactly. Re-run the workflow with another tag to refresh them.

**Emulator caveat:** the emulator renders with SwiftShader (software GPU). Blur and shaders are correct but slower,
so Auto may have chosen Lite; colours and layout match a phone. The phone was not connected to a gateway or model,
so live tasks, results and the overlay are empty or absent.

<!-- SCREENS -->

## 9. Rules for whoever continues

1. **Start on the canvas, not in Kotlin.** Run [the redesign loop](redesign/README.md): proposal → owner picks →
   contract `rounds/R<n>-<screen>.md` → build. The owner's canvas is
   [Cyclone Redesign Studio](https://claude.ai/artifact/JXTcdUNJdw8M4T3BUhCBo6).
2. **Tokens before pixels.** A new colour, radius, size or duration goes into this file (and the material's doc)
   and a named Kotlin constant first. No inline hex in a screen.
3. **Glass only through `askGlass`.** Pick the tier: content or chrome. Never hand-roll a blur.
4. **Both qualities.** Check every change in Full and Lite, and on the calm blue and the rain.
5. **Buttons go through Task Kit.** Stop, take over, I'm done, approve, confirm: `TaskCommands` in
   `apps/mobile/.../task/`, never an engine directly (guarded by `scripts/ci/tests/test_mobile_task_kit.py`).
6. **Approval boundaries never move in a redesign.** Pay, send, delete, permissions and sign-in stay behind an
   explicit approval. Glass may show an ask; it never adds an approve shortcut.
7. **Privacy.** No screen shows or stores passwords, OTPs, API keys or payment data; typed secrets stay masked.
8. **Copy lives in tested objects** (`AskCopy.kt` and the round's copy object), not scattered strings.
9. **Physical check.** A round is done when the owner installs the APK and the phone screenshot matches the board.
   Say "unverified on a phone" until then.

## 10. Guards and tests that hold the design

| Guard | Holds |
| --- | --- |
| `scripts/ci/tests/test_mobile_liquid_glass.py` | Glass through the shared recipe, tiers, quality |
| `scripts/ci/tests/test_drive_overlay.py` | Overlay structure and Tilt Glass |
| `scripts/ci/tests/test_overlay_speed_guard.py` | Overlay motion and frame budget |
| `scripts/ci/tests/test_mobile_task_kit.py` | Task buttons only through Task Kit |
| `apps/mobile` unit tests (`./gradlew :app:testDebugUnitTest`) | Copy objects, quality policy, frame watch |

## 11. Known gaps (good next rounds)

- R6 is built but its physical acceptance is **unverified** on a phone.
- The overlay (Tilt Glass) cannot be captured on an emulator without the accessibility service and a live task; its
  look is specified only in [CYCLONE_TILT_GLASS.md](CYCLONE_TILT_GLASS.md).
- Three materials coexist (glass world, Tilt Glass, Teal Matrix). Pages still on Teal Matrix are candidates to move
  into the glass world.
- No custom typeface: a type round could give Cyclone its own voice.
- The emulator screens show empty states; a round with sample data would show real density.

## 12. Files map

```
apps/mobile/app/src/main/java/com/cyclone/mobile/ui/
  v32/ask/            glass world: AskCalm, AskRain, SmokedGlass, AskGlassKit, AskQuality*, AskScreen, AskSheets
  v32/                pages + CycloneV32DesignSystem.kt, CycloneV32Components.kt
  v32/search/         the smart search sheet
  overlay/            the overlay (WorkIsland, cards, composer)
  overlay/glass/      Tilt Glass: TiltGlass, GlassKit, GlassBlur, GlassOptics
  overlay/tracefield/ the Trace Field shader
docs/design/
  MOBILE_DESIGN_HANDOFF.md   this file
  screens/                   real screens (PNG) + their labels (TXT)
  CYCLONE_TILT_GLASS.md · CYCLONE_TEAL_MATRIX.md · CYCLONE_TRACE_FIELD.md
  redesign/README.md         the loop;  redesign/rounds/R0–R6  the agreed contracts
```
