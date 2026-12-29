# Pen Plotter

A browser-based editor for pen plotting: draw or import artwork on a paper-sized canvas, preview the exact toolpath, and export G-code for a Klipper machine. No backend, no accounts — everything runs client-side.

Built for an Elegoo Neptune 4 3D printer repurposed as a pen plotter (pen mounted where the nozzle sits). Machine geometry (offsets, bed size, Z heights) is isolated in one file so it's easy to adapt to a different machine.

![Editor overview](docs/screenshots/editor-overview.png)

## Features

- **Vector drawing tools** — lines, circles, rectangles, polygons, freehand, and text set in Hershey stroke fonts (the single-stroke fonts pen plotters need)
- **Fill patterns** — hatch, dots, and other pen-plottable fills inside closed shapes
- **PNG import** — convert a photo into line art (edge extraction) or a halftone-style grid (circles, scribble, hatch), with interactive threshold/contrast controls and a brush to mask areas in or out
- **Minecraft structures** — isometric drawings of villages, temples, bastions, end cities and more. Layouts are read in the browser from Mojang's download server and the [Minecraft Wiki](https://minecraft.wiki); no game files are included. Not an official Minecraft product, and not approved by or associated with Mojang or Microsoft
- **Technical drawings from 3D files** — open an STL, 3MF or OBJ and get a sheet with three views, a section, a 3D view, sizes, a hole table and a title block; or an engraving, or an exploded view of an assembly with a parts list
- **Generative patterns** — mountains, plants, circuits, moiré, seas and piles of origami cranes, and more
- **Made to order** — star maps, routes from GPX files, chess games, name mazes, Celtic knots, little rooms and other pieces that take your own words or data. See the [gallery](docs/gallery/README.md)
- **Grid snap** — optional snapping on move/resize, toggle with `G`
- **Page rotation** — rotate the whole paper (and its contents) 90° at a time from the Canvas menu
- **Plot preview** — see the actual toolpath (draw vs. travel moves) before sending anything to the machine, with an estimated plot time
- **Path optimization** — stroke ordering minimizes travel distance, and pen-down points are routed away from the paper's edge to avoid catching and creasing the sheet
- **Calibration tools** — generators for dot-size and speed-calibration test charts
- **Generative notebook pages** — produces a ready-to-plot monthly page layout
- **Project save/load** — scenes persist as JSON
- **G-code export** — `scene → paths → Klipper G-code`, tuned for the target machine profile

## Screenshots


|                                                |                                                        |
|------------------------------------------------|--------------------------------------------------------|
| ![PNG import](docs/screenshots/png-import.png) | ![Plot preview](docs/screenshots/plot-preview.png)     | 
| ![Dark mode](docs/screenshots/dark-mode.png)   | ![Printed result](docs/screenshots/printed_result.jpg) |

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

## Deployment

Pushes to `main` build and deploy automatically to GitHub Pages via [.github/workflows/deploy.yml](.github/workflows/deploy.yml). Live at https://janmar6.github.io/pen-plotter/.

## Project structure

- `src/core/` — the plotting engine: geometry, path normalization/optimization, PNG-to-vector conversion, G-code generation. Framework-agnostic and unit-tested.
- `src/components/` — the editor UI (canvas, toolbars, dialogs), built on Konva/React.
- `src/store/` — application state (scene, selection, undo/redo).
- `src/core/gcode/machine-profiles.ts` — machine-specific geometry (pen offset, bed size, feed rates). Adjust this to target a different printer.
