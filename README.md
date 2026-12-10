# Cyclone V5

## We reached the singularity!

![Cyclone V4 versus V5 horse meme](docs/design/v5-launch/horse.jpg)

Cyclone brings Android automation, connected phone fleets and your AI agents into one workspace. Ask on your phone, follow work in Glass, and step in when Cyclone needs you.

[**Download Cyclone V5 for Android**](https://github.com/premiumcentraal-boop/Cyclone/releases/tag/v5.0.0-alpha.4) · [Android release notes](https://github.com/premiumcentraal-boop/Cyclone/releases/tag/v5.0.0-alpha.4) · [Architecture](docs/ARCHITECTURE.md)

Current Android release: **V5 Alpha 4** (`5.0.0-alpha.4`, build 503), an official signed developer prerelease. Stable certification is separate.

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

- **Android:** [Alpha 4 signed APK and checksum](https://github.com/premiumcentraal-boop/Cyclone/releases/tag/v5.0.0-alpha.4). Android 13+; isolated background displays require Android 15+.
- **PC gateway and Glass:** the optional Windows installer bundles the gateway, CLI and browser dashboard, not a new native Windows app. It is currently unsigned. The PC gateway installer and standalone Glass ZIP remain available on the [Alpha 3 release page](https://github.com/premiumcentraal-boop/Cyclone/releases/tag/v5.0.0-alpha.3).

The Android agent runs independently of the companion. Consequential actions require their applicable approvals.

## Verification

[Android Alpha 4 CI](https://github.com/premiumcentraal-boop/Cyclone/actions/runs/48408568259) produced the signed build, and the [release job](https://github.com/premiumcentraal-boop/Cyclone/actions/runs/48450848622) verified and published the exact APK. An in-place Alpha 3 to Alpha 4 update and launch passed on Pixel 8. Live provider and model-intelligence checks, Windows code signing and the experimental Lab comparison remain separate.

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
