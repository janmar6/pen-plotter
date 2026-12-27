# TODO

## Image import: more detail should mean more detail, not more ink

- [x] Trace one centreline per edge instead of several parallel strokes.
- [x] Process at a resolution based on print size, instead of a fixed 480px.
- [x] Lower the simplify defaults so curves stay curved.
- [x] Make the Detail slider run the right way: higher is finer.
- [x] Hatch: vary density locally, and allow a finer grid (up to 256).
- [x] Boost areas with their own settings, on/off toggles and separate clear buttons.
- [x] Zoom and pan in the import preview; tracing no longer freezes the page.
- [x] Presets replaced by the Detail slider and a reset button.
- [x] Hatch: horizontal, vertical or both. New "Wavy lines" style; circles and scribble retired.
- [x] Fullscreen preview with the painting tools; source and mask can be toggled while painting.
- [x] Detail goes up to 150%, for the image and for boosted areas.
- [x] Live plot time in the import dialog.
- [ ] Plot a test image and check line art, hatch and wavy lines on paper.
- [ ] Dark areas lose detail: the default contrast (2×) clips shadows to black before edges are found. Workaround: boost the area and raise Boost brightness.

## UI: improve and simplify

- [ ] Agree on what to simplify first (ask before redesigning).
- [ ] Candidate: the import dialog still shows seven main sliders. Decide which others belong in Advanced.

## Files and plot time

- [x] Suggest file names from the contents, and let the user rename on save and export.
- [x] Time and preview strokes in the same order as the exported G-code.
- [ ] Reordering can turn a stroke back so the pen lands near the paper's edge, undoing `orientOpenPolylinesAwayFromEdge`. Check whether it matters in practice.

## Real arcs (G2/G3), experimental

G-code export currently emits only G0/G1.

- [ ] Check that the printer's Klipper config has `[gcode_arcs]` enabled, and its `resolution`. Klipper splits arcs into short segments itself, so the gain may be smaller files rather than smoother motion.
- [ ] Emit arcs for circles.
- [ ] Try fitting arcs to font strokes and other curves.
- [ ] Keep preview, time estimate and edge safety correct for arcs.
- [ ] Plot G1 and G2/G3 versions side by side.

## Realistic handwriting

- [ ] Generator: several variants per letter, joined letters, and natural drift in baseline, slant, size and spacing.
- [ ] Capture pipeline: printable sample sheet → photo → cleaned-up letters → centreline strokes → personal font.
- [ ] Match the sample closely, including spacing and letter joins.
- [ ] Other people's handwriting: use with their permission.

## Generative patterns

- [x] Mountains: stacked lines over a landscape, hidden behind nearer peaks, with flat water.
- [ ] Optional colour by height, split into one plot pass per pen.
- [x] Ribbons: sheets of lines that bunch, twist and cross.
- [x] Flow field.
- [ ] More classics: moiré, spirograph, contour lines.
- [x] Full-page generator (Pattern tool); double-click to edit.
- [ ] Use the patterns as shape fills too.

## Earlier ideas

- [ ] Dashed and dotted lines that actually plot.
- [ ] Box template generator: dimensions and flap adjustments → net with cut and fold lines (needs dashed lines).
- [ ] SVG import as vector paths (SVGs are currently treated as images).
- [ ] Double lines.
