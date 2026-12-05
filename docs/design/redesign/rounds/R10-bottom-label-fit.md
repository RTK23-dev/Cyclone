# R10: Make the five bottom tabs legible at large text

Decision: A. Victor delegated design picks for the overnight build. Unverified on a phone.

## Now / chosen / held

- Now: 320 dp native Home previews cut parts of Home and Profiles even though AI has width to spare. The same rail is reused elsewhere; do not make a Home-only navigation fork.
- A (chosen): leave the equal-width rail unchanged where labels fit. On tighter widths, allocate enough space for each label in either selection weight when possible, using 48 dp as the existing minimum target size where space allows. Preserve all five icons, destinations, order, spoken labels and the original glass and selection lens. If width is insufficient even after redistributing it, ellipsize only constrained labels instead of cutting glyphs. The compact labels retain a 1 dp inset on each side so adjacent words don't read as one; the standard rail is unchanged. Do not shrink the operating-system text size. The lens follows the same allocated item bounds.
- The first no-gutter compact render was too crowded at 200%; preserve it as a rejected iteration.
- B (held): use icons-only navigation or label only the selected destination. This keeps uniform geometry but removes written cues from precisely the users who asked for larger type.
- Rejected: make the fixed rail two rows, introduce a carousel, or shorten destination names. Keep the pocket of space above navigation for the Ask bar and do not touch IME behavior or routing.

## Acceptance

- Pixel-match the normal-width Full/Lite R9 frames and leave Home body/composer unchanged in every compared frame. Inspect narrow 160% and 200% states for label legibility, enough hit area, no overlaps, and coherent lens bounds. Confirm remaining ellipsis if width truly cannot support full labels. Unit tests cover allocator behavior and route contracts; dynamic selection/IME and device glass still require a physical check.
