# penplotter-application

Browser editor for pen plotting. Draw on a paper-sized canvas, import PNGs, export G-code for a Klipper machine.

Built for an Elegoo Neptune 4 with a pen mounted where the nozzle sits. Machine profile and bed placement live in `src/core/gcode/machine-profiles.ts` — adjust offsets and Z heights for your setup.

## What it does

- Vector tools: lines, circles, rectangles, polygons, freehand, text (Hershey fonts)
- Fill patterns inside closed shapes
- PNG import: line art extraction or halftone-style grids (circles, scribble, hatch)
- Project save/load (JSON)
- G-code export via the plot pipeline (`scene → paths → Klipper G-code`)

## Podman

`podman-compose up --build`
`podman-compose down`
`podman-compose --profile prod up --build app`

### Development (hot reload)

Runs the Vite dev server in a container. Good while editing code.

```bash
podman-compose up --build
```

Open http://your-host:5173 (e.g. `http://localhost:5173`).

### Production (built static files)

Runs nginx serving the compiled app. Use this on a server.

```bash
podman-compose --profile prod up --build -d app
```

Open http://your-host:8080

The `app` service builds the project (`npm run build`) and serves `dist/` with nginx. No Vite, no host blocking — just static files.

To stop:

```bash
podman-compose --profile prod down
```

### Which one to use

- **Editing the app** → dev service (`podman-compose up`)
- **Leaving it running on a machine** → prod service (`podman-compose --profile prod up -d app`)

If you put nginx or Caddy in front of the prod container, proxy to port 8080 (or map another host port in `compose.yaml`).

## Stack

React, Konva, TypeScript, Vite. No backend, no accounts, no API keys.

## Notes

- Canvas sizes (A5, A4, etc.) are in `src/core/canvas-sizes.ts`.
- Keep `.env` out of git (already in `.gitignore`). This project does not need env vars for normal use.
