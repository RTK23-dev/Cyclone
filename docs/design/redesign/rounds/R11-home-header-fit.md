# R11: Keep the Home header readable at extreme widths

Decision: A. Victor delegated design picks for the overnight build. Unverified on a phone.

## Now / chosen / held

- Now: the 280 dp by 800 dp Compose fixture at 200% shows Search split across two lines inside its pill and the profile subtitle cut by the carousel's rounded clip.
- A (chosen): keep Search on one line and ellipsize only when necessary. In the profile tagline row, reuse the existing 24 dp inset from the large profile title; keep the text on one line and use ellipsis instead of clipping. The accessible Search and profile descriptions stay complete. Keep the hero, pill, icon, artwork, existing copy and full type sizes.
- B (held): allow the entire header to grow and wrap. That preserves every visual word but expands two prominent components at the expense of the feed. Keep this option only if later device testing shows the deliberate truncation is too ambiguous.
- Rejected: smaller type, shortening visible strings at all sizes or removing the existing profile clip.

## Acceptance

- Render the exact Full/Lite 280 dp by 800 dp and 200% fixture before and after. No split Search word, cropped profile subtitle glyphs, or changes to routes, composer or tabs.
- Verify that the normal Full/Lite Home images stay pixel-identical and visual balance remains intact at 320 dp and 360 dp. Check the existing Android and source guard suites. Changes are static and not phone-accepted.
