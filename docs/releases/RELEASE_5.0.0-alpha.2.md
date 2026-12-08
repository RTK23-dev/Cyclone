# Cyclone V5 Alpha 2

**Public developer prerelease.** Android version `5.0.0-alpha.2`, build **501**. This is not a stable release.

## What changed

- **Ask Cyclone:** Model and provider-supported intelligence controls are together in one sheet. Managing models deliberately opens the V5 Model & API settings, without changing saved credentials. Photos, Camera, and Files remain in the plus drawer; redundant screen-share entries are gone. Android consent and existing authorization boundaries are unchanged.
- **Voice and tools:** The floating Ask tools and voice surfaces use the V5 cobalt palette. In-app listening uses the same visual language as Live Voice.
- **Navigation:** Home, Profiles, Skills, and Brain share a profile/settings button, Search, and Cyclone Chat. The chat drawer prioritizes Settings, Search runs, and Recent runs, without changing the conversation canvas.
- **Improvement Lab:** Architecture comparison is experimental and separate from normal Flash and OneMind runs. No measured Pixel benchmark result or winning architecture is asserted in this release.

## Distribution and verification

- Android upgrades in place from Alpha 1 using the existing Cyclone Android release signing lineage.
- Cyclone for Windows is the gateway runtime, browser-based Glass, and CLI, not a restored native desktop app. The Windows package and installer are not code-signed.
- Check the release manifest for source, CI run, and artifact SHA-256 digests. Physical Alpha 2 acceptance is tracked separately from build verification.
