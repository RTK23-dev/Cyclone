# R7: keep Cyclone Home recognizable under load

Decision: A, the existing Home with representative data. Victor delegated design decisions and requested an overnight build; implementation is isolated, not a release. Unverified on a phone.

## Now / chosen / held

- Now: official alpha.156 emulator Home, run 47244963328, 04-home.png. Calm blue, native profile hero, four round controls, dotted Ask capsule and separate tab bar. Some routines are present; no Recent activity.
- A (chosen): use the same Home layout for one reference-like control and a populated example. Keep the existing six-row recent history and routine preview limit. This tests readability before changing information hierarchy.
- B (held): show only three recent rows, with Open chat unchanged. It would uncover routines sooner but hides useful history. Reconsider only if matched native narrow/large-print tests establish that routines become unreasonably hard to reach.
- Rejected: generic cards, restyling the Ask bar, reducing type to cram content in, moving tabs, editing screenshots, adding another dashboard rail. These remove identity or conceal the real density problem.

## Component contract

| Region | Existing renderer | Invariant |
| --- | --- | --- |
| Stage | AskGlassWorld / AskCalmField | R6 calm blue; AI rain untouched |
| Header and profile | HomeTopBar, ProfileSlider | Same search, hero, swipe and profile routing |
| Four round actions | HomeActions | Same placement, copy and destinations |
| Activity and routines | AskSectionHeader, AskGlassList, HomeRecentRow, HomeRoutineRow | Existing content glass, incl. status copy; no task actions added |
| Ask and nav | CycloneHomeComposer, CycloneV32BottomBar | Unchanged chrome and two independent bands |

No new token, glass shader, or user-facing component. Extract a shared Home rendering function from CycloneV32App; leave production task, profile, history and routine sources and routing in the existing adapter. Add Android Studio previews only under src/debug: fixed fictional data, no task or approval stubs that act on anything, no sample data registration, no model or network calls. Preview submissions and navigation are no-ops; static previews do not exercise Android activity launches or permissions. A tooling-only quality override lets the actual glass world lay out explicit Full/Lite without touching persisted quality. Preview text is sample data, not production copy.

## Acceptance

- Compare reference-like control and density at 412×915 dp in Full and Lite. Add 320×640 dp with 1.6× and 2.0× type. Scroll to routines and verify final item, then check IME with the real app.
- Compare profile heading, action positions, composer/tab separation, reachability and scroll clipping. Measure against unchanged native control; no screenshot paint. Full and Lite must keep the same layout and text.
- Run :app:testDebugUnitTest and design guards for liquid glass, Drive overlay, overlay speed and Task Kit. Preview tooling is not proof of correct live blur, motion/IME behavior or phone fidelity.
