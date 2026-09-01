# Pen Plotter

A browser-based editor for pen plotting: draw or import artwork on a paper-sized canvas, preview the exact toolpath, and export G-code for a Klipper machine. No backend, no accounts — everything runs client-side.

Built for an Elegoo Neptune 4 3D printer repurposed as a pen plotter (pen mounted where the nozzle sits). Machine geometry (offsets, bed size, Z heights) is isolated in one file so it's easy to adapt to a different machine.

![Editor overview](docs/screenshots/editor-overview.png)
<!-- TODO: screenshot of the main canvas with a mix of shapes, text, and an imported line-art drawing selected, sidebar visible -->

## Features

- **Vector drawing tools** — lines, circles, rectangles, polygons, freehand, and text set in Hershey stroke fonts (the single-stroke fonts pen plotters need)
- **Fill patterns** — hatch, dots, and other pen-plottable fills inside closed shapes
- **PNG import** — convert a photo into line art (edge extraction) or a halftone-style grid (circles, scribble, hatch), with interactive threshold/contrast controls and a brush to mask areas in or out
- **Grid snap** — optional snapping on move/resize, toggle with `G`
- **Page rotation** — rotate the whole paper (and its contents) 90° at a time from the Canvas menu
- **Plot preview** — see the actual toolpath (draw vs. travel moves) before sending anything to the machine, with an estimated plot time
- **Path optimization** — stroke ordering minimizes travel distance, and pen-down points are routed away from the paper's edge to avoid catching and creasing the sheet
- **Speed presets & calibration tools** — built-in draw-speed presets plus generators for dot-size and speed-calibration test charts
- **Generative notebook pages** — produces a ready-to-plot monthly page layout
- **Project save/load** — scenes persist as JSON
- **G-code export** — `scene → paths → Klipper G-code`, tuned for the target machine profile

## Screenshots

<!-- TODO: add these under docs/screenshots/ and update the paths above/below -->

| | |
|---|---|
| ![Drawing tools](docs/screenshots/drawing-tools.png) <!-- TODO: sidebar + toolbar close-up, a shape mid-draw --> | ![PNG import](docs/screenshots/png-import.png) <!-- TODO: PNG import dialog, before/after a photo converted to line art --> |
| ![Plot preview](docs/screenshots/plot-preview.png) <!-- TODO: plot preview panel showing toolpath with draw/travel moves color-coded --> | ![Dark mode](docs/screenshots/dark-mode.png) <!-- TODO: same canvas in dark theme, to show the theming support --> |

## Stack

React, TypeScript, Konva (canvas rendering), Vite. Vitest for unit tests.

## Getting started

```bash
npm install
npm run dev
```

Open the printed local URL. Build for production with `npm run build`; run the test suite with `npm test`.

### Running with Podman

```bash
podman-compose up --build            # dev server with hot reload, http://localhost:5173
podman-compose --profile prod up --build -d app   # production build served by nginx, http://localhost:8080
podman-compose down
```

Use the dev service while editing code, and the prod service when leaving it running on a machine. If you put nginx or Caddy in front of the prod container, proxy to port 8080 (or remap the host port in `compose.yaml`).

## Project structure

- `src/core/` — the plotting engine: geometry, path normalization/optimization, PNG-to-vector conversion, G-code generation. Framework-agnostic and unit-tested.
- `src/components/` — the editor UI (canvas, toolbars, dialogs), built on Konva/React.
- `src/store/` — application state (scene, selection, undo/redo).
- `src/core/gcode/machine-profiles.ts` — machine-specific geometry (pen offset, bed size, feed rates). Adjust this to target a different printer.
