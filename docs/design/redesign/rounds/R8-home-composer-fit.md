# R8: Keep the Ask Cyclone hint inside its glass capsule

Decision: A. Victor delegated design picks for the overnight build. Unverified on a phone.

## Now / chosen / held

- Now: R7's source-rendered 320 × 640 dp, 200% Compose previews show the empty composer hint wrapping and the second line being sliced by the field's fixed height. Full and Lite reproduce it. The composer and navigation themselves are still physically separate. The default 412 × 915 dp rendering has room for the original hint.
- A (chosen): constrain the empty hint to one line and ellipsize at the end if it does not fit. Keep the existing type style, icon positions, capsule, input capacity, focus, submit/dictation/attachment semantics and routes. A decorative hint must not enlarge the capsule at large font sizes; entered request text remains supported by the existing two-line field.
- B (held): allow the entire hint to wrap and enlarge the input surface. That would give the hint all its words, but would spend fixed vertical space on filler and make Home's feed harder to reach.
- Rejected: smaller text, hiding either icon, a new abbreviated string or material, and any change to navigation or approval behavior. The four quick actions and tab labels have their own narrow-width findings; fix those in a separate round.

## Acceptance

- Render the exact R7 fixtures again in Full and Lite; compare by viewport and font scale. At normal width the hint and capsule should be unchanged. At 200%, no partial second line or cut glyphs, no composer/nav overlap, icons remain, and the hint continues to use the current typography.
- Re-run the Android debug JUnit suite and the liquid glass, Drive overlay, overlay speed and Task Kit guards. Offscreen render validates only static layout. Real keyboard, typed text, attachments and phone optics are not exercised.
