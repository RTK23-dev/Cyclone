# R9: Keep four readable Home shortcuts

Decision: A. Victor delegated design picks for the overnight build. Unverified on a phone.

## Now / chosen / rejected

- Now: the width offered by the scrollable Home body is smaller than the sum of the four action columns at 320 dp. The native Full and Lite previews at 160% and 200% show a squashed fourth circle and a clipped More label.
- A (chosen): keep the original evenly spaced one-row composition wherever it fits. If it does not, measure again with only the space needed by the original circles and labels, using half the existing four-dp side inset. Keep all four actions on one row if that fits, otherwise use two evenly spaced rows in the scrollable Home body. The initial grid-first render proved that the second row's labels would sit below the fold on a common compact fixture; that's why it is the last fallback, not the first. Order, controls, copy, type, semantics, destinations and tap behavior are unchanged. Reuse existing sizes only; no new material or dependency.
- B (rejected): make the four controls a horizontal scroller. That keeps the original height but leaves the fourth control easy to miss and adds another horizontal gesture below the profile carousel.
- Do not truncate labels or shrink text. The separate tab labels and the long profile title are not changed in this round.

## Acceptance

- Pixel-match the previous four standard-width previews. In the 320 dp previews at 160% and 200%, all four controls must be circular, with full labels when their row is visible. Prefer one row at 320 dp if the measured controls fit. If a smaller width needs the grid, use a taller or scrolled debug frame to verify all four controls rather than claiming reachability from the default static viewport.
- Compare Full and Lite independently, including Ask capsule and tab separation. Run the existing layout and Android unit tests plus the four Python guard suites.
