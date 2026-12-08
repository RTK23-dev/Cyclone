# Cyclone V5

**Release headline:** We reached the singularity!

**Status: public developer alpha, not stable-certified.** Android version code 500. The prior preview source passed disposable upgrade rehearsals on Android and Windows. The publisher must build and check this release commit; Windows remains unsigned, and physical Pixel 8 acceptance, real USB/Wi-Fi acceptance and the combined Lab challenger comparison remain pending. The experimental challenger is not included.

Cyclone V5 brings the Android assistant and the Windows command center together. The Android app handles quick requests, longer work, and user handoffs. Glass gives operators one place to see connected phones, focus on a device, review runs, and manage the workspace. The Improvement Lab tests candidate changes separately from the product; a Lab result alone does not qualify a feature for release.

## What this release includes

- **Glass and fleet:** The cobalt Glass World design, a fleet-first Devices view, and separate Cloud Phones navigation. Opening a fleet tile focuses its existing live view. Connected agents can work through the command center only within the scope they have been given.
- **Workspace:** Tasks and approvals share a queue with distinct statuses. A selected item can show a matching, authorized live screen when one is available. Accounts are organized by service, and App Coverage keeps its primary views available without a More menu.
- **Android:** The blue Ask Cyclone composer carries into chat, with dotted visual treatments and voice or send controls. Profiles, Skills, and Brain use the updated mobile styles. Verified Instant results use a brief completion effect rather than the old working overlay.
- **Run completion:** Flash and OneMind return to a task when a late review reopens it, instead of reporting premature success. Routine Flash has no discretionary milestone reviewer; OneMind keeps a bounded optional check. Required confirmations and safety checks remain.
- **Improvement Lab:** Research, coding, and scoring are separate lanes. This release does not enable the experimental Signup Expert by default, promise automated real account creation, or claim uninterrupted Lab operation.

## Verification and limitations

Use the existing protected release workflow to build the exact commit, verify rotated Android signing, smoke-test the Windows package and publish only after its checks succeed. The Windows setup is unsigned, as in the previous developer release. The prior preview upgrade rehearsals are not proof for changed package bytes. The ongoing Improvement Lab comparison remains separate; no claim of a winning emulator-tested challenger or stable certification is made. Continue improvements after launch.
