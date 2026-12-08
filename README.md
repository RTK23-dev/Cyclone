# Cyclone V5

**V4 was the sketch. V5 is the beast.**

![Cyclone V4 versus V5 horse meme](docs/design/v5-launch/horse.jpg)

Cyclone brings Android automation, connected phone fleets and your AI agents into one workspace. Ask on your phone, follow work in Glass, and step in when Cyclone needs you.

[**Download Cyclone V5**](https://github.com/premiumcentraal-boop/Cyclone/releases/tag/v5.0.0-alpha.1) · [Release notes](docs/releases/RELEASE_5.0.0-alpha.1.md) · [Architecture](docs/ARCHITECTURE.md)

Current release: **V5 Alpha 1** (`5.0.0-alpha.1`, Android version code 500), an official developer prerelease. Android is signed. Stable certification is separate.

## Fleet Command

![Glass Devices showing 50 simulated phone screens](docs/design/v5-launch/fleet.jpg)

*Actual Glass Devices UI rendered with 50 simulated devices; compact capture layout, not a validated physical fleet capacity claim.*

See phone screens and health together, focus on a device, review runs, and follow tasks and approvals in a unified workspace. Connected AI agents use scoped gateway/MCP tools; the operator remains in control. The desktop experience is **browser-based Glass**, served by the optional PC gateway and CLI. The retired native Cyclone One desktop window is not part of V5.

## What changed since V4

- **Ask Cyclone:** Instant for quick actions, Flash for multi-step requests, OneMind for deeper work, with voice and an updated blue composer.
- **Fleet-first Glass:** Cobalt Glass World, device focus, separate cloud phones and a calmer workspace.
- **Workspace:** Unified tasks and approvals, live screen previews where authorized, and per-service account views.
- **Learning:** App maps, skills, routines and run history to help Cyclone reuse verified knowledge.
- **Reliability:** Outcome verification, bounded recovery and task ownership; the phone remains the canonical mutation engine.
- **Control:** Required confirmations and human handoffs remain in place.

## The Improvement Lab

![Cyclone Improvement Lab research, build, run and verify loop](docs/design/v5-launch/lab.jpg)

**We work on Cyclone every day. We ship changes when they earn their place.**

The Lab is designed to research failures, build candidates, run matched experiments and verify outcomes independently. Reliability comes first, then quality, speed and measured cost. Experiments run beside the app; the released baseline does not absorb every experiment automatically. Native paired benchmarks and continuous-operation validation are still in progress.

## Install

- **Android:** [Signed APK and checksum](https://github.com/premiumcentraal-boop/Cyclone/releases/tag/v5.0.0-alpha.1). Android 13+; isolated background displays require Android 15+.
- **PC gateway and Glass:** the optional Windows installer bundles the gateway, CLI and browser dashboard, not a new native Windows app. It is currently unsigned. The standalone Glass ZIP is also available on the release page.

The Android agent runs independently of the companion. Consequential actions require their applicable approvals.

## Verification

The [official release pipeline](https://github.com/premiumcentraal-boop/Cyclone/actions/runs/48140782678) passed Android testing, packaging/signing verification, Windows gateway package smoke checks and Glass build. Earlier disposable upgrade/restore rehearsals passed on Android and Windows. Physical-device acceptance, Windows code signing and the experimental Lab challenger remain separate.

## Development

```text
apps/mobile/          Android product and execution engine
apps/device-gateway/  PC gateway and Glass hosting
apps/glass/           Browser dashboard
tools/                Constrained MCP adapters, connector SDK and testbench
scripts/ci/            Product and version guards
packaging/pc/          Optional web-only companion packaging
release/version.toml   Authoritative product identity
```

Android build requirements: JDK 17 and Android SDK 35.

```bash
cd apps/mobile
./gradlew :app:testDebugUnitTest
./gradlew :app:assembleDebug
```

Read [AGENTS.md](AGENTS.md) and [architecture](docs/ARCHITECTURE.md) before changing runtime boundaries. Historic versions remain in Git history and [Releases](https://github.com/premiumcentraal-boop/Cyclone/releases).

## License

Proprietary. Third-party components remain under their respective licenses; see [open-source components](docs/OPEN_SOURCE_COMPONENTS.md).
