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

- [x] Group the toolbar buttons: Draw, Create, Calibrate plotter.
- [x] Plot time opens the preview; preview options folded away; click or drag anywhere on the timeline.
- [x] Paste text from anywhere; text wraps to stay on the page.
- [x] Export warnings come before naming the file.
- [ ] Agree on what to simplify first (ask before redesigning).
- [ ] Candidate: the import dialog still shows seven main sliders. Decide which others belong in Advanced.

## Files and plot time

- [x] Suggest file names from the contents, and let the user rename on save and export.
- [x] Time and preview strokes in the same order as the exported G-code.
- [ ] Reordering can turn a stroke back so the pen lands near the paper's edge, undoing `orientOpenPolylinesAwayFromEdge`. Check whether it matters in practice.

## Real arcs (G2/G3): not needed

Klipper only accepts G2/G3 with `[gcode_arcs]` turned on, and then splits each arc into straight segments itself (1 mm by default). Motion wouldn't be smoother than the G1 lines we already export.

## Realistic handwriting

- [x] Write with it: "My handwriting" font in the Text tool, with varied letters, measured spacing and natural drift.
- [x] Wrap text by dragging the sides of its box; corners still scale it.
- [x] More natural: every letter bends a little, spacing follows letter shapes, variation drifts, uneven margin, Neat to messy slider.
- [ ] Joined letters, for people who write that way.
- [x] Printable sample sheet (Writing tool), with corner markers for lining up the photo.
- [x] Read photos of the sheet into pen strokes, review the letters, and save them as a personal font.
- [x] Keep handwriting outside the browser too (export and import a file).
- [ ] Match the sample closely, including spacing and letter joins.
- [ ] Other people's handwriting: use with their permission.

## Generative patterns

- [x] Mountains: stacked lines over a landscape, hidden behind nearer peaks, with flat water.
- [ ] Optional colour by height, split into one plot pass per pen.
- [x] Ribbons: sheets of lines that bunch, twist and cross.
- [x] Flow field.
- [x] More patterns: contours, moiré, lenses, woven tiles, spirograph, pendulum.
- [x] Patterns from inspiration pictures: plant, circuit, dot screen.
- [x] Six different plants, and iteration 0.
- [x] Origami cranes: a sea with waves, and a pile that fills the page or takes the shape of waves.
- [x] Hokusai's great wave in pen lines, with spray that turns into paper cranes.
- [x] Technical drawing from a 3D file (3D part tool): views, section, sizes, hole table.
- [x] Twenty new pieces with a picture of each in `docs/gallery`.
- [ ] Plot the gallery pieces on paper; so far they've only been checked on screen.
- [ ] Shell plate and play money take a second or two to redraw. Move pattern drawing to a worker.
- [ ] Open FreeCAD files (.FCStd) and STEP directly, without exporting first.
- [x] Real Minecraft structures (Structure tool): villages, houses, ruined portals, temples, bastions, end cities, end island, outposts, shipwrecks, SkyBlock.
- [ ] Several pens in one drawing (the dot screen picture uses three colours).
- [x] Plot patterns in the order they're generated, without shortening travel.
- [x] Full-page generator (Pattern tool); double-click to edit.
- [ ] Use the patterns as shape fills too.

## Earlier ideas

- Skipped for now: dashed and dotted lines, box template generator.
- On the back burner: SVG import as vector paths (SVGs are currently treated as images).
- [ ] Double lines.
