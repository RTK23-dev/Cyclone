# Cyclone V5

**Draft release headline:** We reached the singularity!

**Status: Alpha 1 review preview only.** Candidate version `5.0.0-alpha.1`, Android version code 500. The source branch is for review and build checks. It is not a stable release, a signed distribution, or confirmation that the preview was installed on the owner's phone or PC. Publication is disabled.

Cyclone V5 brings the Android assistant and the Windows command center together. The Android app handles quick requests, longer work, and user handoffs. Glass gives operators one place to see connected phones, focus on a device, review runs, and manage the workspace. The Improvement Lab tests candidate changes separately from the product; a Lab result alone does not qualify a feature for release.

## What this preview includes

- **Glass and fleet:** The cobalt Glass World design, a fleet-first Devices view, and separate Cloud Phones navigation. Opening a fleet tile focuses its existing live view. Connected agents can work through the command center only within the scope they have been given.
- **Workspace:** Tasks and approvals share a queue with distinct statuses. A selected item can show a matching, authorized live screen when one is available. Accounts are organized by service, and App Coverage keeps its primary views available without a More menu.
- **Android:** The blue Ask Cyclone composer carries into chat, with dotted visual treatments and voice or send controls. Profiles, Skills, and Brain use the updated mobile styles. Verified Instant results use a brief completion effect rather than the old working overlay.
- **Run completion:** Flash and OneMind return to a task when a late review reopens it, instead of reporting premature success. Routine Flash has no discretionary milestone reviewer; OneMind keeps a bounded optional check. Required confirmations and safety checks remain.
- **Improvement Lab:** Research, coding, and scoring are separate lanes. This preview does not enable the experimental Signup Expert by default, promise automated real account creation, or claim uninterrupted Lab operation.

## Before distribution

Build and verify the exact Android and Windows packages, validate the established signing and upgrade paths, and record physical Pixel, Windows install and upgrade, backup and restore, and required Lab acceptance against the matching artifact hashes. Keep the approved source and its evidence alongside the artifacts. Do not tag or publish until the owner reviews the packages and explicitly signs off.
